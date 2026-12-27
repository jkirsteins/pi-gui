import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { workflowProblems } from "./ios.mjs";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "ios.mjs");

const fakeXcrun = `#!/bin/sh
echo "$@" >> "$FAKE_DIR/calls"
devices="$FAKE_DIR/devices.json"
[ -f "$devices" ] || echo '{"devices":{"fake-runtime":[]}}' > "$devices"
case "$1 $2" in
  "simctl list")
    if [ "$3" = "runtimes" ]; then
      echo '{"runtimes":[{"isAvailable":true,"platform":"iOS","version":"26.3","identifier":"fake-runtime","supportedDeviceTypes":[{"productFamily":"iPhone","identifier":"fake-phone"},{"productFamily":"iPad","identifier":"fake-pad"}]}]}'
    else
      cat "$devices"
    fi ;;
  "simctl create")
    count=$(grep -c '^simctl create' "$FAKE_DIR/calls")
    if [ "$count" = 1 ]; then udid=FAKE-UDID; else udid=FAKE-UDID-$count; fi
    node -e '
      const fs = require("fs");
      const d = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      d.devices["fake-runtime"].push({ name: process.argv[2], udid: process.argv[3], state: "Shutdown", isAvailable: true });
      fs.writeFileSync(process.argv[1], JSON.stringify(d));
    ' "$devices" "$3" "$udid"
    echo "$udid" ;;
  "simctl uninstall")
    case "$FAKE_XCRUN_HANG" in
      all) exec sleep 600 ;;
      first) [ "$3" = FAKE-UDID ] && exec sleep 600 ;;
    esac ;;
  "simctl boot")
    node -e '
      const fs = require("fs");
      const d = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      for (const x of d.devices["fake-runtime"]) if (x.udid === process.argv[2]) x.state = "Booted";
      fs.writeFileSync(process.argv[1], JSON.stringify(d));
    ' "$devices" "$3" ;;
  "simctl delete")
    if [ "$FAKE_XCRUN_DELETE" = fail ]; then
      echo "Unable to delete device" >&2
      exit 1
    fi
    node -e '
      const fs = require("fs");
      const d = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      d.devices["fake-runtime"] = d.devices["fake-runtime"].filter((x) => x.udid !== process.argv[2]);
      fs.writeFileSync(process.argv[1], JSON.stringify(d));
    ' "$devices" "$3" ;;
  *) exit 0 ;;
esac
`;

const fakeXcodebuild = `#!/bin/sh
echo "xcodebuild $@" >> "$FAKE_DIR/calls"
if [ "$FAKE_XCODEBUILD" = timed ]; then
  node -e 'console.log("start " + Date.now())' >> "$FAKE_DIR/times"
  sleep 2
  node -e 'console.log("end " + Date.now())' >> "$FAKE_DIR/times"
fi
echo "Test Suite 'Selected tests' passed"
echo "Executed 1 test, with 0 failures"
case "$FAKE_XCODEBUILD" in
  pass | timed) exit 0 ;;
  hang) exec sleep 600 ;;
  abort) kill -ABRT $$ ;;
  abort-after-term)
    trap 'trap - ABRT; kill -ABRT $$' TERM
    while :; do sleep 0.1; done ;;
  fail-after-term)
    trap 'echo "** TEST EXECUTE FAILED **"; exit 65' TERM
    while :; do sleep 0.1; done ;;
esac
`;

// `ios.mjs test` takes its run lock with /usr/bin/lockf, which only macOS has, and the iOS UI tests
// only run on macOS. Elsewhere the tests that start a test run are skipped, not passed.
const macOnly = {
  skip: process.platform !== "darwin" && "ios.mjs test needs /usr/bin/lockf, which only macOS has",
};

const testName = "PiUITests/PairingTests/testPasteAndScanFeedPairing";

