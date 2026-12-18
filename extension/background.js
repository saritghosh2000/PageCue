"use strict";

const schedulePrefix = "site:";
const timeoutPrefix = "timeout:";
const maxCheckTabs = 3;
const checkTimeoutMs = 60_000;

// Serialize operations that change the tracked tabs, configuration, or alarms.
let pending = Promise.resolve();
function enqueue(task) {
  const result = pending.then(task);
  pending = result.catch((error) => console.error("PageCue", error));
  return result;
}

function saveDueTime(site, dueAt) {
  return browser.storage.local.set({
    [`schedule:${site.id}`]: { dueAt, intervalSeconds: site.intervalSeconds },
  });
}

async function scheduleSite(site, saved) {
  // Resume one overdue check, even if several periods passed while Firefox was closed.
  const now = Date.now();
  const dueAt = saved?.intervalSeconds === site.intervalSeconds && Number.isFinite(saved.dueAt)
    ? Math.max(now + 1000, saved.dueAt) : now + site.intervalSeconds * 1000;
  await browser.alarms.create(schedulePrefix + site.id, {
    when: dueAt, periodInMinutes: site.intervalSeconds / 60,
  });
  await saveDueTime(site, dueAt);
}

function activityKeys(id) {
  return ["scheduled", "result", "pending", "interrupted"].map((key) => `${key}:${id}`);
}

function removeSiteData(id) {
  return browser.storage.local.remove([...activityKeys(id), `schedule:${id}`, `rule-state:${id}`]);
}

async function initializeSchedules() {
  await browser.alarms.clear("website-status-check");
  const sites = await getSites();
  if (!sites.some((site) => site.id === "google")) {
    await browser.alarms.clear(schedulePrefix + "google");
    await finishCheck("google", await getChecks());
    await removeSiteData("google");
  }
  const checks = await getChecks();
  const stored = await browser.storage.local.get(sites.flatMap(({ id }) => [`schedule:${id}`, `pending:${id}`]));
  for (const { id } of sites) {
    const visit = stored[`pending:${id}`];
    // Session storage disappears on restart. A missing outcome cannot establish why Firefox stopped.
    if (visit && !checks[id]) {
      await browser.storage.local.set({ [`interrupted:${id}`]: visit, [`pending:${id}`]: null });
    }
    if (checks[id]?.deadline <= Date.now()) {
      await finishCheck(id, checks, { result: "Page load timed out" });
    }
  }
  await runWaitingChecks();
  for (const site of sites) {
    const alarm = await browser.alarms.get(schedulePrefix + site.id);
    const saved = stored[`schedule:${site.id}`];
    if (!alarm) await scheduleSite(site, saved);
    else if (!saved) await saveDueTime(site, alarm.scheduledTime);
  }
}

async function getChecks() {
  const { checks } = await browser.storage.session.get({ checks: {} });
  return checks;
}

function recordResult(id, { url, trigger, startedAt }, result, updates = {}) {
  const key = trigger === "scheduled" ? "scheduled" : "result";
  return browser.storage.local.set({
    ...updates,
    [`pending:${id}`]: null,
    [`${key}:${id}`]: { url, trigger, startedAt: startedAt ?? null, result, time: Date.now() },
  });
}

// Keep a single waiting entry per site across background-page suspension.
async function runWaitingChecks() {
  const checks = await getChecks();
  const waiting = Object.entries(checks).filter(([, check]) => check.queued);
  if (!waiting.length) return;
  const sites = await getSites();
  let running = Object.keys(checks).length - waiting.length;
  for (const [id, check] of waiting) {
    if (running >= maxCheckTabs) return;
    delete checks[id];
    await browser.storage.session.set({ checks });
    const site = sites.find((item) => item.id === id);
    if (!site) continue;
    try {
      if (await startCheck(site, check.trigger, checks)) running++;
    } catch (error) {
      console.error("PageCue", error);
    }
  }
}

async function startCheck(site, trigger, currentChecks) {
  const checks = currentChecks ?? await getChecks();
  const active = checks[site.id];
  if (active?.queued || (active && active.deadline > Date.now())) {
    return false;
  }
  if (active) await finishCheck(site.id, checks, { result: "Page load timed out" });
  const configuredRules = site.rules ?? [];
  const rules = configuredRules.filter((rule) => rule.enabled !== false);
  if (configuredRules.length && !rules.length) {
    await recordResult(site.id, { url: site.url, trigger }, "No enabled rules");
    return false;
  }
  if (!(await browser.permissions.contains(sitePermission(site.url)))) {
    await recordResult(site.id, { url: site.url, trigger }, "Site access is required");
    return false;
  }

  if (Object.values(checks).filter((check) => !check.queued).length >= maxCheckTabs) {
    checks[site.id] = { queued: true, trigger, url: site.url };
    await browser.storage.session.set({ checks });
    return true;
  }

  // Navigation callbacks join the queue after this task records the new tab.
  const visit = { url: site.url, trigger, startedAt: Date.now() };
  let tab;
  try {
    tab = await browser.tabs.create({ active: false, url: site.url });
  } catch (error) {
    await recordResult(site.id, { url: site.url, trigger }, "Firefox could not open the check tab");
    throw error;
  }
  try {
    checks[site.id] = {
      tabId: tab.id,
      ...visit,
      name: websiteName(site),
      rules,
      disabledRuleIds: configuredRules.filter((rule) => rule.enabled === false).map((rule) => rule.id),
      deadline: Date.now() + checkTimeoutMs,
    };
    await browser.storage.local.set({ [`pending:${site.id}`]: visit });
    await browser.storage.session.set({ checks });
    await browser.alarms.create(timeoutPrefix + site.id, { when: checks[site.id].deadline });
  } catch (error) {
    await finishCheck(site.id, checks, { result: "Firefox could not track the check tab" });
    throw error;
  }
  return true;
}

