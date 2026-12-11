import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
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

/** A superproject on `jk` whose clone has an initialized submodule `child`, and a way to move that submodule on origin. */
function makeSubmoduleRepo() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "base-sync-sub-")));
  const g = (cwd: string, ...args: string[]) =>
    git(cwd, "-c", "protocol.file.allow=always", ...args);
  for (const name of ["sub", "super"]) {
    g(root, "init", "-q", "--bare", "-b", "jk", join(root, `${name}.git`));
    g(root, "clone", "-q", join(root, `${name}.git`), name);
    g(join(root, name), "commit", "-q", "--allow-empty", "-m", "init");
    g(join(root, name), "push", "-q", "origin", "jk");
  }
  const superClone = join(root, "super");
  g(superClone, "submodule", "add", "-q", join(root, "sub.git"), "child");
  g(superClone, "commit", "-q", "-m", "add child");
  g(superClone, "push", "-q", "origin", "jk");
  const project = join(root, "project");
  g(root, "clone", "-q", "--recurse-submodules", join(root, "super.git"), "project");
  mkdirSync(join(project, "openspec"));
  writeFileSync(join(project, "openspec", "lifecycle.json"), '{"base":"jk"}');
  g(join(project, "child"), "config", "protocol.file.allow", "always");
  const moveChild = () => {
    g(join(root, "sub"), "commit", "-q", "--allow-empty", "-m", "next");
    g(join(root, "sub"), "push", "-q", "origin", "jk");
    g(join(superClone, "child"), "pull", "-q", "--ff-only");
    g(superClone, "commit", "-q", "-am", "move child");
    g(superClone, "push", "-q", "origin", "jk");
  };
  return { project, moveChild };
}

/** An ssh transport that never ends; it writes its pid so the test can kill it. */
function holdSsh(project: string, root: string) {
  git(project, "remote", "set-url", "origin", "ssh://example.invalid/repo");
  git(
    project,
    "config",
    "core.sshCommand",
    `sh -c 'echo $$ > "${root}/held.pid"; exec sleep 3600' --`,
  );
}

function killHeld(root: string) {
  const pidFile = join(root, "held.pid");
  if (!existsSync(pidFile)) return;
  try {
    process.kill(Number(readFileSync(pidFile, "utf8").trim()));
  } catch {
    // Already gone.
  }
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
  const cached = git(project, "rev-parse", "refs/remotes/origin/jk");
  pushFromSeed("c.txt");
  await expectCounts(2, 1);
  expect(git(project, "rev-parse", "refs/remotes/origin/jk")).toBe(cached);

  const second = makeRepo().project;
  git(second, "checkout", "-q", "jk");
  commit(second, "local.txt");
  execFileSync("rm", ["-rf", join(second, "openspec")]);
  git(second, "tag", "jk", "origin/jk");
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
  const { project, origin, seed, pushFromSeed } = makeRepo();
  git(project, "branch", "fixture-backup", "origin/jk");
  git(
    project,
    "config",
    "--add",
    "remote.origin.fetch",
    "+refs/heads/jk:refs/heads/fixture-backup",
  );
  const backup = git(project, "rev-parse", "fixture-backup");
  pushFromSeed("a.txt");
  git(seed, "tag", "test-release");
  git(seed, "push", "-q", "origin", "test-release");
  const before = Date.now();
  const status = await readBaseSync(project, { fetch: true });
  const after = Date.now();
  expect(status).toMatchObject({ ahead: 0, behind: 1 });
  expect(status?.fetchError).toBeUndefined();
  expect(status?.fetchedAt).toBeGreaterThanOrEqual(before);
  expect(status?.fetchedAt).toBeLessThanOrEqual(after);
  expect(git(project, "rev-parse", "fixture-backup")).toBe(backup);
  expect(git(project, "tag", "--list", "test-release")).toBe("");
  expect(git(project, "rev-parse", "refs/remotes/origin/jk")).toBe(
    git(project, "--git-dir", origin, "rev-parse", "jk"),
  );

  const sub = makeSubmoduleRepo();
  const child = join(sub.project, "child");
  const childBefore = git(child, "rev-parse", "refs/remotes/origin/jk");
  sub.moveChild();
  expect(await readBaseSync(sub.project, { fetch: true })).toMatchObject({ ahead: 0, behind: 1 });
  expect(git(child, "rev-parse", "refs/remotes/origin/jk")).toBe(childBefore);
});

test("a hung or unauthorised fetch fails with a message and never prompts", async () => {
  const { project, root } = makeRepo();
  try {
    const first = await readBaseSync(project, { fetch: true });
    expect(first?.fetchedAt).toBeDefined();

    holdSsh(project, root);
    const hung = await readBaseSync(project, { fetch: true, timeoutMs: 1000 });
    expect(hung?.fetchError).toBe("git fetch timed out after 1 s");
    expect(hung).toMatchObject({ ahead: 0, behind: 0, fetchedAt: first?.fetchedAt });

    const askpass = join(root, "askpass");
    writeFileSync(askpass, `#!/bin/sh\ntouch "${root}/askpass-ran"\necho x\n`);
    chmodSync(askpass, 0o755);
    git(project, "config", "core.askPass", askpass);
    const server = createServer((_request, response) => {
      response.writeHead(401, { "WWW-Authenticate": 'Basic realm="x"' });
      response.end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const { port } = server.address() as AddressInfo;
      git(project, "remote", "set-url", "origin", `http://127.0.0.1:${port}/repo.git`);
      git(project, "config", "credential.helper", "");
      const denied = await readBaseSync(project, { fetch: true });
      expect(denied?.fetchError).toContain("terminal prompts disabled");
      expect(denied).toMatchObject({ ahead: 0, behind: 0, fetchedAt: first?.fetchedAt });
      expect(existsSync(join(root, "askpass-ran"))).toBe(false);
    } finally {
      server.close();
    }
  } finally {
    killHeld(root);
  }
});
