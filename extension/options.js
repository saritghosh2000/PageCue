"use strict";

const form = document.querySelector("#editor");
const picker = document.querySelector("#website-picker");
const addWebsiteButton = document.querySelector("#add-website");
const cancelWebsiteButton = document.querySelector("#cancel-site");
const schedule = document.querySelector("#schedule");
const editWebsiteButton = document.querySelector("#edit-website");
const deleteWebsiteButton = document.querySelector("#delete-website");
const testPicker = document.querySelector("#test-website");
const nameInput = document.querySelector("#website-name");
const urlInput = document.querySelector("#url");
const minutesInput = document.querySelector("#interval-minutes");
const secondsInput = document.querySelector("#interval-seconds");
const status = document.querySelector("#status");
const editorTitle = document.querySelector("#editor-title");
const saveButton = document.querySelector("#save");
const checkSiteButton = document.querySelector("#check-site");
const checkStatus = document.querySelector("#check-status");
const checkResults = document.querySelector("#check-results");
const nextCheck = document.querySelector("#next-check");
const lastInterruption = document.querySelector("#last-interruption");
const firefoxStart = document.querySelector("#firefox-start");
const rulePanel = document.querySelector("#rule-panel");
const rulePlaceholder = document.querySelector("#rule-placeholder");
const ruleTitle = document.querySelector("#rule-title");
const ruleList = document.querySelector("#rules");
const ruleTemplate = document.querySelector("#rule-template");
const targetExamples = {
  text: "On an online bookstore’s product page, choose this to watch for a message like “Sold out” anywhere on the page.",
  field: "On the bookstore’s order tracking page, choose this to read the value beside a label like “Order status.” Enter Order status as the field label.",
  column: "On the bookstore’s order history page, choose this to check a column across orders. If the table has a “Status” column, enter Status as the column name.",
};
const conditionExamples = {
  contains: "On the bookstore’s order tracking page, enter Shipped to get an alert when you see wording such as “Shipped on Monday.”",
  disappears: "If a book you want is sold out, enter Sold out. Once a check sees that message, you’ll get an alert when a later check finds it gone.",
  notContains: "If you’re watching a delivery delay on the bookstore’s tracking page, enter Delayed. A status such as “In transit” will trigger an alert because it has no mention of a delay.",
  equals: "If the bookstore shows an Order status field, enter Delivered to get an alert when the whole value reads “Delivered.”",
  notEquals: "If an order currently says “Processing,” enter Processing to get an alert when the bookstore shows a different status, such as “Shipped” or “Cancelled.”",
  changes: "If the bookstore shows how many copies are in stock, use this to watch that number. The first check remembers the count, and a change from 12 to 9 sends an alert.",
};
let resultUpdate = 0;
let startingCheck = false;
let editingId;
let lastSelectedId;
let deletingWebsite = false;

minutesInput.max = Math.floor(maximumInterval / 60);

function rulesHeading(site) {
  const selected = [...picker.options].find((option) => option.value === site.id);
  return `Rules for ${selected?.textContent ?? websiteName(site)}`;
}

function numberRules() {
  [...ruleList.children].forEach((row, index) => {
    const name = row.querySelector('[data-rule="name"]').value.trim();
    const title = `Rule ${index + 1}${name ? ` · ${name}` : ""}`;
    const target = row.querySelector('[data-rule="type"]').selectedOptions[0]?.textContent;
    const condition = row.querySelector('[data-rule="operator"]').selectedOptions[0]?.textContent;
    row.querySelector("legend").textContent = title;
    row.querySelector("[data-rule-title]").textContent = title;
    row.querySelector("[data-rule-description]").textContent = target && condition ? `(${target}, ${condition})` : "";
    row.querySelector("[data-edit-rule]").setAttribute("aria-label", `Edit ${title}`);
    row.querySelector("[data-enable-rule]").setAttribute("aria-label", `Enable ${title}`);
  });
}

