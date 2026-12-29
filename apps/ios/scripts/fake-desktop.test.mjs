// Checks of the fake desktop that the iPhone UI tests run against. See apps/ios/README.md.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "ios.mjs");
const root = path.resolve(path.dirname(script), "..", "..", "..");
const needsLockf = {
  skip: !fs.existsSync("/usr/bin/lockf") && "ios.mjs test needs /usr/bin/lockf",
};

const fakeXcrun = `#!/bin/sh
[ "$2 $3" = "list devices" ] && echo '{"devices":{"r":[{"name":"pi-ios-test ${root}","udid":"U","state":"Booted","isAvailable":true}]}}'
exit 0
`;
const fakeXcodebuild = `#!/bin/sh
echo "$TEST_RUNNER_PI_FAKE_DESKTOP_PAIRING" > "$FAKE_DIR/pairing"
echo "$@" > "$FAKE_DIR/args"
while [ ! -f "$FAKE_DIR/go" ]; do sleep 0.1; done
echo "Executed 1 test, with 0 failures"
exit "$FAKE_EXIT"
`;

function connects(port) {
  return new Promise((resolve) => {
    const socket = net.connect(port, "127.0.0.1");
    socket.on("connect", () => (socket.destroy(), resolve(true)));
    socket.on("error", () => resolve(false));
  });
}

function childrenOf(pid) {
  // A busy Mac's process list is larger than spawnSync's default 1 MB buffer.
  const list = spawnSync("ps", ["-A", "-ww", "-o", "pid=,ppid=,command="], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return list.stdout
    .split("\n")
    .map((line) => line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/))
    .filter((match) => match && Number(match[2]) === pid)
    .map((match) => ({ pid: Number(match[1]), command: match[3] }));
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function until(check, ms, what) {
  const end = Date.now() + ms;
  while (!(await check())) {
    assert.ok(Date.now() < end, what);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

test("the fake desktop lives as long as the test run", needsLockf, async () => {
  const cargoTarget = path.resolve(root, process.env.CARGO_TARGET_DIR || "target");
  fs.mkdirSync(cargoTarget, { recursive: true });
  const startLimit = Date.now() + 600_000;
  for (const [exit, killed] of [
    ["0", false],
    ["1", false],
    ["0", true],
  ]) {
    const dir = fs.mkdtempSync(path.join(tmpdir(), "fake-desktop-"));
    fs.writeFileSync(path.join(dir, "xcrun"), fakeXcrun, { mode: 0o755 });
    fs.writeFileSync(path.join(dir, "xcodebuild"), fakeXcodebuild, { mode: 0o755 });
    // Another path to the same folder: Cargo builds nothing twice, and the program must come from this path.
    const linked = path.join(dir, "target");
    fs.symlinkSync(cargoTarget, linked);
    const run = spawn("node", [script, "test", "--no-build"], {
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        FAKE_DIR: dir,
        FAKE_EXIT: exit,
        PI_IOS_TEST_LOCK: path.join(dir, "lock"),
        CARGO_TARGET_DIR: linked,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    // Piped, so a program that outlives the run cannot hold the test runner's output open.
    run.stdout.pipe(process.stderr, { end: false });
    run.stderr.pipe(process.stderr, { end: false });
    const ended = () => run.exitCode !== null || run.signalCode !== null;
    try {
      const args = path.join(dir, "args");
      await until(
        () => {
          assert.ok(!ended(), "the run ended before xcodebuild started");
          return fs.existsSync(args) && fs.readFileSync(args, "utf8").endsWith("\n");
        },
        startLimit - Date.now(),
        "xcodebuild starts",
      );
      const pairing = JSON.parse(
        Buffer.from(fs.readFileSync(path.join(dir, "pairing"), "utf8"), "base64"),
      );
      const url = new URL(pairing.relay_url);
      assert.equal(url.hostname, "127.0.0.1");
      const port = Number(url.port);
      assert.ok(await connects(port), "the program listens during the run");
      const program = childrenOf(run.pid).find(({ command }) => command.endsWith("fake_desktop"));
      assert.equal(program?.command, path.join(linked, "debug", "examples", "fake_desktop"));
      const given = fs.readFileSync(args, "utf8");
      assert.doesNotMatch(given, /-only-testing/);
      for (const skip of given.match(/-skip-testing\S*/g) ?? []) {
        assert.match(skip, /^-skip-testing:PiUITests\/(?!FakeDesktop)\w/);
      }
      if (killed) run.kill("SIGKILL");
      else fs.writeFileSync(path.join(dir, "go"), "");
      await until(ended, 60_000, "the run ends");
      assert.equal(run.exitCode, killed ? null : Number(exit));
      await until(() => !alive(program.pid), 5_000, "the program's process ends with the run");
      await until(
        async () => !(await connects(port)),
        5_000,
        "the program's port closes with the run",
      );
    } finally {
      fs.writeFileSync(path.join(dir, "go"), "");
      run.kill("SIGKILL");
      await new Promise((resolve) => setTimeout(resolve, 500));
      run.stdout.destroy();
      run.stderr.destroy();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

const switches = [
  "KEYCHAIN_GROUP",
  "LEGACY_PAIRING",
  "QUICK_OPTIONS",
  "RANDOM_FAILS",
  "SCAN_RESULT",
  "SEAMS",
  "SIGN_IN_REDIRECT",
  "SIGN_IN_URL",
  "WAITING_GROUP",
  "WAITING_MESSAGES",
].map((n) => `PI_TEST_${n}`);

test("the app holds no fake desktop", (t) => {
  const text = [
    "apps/ios/Pi",
    "apps/ios/PiNotifications",
    "crates/pi-remote-core/src",
    "apps/ios/project.yml",
  ]
    .flatMap((dir) =>
      fs.statSync(path.join(root, dir)).isFile()
        ? [path.join(root, dir)]
        : fs
            .readdirSync(path.join(root, dir), { recursive: true })
            .map((f) => path.join(root, dir, f)),
    )
    .filter((file) => /\.(swift|rs|yml)$/.test(file))
    .map((file) => fs.readFileSync(file, "utf8"))
    .join("\n");
  assert.doesNotMatch(text, /fake.?desktop/i);
  assert.deepEqual([...new Set(text.match(/PI_TEST_[A-Z_]+/g))].sort(), switches);
  const PATH = `${path.join(homedir(), ".cargo", "bin")}${path.delimiter}${process.env.PATH}`;
  const args = ["tree", "--locked", "-p", "pi-remote-core", "-e", "normal", "--prefix", "none"];
  const tree = spawnSync("cargo", args, {
    cwd: root,
    env: { ...process.env, PATH },
    encoding: "utf8",
  });
  if (tree.error?.code === "ENOENT") {
    t.diagnostic("Cargo is missing, so the dependencies of pi-remote-core were not checked.");
    return;
  }
  assert.equal(tree.status, 0, tree.stderr);
  assert.match(tree.stdout, /^pi-remote-protocol /m);
  assert.doesNotMatch(tree.stdout, /^pi-remote-node /m);
});
