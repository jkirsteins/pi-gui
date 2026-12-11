import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const sourceExtension = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(full));
    } else if (sourceExtension.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

test("renderer and preload make no synchronous IPC calls", () => {
  const electronDir = path.join(root, "apps/desktop/electron");
  const files = [
    ...walk(path.join(root, "apps/desktop/src")),
    ...readdirSync(electronDir)
      .filter((name) => /^preload.*\.ts$/.test(name))
      .map((name) => path.join(electronDir, name)),
  ];
  assert.ok(files.length > 0, "expected to scan renderer and preload files");

  const offenders = [];
  for (const file of files) {
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, index) => {
        if (/\bsendSync\b/.test(line)) {
          offenders.push(`${path.relative(root, file)}:${index + 1}`);
        }
      });
  }
  assert.deepEqual(
    offenders,
    [],
    `sendSync blocks the renderer; found at:\n${offenders.join("\n")}`,
  );
});