function addRule(rule = {}) {
  const ownerId = editingId;
  const row = ruleTemplate.content.firstElementChild.cloneNode(true);
  if (rule.id) row.dataset.id = rule.id;
  const controls = [...row.querySelectorAll("[data-rule]")];
  for (const control of controls) {
    const value = rule[control.dataset.rule];
    if (value !== undefined) control.value = value;
  }
  const name = row.querySelector('[data-rule="name"]');
  const type = row.querySelector('[data-rule="type"]');
  const operator = row.querySelector('[data-rule="operator"]');
  const filterOperator = row.querySelector('[data-rule="filterOperator"]');
  const ruleStatus = row.querySelector("[data-rule-status]");
  const summary = row.querySelector("[data-rule-summary]");
  const editor = row.querySelector("[data-rule-editor]");
  const edit = row.querySelector("[data-edit-rule]");
  const enable = row.querySelector("[data-enable-rule]");
  const save = row.querySelector("[data-save-rule]");
  const remove = row.querySelector("[data-remove-rule]");
  let enabled = rule.enabled !== false;
  enable.checked = enabled;

  function setEditing(editing) {
    summary.hidden = editing;
    editor.hidden = !editing;
  }

  function updateRuleFields() {
    row.querySelector("[data-field]").hidden = type.value === "text";
    row.querySelector("[data-filter]").hidden = type.value !== "column";
    const allowed = ruleOperators(type.value);
    for (const choice of operator.options) choice.disabled = !allowed.includes(choice.value);
    if (operator.selectedOptions[0]?.disabled) operator.value = "contains";
    row.querySelector("[data-expected]").hidden = operator.value === "changes";
    row.querySelector("[data-target-help]").textContent = targetExamples[type.value];
    row.querySelector("[data-condition-help]").textContent = type.value === "text" && operator.value === "notContains" ?
      "On a bookstore’s product page, enter Sold out to get an alert when the page has readable text and that message is absent. The first check can match." :
      conditionExamples[operator.value];
    row.querySelector("[data-row-help]").textContent = filterOperator.value === "equals" ?
      "To watch a single order in the bookstore’s order history, choose Order number and enter that order’s number." :
      "To skip pickup orders, choose Delivery method and enter Pickup. The rule will check rows with a different delivery method, such as Courier.";
  }

  async function updateRule(task) {
    editor.disabled = true;
    enable.disabled = true;
    edit.disabled = true;
    try {
      await task();
    } catch (error) {
      (editor.hidden ? status : ruleStatus).textContent = error.message;
    } finally {
      editor.disabled = false;
      enable.checked = enabled;
      enable.disabled = false;
      edit.disabled = false;
    }
  }

  save.addEventListener("click", () => updateRule(async () => {
    const fields = Object.fromEntries(controls.map((control) => [control.dataset.rule, control.value]));
    const saved = await browser.runtime.sendMessage({
      type: "saveRule", id: ownerId, rule: { id: row.dataset.id, ...fields },
    });
    row.dataset.id = saved.id;
    enabled = saved.enabled !== false;
    name.value = saved.name;
    updateRuleFields();
    ruleStatus.textContent = "";
    numberRules();
    setEditing(false);
    status.textContent = "Rule saved.";
    await renderSites();
  }).then(() => { if (editor.hidden) edit.focus(); }));

  enable.addEventListener("change", () => updateRule(async () => {
    const saved = await browser.runtime.sendMessage({
      type: "setRuleEnabled", id: ownerId, ruleId: row.dataset.id, enabled: enable.checked,
    });
    enabled = saved.enabled;
    status.textContent = enabled ? "Rule enabled." : "Rule disabled.";
  }));

  edit.addEventListener("click", () => {
    setEditing(true);
    name.focus();
  });

  remove.addEventListener("click", () => updateRule(async () => {
    if (row.dataset.id) {
      await browser.runtime.sendMessage({ type: "removeRule", id: ownerId, ruleId: row.dataset.id });
    }
    row.remove();
    numberRules();
    await renderSites();
  }));

  editor.addEventListener("input", () => {
    ruleStatus.textContent = "Unsaved changes";
  });
  name.addEventListener("input", numberRules);
  type.addEventListener("change", updateRuleFields);
  operator.addEventListener("change", updateRuleFields);
  filterOperator.addEventListener("change", updateRuleFields);
  row.querySelector("[data-filter]").open = Boolean(rule.filterColumn);
  if (!rule.id) ruleStatus.textContent = "Unsaved rule";
  updateRuleFields();
  setEditing(!rule.id);
  ruleList.append(row);
  numberRules();
  return row;
}

function setWebsiteFormVisible(visible) {
  editorTitle.hidden = !visible;
  form.hidden = !visible;
  cancelWebsiteButton.hidden = picker.disabled || !visible;
  schedule.hidden = visible || !editingId;
  editWebsiteButton.disabled = visible || !editingId;
  rulePlaceholder.hidden = !visible || Boolean(editingId);
}

function fillWebsiteDetails(site) {
  nameInput.value = site ? websiteName(site) : "";
  urlInput.value = site?.url ?? "";
  const interval = site?.intervalSeconds ?? defaultIntervalSeconds;
  const minutes = Math.floor(interval / 60);
  const seconds = interval % 60;
  minutesInput.value = minutes;
  secondsInput.value = seconds;
  const duration = [minutes && `${minutes} min`, seconds && `${seconds} sec`].filter(Boolean).join(" ");
  schedule.textContent = site ? `${new URL(site.url).hostname} · Every ${duration}` : "";
  editorTitle.textContent = site ? "Website details" : "New website";
}

