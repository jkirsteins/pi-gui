import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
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
    node -e '
      const fs = require("fs");
      const d = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      d.devices["fake-runtime"].push({ name: process.argv[2], udid: "FAKE-UDID", state: "Shutdown", isAvailable: true });
      fs.writeFileSync(process.argv[1], JSON.stringify(d));
    ' "$devices" "$3"
    echo FAKE-UDID ;;
  "simctl boot")
    node -e '
      const fs = require("fs");
      const d = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      for (const x of d.devices["fake-runtime"]) if (x.udid === process.argv[2]) x.state = "Booted";
      fs.writeFileSync(process.argv[1], JSON.stringify(d));
    ' "$devices" "$3" ;;
  "simctl delete")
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
echo "Test Suite 'Selected tests' passed"
echo "Executed 1 test, with 0 failures"
case "$FAKE_XCODEBUILD" in
  pass) exit 0 ;;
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

const testName = "PiUITests/DemoTests/testThreadListMirrorsTheSidebar";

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

function runScript(dir, args, mode = "pass") {
  return spawnSync("node", [script, ...args], {
    encoding: "utf8",
    timeout: 60_000,
    env: {
      ...process.env,
      PATH: `${dir}${path.delimiter}${process.env.PATH ?? ""}`,
      FAKE_DIR: dir,
      FAKE_XCODEBUILD: mode,
      PI_IOS_FINISH_MS: "500",
    },
  });
}

function runIos(mode) {
  return withFakes((dir) => runScript(dir, ["test", "--no-build", "--only", testName], mode));
}

const calls = (dir) =>
  fs.existsSync(path.join(dir, "calls"))
    ? fs.readFileSync(path.join(dir, "calls"), "utf8").split("\n").filter(Boolean)
    : [];

test("a second run reuses the worktree simulator and resets the app", () => {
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

test("ipad runs on the worktree ipad simulator", () => {
  withFakes((dir) => {
    const root = path.resolve(path.dirname(script), "..", "..", "..");
    const result = runScript(dir, ["test", "--ipad", "--no-build", "--only", testName]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const all = calls(dir);
    const creates = all.filter((line) => line.startsWith("simctl create"));
    assert.deepEqual(creates, [`simctl create pi-ios-test@ipad ${root} fake-pad fake-runtime`]);
    assert.ok(all.some((line) => line.startsWith("xcodebuild ") && line.includes("-destination id=FAKE-UDID")));
  });
});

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

test("a passing run exits 0", () => {
  assert.equal(runIos("pass").status, 0);
});

test("a hung xcodebuild after a passing summary is stopped and passes", () => {
  assert.equal(runIos("hang").status, 0);
});

test("an xcodebuild that fails after the stop signal keeps its failing code", () => {
  const result = runIos("fail-after-term");
  assert.notEqual(result.status, 0, result.stdout + result.stderr);
});

test("an xcodebuild that aborts after the stop signal is not stuck and fails", () => {
  const result = runIos("abort-after-term");
  assert.notEqual(result.status, 0, result.stdout + result.stderr);
});

test("an xcodebuild that aborts before the watchdog fires fails", () => {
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
