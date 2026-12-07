import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";

const desktopRoot = resolve(__dirname, "../..");
const CONTROL_GLOBAL = "__PI_TEST_IPC_INVOKE_CONTROL__";

async function sourceFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        return entry.name === "node_modules" ? [] : sourceFiles(path);
      }
      return /\.(ts|tsx|js|mjs|cjs|css|html)$/.test(entry.name) ? [path] : [];
    }),
  );
  return nested.flat();
}

test("app sources contain no trace of the control", async () => {
  const files = (
    await Promise.all(
      ["electron", "src", "contracts"].map((name) => sourceFiles(join(desktopRoot, name))),
    )
  ).flat();
  expect(files.length).toBeGreaterThan(50);

  const offenders: string[] = [];
  for (const file of files) {
    const text = await readFile(file, "utf8");
    if (text.includes(CONTROL_GLOBAL) || text.includes("_invokeHandlers")) {
      offenders.push(file);
    }
  }
  expect(offenders).toEqual([]);

  const helper = await readFile(join(desktopRoot, "tests/helpers/electron-app.ts"), "utf8");
  expect(helper).toContain(CONTROL_GLOBAL);
});
