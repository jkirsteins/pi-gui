import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";

const script = resolve(__dirname, "../../resources/bootstrap/guardrails.sh");

function makeRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), "guardrails-"));
  execFileSync("git", ["init", "-q"], { cwd: dir });
  mkdirSync(join(dir, "scripts"));
  copyFileSync(script, join(dir, "scripts", "guardrails.sh"));
  const hook = join(dir, ".git", "hooks", "pre-commit");
  writeFileSync(hook, "#!/bin/sh\nexec sh scripts/guardrails.sh\n");
  chmodSync(hook, 0o755);
  return dir;
}

function commit(dir: string, env: NodeJS.ProcessEnv = {}) {
  execFileSync("git", ["add", "-A"], { cwd: dir });
  const result = spawnSync(
    "git",
    ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "c"],
    { cwd: dir, encoding: "utf8", env: { ...process.env, ...env } },
  );
  return { code: result.status, output: `${result.stdout}${result.stderr}` };
}

function hasCommit(dir: string): boolean {
  return spawnSync("git", ["rev-parse", "--verify", "HEAD"], { cwd: dir }).status === 0;
}

// No real gitleaks may run, except through a stub.
function pathWithoutGitleaks(): string {
  const bin = mkdtempSync(join(tmpdir(), "guardrails-bin-"));
  for (const tool of ["git", "grep", "sh", "cat", "dirname", "env", "uname"]) {
    const found = spawnSync("sh", ["-c", `command -v ${tool}`], { encoding: "utf8" }).stdout.trim();
    if (found) execFileSync("ln", ["-s", found, join(bin, tool)]);
  }
  return bin;
}

test("a normal first commit passes", () => {
  const dir = makeRepo();
  const env = { PATH: pathWithoutGitleaks() };
  writeFileSync(join(dir, "my file.txt"), "hello\n");
  writeFileSync(join(dir, "app.py"), 'password = os.environ["PW"]\n');
  const first = commit(dir, env);
  expect(first.code).toBe(0);
  expect(first.output).toBe("");
  writeFileSync(join(dir, "my file.txt"), "hello again\n");
  expect(commit(dir, env).code).toBe(0);
});

test("a mid-size file warns and an oversized file is blocked", () => {
  const dir = makeRepo();
  const env = { PATH: pathWithoutGitleaks() };
  writeFileSync(join(dir, "mid.txt"), "a".repeat(600000));
  const warned = commit(dir, env);
  expect(warned.code).toBe(0);
  expect(warned.output).toContain("warning");
  expect(warned.output).toContain("mid.txt");
  writeFileSync(join(dir, "big.txt"), "a".repeat(1200000));
  const blocked = commit(dir, env);
  expect(blocked.code).not.toBe(0);
  expect(blocked.output).toContain("big.txt");
  const count = execFileSync("git", ["rev-list", "--count", "HEAD"], {
    cwd: dir,
    encoding: "utf8",
  });
  expect(count.trim()).toBe("1");
});

test("staged text that looks like a secret is blocked", () => {
  const env = { PATH: pathWithoutGitleaks() };
  const samples = [
    "-----BEGIN RSA PRIVATE KEY-----\nabc\n",
    "key = AKIAABCDEFGHIJKLMNOP\n",
    `token ghp_${"a1B2".repeat(9)}\n`,
    "key sk-abcdefghijklmnopqrstuvwxyz123456\n",
    "slack xoxb-1234567890-abcdefghij\n",
    'password = "hunter2hunter2"\n',
  ];
  for (const sample of samples) {
    const dir = makeRepo();
    writeFileSync(join(dir, "creds.txt"), sample);
    const result = commit(dir, env);
    expect(result.code).not.toBe(0);
    expect(hasCommit(dir)).toBe(false);
    expect(result.output).toContain("creds.txt");
    expect(result.output).not.toContain(sample.trim().split(/\s+/).pop()!);
  }
});

test("gitleaks runs when it is installed", () => {
  const dir = makeRepo();
  const bin = pathWithoutGitleaks();
  const args = join(bin, "args.txt");
  writeFileSync(join(bin, "gitleaks"), `#!/bin/sh\necho "$@" > "${args}"\nexit "$STUB_EXIT"\n`);
  chmodSync(join(bin, "gitleaks"), 0o755);
  writeFileSync(join(dir, "small.txt"), "hi\n");
  const failed = commit(dir, { PATH: bin, STUB_EXIT: "1" });
  expect(failed.code).not.toBe(0);
  expect(readFileSync(args, "utf8").trim()).toBe(
    "git --pre-commit --staged --redact --no-banner --log-level warn --verbose",
  );
  expect(hasCommit(dir)).toBe(false);
  expect(commit(dir, { PATH: bin, STUB_EXIT: "0" }).code).toBe(0);
});
