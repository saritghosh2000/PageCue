"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const hour = 3600000;
const site = { id: "shop", url: "https://example.org/", intervalSeconds: 14400 };
const extension = join(__dirname, "..", "extension");
const manifest = JSON.parse(readFileSync(join(extension, "manifest.json"), "utf8"));

function storage(values = {}) {
  return {
    async get(keys) {
      if (typeof keys === "string") keys = [keys];
      const result = Array.isArray(keys) ? {} : { ...keys };
      for (const key of Array.isArray(keys) ? keys : Object.keys(keys)) {
        if (Object.hasOwn(values, key)) result[key] = structuredClone(values[key]);
      }
      return result;
    },
    async set(items) { Object.assign(values, structuredClone(items)); },
    async remove(keys) { for (const key of [keys].flat()) delete values[key]; },
  };
}

// Only local storage survives a simulated browser restart.
function fixture(sites = [site]) {
  const local = { sites };
  const alarms = new Map();
  const event = () => ({ addListener(listener) { this.fire = listener; } });
  const sender = { id: manifest.browser_specific_settings.gecko.id, url: "moz-extension://test/options.html" };
  let now = Date.UTC(2026, 0, 1);
  let browser;
  let tabId = 0;
  return {
    local,
    advance(ms) { now += ms; },
    now: () => now,
    next: () => alarms.get("site:shop").scheduledTime,
    async restart() {
      alarms.clear();
      browser = {
        storage: { local: storage(local), session: storage() },
        runtime: {
          id: sender.id, getURL: path => "moz-extension://test/" + path,
          onInstalled: event(), onStartup: event(), onMessage: event(),
        },
        alarms: {
          onAlarm: event(),
          get: async name => alarms.get(name),
          create: async (name, options) => alarms.set(name, { ...options, scheduledTime: options.when }),
          clear: async name => alarms.delete(name),
        },
        permissions: { contains: async () => true },
        tabs: { onRemoved: event(), create: async () => ({ id: ++tabId }), remove: async () => {} },
        browserAction: { onClicked: event() },
        webNavigation: { onCompleted: event(), onErrorOccurred: event() },
        scripting: { executeScript: async () => [{ result: { status: 200 } }] },
      };
      const context = vm.createContext({ browser, console, URL, Date: { now: () => now } });
      for (const file of manifest.background.scripts) {
        vm.runInContext(readFileSync(join(extension, file), "utf8"), context, { filename: file });
      }
      await browser.runtime.onStartup.fire();
    },
    async fireScheduled() {
      const alarm = alarms.get("site:shop");
      assert.equal(alarm.periodInMinutes, 240);
      assert.equal(alarm.scheduledTime, now);
      alarm.scheduledTime += alarm.periodInMinutes * 60000;
      await browser.alarms.onAlarm.fire({ name: "site:shop" });
    },
    finish: () => browser.webNavigation.onCompleted.fire({ frameId: 0, tabId, url: site.url }),
    fail: () => browser.webNavigation.onErrorOccurred.fire({ frameId: 0, tabId, error: "offline" }),
    message: type => browser.runtime.onMessage.fire({ type, id: site.id }, sender),
  };
}

test("a restart keeps the remaining three hours and schedules one overdue check", async () => {
  const f = fixture();
  await f.restart();
  const due = f.now() + 4 * hour;
  f.advance(hour);
  await f.restart();
  assert.equal(f.next(), due);
  f.advance(16 * hour);
  await f.restart();
  assert.equal(f.next(), f.now() + 1000);
  f.advance(1000);
  await f.fireScheduled();
  await f.finish();
  await f.restart();
  assert.equal(f.next(), f.now() + 4 * hour);
});

test("a manual failure keeps the scheduled result and the other site's activity intact", async () => {
  const f = fixture([site, { ...site, id: "library", url: "https://example.com/" }]);
  await f.restart();
  f.advance(4 * hour);
  const start = f.now();
  await f.fireScheduled();
  f.advance(7500);
  await f.finish();
  const saved = f.local["scheduled:shop"];
  assert.equal(saved.startedAt, start);
  assert.equal(saved.time, start + 7500);
  assert.match(saved.result, /Page loaded/);
  await f.message("checkSite");
  await f.fail();
  assert.equal(f.local["result:shop"].result, "Page failed to load");
  assert.equal(f.local["scheduled:shop"], saved);
  assert.equal(f.local["result:library"], undefined);
  assert.equal(f.local["scheduled:library"], undefined);
  assert.equal(f.next(), start + 4 * hour);
});

test("a lost session records an interruption and deletion removes saved activity", async () => {
  const f = fixture();
  await f.restart();
  f.advance(4 * hour);
  await f.fireScheduled();
  const start = f.now();
  f.advance(3000);
  await f.restart();
  assert.equal(f.local["interrupted:shop"].startedAt, start);
  assert.equal(f.local["interrupted:shop"].trigger, "scheduled");
  assert.equal(f.local["pending:shop"], null);
  assert.equal(f.local["scheduled:shop"], undefined);
  await f.message("removeSite");
  assert.equal(Object.keys(f.local).some(key => key.endsWith(":shop")), false);
});
