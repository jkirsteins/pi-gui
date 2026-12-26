import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const composerBar = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../Pi/Views/ComposerBar.swift",
);

/** Checks that the composer field reports each edit of its text to the core. Returns the problems found. */
export function composerDraftWiringErrors(source) {
  const lines = source.split("\n");
  const start = lines.findIndex((line) => line.trim().startsWith("TextField("));
  const identifier = lines.findIndex((line) =>
    line.includes('.accessibilityIdentifier("composer-field")'),
  );
  if (start < 0 || identifier < start) return ["the composer-field TextField was not found"];
  // The modifier chain runs until the row that follows the field.
  const next = lines.findIndex((line, at) => at > identifier && line.includes("bottomRow("));
  const end = next < 0 ? lines.length : next;
  const chain = lines.slice(start, end).join("\n");
  const onChange = chain.match(/\.onChange\(of: text\)[^{]*\{([\s\S]*?)\n\s*\}/);
  if (!onChange) return ["the composer-field has no .onChange(of: text)"];
  return onChange[1].includes("core.send(.editDraft(thread: thread, text:")
    ? []
    : [
        "the .onChange(of: text) of the composer-field does not send .editDraft(thread: thread, text:",
      ];
}

test("the composer field sends each edit to the core", () => {
  assert.deepEqual(composerDraftWiringErrors(readFileSync(composerBar, "utf8")), []);
});

test("the check fails on a composer field without the edit event", () => {
  const source = readFileSync(composerBar, "utf8").replace(
    /\s*\.onChange\(of: text\) \{ _, new in\n\s*core\.send\(\.editDraft\(thread: thread, text: new\)\)\n\s*\}/,
    "",
  );
  assert.notEqual(source, readFileSync(composerBar, "utf8"));
  assert.ok(composerDraftWiringErrors(source).length > 0);
});