function withFakes(body) {
  const dir = fs.mkdtempSync(path.join(tmpdir(), "ios-test-"));
  try {
    for (const [name, content] of [
      ["xcrun", fakeXcrun],
      ["xcodebuild", fakeXcodebuild],
    ]) {
      fs.writeFileSync(path.join(dir, name), content, { mode: 0o755 });
    }
    return body(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function scriptEnv(dir, mode, extra = {}) {
  return {
    ...process.env,
    PATH: `${dir}${path.delimiter}${process.env.PATH ?? ""}`,
    FAKE_DIR: dir,
    FAKE_XCODEBUILD: mode,
    PI_IOS_FINISH_MS: "500",
    PI_IOS_TEST_LOCK: path.join(dir, "test.flock"),
    ...extra,
  };
}

function runScript(dir, args, mode = "pass", extra = {}) {
  return spawnSync("node", [script, ...args], {
    encoding: "utf8",
    timeout: 60_000,
    env: scriptEnv(dir, mode, extra),
  });
}

function runScriptAsync(dir, args, mode, extra = {}) {
  return new Promise((resolve) => {
    const child = spawn("node", [script, ...args], { env: scriptEnv(dir, mode, extra) });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("close", (status) => resolve({ status, output }));
  });
}

function runIos(mode) {
  return withFakes((dir) => runScript(dir, ["test", "--no-build", "--only", testName], mode));
}

const calls = (dir) =>
  fs.existsSync(path.join(dir, "calls"))
    ? fs.readFileSync(path.join(dir, "calls"), "utf8").split("\n").filter(Boolean)
    : [];

test("a second run reuses the worktree simulator and resets the app", macOnly, () => {
  withFakes((dir) => {
    const root = path.resolve(path.dirname(script), "..", "..", "..");
    for (let i = 0; i < 2; i += 1) {
      const result = runScript(dir, ["test", "--no-build", "--only", testName]);
      assert.equal(result.status, 0, result.stdout + result.stderr);
    }
    const all = calls(dir);
    const count = (prefix) => all.filter((line) => line.startsWith(prefix)).length;
    assert.equal(count("simctl create"), 1);
    assert.ok(all.some((line) => line.startsWith(`simctl create pi-ios-test ${root} `)));
    assert.equal(count("simctl delete"), 0);
    assert.equal(count("simctl shutdown"), 0);
    assert.equal(count("simctl boot FAKE-UDID"), 1);
    assert.equal(count("simctl bootstatus FAKE-UDID -b"), 1);
    assert.equal(count("simctl uninstall FAKE-UDID me.kirsteins.pi"), 2);
    assert.equal(count("simctl keychain FAKE-UDID reset"), 2);
    const resets = all.flatMap((line, i) =>
      line === "simctl keychain FAKE-UDID reset" ? [i] : [],
    );
    const builds = all.flatMap((line, i) => (line.startsWith("xcodebuild ") ? [i] : []));
    assert.equal(builds.length, 2);
    assert.ok(resets[0] < builds[0] && resets[1] < builds[1]);
  });
});

test("ipad runs on the worktree ipad simulator", macOnly, () => {
  withFakes((dir) => {
    const root = path.resolve(path.dirname(script), "..", "..", "..");
    const result = runScript(dir, ["test", "--ipad", "--no-build", "--only", testName]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const all = calls(dir);
    const creates = all.filter((line) => line.startsWith("simctl create"));
    assert.deepEqual(creates, [`simctl create pi-ios-test@ipad ${root} fake-pad fake-runtime`]);
    assert.ok(
      all.some(
        (line) => line.startsWith("xcodebuild ") && line.includes("-destination id=FAKE-UDID"),
      ),
    );
    const whole = runScript(dir, ["test", "--ipad", "--no-build"]);
    assert.equal(whole.status, 0, whole.stdout + whole.stderr);
    const last = calls(dir)
      .filter((line) => line.startsWith("xcodebuild "))
      .at(-1);
    const onlyArgs = last.split(" ").filter((arg) => arg.startsWith("-only-testing:"));
    assert.deepEqual(onlyArgs, ["-only-testing:PiUITests/GlassTests/testTabsAndSplitOnIPad"]);
    assert.ok(!last.includes("-skip-testing:"), last);
  });
});

test(
  "parallel test runs of one worktree take turns and a simulator that does not answer is replaced",
  macOnly,
  async () => {
    const args = ["test", "--no-build", "--only", testName];
    const dir = fs.mkdtempSync(path.join(tmpdir(), "ios-test-"));
    const fresh = () => {
      const sub = fs.mkdtempSync(path.join(dir, "case-"));
      for (const [name, content] of [
        ["xcrun", fakeXcrun],
        ["xcodebuild", fakeXcodebuild],
      ]) {
        fs.writeFileSync(path.join(sub, name), content, { mode: 0o755 });
      }
      return sub;
    };
    try {
      const turns = fresh();
      const both = await Promise.all([
        runScriptAsync(turns, args, "timed"),
        runScriptAsync(turns, args, "timed"),
      ]);
      for (const run of both) assert.equal(run.status, 0, run.output);
      const times = fs.readFileSync(path.join(turns, "times"), "utf8").trim().split("\n");
      assert.deepEqual(
        times.map((line) => line.split(" ")[0]),
        ["start", "end", "start", "end"],
      );
      const stamps = times.map((line) => Number(line.split(" ")[1]));
      assert.ok(stamps[2] >= stamps[1]);

      const killed = fresh();
      const holder = spawn("node", [script, ...args], {
        env: scriptEnv(killed, "timed"),
        stdio: "ignore",
      });
      const timesFile = path.join(killed, "times");
      const timeLines = () =>
        fs.existsSync(timesFile) ? fs.readFileSync(timesFile, "utf8").trim().split("\n") : [];
      const deadline = Date.now() + 20_000;
      while (!timeLines().some((line) => line.startsWith("start"))) {
        assert.ok(Date.now() < deadline, "the first run's xcodebuild started");
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      // The killed run's xcodebuild keeps running; the next run must wait for it, not for Node.
      process.kill(holder.pid, "SIGKILL");
      const after = await runScriptAsync(killed, args, "timed");
      assert.equal(after.status, 0, after.output);
      const settled = Date.now() + 5_000;
      while (timeLines().length < 4 && Date.now() < settled) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.deepEqual(
        timeLines().map((line) => line.split(" ")[0]),
        ["start", "end", "start", "end"],
      );

      const first = fresh();
      const replaced = runScript(first, args, "pass", {
        FAKE_XCRUN_HANG: "first",
        PI_IOS_SIMCTL_MS: "1000",
      });
      assert.equal(replaced.status, 0, replaced.stdout + replaced.stderr);
      const all = calls(first);
      const count = (line) => all.filter((entry) => entry === line).length;
      assert.equal(count("simctl shutdown FAKE-UDID"), 1);
      assert.equal(count("simctl delete FAKE-UDID"), 1);
      assert.equal(all.filter((entry) => entry.startsWith("simctl create")).length, 2);
      const builds = all.filter((entry) => entry.startsWith("xcodebuild "));
      assert.equal(builds.length, 1);
      assert.ok(builds[0].includes("id=FAKE-UDID-2"), builds[0]);

      const every = fresh();
      const failed = runScript(every, args, "pass", {
        FAKE_XCRUN_HANG: "all",
        PI_IOS_SIMCTL_MS: "1000",
      });
      assert.notEqual(failed.status, 0);
      assert.match(failed.stderr, /The new test simulator did not answer either\./);
      assert.equal(calls(every).filter((entry) => entry.startsWith("xcodebuild ")).length, 0);

      const stuck = fresh();
      const undeletable = runScript(stuck, args, "pass", {
        FAKE_XCRUN_HANG: "first",
        FAKE_XCRUN_DELETE: "fail",
        PI_IOS_SIMCTL_MS: "1000",
      });
      assert.notEqual(undeletable.status, 0);
      assert.match(
        undeletable.stderr,
        /Could not delete the test simulator FAKE-UDID\. Delete it with: xcrun simctl delete FAKE-UDID/,
      );
      const stuckCalls = calls(stuck);
      assert.equal(stuckCalls.filter((entry) => entry.startsWith("simctl create")).length, 1);
      assert.equal(
        stuckCalls.filter((entry) => entry === "simctl uninstall FAKE-UDID me.kirsteins.pi").length,
        1,
      );
      assert.equal(stuckCalls.filter((entry) => entry.startsWith("xcodebuild ")).length, 0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);

test("prune deletes only the simulators of removed worktrees", () => {
  withFakes((dir) => {
    const existing = fs.mkdtempSync(path.join(tmpdir(), "ios-prune-"));
    try {
      const device = (name, udid) => ({ name, udid, state: "Shutdown", isAvailable: true });
      fs.writeFileSync(
        path.join(dir, "devices.json"),
        JSON.stringify({
          devices: {
            "fake-runtime": [
              device(`pi-ios-test ${existing}`, "KEEP-UDID"),
              device(`pi-ios-test ${path.join(existing, "missing")}`, "GONE-UDID"),
              device("iPhone 17", "PHONE-UDID"),
            ],
          },
        }),
      );
      const result = runScript(dir, ["prune-simulators"]);
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.deepEqual(
        calls(dir).filter((line) => line.startsWith("simctl delete")),
        ["simctl delete GONE-UDID"],
      );
    } finally {
      fs.rmSync(existing, { recursive: true, force: true });
    }
  });
});

test("a test run first deletes the simulators of removed worktrees", macOnly, () => {
  withFakes((dir) => {
    const device = (name, udid) => ({ name, udid, state: "Shutdown", isAvailable: true });
    fs.writeFileSync(
      path.join(dir, "devices.json"),
      JSON.stringify({
        devices: {
          "fake-runtime": [
            device("pi-ios-test /nowhere/removed-worktree", "GONE-UDID"),
            device("pi-ios-test@26.3 /nowhere/removed-worktree", "GONE-RUNTIME-UDID"),
            device("pi-ios-test@ipad /nowhere/removed-worktree", "GONE-IPAD-UDID"),
            device("iPhone 17", "PHONE-UDID"),
          ],
        },
      }),
    );
    const result = runScript(dir, ["test", "--no-build", "--only", testName]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const all = calls(dir);
    assert.deepEqual(
      all.filter((line) => line.startsWith("simctl delete")),
      [
        "simctl delete GONE-UDID",
        "simctl delete GONE-RUNTIME-UDID",
        "simctl delete GONE-IPAD-UDID",
      ],
    );
    const lastDelete = all.lastIndexOf("simctl delete GONE-IPAD-UDID");
    const firstBuild = all.findIndex((line) => line.startsWith("xcodebuild "));
    assert.ok(lastDelete < firstBuild, "the stale simulators go before the tests run");
  });
});

test("a test run goes on when a stale simulator cannot be deleted", macOnly, () => {
  withFakes((dir) => {
    fs.writeFileSync(
      path.join(dir, "devices.json"),
      JSON.stringify({
        devices: {
          "fake-runtime": [
            {
              name: "pi-ios-test /nowhere/removed-worktree",
              udid: "GONE-UDID",
              state: "Shutdown",
              isAvailable: true,
            },
          ],
        },
      }),
    );
    const result = runScript(dir, ["test", "--no-build", "--only", testName], "pass", {
      FAKE_XCRUN_DELETE: "fail",
    });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.ok(calls(dir).some((line) => line.startsWith("xcodebuild ")));
  });
});

test("a passing run exits 0", macOnly, () => {
  assert.equal(runIos("pass").status, 0);
});

test("a hung xcodebuild after a passing summary is stopped and passes", macOnly, () => {
  assert.equal(runIos("hang").status, 0);
});

test("an xcodebuild that fails after the stop signal keeps its failing code", macOnly, () => {
  const result = runIos("fail-after-term");
  assert.notEqual(result.status, 0, result.stdout + result.stderr);
});

test("an xcodebuild that aborts after the stop signal is not stuck and fails", macOnly, () => {
  const result = runIos("abort-after-term");
  assert.notEqual(result.status, 0, result.stdout + result.stderr);
});

test("an xcodebuild that aborts before the watchdog fires fails", macOnly, () => {
  const result = runIos("abort");
  assert.notEqual(result.status, 0, result.stdout + result.stderr);
});

test("a jk branch condition limited to some files is a workflow problem", () => {
  const attributes = {
    isEnabled: true,
    containerFilePath: "apps/ios/Pi.xcworkspace",
    branchStartCondition: {
      source: { isAllMatch: false, patterns: [{ pattern: "jk", isPrefix: false }] },
      filesAndFoldersRule: null,
    },
    manualBranchStartCondition: { source: { isAllMatch: true, patterns: [] } },
    actions: [
      {
        actionType: "ARCHIVE",
        scheme: "Pi",
        platform: "IOS",
        buildDistributionAudience: "INTERNAL_ONLY",
      },
    ],
  };
  assert.deepEqual(workflowProblems(attributes), []);
  attributes.branchStartCondition.filesAndFoldersRule = {
    mode: "START_IF_ANY_FILE_MATCHES",
    matchers: [{ fileName: "README.md" }],
  };
  assert.deepEqual(workflowProblems(attributes), [
    "The workflow does not start on every push to jk (and only jk).",
  ]);
});

test("testflight stops when it cannot fetch the branch", () => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), "ios-testflight-fetch-"));
  try {
    const scripts = path.join(dir, "apps", "ios", "scripts");
    fs.mkdirSync(scripts, { recursive: true });
    const here = path.dirname(fileURLToPath(import.meta.url));
    for (const file of ["ios.mjs", "swift-tools.mjs"])
      fs.copyFileSync(path.join(here, file), path.join(scripts, file));
    const git = (...args) =>
      assert.equal(
        spawnSync("git", args, { cwd: dir, encoding: "utf8" }).status,
        0,
        args.join(" "),
      );
    git("init", "-q", "-b", "work");
    git("add", ".");
    git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "init");
    git("remote", "add", "origin", path.join(dir, "missing"));
    git("update-ref", "refs/remotes/origin/work", "HEAD");
    const result = spawnSync(process.execPath, [path.join(scripts, "ios.mjs"), "testflight"], {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, HOME: dir },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Could not fetch work from origin/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
