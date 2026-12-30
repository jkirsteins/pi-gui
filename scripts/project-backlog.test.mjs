import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// Inherited Git variables could point the test at a real repository or change what it proves.
for (const name of Object.keys(process.env)) {
  if (name.startsWith("GIT_")) delete process.env[name];
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const version = JSON.parse(
  readFileSync(join(root, "apps/desktop/bundled-tools/package.json"), "utf8"),
).dependencies["backlog.md"];

const taskFile = (id, title) =>
  `---\nid: TASK-${id}\ntitle: ${title}\nstatus: To Do\nassignee: []\ncreated_date: '2026-01-01 00:00'\nlabels: []\ndependencies: []\n---\n`;

test(
  "backlog reads and writes use only the checked-out branch and run no pre-commit hook",
  { timeout: 120_000 },
  async (t) => {
    const repo = mkdtempSync(join(tmpdir(), "project-backlog-"));
    const git = (...args) => {
      const result = spawnSync("git", args, { cwd: repo, encoding: "utf8" });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout;
    };
    const commit = (file, content, message) => {
      writeFileSync(join(repo, file), content);
      git("add", "-A");
      git("commit", "-m", message);
    };

    git("init", "-b", "jk");
    git("config", "user.name", "Test");
    git("config", "user.email", "test@example.com");
    git("config", "commit.gpgsign", "false");
    mkdirSync(join(repo, "backlog/tasks"), { recursive: true });
    cpSync(join(root, "backlog/config.yml"), join(repo, "backlog/config.yml"));
    commit("backlog/tasks/task-1 - First.md", taskFile(1, "First"), "Add TASK-1");
    git("checkout", "-b", "other");
    commit("backlog/tasks/task-2 - Second.md", taskFile(2, "Second"), "Add TASK-2");
    git("checkout", "jk");

    const marker = join(repo, ".git/hook-ran");
    const hooks = join(repo, ".git/test-hooks");
    mkdirSync(hooks);
    writeFileSync(join(hooks, "pre-commit"), `#!/bin/sh\ntouch "${marker}"\n`);
    chmodSync(join(hooks, "pre-commit"), 0o755);
    git("config", "core.hooksPath", hooks);
    const before = git("rev-parse", "HEAD").trim();

    const server = spawn("npx", ["-y", `backlog.md@${version}`, "mcp", "start"], {
      cwd: repo,
      env: { ...process.env, BACKLOG_CWD: repo },
      stdio: ["pipe", "pipe", "inherit"],
    });
    t.after(() => server.stdin.end());
    server.stdin.on("error", () => {});
    const waiting = new Map();
    createInterface({ input: server.stdout }).on("line", (line) => {
      const message = JSON.parse(line);
      waiting.get(message.id)?.resolve(message);
    });
    const stop = (error) => {
      for (const { reject } of waiting.values()) reject(error);
    };
    server.on("error", stop);
    server.on("exit", (code) => stop(new Error(`the server exited with ${code}`)));

    const send = (message) =>
      server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
    let lastId = 0;
    const request = (method, params) => {
      const id = ++lastId;
      const answer = new Promise((resolve, reject) => waiting.set(id, { resolve, reject }));
      send({ id, method, params });
      return answer;
    };
    const call = async (name, args) => {
      const { result, error } = await request("tools/call", { name, arguments: args });
      assert.equal(error, undefined);
      return { isError: result.isError === true, text: result.content[0].text };
    };

    await request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "project-backlog-test", version: "1" },
    });
    send({ method: "notifications/initialized" });

    const viewed = await call("task_view", { id: "TASK-2" });
    assert.match(viewed.text, /not found/i);
    const edited = await call("task_edit", { id: "TASK-1", notesAppend: ["A note"] });
    assert.equal(edited.isError, false, edited.text);
    const created = await call("task_create", { title: "Third" });
    assert.equal(created.isError, false, created.text);
    assert.match(created.text, /TASK-2\b/);

    assert.deepEqual(git("log", "--format=%s", `${before}..jk`).trim().split("\n"), [
      "Create task TASK-2",
      "Update task TASK-1",
    ]);
    assert.equal(git("status", "--porcelain"), "");
    assert.equal(existsSync(marker), false, "the pre-commit hook ran");
  },
);
