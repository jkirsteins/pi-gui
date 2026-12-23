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
      echo '{"runtimes":[{"isAvailable":true,"platform":"iOS","version":"26.3","identifier":"fake-runtime","supportedDeviceTypes":[{"productFamily":"iPhone","identifier":"fake-phone"},{"productFamily":"iPhone","name":"iPhone 18 Pro Max","identifier":"com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro-Max"},{"productFamily":"iPhone","name":"iPhone 18 Pro","identifier":"com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro"},{"productFamily":"iPad","name":"iPad Pro 13-inch (M5)","identifier":"com.apple.CoreSimulator.SimDeviceType.iPad-Pro-13-inch-M5-12GB"}]}]}'
    else
      cat "$devices"
    fi ;;
  "simctl create")
    udid=FAKE-UDID
    [ "$4" = "fake-phone" ] || udid="UDID-\${4##*.}"
    node -e '
      const fs = require("fs");
      const d = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      d.devices["fake-runtime"].push({ name: process.argv[2], udid: process.argv[3], state: "Shutdown", isAvailable: true });
      fs.writeFileSync(process.argv[1], JSON.stringify(d));
    ' "$devices" "$3" "$udid"
    echo "$udid" ;;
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
if [ -n "$TEST_RUNNER_PI_SCREENSHOT_DIR" ]; then
  mkdir -p "$TEST_RUNNER_PI_SCREENSHOT_DIR"
  case "$*" in
    *iPad*) names="01-approval 02-streaming 03-reply" ;;
    *) names="01-threads 02-streaming 03-approval 04-reply" ;;
  esac
  for name in $names; do echo png > "$TEST_RUNNER_PI_SCREENSHOT_DIR/$name.png"; done
fi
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

const fakeSips = `#!/bin/sh
echo "sips $@" >> "$FAKE_DIR/calls"
case "$*" in
  *"-s format"*)
    out=""; previous=""
    for arg in "$@"; do
      [ "$previous" = "--out" ] && out="$arg"
      previous="$arg"
    done
    input=""
    for arg in "$@"; do [ "$arg" = "--out" ] && break; input="$arg"; done
    cp "$input" "$out" ;;
  *)
    for file in "$@"; do :; done
    case "$file" in
      *APP_IPHONE_67*) size="1320 2868" ;;
      *APP_IPHONE_61*) size="1206 2622" ;;
      *) size="2064 2752" ;;
    esac
    set -- $size
    printf '%s\\n  pixelWidth: %s\\n  pixelHeight: %s\\n  hasAlpha: no\\n' "$file" "$1" "$2" ;;
esac
`;

const testName = "PiUITests/DemoTests/testThreadListMirrorsTheSidebar";

