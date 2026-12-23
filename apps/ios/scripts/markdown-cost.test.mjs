import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const readme = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "README.md");

function row(section, label, unit) {
  const match = section.match(
    new RegExp(`^\\|\\s*${label}\\s*\\|\\s*([0-9]+(?:\\.[0-9]+)?)\\s*${unit}\\s*\\|\\s*$`, "m"),
  );
  if (!match) throw new Error(`The row "${label}" with a number in ${unit} is missing.`);
  const value = Number(match[1]);
  if (!(value > 0)) throw new Error(`The row "${label}" must hold a positive number.`);
  return value;
}

export function readCost(markdown) {
  const start = markdown.search(/^## Markdown cost\s*$/m);
  if (start < 0) throw new Error('The section "## Markdown cost" is missing.');
  const rest = markdown.slice(start + 1);
  const next = rest.search(/^## /m);
  const section = next < 0 ? rest : rest.slice(0, next);
  const before = row(section, "Stripped iOS core before", "MB");
  const after = row(section, "Stripped iOS core after", "MB");
  const added = row(section, "Added", "MB");
  const renderMs = row(section, "First render, 480-line TypeScript block", "ms");
  const date = section.match(/^Measured on (\d{4}-\d{2}-\d{2})\b/m)?.[1];
  if (!date) throw new Error('A line starting "Measured on" with a date YYYY-MM-DD is missing.');
  if (Math.abs(added - (after - before)) > 0.01) {
    throw new Error(
      `Added (${added}) must equal after - before (${after - before}) within 0.01 MB.`,
    );
  }
  return { before, after, added, renderMs, date };
}

const fixture = `# App

## Markdown cost

| Measure | Value |
| --- | --- |
| Stripped iOS core before | 1.20 MB |
| Stripped iOS core after | 2.80 MB |
| Added | 1.60 MB |
| First render, 480-line TypeScript block | 63 ms |

Measured on 2026-12-16, a Mac.

## Next
`;

test("the README records the size and time numbers", () => {
  const cost = readCost(fs.readFileSync(readme, "utf8"));
  assert.ok(cost.before > 0 && cost.after > 0 && cost.added > 0 && cost.renderMs > 0);
  assert.ok(Math.abs(cost.added - (cost.after - cost.before)) <= 0.01);
  assert.match(cost.date, /^\d{4}-\d{2}-\d{2}$/);
});

test("a complete section passes", () => {
  assert.deepEqual(readCost(fixture), {
    before: 1.2,
    after: 2.8,
    added: 1.6,
    renderMs: 63,
    date: "2026-12-16",
  });
});

test("a missing section, row, number or date throws", () => {
  assert.throws(() => readCost("# App\n"), /section/);
  assert.throws(() => readCost(fixture.replace(/^\| Added.*\n/m, "")), /Added/);
  assert.throws(() => readCost(fixture.replace(/^\| First render.*\n/m, "")), /First render/);
  assert.throws(() => readCost(fixture.replace("1.20 MB", "n/a MB")), /before/);
  assert.throws(() => readCost(fixture.replace("63 ms", "0 ms")), /positive/);
  assert.throws(() => readCost(fixture.replace("1.60 MB", "1.00 MB")), /Added/);
  assert.throws(() => readCost(fixture.replace("2026-12-16", "soon")), /Measured on/);
});