async function finishCheck(siteId, checks, { evaluations, result, closeTab = true } = {}) {
  const check = checks[siteId];
  if (!check) {
    return;
  }

  delete checks[siteId];
  try {
    await browser.storage.session.set({ checks });
    if (Object.values(checks).some((item) => item.queued)) enqueue(runWaitingChecks);
    if (check.queued) return;
    await browser.alarms.clear(timeoutPrefix + siteId);
  } finally {
    if (closeTab && !check.queued) await browser.tabs.remove(check.tabId).catch(() => {});
  }
  if (!evaluations) {
    if (result) await recordResult(siteId, check, result);
    else await browser.storage.local.remove(`pending:${siteId}`);
    return;
  }

  const stateKey = `rule-state:${siteId}`;
  const { [stateKey]: previous } = await browser.storage.local.get(stateKey);
  const previousStates = previous?.url === check.url ? previous.states : {};
  const { states, alerts, summaries } = await applyRuleResults(
    check.rules, evaluations, previousStates, check.trigger === "scheduled" || check.trigger === "test",
  );
  if (check.onlyRuleId) {
    const otherStates = { ...previousStates };
    delete otherStates[check.onlyRuleId];
    Object.assign(states, otherStates);
  }
  for (const id of check.disabledRuleIds ?? []) {
    if (Object.hasOwn(previousStates, id)) states[id] = previousStates[id];
  }
  if (alerts.length) {
    try {
      await browser.notifications.create({
        type: "basic",
        title: `PageCue · ${websiteName(check)}`,
        iconUrl: browser.runtime.getURL("pagecue.svg"),
        message: alerts.map((alert) => alert.message).join(" · "),
      });
      summaries.push("Notification requested");
    } catch (error) {
      console.error("PageCue notification", error);
      summaries.push("Firefox could not create the notification. The next eligible check will retry.");
      // Retain the prior reading for rules whose notifications could not be created.
      for (const { id } of alerts) {
        if (Object.hasOwn(previousStates, id)) states[id] = previousStates[id];
        else delete states[id];
      }
    }
  } else {
    summaries.push("No new notification");
  }
  await recordResult(siteId, check, summaries.join(" · "), {
    [stateKey]: { url: check.url, states },
  });
}

async function handleTab(tabId, outcome) {
  const checks = await getChecks();
  const entry = Object.entries(checks).find(([, check]) => check.tabId === tabId);
  if (entry) await finishCheck(entry[0], checks, outcome);
}

async function inspectPage(tabId, url) {
  const checks = await enqueue(getChecks);
  const check = Object.values(checks).find((item) => item.tabId === tabId);
  if (!check) return;

  const rules = check.rules ?? [];
  const target = new URL(check.url);
  const loaded = new URL(url);
  const samePage = target.origin === loaded.origin &&
    target.pathname.replace(/\/$/, "") === loaded.pathname.replace(/\/$/, "") &&
    (!target.search || target.search === loaded.search) && (!target.hash || target.hash === loaded.hash);

  let outcome = { result: "Firefox could not read the page" };
  try {
    if (rules.length && !samePage) {
      outcome = { result: "Redirected away from the configured page. Check your sign-in or the saved URL" };
    } else if (!(await browser.permissions.contains(sitePermission(url)))) {
      outcome = { result: "Site access is required for the redirected page" };
    } else {
      const [execution] = await browser.scripting.executeScript({
        target: { tabId, frameIds: [0] },
        func: readPage,
        args: [url, rules],
      });
      const { status, evaluations, signIn, problem } = execution?.result ?? {};
      if ((status >= 200 && status < 300) || status === 304) {
        if (signIn) outcome = { result: "Sign in to this website in Firefox and try again" };
        else if (problem) outcome = { result: problem };
        else if (evaluations) outcome = { evaluations };
        else outcome = { result: "Page loaded · No rules configured" };
      } else if (status >= 400) {
        outcome = { result: `HTTP ${status}` };
      }
    }
  } finally {
    // A stalled page must leave the queue available for its timeout and other sites.
    await enqueue(() => handleTab(tabId, outcome));
  }
}

