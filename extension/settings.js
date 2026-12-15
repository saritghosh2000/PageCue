"use strict";

const defaultIntervalSeconds = 300;
const maximumInterval = Math.floor(2_147_483_647 / 1000);

async function getSites() {
  const { sites } = await browser.storage.local.get({ sites: [] });
  // Older versions could save the sample alongside a user's own websites.
  return sites.filter((site) => !(site.id === "google" && site.url === "https://www.google.com/" &&
    site.intervalSeconds === 300 && !site.name && !site.rules?.length));
}

function websiteName(site) {
  return site.name || new URL(site.url).hostname;
}

function parseSite(rawUrl, intervalSeconds, name = "") {
  const url = new URL(rawUrl);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("Enter an HTTP or HTTPS URL without login credentials.");
  }
  if (!Number.isInteger(intervalSeconds) || intervalSeconds < 1 || intervalSeconds > maximumInterval) {
    throw new Error(`Enter a whole number of seconds from 1 to ${maximumInterval}.`);
  }
  return { url: url.href, intervalSeconds, name: name.trim() || url.hostname };
}

function sitePermission(url) {
  const { protocol, hostname } = new URL(url);
  return { origins: [`${protocol}//${hostname}/*`] };
}

function ruleOperators(type) {
  return type === "text" ? ["contains", "notContains", "disappears"] :
    ["contains", "equals", "notEquals", "notContains", "changes"];
}

function parseRules(input = [], existing = []) {
  const used = new Set();
  return input.map((rule) => {
    const { type, operator } = rule;
    if (!["text", "field", "column"].includes(type) || !ruleOperators(type).includes(operator)) {
      throw new Error("Choose a target and condition for each rule.");
    }
    const scope = rule.scope.trim();
    const field = type === "text" ? "" : rule.field.trim();
    const expected = operator === "changes" ? "" : rule.expected.trim();
    const filterColumn = type === "column" ? rule.filterColumn.trim() : "";
    const filterValue = filterColumn ? rule.filterValue.trim() : "";
    const filterOperator = filterColumn && rule.filterOperator === "notEquals" ? "notEquals" : "equals";
    if ((type !== "text" && !field) || (operator !== "changes" && !expected)) {
      throw new Error("Enter the field or column name and any required comparison text.");
    }
    if ((filterColumn && !filterValue) || (type === "column" && rule.filterValue.trim() && !filterColumn)) {
      throw new Error("Enter both the row filter column and its comparison text.");
    }

    const signature = JSON.stringify([type, scope, field, operator, expected, filterColumn, filterOperator, filterValue]);
    const previous = existing.find((item) => item.id === rule.id);
    const id = previous && previous.signature === signature && !used.has(previous.id) ? previous.id : crypto.randomUUID();
    used.add(id);
    return {
      id, signature, type, scope, field, operator, expected, filterColumn, filterOperator, filterValue,
      enabled: previous?.enabled !== false,
      name: rule.name.trim() || field || "Page text",
    };
  });
}
