"use strict";

function normalizedValue(value) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function observedValues(readings) {
  return readings.map(({ value }) => normalizedValue(value)).filter(Boolean).sort();
}

async function valueFingerprint(values) {
  const bytes = new TextEncoder().encode(JSON.stringify(values));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function rowsByLabel(readings) {
  const counts = new Map();
  const rows = new Map();
  for (const reading of readings) {
    const label = normalizedValue(reading.label);
    const group = JSON.stringify([reading.table, label, label ? null : reading.row]);
    const occurrence = (counts.get(group) ?? 0) + 1;
    counts.set(group, occurrence);
    rows.set(JSON.stringify([group, occurrence]), reading);
  }
  return rows;
}

function firstColumnDifference(before, after) {
  const previousRows = rowsByLabel(before);
  const currentRows = rowsByLabel(after);
  for (const [key, current] of currentRows) {
    const previous = previousRows.get(key);
    if (previous && normalizedValue(previous.value) !== normalizedValue(current.value)) return { previous, current };
  }
  for (const [key, current] of currentRows) {
    if (current.value && !previousRows.has(key)) return { current };
  }
  for (const [key, previous] of previousRows) {
    if (previous.value && !currentRows.has(key)) return { previous };
  }
}

function describeChange(rule, before, after) {
  if (rule.type === "field") return `${before[0].value} → ${after[0].value}`;
  const { previous, current } = firstColumnDifference(before, after) ?? {};
  const row = current ?? previous;
  if (!row) return "";
  const label = row.label || (row.table > 1 ? `Table ${row.table}, row ${row.row}` : `Row ${row.row}`);
  const oldValue = previous ? previous.value || "blank" : "row absent";
  const newValue = current ? current.value || "blank" : "row absent";
  return `${label} — ${oldValue} → ${newValue}`;
}

function describeMatch(rule) {
  const { name, type, operator, expected, field } = rule;
  const isText = type === "text";
  const defaultName = isText ? "Page text" : field;
  const showName = name && name !== defaultName && normalizedValue(name) !== normalizedValue(expected);
  const prefix = showName ? `${name} — ` : "";
  if (isText) {
    const result = { contains: "found", notContains: "not found", disappears: "disappeared" };
    return `${prefix}“${expected}” ${result[operator]}`;
  }
  const subject = type === "column" ? `A cell in “${field}”` : field;
  const verb = { contains: "contains", notContains: "does not contain", equals: "is", notEquals: "is not" };
  return `${prefix}${subject} ${verb[operator]} “${expected}”`;
}

async function applyRuleResults(rules, evaluations, previous, notifyExistingMatches = false) {
  const states = {};
  const alerts = [];
  const summaries = [];
  for (const [index, rule] of rules.entries()) {
    const before = previous[rule.id];
    const evaluation = evaluations[index];
    let after = before;
    let summary = evaluation?.reason ?? "target unavailable";
    if (evaluation?.state === "observed") {
      after = evaluation.readings;
      const values = observedValues(after);
      const alreadyRead = Array.isArray(before);
      const changed = alreadyRead ? JSON.stringify(observedValues(before)) !== JSON.stringify(values) :
        typeof before === "string" && before !== await valueFingerprint(values);
      summary = before === undefined ? "baseline saved" : "unchanged";
      if (changed) {
        const detail = alreadyRead ? describeChange(rule, before, after) : "previous values unavailable from older baseline";
        summary = detail ? `changed (${detail})` : "changed";
        alerts.push({ id: rule.id, message: `${rule.name} ${summary}` });
      }
    } else if (evaluation?.state === "present") {
      after = "present";
      summary = "text seen";
    } else if (evaluation?.state === "absent") {
      if (before === "present" || before === "absent-after-seen") {
        if (before === "present") alerts.push({ id: rule.id, message: describeMatch(rule) });
        after = "absent-after-seen";
        summary = "text absent";
      } else {
        after = undefined;
        summary = "waiting to see the text for the first time";
      }
    } else if (evaluation?.state === "match" || evaluation?.state === "miss") {
      after = evaluation.state === "match";
      if (after && (before !== true || notifyExistingMatches)) {
        alerts.push({ id: rule.id, message: describeMatch(rule) });
      }
      summary = after ? "matched" : "no match";
    }
    if (after !== undefined) states[rule.id] = after;
    summaries.push(`${rule.name} — ${summary}`);
  }
  return { states, alerts, summaries };
}