async function updateSite(message) {
  const sites = await getSites();
  const previous = sites.find((site) => site.id === message.id);
  if (message.type === "checkSite") {
    if (!previous) throw new Error("This website no longer exists.");
    return startCheck(previous, "test");
  }

  if (message.type === "removeSite") {
    if (!previous) return;
    await browser.storage.local.set({ sites: sites.filter((site) => site.id !== previous.id) });
    await browser.alarms.clear(schedulePrefix + previous.id);
    await finishCheck(previous.id, await getChecks());
    await removeSiteData(previous.id);
    return;
  }

  if (["saveRule", "removeRule", "setRuleEnabled"].includes(message.type)) {
    if (!previous) throw new Error("This website no longer exists.");
    const rules = previous.rules ?? [];
    const ruleId = message.type === "saveRule" ? message.rule.id : message.ruleId;
    const rule = rules.find((item) => item.id === ruleId);
    if ((ruleId || message.type !== "saveRule") && !rule) {
      throw new Error("This rule no longer exists for this website.");
    }

    const saved = message.type === "saveRule" ? parseRules([message.rule], rules)[0] :
      message.type === "setRuleEnabled" ? { ...rule, enabled: message.enabled === true } :
      undefined;
    const updatedRules = message.type === "removeRule" ? rules.filter((rule) => rule.id !== ruleId) :
      ruleId ? rules.map((rule) => rule.id === ruleId ? saved : rule) : [...rules, saved];
    const updates = {
      sites: sites.map((site) => site.id === previous.id ? { ...site, rules: updatedRules } : site),
    };
    if (ruleId && saved?.id !== ruleId) {
      const key = `rule-state:${previous.id}`;
      const { [key]: baseline } = await browser.storage.local.get(key);
      if (baseline?.states && Object.hasOwn(baseline.states, ruleId)) {
        delete baseline.states[ruleId];
        updates[key] = baseline;
      }
    }
    await browser.storage.local.set(updates);
    await finishCheck(previous.id, await getChecks());
    await browser.storage.local.remove(activityKeys(previous.id));
    return saved;
  }

  if (message.id && !previous) throw new Error("This website no longer exists.");
  const site = { id: previous?.id ?? crypto.randomUUID(), ...parseSite(message.url, message.intervalSeconds, message.name) };
  site.rules = message.rules === undefined ? previous?.rules ?? [] : parseRules(message.rules, previous?.rules);
  if (!(await browser.permissions.contains(sitePermission(site.url)))) {
    throw new Error("Firefox needs permission to check this website.");
  }
  const updated = previous ? sites.map((item) => item.id === site.id ? site : item) : [...sites, site];
  await browser.storage.local.set({ sites: updated });
  if (previous) {
    await finishCheck(site.id, await getChecks());
    if (previous.url !== site.url) await removeSiteData(site.id);
  }
  await scheduleSite(site);
  return site;
}

async function checkAllSites() {
  for (const site of await getSites()) {
    try {
      await startCheck(site, "manual");
    } catch (error) {
      console.error("PageCue", error);
    }
  }
}

browser.runtime.onInstalled.addListener(() => enqueue(initializeSchedules));
browser.runtime.onStartup.addListener(() => enqueue(async () => {
  await browser.storage.session.set({ firefoxStartedAt: Date.now() });
  await initializeSchedules();
}));
browser.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== browser.runtime.id || sender.url !== browser.runtime.getURL("options.html")) return;
  if (message?.type === "refreshSchedules") return enqueue(initializeSchedules);
  if (["checkSite", "saveSite", "removeSite", "saveRule", "removeRule", "setRuleEnabled"].includes(message?.type)) {
    return enqueue(() => updateSite(message));
  }
});
browser.browserAction.onClicked.addListener(() => enqueue(checkAllSites));

browser.alarms.onAlarm.addListener(({ name }) => {
  const [kind, siteId] = name.split(":");
  if (kind === "site") {
    return enqueue(async () => {
      const site = (await getSites()).find((item) => item.id === siteId);
      if (!site) return;
      const alarm = await browser.alarms.get(name);
      const now = Date.now();
      await saveDueTime(site, alarm?.scheduledTime > now ? alarm.scheduledTime : now + site.intervalSeconds * 1000);
      await startCheck(site, "scheduled");
    });
  }
  if (kind === "timeout") {
    return enqueue(async () => {
      const checks = await getChecks();
      if (checks[siteId]?.deadline <= Date.now()) {
        await finishCheck(siteId, checks, { result: "Page load timed out" });
      }
    });
  }
});

browser.tabs.onRemoved.addListener((tabId) => enqueue(() => handleTab(tabId, { closeTab: false, result: "Check tab closed" })));
browser.webNavigation.onCompleted.addListener(({ frameId, tabId, url }) => {
  if (frameId === 0) return inspectPage(tabId, url).catch((error) => console.error("PageCue", error));
}, { url: [{ schemes: ["http", "https"] }] });
browser.webNavigation.onErrorOccurred.addListener(({ error, frameId, tabId }) => {
  if (frameId === 0 && error !== "NS_BINDING_ABORTED") {
    return enqueue(() => handleTab(tabId, { result: "Page failed to load" }));
  }
});
