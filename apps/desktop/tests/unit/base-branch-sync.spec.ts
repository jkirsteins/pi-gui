import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { readBaseSync } from "../../electron/platform/files/base-branch-sync";

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
    cwd,
    encoding: "utf8",
  }).trim();

function commit(cwd: string, file: string) {
  writeFileSync(join(cwd, file), `${file}\n`);
  git(cwd, "add", file);
  git(cwd, "commit", "-q", "-m", file);
}

/** A bare origin with `jk` and `main`, a seed clone, and a project on `main` whose local `jk` tracks `origin/jk`. */
function makeRepo() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "base-sync-")));
  const origin = join(root, "origin.git");
  git(root, "init", "-q", "--bare", "-b", "jk", origin);
  const seed = join(root, "seed");
  git(root, "clone", "-q", origin, "seed");
  git(seed, "checkout", "-q", "-b", "main");
  commit(seed, "main.txt");
  git(seed, "push", "-q", "origin", "main");
  git(seed, "checkout", "-q", "-b", "jk");
  commit(seed, "jk.txt");
  git(seed, "push", "-q", "origin", "jk");
  const project = join(root, "project");
  git(root, "clone", "-q", "-b", "main", origin, "project");
  git(project, "branch", "--track", "jk", "origin/jk");
  mkdirSync(join(project, "openspec"));
  writeFileSync(join(project, "openspec", "lifecycle.json"), '{"base":"jk"}');
  const pushFromSeed = (file: string) => {
    commit(seed, file);
    git(seed, "push", "-q", "origin", "jk");
  };
  return { root, origin, seed, project, pushFromSeed };
}

test("counts for a pinned base that is not checked out", async () => {
  const { project, pushFromSeed } = makeRepo();
  const read = async () => (await readBaseSync(project, { fetch: false }))!;
  const expectCounts = async (ahead: number, behind: number) => {
    const status = await read();
    expect(status).toMatchObject({ base: "jk", upstream: "origin/jk", ahead, behind });
    expect(git(project, "rev-parse", "--abbrev-ref", "HEAD")).toBe("main");
  };
  await expectCounts(0, 0);
  pushFromSeed("a.txt");
  git(project, "fetch", "-q", "origin");
  await expectCounts(0, 1);
  git(project, "branch", "-f", "jk", "origin/jk");
  git(project, "checkout", "-q", "jk");
  commit(project, "l1.txt");
  commit(project, "l2.txt");
  git(project, "checkout", "-q", "main");
  await expectCounts(2, 0);
  pushFromSeed("b.txt");
  git(project, "fetch", "-q", "origin");
  await expectCounts(2, 1);

  const second = makeRepo().project;
  git(second, "checkout", "-q", "jk");
  commit(second, "local.txt");
  execFileSync("rm", ["-rf", join(second, "openspec")]);
  expect(await readBaseSync(second, { fetch: false })).toMatchObject({
    base: "jk",
    upstream: "origin/jk",
    ahead: 1,
    behind: 0,
  });
});

test("no status where there is nothing to compare", async () => {
  const plain = realpathSync(mkdtempSync(join(tmpdir(), "base-sync-plain-")));
  expect(await readBaseSync(plain, { fetch: false })).toBeNull();

  const noUpstream = makeRepo().project;
  git(noUpstream, "branch", "--unset-upstream", "jk");
  expect(await readBaseSync(noUpstream, { fetch: false })).toBeNull();

  const detached = makeRepo().project;
  execFileSync("rm", ["-rf", join(detached, "openspec")]);
  git(detached, "checkout", "-q", "--detach");
  expect(await readBaseSync(detached, { fetch: false })).toBeNull();
});

test("a fetch updates the counts and the fetch time", async () => {
  const { project, pushFromSeed } = makeRepo();
  pushFromSeed("a.txt");
  const before = Date.now();
  const status = await readBaseSync(project, { fetch: true });
  const after = Date.now();
  expect(status).toMatchObject({ ahead: 0, behind: 1 });
  expect(status?.fetchError).toBeUndefined();
  expect(status?.fetchedAt).toBeGreaterThanOrEqual(before);
  expect(status?.fetchedAt).toBeLessThanOrEqual(after);
});

test("a hung or unauthorised fetch fails fast with a message", async () => {
  const { project } = makeRepo();
  const first = await readBaseSync(project, { fetch: true });
  expect(first?.fetchedAt).toBeDefined();

  git(project, "remote", "set-url", "origin", "ssh://example.invalid/repo");
  git(project, "config", "core.sshCommand", "sh -c 'sleep 30' --");
  let started = Date.now();
  const hung = await readBaseSync(project, { fetch: true, timeoutMs: 1000 });
  expect(Date.now() - started).toBeLessThan(5000);
  expect(hung?.fetchError).toBe("git fetch timed out after 1 s");
  expect(hung).toMatchObject({ ahead: 0, behind: 0, fetchedAt: first?.fetchedAt });

  const server = createServer((_request, response) => {
    response.writeHead(401, { "WWW-Authenticate": 'Basic realm="x"' });
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = server.address() as AddressInfo;
    git(project, "remote", "set-url", "origin", `http://127.0.0.1:${port}/repo.git`);
    git(project, "config", "credential.helper", "");
    started = Date.now();
    const denied = await readBaseSync(project, { fetch: true });
    expect(Date.now() - started).toBeLessThan(5000);
    expect(denied?.fetchError).toContain("terminal prompts disabled");
    expect(denied).toMatchObject({ ahead: 0, behind: 0, fetchedAt: first?.fetchedAt });
  } finally {
    server.close();
  }
});