function setEditor(site) {
  editingId = site?.id;
  if (site) lastSelectedId = site.id;
  picker.value = editingId ?? "";
  deleteWebsiteButton.disabled = !site || deletingWebsite;
  fillWebsiteDetails(site);
  setWebsiteFormVisible(!site);
  rulePanel.hidden = !site;
  ruleTitle.textContent = site ? rulesHeading(site) : "";
  ruleList.replaceChildren();
  for (const rule of site?.rules ?? []) addRule(rule);
}

async function showResult(task) {
  status.textContent = "";
  try {
    status.textContent = await task();
  } catch (error) {
    status.textContent = error.message;
  }
}

function localTime(timestamp) {
  return new Date(timestamp).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "medium" });
}

function checkLabel(trigger) {
  if (trigger === "scheduled") return "Scheduled check";
  if (trigger === "test" || trigger === "manual") return "Manual check";
  return "Previous check";
}

function resultCard(entry) {
  const card = document.createElement("div");
  card.className = "result";
  const heading = document.createElement("h3");
  const times = document.createElement("p");
  const detail = document.createElement("p");
  heading.textContent = entry ? checkLabel(entry.trigger) : "Scheduled check";
  if (!entry) {
    times.textContent = "No scheduled result yet.";
  } else {
    if (entry.startedAt) {
      times.textContent = `Started ${localTime(entry.startedAt)}\nFinished ${localTime(entry.time)}`;
    } else {
      // Builds before 0.3.25 recorded only the completion time.
      times.textContent = `${entry.startedAt === null ? "No tab opened" : "Recorded"} · ${localTime(entry.time)}`;
    }
    detail.textContent = entry.result;
  }
  card.append(heading, times, detail);
  return card;
}

async function renderCheckResults() {
  const update = ++resultUpdate;
  const id = testPicker.value;
  if (checkResults.dataset.site !== id) {
    checkResults.dataset.site = id;
    checkResults.replaceChildren();
    checkStatus.textContent = nextCheck.textContent = lastInterruption.textContent = firefoxStart.textContent = "";
  }
  if (!id) {
    checkSiteButton.disabled = true;
    checkStatus.textContent = "Add a website to run a test.";
    return;
  }
  const url = testPicker.selectedOptions[0].dataset.url;
  const keys = ["result", "scheduled", "pending", "interrupted", "schedule"].map((type) => `${type}:${id}`);
  try {
    const [data, { checks, firefoxStartedAt }, alarm] = await Promise.all([
      browser.storage.local.get(keys),
      browser.storage.session.get({ checks: {}, firefoxStartedAt: null }),
      browser.alarms.get(`site:${id}`),
    ]);
    if (update !== resultUpdate) return;

    const record = (type) => {
      const entry = data[`${type}:${id}`];
      return entry?.url === url ? entry : null;
    };
    const current = checks[id]?.url === url ? checks[id] : record("pending");
    checkSiteButton.disabled = startingCheck || Boolean(current);
    if (current?.queued) checkStatus.textContent = `${checkLabel(current.trigger)} waiting for a check tab…`;
    else if (current) checkStatus.textContent = current.startedAt ?
      `${checkLabel(current.trigger)} in progress · Started ${localTime(current.startedAt)}` : "Check in progress…";
    else checkStatus.textContent = startingCheck ? "Starting check…" : "";

    const entries = [record("scheduled")];
    const manual = record("result");
    if (manual) entries.push(manual);
    entries.sort((a, b) => (b?.time ?? 0) - (a?.time ?? 0));
    checkResults.replaceChildren(...entries.map(resultCard));
    const due = alarm?.scheduledTime > Date.now() ? alarm.scheduledTime : data[`schedule:${id}`]?.dueAt;
    nextCheck.textContent = !alarm ? "No active timer" : due ?
      `Next scheduled check · ${localTime(due)} (estimated)` : "";
    const stopped = record("interrupted");
    lastInterruption.textContent = stopped ?
      `Last interruption · ${checkLabel(stopped.trigger)} started ${localTime(stopped.startedAt)}. No result was saved before the session ended.` : "";
    firefoxStart.textContent = firefoxStartedAt ? `Firefox started · ${localTime(firefoxStartedAt)}` : "";
  } catch (error) {
    if (update !== resultUpdate) return;
    checkSiteButton.disabled = startingCheck;
    checkStatus.textContent = error.message;
  }
}

