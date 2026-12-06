import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { themePresets, themeTokensFor } from "../../contracts/theme";

const stylesDir = join(__dirname, "../../src/styles");

test("stage badge rules only use defined CSS variables", async () => {
  await expectDefinedVariables(".session-row__stage");
});

test("backlog task subtitle uses only defined theme variables", async () => {
  await expectDefinedVariables(".session-row__backlog-task");
});

async function expectDefinedVariables(selector: string): Promise<void> {
  const files = (await readdir(stylesDir)).filter((name) => name.endsWith(".css"));
  const sources = await Promise.all(files.map((name) => readFile(join(stylesDir, name), "utf8")));

  const declared = new Set<string>();
  for (const source of sources) {
    for (const match of source.matchAll(/(--[\w-]+)\s*:/g)) {
      declared.add(match[1]!);
    }
  }

  const themeNames = new Set<string>();
  for (const preset of themePresets) {
    for (const variant of ["light", "dark"] as const) {
      for (const name of Object.keys(themeTokensFor(preset.id, variant))) {
        themeNames.add(name);
      }
    }
  }
  const everyVariant = themePresets.flatMap((preset) =>
    (["light", "dark"] as const).map((variant) => Object.keys(themeTokensFor(preset.id, variant))),
  );

  const sidebar = await readFile(join(stylesDir, "sidebar.css"), "utf8");
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const badgeRules = [
    ...sidebar.matchAll(new RegExp(`([^{}]*${escaped}[^{}]*)\\{([^}]*)\\}`, "g")),
  ];
  expect(badgeRules.length).toBeGreaterThan(0);

  const undefinedNames = new Set<string>();
  for (const rule of badgeRules) {
    for (const match of rule[2]!.matchAll(/var\(\s*(--[\w-]+)/g)) {
      const name = match[1]!;
      const isThemeToken = everyVariant.every((names) => names.includes(name));
      if (!isThemeToken && !declared.has(name)) {
        undefinedNames.add(name);
      }
    }
  }
  expect([...undefinedNames], `undefined CSS variables in ${selector} rules`).toEqual([]);
  expect(themeNames.size).toBeGreaterThan(0);
}
