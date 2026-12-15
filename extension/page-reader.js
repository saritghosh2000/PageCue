"use strict";

// This function runs inside the tab. Keep it independent of background-page variables.
async function readPage(expectedUrl, rules) {
  if (location.href !== expectedUrl) return {};
  const status = performance.getEntriesByType("navigation")[0]?.responseStatus;
  if (!rules.length || !((status >= 200 && status < 300) || status === 304)) return { status };

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const limit = new Error("Scan limit reached");
  const started = performance.now();
  let sliceStart, steps, textBudget, readingBudget, rowCount, textCache, normalizedScopes;

  // Keep work bounded even on deeply nested pages or repeated accessible labels.
  function checkpoint() {
    if (++steps > 100000) throw limit;
    if (steps % 64) return false;
    const now = performance.now();
    if (now - started > 12000) throw limit;
    return now - sliceStart >= 10;
  }

  async function pause() {
    if (globalThis.scheduler?.yield) await scheduler.yield();
    else await wait(0);
    sliceStart = performance.now();
    if (location.href !== expectedUrl || sliceStart - started > 12000) throw limit;
  }

  function charge(value) {
    textBudget -= value.length;
    if (textBudget < 0) throw limit;
    return value;
  }

  function reading(value) {
    readingBudget -= value.length;
    if (readingBudget < 0 || value.length > 4096) throw limit;
    return value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "");
  }

  const normalize = (text) => charge(text).trim().replace(/\s+/g, " ").toLowerCase();
  const clean = (text) => text.trim().replace(/\s+/g, " ");
  const visible = (element) => Boolean(element?.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
  function text(element) {
    if (!element) return "";
    if (!textCache.has(element)) {
      textCache.set(element, visible(element) ? clean(charge(element.innerText ?? "")) : "");
    }
    return textCache.get(element);
  }
  const equal = (value, label) => normalize(value) === normalize(label);
  const matches = (value, operator, wanted) => {
    const actual = normalize(value);
    const expected = normalize(wanted);
    if (operator === "equals") return actual === expected;
    if (operator === "notEquals") return actual !== expected;
    if (operator === "notContains") return !actual.includes(expected);
    return actual.includes(expected);
  };

  function fieldValue(element) {
    if (!visible(element) || element.matches('input[type="password"], input[type="file"]')) return "";
    if (element.matches("select")) return clean(charge(element.selectedOptions[0]?.textContent ?? ""));
    if (element.matches('input[type="checkbox"], input[type="radio"]')) return element.checked ? "checked" : "unchecked";
    if (element.matches("input, textarea")) return clean(charge(element.value));
    return text(element);
  }

  async function labeledField(scope, field) {
    const values = new Set();
    for (const label of scope.querySelectorAll("label, dt, th[scope=row], [role=rowheader]")) {
      if (checkpoint()) await pause();
      if (!visible(label)) continue;
      const caption = label.control && label.contains(label.control) ? [...label.childNodes]
        .filter((node) => !node.contains(label.control))
        .map((node) => node.nodeType === Node.TEXT_NODE ? node.textContent : text(node)).join(" ") : text(label);
      if (!equal(caption, field)) continue;
      const value = fieldValue(label.control ?? label.nextElementSibling);
      if (value) values.add(value);
    }
    for (const element of scope.querySelectorAll("[aria-label], [aria-labelledby]")) {
      if (checkpoint()) await pause();
      const ids = element.getAttribute("aria-labelledby");
      if (ids && ids.length > 4096) throw limit;
      const label = ids ? ids.split(/\s+/).map((id) => charge(document.getElementById(id)?.textContent ?? "")).join(" ") :
        charge(element.getAttribute("aria-label") ?? "");
      if (!equal(label ?? "", field)) continue;
      const value = fieldValue(element);
      if (value) values.add(value);
    }
    if (values.size) return [...values];

    for (const label of scope.querySelectorAll("span, strong, b, p, div, td, h1, h2, h3, h4, h5, h6")) {
      if (checkpoint()) await pause();
      if (label.children.length) continue;
      const content = text(label);
      const colon = content.indexOf(":");
      const name = colon === -1 ? content : content.slice(0, colon);
      if (!equal(name, field)) continue;
      const inlineValue = colon === -1 ? "" : clean(content.slice(colon + 1));
      const value = inlineValue || fieldValue(label.nextElementSibling);
      if (value) values.add(value);
    }
    return [...values];
  }

  async function columnValues(scope, rule) {
    const selector = 'table, [role="table"], [role="grid"]';
    const values = [];
    const readings = [];
    let tableNumber = 0;
    let found = false;
    const tables = scope.matches(selector) ? [scope, ...scope.querySelectorAll(selector)] : scope.querySelectorAll(selector);
    for (const table of tables) {
      if (checkpoint()) await pause();
      if (!visible(table)) continue;
      const rows = [];
      for (const row of table.querySelectorAll('tr, [role="row"]')) {
        if (checkpoint()) await pause();
        if (row.closest(selector) === table && visible(row)) rows.push(row);
      }
      const cells = (row) => [...row.children].filter((cell) => cell.matches('th, td, [role="columnheader"], [role="cell"], [role="gridcell"], [role="rowheader"]'));
      const hasSpan = (cell) => (cell.colSpan ?? 1) !== 1 || (cell.rowSpan ?? 1) !== 1 ||
        Number(cell.getAttribute("aria-colspan") ?? 1) !== 1 || Number(cell.getAttribute("aria-rowspan") ?? 1) !== 1;
      let headerIndex = -1;
      for (const [index, row] of rows.entries()) {
        if (checkpoint()) await pause();
        if (cells(row).some((cell) => cell.matches('th:not([scope="row"]), [role="columnheader"]') && equal(text(cell), rule.field))) {
          headerIndex = index;
          break;
        }
      }
      if (headerIndex === -1) continue;
      if (table.closest('[aria-busy="true"]') || table.querySelector('tbody[aria-busy="true"]')) {
        return { found: false, values: [] };
      }
      const headers = cells(rows[headerIndex]);
      if (headers.some(hasSpan)) continue;
      const column = headers.findIndex((cell) => equal(text(cell), rule.field));
      const filter = rule.filterColumn ? headers.findIndex((cell) => equal(text(cell), rule.filterColumn)) : -1;
      if (rule.filterColumn && filter === -1) continue;
      found = true;
      tableNumber += 1;
      for (const [index, row] of rows.slice(headerIndex + 1).entries()) {
        if (checkpoint()) await pause();
        const entries = cells(row);
        if (entries.length !== headers.length || entries.some(hasSpan)) continue;
        if (filter !== -1) {
          const value = text(entries[filter]);
          if (!value || !matches(value, rule.filterOperator, rule.filterValue)) continue;
        }
        const value = text(entries[column]);
        if (value) values.push(value);
        if (rule.operator === "changes") {
          const otherCells = entries.filter((_, index) => index !== column);
          const header = otherCells.find((cell) => cell.matches('th[scope="row"], [role="rowheader"]'));
          const label = text(header) || text(otherCells.find((cell) => text(cell) && !/^\d+$/.test(text(cell))));
          if (++rowCount > 3000) throw limit;
          readings.push({ value: reading(value), label: reading(label), table: tableNumber, row: index + 1 });
        }
      }
    }
    return { found, values, readings };
  }

  async function evaluate(rule) {
    let scope = document.body;
    if (rule.scope) {
      const headings = [];
      for (const heading of document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"], legend')) {
        if (checkpoint()) await pause();
        if (equal(text(heading), rule.scope)) headings.push(heading);
        if (headings.length > 1) break;
      }
      if (headings.length === 0) return { state: "missing", reason: "section heading not found" };
      if (headings.length > 1) return { state: "missing", reason: "multiple section headings match" };
      scope = headings[0].closest('section, article, fieldset, [role="region"]') ?? headings[0].parentElement;
    }
    if (!scope) return { state: "missing", reason: "page content unavailable" };
    if (scope.closest('[aria-busy="true"]')) return { state: "missing", reason: "section is still loading" };
    if (rule.type === "text") {
      if (!normalizedScopes.has(scope)) normalizedScopes.set(scope, normalize(text(scope)));
      const body = normalizedScopes.get(scope);
      if (!body) {
        return { state: "missing", reason: rule.scope ? "no readable text in the section" : "no readable text on the page" };
      }
      const present = body.includes(normalize(rule.expected));
      if (rule.operator === "disappears") return { state: present ? "present" : "absent" };
      const matched = rule.operator === "notContains" ? !present : present;
      return { state: matched ? "match" : "miss" };
    }
    const target = rule.type === "field" ? { found: true, values: await labeledField(scope, rule.field) } : await columnValues(scope, rule);
    const { found, values } = target;
    if (!found || (rule.type === "field" && values.length !== 1)) return { state: "missing" };
    if (rule.operator === "changes") {
      return { state: "observed", readings: target.readings ?? [{ value: reading(values[0]) }] };
    }
    return { state: values.some((value) => matches(value, rule.operator, rule.expected)) ? "match" : "miss" };
  }

  async function scan() {
    sliceStart = performance.now();
    steps = rowCount = 0;
    textBudget = 4000000;
    readingBudget = 100000;
    textCache = new WeakMap();
    normalizedScopes = new WeakMap();
    // Check size before requesting rendered text or materializing selector results.
    const walker = document.createTreeWalker(document, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let remaining = 2000000;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (checkpoint()) await pause();
      if (steps > 40000) throw limit;
      if (node.nodeType === Node.TEXT_NODE) remaining -= node.length;
      if (remaining < 0) throw limit;
    }
    const results = [];
    for (const rule of rules) {
      if (checkpoint()) await pause();
      results.push(await evaluate(rule));
    }
    return results;
  }

  async function signingIn() {
    for (const input of document.querySelectorAll('input[type="password"]')) {
      if (checkpoint()) await pause();
      if (visible(input)) return true;
    }
    return false;
  }
  const busy = () => document.querySelector('html[aria-busy="true"], body[aria-busy="true"], main[aria-busy="true"], [role="main"][aria-busy="true"]');
  const incomplete = ({ state, readings }) => state === "missing" || state === "miss" ||
    state === "absent" || readings?.length === 0;
  // Confirm simple positive matches early. Allow extra time for late rows,
  // missing targets and absence checks without repeatedly reading the DOM.
  const negative = rules.some(({ operator }) => operator === "notContains" || operator === "notEquals");
  const samples = negative ? [4500, 7000] :
    rules.some(({ operator }) => operator === "changes") ? [900, 4500, 7000] : [900, 1800, 4500, 7000];
  let previous;
  try {
    for (const time of samples) {
      if (time === 1800 && (!previous || previous.some(incomplete))) continue;
      await wait(Math.max(0, time - (performance.now() - started)));
      if (location.href !== expectedUrl) return {};
      steps = 0;
      sliceStart = performance.now();
      if (await signingIn()) return { status, signIn: true };
      if (busy()) {
        previous = undefined;
        continue;
      }
      const evaluations = await scan();
      if (await signingIn()) return { status, signIn: true };
      if (location.href !== expectedUrl) return {};
      if (performance.now() - started > 12000) throw limit;
      if (busy()) {
        previous = undefined;
        continue;
      }
      if (time === 7000) return { status, evaluations };
      if (previous && !evaluations.some(incomplete) &&
          JSON.stringify(previous) === JSON.stringify(evaluations)) return { status, evaluations };
      previous = evaluations;
    }
    return { status, problem: "Page is still loading. The previous reading was kept" };
  } catch (error) {
    if (error !== limit) throw error;
    return { status, problem: "Page exceeded the scan limit. The previous reading was kept" };
  }
}