async function renderSites() {
  const sites = await getSites();
  const testId = testPicker.value;
  picker.disabled = !sites.length;
  document.querySelector("#site-controls").hidden = !sites.length;
  document.querySelector("#welcome").hidden = Boolean(sites.length);
  document.querySelector("#testing").hidden = !sites.length;
  addWebsiteButton.hidden = !sites.length;
  const placeholder = new Option("New website", "");
  placeholder.disabled = true;
  picker.replaceChildren(placeholder);
  testPicker.replaceChildren();
  for (const [index, site] of sites.entries()) {
    const title = `Website ${index + 1} · ${websiteName(site)}`;
    picker.add(new Option(title, site.id));
    const testOption = new Option(title, site.id);
    testOption.dataset.url = site.url;
    testPicker.add(testOption);
  }
  picker.value = editingId ?? "";
  testPicker.disabled = !sites.length;
  testPicker.value = sites.find((site) => site.id === testId)?.id ?? sites[0]?.id ?? "";
  await renderCheckResults();
  return sites;
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (saveButton.disabled) return;
  saveButton.disabled = true;
  showResult(async () => {
    const minutes = minutesInput.value === "" ? 0 : minutesInput.valueAsNumber;
    const seconds = secondsInput.value === "" ? 0 : secondsInput.valueAsNumber;
    const interval = minutes * 60 + seconds;
    if (interval === 0) throw new Error("Enter a check interval of at least 1 second.");
    const site = parseSite(urlInput.value, interval, nameInput.value);
    const id = editingId;
    if (!(await browser.permissions.request(sitePermission(site.url)))) {
      throw new Error("Allow website access in Firefox to save this check.");
    }
    const saved = await browser.runtime.sendMessage({ type: "saveSite", id, ...site });
    await renderSites();
    if (editingId === id) {
      if (!id) setEditor(saved);
      else {
        fillWebsiteDetails(saved);
        ruleTitle.textContent = rulesHeading(saved);
      }
      setWebsiteFormVisible(false);
      picker.focus();
    }
    return "Website saved. Its timer is running.";
  }).finally(() => { saveButton.disabled = false; });
});

picker.addEventListener("change", () => {
  const id = picker.value;
  showResult(async () => {
    const sites = await getSites();
    if (picker.value === id) setEditor(sites.find((site) => site.id === id));
    return "";
  });
});
addWebsiteButton.addEventListener("click", () => {
  status.textContent = "";
  if (editingId || form.hidden) setEditor();
  setWebsiteFormVisible(true);
  nameInput.focus();
});
cancelWebsiteButton.addEventListener("click", () => showResult(async () => {
  const id = editingId;
  const sites = await getSites();
  if (editingId !== id) return "";
  const site = sites.find((item) => item.id === lastSelectedId);
  if (site && id === site.id) {
    fillWebsiteDetails(site);
    setWebsiteFormVisible(false);
  } else {
    setEditor(site ?? sites[0]);
  }
  picker.focus();
  return "";
}));
editWebsiteButton.addEventListener("click", () => {
  if (!editingId || picker.value !== editingId) return;
  status.textContent = "";
  setWebsiteFormVisible(true);
  nameInput.focus();
});
deleteWebsiteButton.addEventListener("click", () => {
  const id = editingId;
  if (!id || picker.value !== id || deletingWebsite) return;
  deletingWebsite = true;
  deleteWebsiteButton.disabled = true;
  showResult(async () => {
    await browser.runtime.sendMessage({ type: "removeSite", id });
    const sites = await renderSites();
    if (editingId === id) {
      setEditor(sites[0]);
      picker.focus();
    }
    return "Website deleted.";
  }).finally(() => {
    deletingWebsite = false;
    deleteWebsiteButton.disabled = !editingId;
  });
});
document.querySelector("#add-rule").addEventListener("click", () => addRule().querySelector("input").focus());

checkSiteButton.addEventListener("click", async () => {
  const id = testPicker.value;
  if (checkSiteButton.disabled || !id) return;
  startingCheck = true;
  checkSiteButton.disabled = true;
  checkStatus.textContent = "Starting check…";
  try {
    await browser.runtime.sendMessage({ type: "checkSite", id });
    startingCheck = false;
    await renderCheckResults();
  } catch (error) {
    startingCheck = false;
    await renderCheckResults();
    if (id === testPicker.value) checkStatus.textContent = error.message;
  }
});

testPicker.addEventListener("change", renderCheckResults);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) renderCheckResults();
});
browser.storage.onChanged.addListener((changes, area) => {
  if ((area === "session" && (changes.checks || changes.firefoxStartedAt)) ||
      (area === "local" && Object.keys(changes).some((key) => key.endsWith(`:${testPicker.value}`) && !key.startsWith("rule-state:")))) {
    renderCheckResults();
  }
});

showResult(async () => {
  await browser.runtime.sendMessage({ type: "refreshSchedules" });
  const sites = await renderSites();
  setEditor(sites[0]);
  return "";
});
