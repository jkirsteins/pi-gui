import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { expect, test } from "@playwright/test";

const repoRoot = resolve(__dirname, "../../../..");
const managerFile = "apps/desktop/electron/platform/worktrees/worktree-manager.ts";
const SOURCE_EXT = /\.(ts|tsx|js|mjs|cjs)$/;
const REMOVE_CALL = /["'`]worktree["'`]\s*,\s*["'`]remove["'`]|\bworktree\s+remove\b/g;

interface RemoveCall {
  readonly file: string;
  readonly line: number;
  readonly offset: number;
}

async function* walk(dir: string): AsyncGenerator<string> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (["node_modules", "dist", "out"].includes(entry.name)) continue;
      yield* walk(join(dir, entry.name));
    } else if (SOURCE_EXT.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) {
      yield join(dir, entry.name);
    }
  }
}

async function findWorktreeRemoveCalls(roots: string[]): Promise<RemoveCall[]> {
  const calls: RemoveCall[] = [];
  for (const root of roots) {
    for await (const file of walk(root)) {
      const text = await readFile(file, "utf8");
      for (const match of text.matchAll(REMOVE_CALL)) {
        const offset = match.index ?? 0;
        const lineStart = text.lastIndexOf("\n", offset - 1) + 1;
        if (/^\s*(\*|\/\/)/.test(text.slice(lineStart, text.indexOf("\n", offset)))) continue;
        calls.push({
          file,
          line: text.slice(0, offset).split("\n").length,
          offset,
        });
      }
    }
  }
  return calls;
}

test("only removeAppWorktree runs git worktree remove", async () => {
  const roots = ["apps/desktop/electron", "packages", "plugins"].map((root) =>
    join(repoRoot, root),
  );
  const calls = await findWorktreeRemoveCalls(roots);
  expect(calls.map((call) => `${relative(repoRoot, call.file)}`)).toEqual([managerFile]);

  const text = await readFile(join(repoRoot, managerFile), "utf8");
  const start = text.indexOf("async removeAppWorktree(");
  expect(start).toBeGreaterThan(-1);
  const end = text.indexOf("\n  }\n", start);
  expect(calls[0]?.offset).toBeGreaterThan(start);
  expect(calls[0]?.offset).toBeLessThan(end);

  const temp = await mkdtemp(join(tmpdir(), "worktree-guard-"));
  try {
    await writeFile(
      join(temp, "worktree-manager.ts"),
      `${text}\nasync function extra() { await runGit(["-C", repo, "worktree", "remove", path]); }\n`,
    );
    expect(await findWorktreeRemoveCalls([temp])).toHaveLength(2);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});
