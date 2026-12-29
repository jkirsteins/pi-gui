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

test("the bootstrap instructions challenge the solution before the stack", async () => {
  const { bootstrapInstructions } = await jiti.import<
    typeof import("../../electron/extensions/project-bootstrap-prompt")
  >("../../electron/extensions/project-bootstrap-prompt.ts");
  const text = bootstrapInstructions("guardrails.sh");
  const block = [
    "Set up nothing before the interview ends.",
    "",
    "Challenge the solution before you choose a stack. Separate the need from the solution the user named. Platform, technology and look are part of that solution unless the user says why they need them. Compare it with the cheapest different solution that meets the need, on code to write, setup and admin work, and who can use it. When the cheaper one meets the need, make the choice between the two your first card. Judge both only against the need: a missing feature of the named solution is not a reason to reject the other one. When there is no real alternative, skip this card. Once the user picks, gives a reason or repeats the choice, accept it and move on.",
    "",
    "Ask with ask_user cards, one decision per card:",
    "- The goal, for example a prototype for fast iteration or a production-ready project. Ask about the stack too when the first message and the choice above do not settle it.",
  ].join("\n");
  expect(text).toContain(`## 1. Interview first\n\n${block}\n`);
});
