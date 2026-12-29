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

async function until(check, ms, what) {
  const end = Date.now() + ms;
  while (!(await check())) {
    assert.ok(Date.now() < end, what);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

test("the fake desktop lives as long as the test run", needsLockf, async () => {
  for (const [exit, killed] of [
    ["0", false],
    ["1", false],
    ["0", true],
  ]) {
    const dir = fs.mkdtempSync(path.join(tmpdir(), "fake-desktop-"));
    fs.writeFileSync(path.join(dir, "xcrun"), fakeXcrun, { mode: 0o755 });
    fs.writeFileSync(path.join(dir, "xcodebuild"), fakeXcodebuild, { mode: 0o755 });
    const run = spawn("node", [script, "test", "--no-build"], {
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        FAKE_DIR: dir,
        FAKE_EXIT: exit,
        PI_IOS_TEST_LOCK: path.join(dir, "lock"),
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    // Piped, so a program that outlives the run cannot hold the test runner's output open.
    run.stdout.pipe(process.stderr, { end: false });
    run.stderr.pipe(process.stderr, { end: false });
    const ended = new Promise((resolve) => run.on("exit", resolve));
    try {
      const args = path.join(dir, "args");
      await until(
        () => fs.existsSync(args) && fs.readFileSync(args, "utf8").endsWith("\n"),
        600_000,
        "xcodebuild starts",
      );
      const pairing = JSON.parse(
        Buffer.from(fs.readFileSync(path.join(dir, "pairing"), "utf8"), "base64"),
      );
      const url = new URL(pairing.relay_url);
      assert.equal(url.hostname, "127.0.0.1");
      const port = Number(url.port);
      assert.ok(await connects(port), "the program listens during the run");
      const given = fs.readFileSync(args, "utf8");
      assert.doesNotMatch(given, /-only-testing:|-skip-testing:\S*FakeDesktop/);
      if (killed) run.kill("SIGKILL");
      else fs.writeFileSync(path.join(dir, "go"), "");
      assert.equal(await ended, killed ? null : Number(exit));
      await until(async () => !(await connects(port)), 5_000, "the program ends with the run");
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
