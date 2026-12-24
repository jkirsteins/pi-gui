import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { parse } from "yaml";
import { createJiti } from "jiti";

const jiti = createJiti(__filename);

test("the bootstrap instructions cover every part", async () => {
  const { bootstrapRoot } = await jiti.import<
    typeof import("../../electron/extensions/project-bootstrap")
  >("../../electron/extensions/project-bootstrap.ts");
  const { bootstrapInstructions } = await jiti.import<
    typeof import("../../electron/extensions/project-bootstrap-prompt")
  >("../../electron/extensions/project-bootstrap-prompt.ts");
  const script = join(
    bootstrapRoot({ isPackaged: false, resourcesPath: "", appPath: resolve(__dirname, "../..") }),
    "guardrails.sh",
  );
  expect(existsSync(script)).toBe(true);
  const text = bootstrapInstructions(script);
  for (const phrase of [
    "ask_user",
    "prototype",
    "production",
    "tradeoffs",
    "(recommended)",
    "OpenSpec",
    "lifecycle_setup",
    "backlog_init",
    ".gitignore",
    "formatter",
    "linter",
    "pre-commit",
    script,
    "scripts/guardrails.sh",
    "AGENTS.md",
    "CLAUDE.md",
    "hello world",
    "first commit",
    "MCP",
    "money",
    "external account",
    "cost",
    "approves",
    "summary",
  ]) {
    expect(text, phrase).toContain(phrase);
  }
  const builder = readFileSync(resolve(__dirname, "../../electron-builder.yml"), "utf8");
  const config = parse(builder) as { extraResources?: unknown[] };
  expect(config.extraResources).toContainEqual({ from: "resources/bootstrap", to: "bootstrap" });
});