function withFakes(body) {
  const dir = fs.mkdtempSync(path.join(tmpdir(), "ios-test-"));
  try {
    for (const [name, content] of [
      ["xcrun", fakeXcrun],
      ["xcodebuild", fakeXcodebuild],
      ["sips", fakeSips],
    ]) {
      fs.writeFileSync(path.join(dir, name), content, { mode: 0o755 });
    }
    return body(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function runScript(dir, args, mode = "pass", extraEnv = {}) {
  return spawnSync("node", [script, ...args], {
    encoding: "utf8",
    timeout: 60_000,
    env: {
      ...process.env,
      PATH: `${dir}${path.delimiter}${process.env.PATH ?? ""}`,
      FAKE_DIR: dir,
      FAKE_XCODEBUILD: mode,
      PI_IOS_FINISH_MS: "500",
      ...extraEnv,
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

test("prune also deletes the screenshot simulators of removed worktrees", () => {
  withFakes((dir) => {
    const existing = fs.mkdtempSync(path.join(tmpdir(), "ios-prune-"));
    try {
      const device = (name, udid) => ({ name, udid, state: "Shutdown", isAvailable: true });
      fs.writeFileSync(
        path.join(dir, "devices.json"),
        JSON.stringify({
          devices: {
            "fake-runtime": [
              device(`pi-ios-shots iPhone 18 Pro Max ${existing}`, "KEEP-SHOTS"),
              device(
                `pi-ios-shots iPad Pro 13-inch (M5) ${path.join(existing, "missing")}`,
                "GONE-SHOTS",
              ),
              device(`pi-ios-test ${path.join(existing, "missing")}`, "GONE-TEST"),
              device("iPhone 17", "PHONE-UDID"),
            ],
          },
        }),
      );
      const result = runScript(dir, ["prune-simulators"]);
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.deepEqual(
        calls(dir)
          .filter((line) => line.startsWith("simctl delete"))
          .sort(),
        ["simctl delete GONE-SHOTS", "simctl delete GONE-TEST"],
      );
    } finally {
      fs.rmSync(existing, { recursive: true, force: true });
    }
  });
});

test("the screenshot command reuses its three simulators and runs only the store test", () => {
  withFakes((dir) => {
    const root = path.resolve(path.dirname(script), "..", "..", "..");
    const out = path.join(dir, "shots");
    for (let i = 0; i < 2; i += 1) {
      const result = runScript(dir, ["screenshots", "--no-build"], "pass", {
        PI_STORE_SCREENSHOTS_DIR: out,
      });
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.match(result.stdout, /ok: APP_IPAD_PRO_3GEN_129/);
    }
    const all = calls(dir);
    const creates = all.filter((line) => line.startsWith("simctl create"));
    assert.deepEqual(creates, [
      `simctl create pi-ios-shots iPhone 18 Pro Max ${root} com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro-Max fake-runtime`,
      `simctl create pi-ios-shots iPhone 18 Pro ${root} com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro fake-runtime`,
      `simctl create pi-ios-shots iPad Pro 13-inch (M5) ${root} com.apple.CoreSimulator.SimDeviceType.iPad-Pro-13-inch-M5-12GB fake-runtime`,
    ]);
    const udids = ["UDID-iPhone-18-Pro-Max", "UDID-iPhone-18-Pro", "UDID-iPad-Pro-13-inch-M5-12GB"];
    const builds = all.flatMap((line, index) =>
      line.startsWith("xcodebuild ") ? [[line, index]] : [],
    );
    assert.equal(builds.length, 6);
    builds.forEach(([line, index], run) => {
      const udid = udids[run % 3];
      assert.match(line, /^xcodebuild test-without-building /);
      assert.ok(line.includes(`-destination id=${udid}`), line);
      assert.ok(
        line.includes("-only-testing:PiUITests/StoreScreenshotTests/testCaptureStoreScreens"),
        line,
      );
      assert.equal(line.split("-only-testing:").length, 2);
      const before = all.slice(0, index);
      const lastIndex = (prefix) =>
        before.map((entry) => entry.startsWith(prefix)).lastIndexOf(true);
      assert.ok(lastIndex(`simctl ui ${udid} appearance light`) >= 0, "light appearance");
      assert.ok(lastIndex(`simctl status_bar ${udid} override --time 9:41`) >= 0, "status bar");
    });
    assert.equal(all.filter((line) => line.startsWith("simctl delete")).length, 0);
    assert.equal(all.filter((line) => line.startsWith("simctl create")).length, 3);
    assert.deepEqual(fs.readdirSync(path.join(out, "APP_IPAD_PRO_3GEN_129")).sort(), [
      "01-approval.jpg",
      "02-streaming.jpg",
      "03-reply.jpg",
    ]);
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
        buildDistributionAudience: "APP_STORE_ELIGIBLE",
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

test("an internal-only archive is a workflow problem", () => {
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
        buildDistributionAudience: "APP_STORE_ELIGIBLE",
      },
    ],
  };
  assert.deepEqual(workflowProblems(attributes), []);
  attributes.actions[0].buildDistributionAudience = "INTERNAL_ONLY";
  assert.deepEqual(workflowProblems(attributes), [
    "The workflow must have exactly one action: an iOS archive of scheme Pi for TestFlight and the App Store.",
  ]);
});

test("testflight stops when it cannot fetch the branch", () => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), "ios-testflight-fetch-"));
  try {
    const scripts = path.join(dir, "apps", "ios", "scripts");
    fs.mkdirSync(scripts, { recursive: true });
    const here = path.dirname(fileURLToPath(import.meta.url));
    for (const file of ["ios.mjs", "swift-tools.mjs", "asc.mjs", "store.mjs"])
      fs.copyFileSync(path.join(here, file), path.join(scripts, file));
    fs.mkdirSync(path.join(dir, "branding"));
    for (const file of ["brand.mjs", "brand.json"])
      fs.copyFileSync(
        path.join(here, "..", "..", "..", "branding", file),
        path.join(dir, "branding", file),
      );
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
