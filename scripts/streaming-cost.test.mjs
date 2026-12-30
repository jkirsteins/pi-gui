import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const doc = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "docs",
  "streaming-cost.md",
);

function section(markdown, name) {
  const start = markdown.search(new RegExp(`^## ${name}\\s*$`, "m"));
  if (start < 0) throw new Error(`The section "## ${name}" is missing.`);
  const rest = markdown.slice(start + 1);
  const next = rest.search(/^## /m);
  return next < 0 ? rest : rest.slice(0, next);
}

function cells(text, label) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const line = text.match(new RegExp(`^\\|\\s*${escaped}\\s*\\|(.*)\\|\\s*$`, "m"));
  if (!line) throw new Error(`The row "${label}" is missing.`);
  return line[1].split("|").map((cell) => {
    const value = cell.trim();
    if (!/^[0-9]+(\.[0-9]+)?$/.test(value))
      throw new Error(`The row "${label}" needs a non-negative number, not "${value}".`);
    return Number(value);
  });
}

function header(text) {
  const line = text
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.startsWith("|"));
  if (!line || !line.endsWith("|")) return [];
  return line
    .split("|")
    .slice(1, -1)
    .map((cell) => cell.trim());
}

export function readCost(markdown) {
  const phone = section(markdown, "Phone");
  if (header(phone).join("|") !== "Measure|Before|After")
    throw new Error('The Phone table header must be "Measure | Before | After".');
  const rows = {};
  for (const label of [
    "View bytes",
    "Core view build (ms)",
    "Swift decode (ms)",
    "Renders reaching the shell",
  ]) {
    const [before, after, ...extra] = cells(phone, label);
    if (after === undefined || extra.length)
      throw new Error(`The row "${label}" needs Before and After.`);
    rows[label] = { before, after };
  }
  for (const label of ["View bytes", "Renders reaching the shell"]) {
    if (!(rows[label].after < rows[label].before))
      throw new Error(`"${label}" must be smaller after than before.`);
  }
  const desktop = section(markdown, "Desktop");
  if (header(desktop).join("|") !== "Measure|Value")
    throw new Error('The Desktop table header must be "Measure | Value".');
  for (const label of ["Patch build (ms)", "Patch apply (ms)", "Patch bytes", "Record bytes"]) {
    const values = cells(desktop, label);
    if (values.length !== 1) throw new Error(`The row "${label}" needs one Value.`);
    rows[label] = values[0];
  }
  const method = section(markdown, "Method");
  if (!/^Before:.*\b[0-9a-f]{7,40}\b/m.test(method) || !/^After:/m.test(method))
    throw new Error(
      'The Method section needs a "Before:" line with a commit id and an "After:" line.',
    );
  const date = markdown.match(/^Measured on (\d{4}-\d{2}-\d{2})\b/m)?.[1];
  if (!date) throw new Error('A line starting "Measured on" with a date YYYY-MM-DD is missing.');
  return { rows, date };
}

export function setRow(markdown, label, values) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^\\|\\s*${escaped}\\s*\\|.*$`, "m");
  if (!pattern.test(markdown)) throw new Error(`No row "${label}" to set.`);
  return markdown.replace(pattern, () => `| ${label} | ${values.join(" | ")} |`);
}

const real = fs.readFileSync(doc, "utf8");

function mutated(text) {
  assert.notEqual(text, real);
  return text;
}

test("the document records the numbers", () => {
  assert.match(readCost(real).date, /^\d{4}-\d{2}-\d{2}$/);
});

test("valid number updates keep the document valid", () => {
  let text = setRow(real, "View bytes", ["99999", "1"]);
  text = setRow(text, "Swift decode (ms)", ["9", "8"]);
  assert.doesNotThrow(() => readCost(text));
});

test("a missing section, row or date throws", () => {
  assert.throws(() => readCost("# Streaming cost\n"), /Phone/);
  assert.throws(() => readCost(mutated(real.replace(/^\| Swift decode.*\n/m, ""))), /Swift decode/);
  assert.throws(() => readCost(mutated(real.replace(/^\| Patch bytes.*\n/m, ""))), /Patch bytes/);
  assert.throws(() => readCost(mutated(real.replace(/^## Desktop/m, "## Other"))), /Desktop/);
  assert.throws(
    () => readCost(mutated(real.replace(/^Measured on \d{4}-\d{2}-\d{2}/m, "Measured on soon"))),
    /Measured on/,
  );
});

test("a wrong number throws", () => {
  assert.throws(() => readCost(setRow(real, "View bytes", ["n/a", "1"])), /non-negative/);
  assert.throws(() => readCost(setRow(real, "View bytes", ["5", "5"])), /smaller/);
  assert.throws(() => readCost(setRow(real, "Renders reaching the shell", ["3", "4"])), /smaller/);
});

test("a swapped header throws", () => {
  const swapped = real.replace(
    /^\|\s*Measure\s*\|\s*Before\s*\|\s*After\s*\|\s*$/m,
    "| Measure | After | Before |",
  );
  assert.throws(() => readCost(mutated(swapped)), /header/);
});

test("a Method section without a commit id throws", () => {
  assert.throws(() => readCost(mutated(real.replace(/^Before:.*$/m, "Before: later"))), /Method/);
});

test("a header with an extra cell or no closing pipe throws", () => {
  const noPipe = real.replace(
    /^\|\s*Measure\s*\|\s*Value\s*\|\s*$/m,
    "| Measure | Value | Unexpected",
  );
  assert.notEqual(noPipe, real);
  assert.throws(() => readCost(noPipe), /header/);
  const extra = real.replace(
    /^\|\s*Measure\s*\|\s*Before\s*\|\s*After\s*\|\s*$/m,
    "| Measure | Before | After | Extra |",
  );
  assert.notEqual(extra, real);
  assert.throws(() => readCost(extra), /header/);
});
