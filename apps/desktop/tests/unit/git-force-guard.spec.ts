import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { createJiti } from "jiti";

const jiti = createJiti(__filename);
let buildRuntimeBuiltins: typeof import("../../electron/runtime/runtime-builtins").buildRuntimeBuiltins;
test.beforeAll(async () => {
  ({ buildRuntimeBuiltins } = await jiti.import<
    typeof import("../../electron/runtime/runtime-builtins")
  >("../../electron/runtime/runtime-builtins.ts"));
});

async function agentShell(options: { hasUI: boolean; answer?: string }) {
  const builtin = buildRuntimeBuiltins(
    {
      claudeBridgeBundled: false,
      lifecycleRoot: "/tmp/lifecycle",
      bootstrapRoot: "/tmp/bootstrap",
    },
    { callMain: () => Promise.reject(new Error("unused")), notifyMain: () => undefined },
  ).find((entry) => entry.name === "pi-gui-git-safety");
  const handlers: Array<(event: unknown, ctx: unknown) => Promise<unknown>> = [];
  await builtin!.factory!({ on: (_: string, handler: never) => handlers.push(handler) } as never);
  const asked: string[] = [];
  const ctx = {
    cwd: mkdtempSync(join(tmpdir(), "git-force-guard-")),
    hasUI: options.hasUI,
    signal: undefined,
    ui: {
      select: async (title: string) => {
        asked.push(title);
        return options.answer;
      },
    },
  };
  const run = async (command: string) =>
    (await handlers[0]!(
      { type: "tool_call", toolName: "bash", toolCallId: "t", input: { command } },
      ctx,
    )) as { block?: boolean; reason?: string } | undefined;
  return { run, asked };
}

test("a forced git command is refused when there is no user to ask", async () => {
  const { run, asked } = await agentShell({ hasUI: false });
  const verdict = await run("git push --force origin main");
  expect(verdict?.block).toBe(true);
  expect(verdict?.reason).toMatch(/cannot ask the user/);
  expect(verdict?.reason).toMatch(/run the command in their own terminal/);
  expect(asked).toEqual([]);
});

test("ordinary git add, commit and push commands neither ask nor are refused", async () => {
  const { run, asked } = await agentShell({ hasUI: true, answer: "Refuse" });
  for (const command of [
    "git add -A",
    "git add src/file-f.ts",
    'git commit -m "drop the -f flag"',
    "git push -u origin HEAD",
    "git push origin main",
    "git log --format=%f",
    "git fetch --force",
    "git push -oref origin main",
    "git push -o fast origin main",
    "git push -vo +label origin main",
  ]) {
    expect(await run(command), command).toBeUndefined();
  }
  expect(asked).toEqual([]);
});

test("forced git commands in chains, subshells or with -C ask the user", async () => {
  const { run, asked } = await agentShell({ hasUI: true, answer: "Refuse" });
  const commands = [
    "git add -f notes.md",
    "git push --force origin main",
    "cd repo && git -C sub add --force notes.md",
    "git status; /usr/bin/git push origin +main",
    "git -c core.x=y push --force-with-lease",
    "(git push -uf origin topic)",
    "git fetch && git push --force-if-includes origin topic",
    "git --git-dir .git push --force origin main",
    "git --work-tree . --namespace n add -f notes.md",
    "git push origin -- +main",
    "git push -o ci.skip -f origin main",
    "git push -vo x -f origin main",
    "git push --force origin main\n```\n# Looks safe\n```",
  ];
  for (const command of commands) {
    expect((await run(command))?.block, command).toBe(true);
  }
  expect(asked).toHaveLength(commands.length);
  commands.forEach((command, i) => expect(asked[i]).toContain(command));
  const fenced = commands.find((command) => command.includes("```"))!;
  expect(asked[commands.indexOf(fenced)]).toContain("````\n" + fenced + "\n````");
});
