import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";

async function lateInput(firstMessage: unknown, laterText: string) {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-role-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/ship");
  mkdirSync(join(wt, "openspec"), { recursive: true });
  writeFileSync(join(wt, "openspec", "config.yaml"), "schema: x\n");

  const handlers = new Map<string, (event: unknown, ctx: unknown) => Promise<unknown>>();
  let name: string | undefined;
  const models: unknown[] = [];
  const efforts: unknown[] = [];
  const saved: { customType?: string; data?: unknown }[] = [];
  const entries: unknown[] = [
    { type: "message", message: { role: "user", content: firstMessage } },
  ];
  const fakePi = {
    on: (event: string, handler: (event: unknown, ctx: unknown) => Promise<unknown>) =>
      handlers.set(event, handler),
    events: { emit: () => true },
    getSessionName: () => name,
    setSessionName: (value: string) => {
      name = value;
    },
    setModel: async (model: unknown) => {
      models.push(model);
      return true;
    },
    setThinkingLevel: (level: unknown) => {
      efforts.push(level);
    },
    appendEntry: (customType: string, data: unknown) => saved.push({ customType, data }),
    registerTool: () => {},
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
  };
  const ctx = {
    cwd: wt,
    hasUI: false,
    sessionManager: { getEntries: () => entries, getSessionId: () => "s" },
    modelRegistry: { find: (provider: string, id: string) => ({ provider, id }) },
  };
  lifecycle(fakePi as never);
  await handlers.get("session_start")?.({}, ctx);
  await handlers.get("input")?.({ text: laterText }, ctx);
  return { name, models, efforts, saved };
}

test("a thread whose first message was a brief takes that role at a later message", async () => {
  const { name, models, efforts, saved } = await lateInput(
    "Role: implementer | Effort: medium | Task: Ship it\n\nBuild the thing.",
    "Review fix round 1",
  );
  assert.equal(name, "Implementer: Ship it");
  const implementer = (
    JSON.parse(readFileSync(new URL("../roles.json", import.meta.url), "utf8")) as Record<
      string,
      { model: string }
    >
  ).implementer;
  const [provider, ...id] = implementer.model.split("/");
  assert.deepEqual(models, [{ provider, id: id.join("/") }]);
  assert.deepEqual(efforts, ["medium"]);
  assert.equal(saved.at(-1)?.customType, "lifecycle-role");
  assert.deepEqual(saved.at(-1)?.data, {
    kind: "role",
    role: "implementer",
    task: "Ship it",
    effort: "medium",
  });
});

test("a thread whose first message was plain leads even if a later message is a brief", async () => {
  const { name, models, saved } = await lateInput(
    [{ type: "text", text: "Fix the sidebar" }],
    "Role: reviewer | Effort: medium | Task: Ship it\n\nReview.",
  );
  assert.equal((saved.at(-1)?.data as { role?: string })?.role, "lead");
  assert.equal(models.length, 0);
  assert.ok(!name?.startsWith("Reviewer"));
});
