import { expect, test } from "@playwright/test";
import { textChangeRows } from "../../src/features/extensions/text-change";

const steps = (twice: number[]) =>
  Array.from(
    { length: 30 },
    (_, i) => `Run step ${i + 1} ${twice.includes(i + 1) ? "twice." : "once."}`,
  );

test("a long text folds unchanged rows and changes a code block and a table as whole rows", () => {
  const before = [
    ...steps([]),
    "```sh",
    "pnpm test",
    "```",
    "| Step | Time |",
    "| --- | --- |",
    "| build | 2 min |",
  ].join("\n");
  const after = [
    ...steps([15, 23]),
    "```sh",
    "pnpm test:unit",
    "```",
    "| Step | Time |",
    "| --- | --- |",
    "| build | 3 min |",
  ].join("\n");
  const rows = textChangeRows(before, after);
  const text = (row: (typeof rows)[number]): string =>
    "text" in row
      ? row.text
      : "block" in row
        ? row.block
        : row.parts.map((part) => part.atoms.map((atom) => atom.text).join(" ")).join(" ");
  expect(rows.map((row) => [row.kind, text(row)])).toEqual([
    ["folded", "11 unchanged lines"],
    ["same", "Run step 12 once."],
    ["same", "Run step 13 once."],
    ["same", "Run step 14 once."],
    ["changed", "Run step 15 once. twice."],
    ["same", "Run step 16 once."],
    ["same", "Run step 17 once."],
    ["same", "Run step 18 once."],
    ["folded", "1 unchanged line"],
    ["same", "Run step 20 once."],
    ["same", "Run step 21 once."],
    ["same", "Run step 22 once."],
    ["changed", "Run step 23 once. twice."],
    ["same", "Run step 24 once."],
    ["same", "Run step 25 once."],
    ["same", "Run step 26 once."],
    ["folded", "1 unchanged line"],
    ["same", "Run step 28 once."],
    ["same", "Run step 29 once."],
    ["same", "Run step 30 once."],
    ["removed", "```sh\npnpm test\n```"],
    ["removed", "| Step | Time |\n| --- | --- |\n| build | 2 min |"],
    ["added", "```sh\npnpm test:unit\n```"],
    ["added", "| Step | Time |\n| --- | --- |\n| build | 3 min |"],
  ]);
  const changed = rows[4]!;
  if (!("parts" in changed)) throw new Error("not a line row");
  expect(
    changed.parts.map((part) => [part.op, part.atoms.map((atom) => atom.text).join(" ")]),
  ).toEqual([
    ["same", "Run step 15"],
    ["removed", "once."],
    ["added", "twice."],
  ]);
});
