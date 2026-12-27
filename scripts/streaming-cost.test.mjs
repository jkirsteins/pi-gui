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

export function readCost(markdown) {
  const phone = section(markdown, "Phone");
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
  for (const label of ["Patch build (ms)", "Patch apply (ms)", "Patch bytes", "Record bytes"]) {
    const values = cells(desktop, label);
    if (values.length !== 1) throw new Error(`The row "${label}" needs one Value.`);
    rows[label] = values[0];
  }
  const date = markdown.match(/^Measured on (\d{4}-\d{2}-\d{2})\b/m)?.[1];
  if (!date) throw new Error('A line starting "Measured on" with a date YYYY-MM-DD is missing.');
  return { rows, date };
}

const real = fs.readFileSync(doc, "utf8");

test("the document records the numbers", () => {
  assert.match(readCost(real).date, /^\d{4}-\d{2}-\d{2}$/);
});

test("a missing section, row, number or date throws", () => {
  assert.throws(() => readCost("# Streaming cost\n"), /Phone/);
  assert.throws(() => readCost(real.replace(/^\| Swift decode.*\n/m, "")), /Swift decode/);
  assert.throws(() => readCost(real.replace(/^\| Patch bytes.*\n/m, "")), /Patch bytes/);
  assert.throws(() => readCost(real.replace(/^## Desktop/m, "## Other")), /Desktop/);
  assert.throws(() => readCost(real.replace("26369", "n/a")), /non-negative/);
  assert.throws(() => readCost(real.replace("2026-12-27", "soon")), /Measured on/);
});

test("an after number that is not smaller throws", () => {
  assert.throws(
    () => readCost(real.replace(/(Renders reaching the shell\s*\|\s*400\s*\|\s*)200/, "$1400")),
    /smaller/,
  );
  assert.throws(
    () => readCost(real.replace(/(View bytes\s*\|\s*26369\s*\|\s*)17488/, "$126369")),
    /smaller/,
  );
});
