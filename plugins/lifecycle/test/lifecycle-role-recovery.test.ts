import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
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
  const saved: { customType?: string; data?: { role?: string } }[] = [];
  const entries: unknown[] = [
    { type: "message", message: { role: "user", content: firstMessage } },
  ];
  const fakePi = {
    on: (event: string, handler: (event: unknown, ctx: unknown) => Promise<unknown>) =>
      handlers.set(event, handler),
    getSessionName: () => name,
    setSessionName: (value: string) => {
      name = value;
    },
    setModel: async (model: unknown) => {
      models.push(model);
      return true;
    },
    setThinkingLevel: () => {},
    appendEntry: (customType: string, data: { role?: string }) => saved.push({ customType, data }),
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
  return { name, models, saved };
}

test("a thread whose first message was a brief takes that role at a later message", async () => {
  const { name, models, saved } = await lateInput(
    "Role: implementer | Effort: medium | Task: Ship it\n\nBuild the thing.",
    "Review fix round 1",
  );
  assert.equal(name, "Implementer: Ship it");
  assert.equal(models.length, 1);
  assert.equal(saved.at(-1)?.data?.role, "implementer");
});

test("a thread whose first message was plain leads even if a later message is a brief", async () => {
  const { name, models, saved } = await lateInput(
    [{ type: "text", text: "Fix the sidebar" }],
    "Role: reviewer | Effort: medium | Task: Ship it\n\nReview.",
  );
  assert.equal(saved.at(-1)?.data?.role, "lead");
  assert.equal(models.length, 0);
  assert.ok(!name?.startsWith("Reviewer"));
});
