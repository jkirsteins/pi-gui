import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "ios.mjs");

const fakeXcrun = `#!/bin/sh
case "$1 $2" in
  "simctl list")
    if [ "$3" = "runtimes" ]; then
      echo '{"runtimes":[{"isAvailable":true,"platform":"iOS","version":"26.3","identifier":"fake-runtime","supportedDeviceTypes":[{"productFamily":"iPhone","identifier":"fake-phone"},{"productFamily":"iPhone","identifier":"com.apple.CoreSimulator.SimDeviceType.iPhone-SE-3rd-generation"},{"productFamily":"iPhone","identifier":"com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro-Max"}]}]}'
    elif [ -f "$FAKE_DIR/deleted" ]; then
      echo '{"devices":{}}'
    else
      echo '{"devices":{"fake-runtime":[{"udid":"FAKE-UDID"}]}}'
    fi ;;
  "simctl create") echo "$*" >> "$FAKE_DIR/calls.log"; echo FAKE-UDID ;;
  "simctl ui") echo "$*" >> "$FAKE_DIR/calls.log" ;;
  "simctl delete")
    echo "$*" >> "$FAKE_DIR/calls.log"
    if [ "\${FAKE_DELETE_STATUS:-0}" = "0" ]; then touch "$FAKE_DIR/deleted"; fi
    exit "\${FAKE_DELETE_STATUS:-0}" ;;
  *) exit 0 ;;
esac
`;

const fakeXcodebuild = `#!/bin/sh
echo "xcodebuild appearance=$TEST_RUNNER_PI_LAYOUT_APPEARANCE" >> "$FAKE_DIR/calls.log"
if [ -n "$FAKE_FAIL_RUN" ] && [ "$(grep -c '^xcodebuild' "$FAKE_DIR/calls.log")" = "$FAKE_FAIL_RUN" ]; then
  echo "Test Suite 'Selected tests' failed"
  echo "Executed 1 test, with 1 failure"
  exit 65
fi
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

function runIos(mode, { deleteStatus = "0", args = null, failRun = "", calls = null } = {}) {
  const dir = fs.mkdtempSync(path.join(tmpdir(), "ios-test-"));
  try {
    for (const [name, body] of [
      ["xcrun", fakeXcrun],
      ["xcodebuild", fakeXcodebuild],
    ]) {
      fs.writeFileSync(path.join(dir, name), body, { mode: 0o755 });
    }
    const result = spawnSync(
      "node",
      args ?? [
        script,
        "test",
        "--no-build",
        "--only",
        "PiUITests/DemoTests/testThreadListMirrorsTheSidebar",
      ],
      {
        encoding: "utf8",
        timeout: 60_000,
        env: {
          ...process.env,
          PATH: `${dir}${path.delimiter}${process.env.PATH ?? ""}`,
          FAKE_DIR: dir,
          FAKE_XCODEBUILD: mode,
          FAKE_DELETE_STATUS: deleteStatus,
          PI_IOS_FINISH_MS: "500",
          FAKE_FAIL_RUN: failRun,
        },
      },
    );
    const log = path.join(dir, "calls.log");
    if (calls)
      calls.push(
        ...(fs.existsSync(log) ? fs.readFileSync(log, "utf8").split("\n").filter(Boolean) : []),
      );
    return result;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("a passing run with a deleted simulator exits 0", () => {
  assert.equal(runIos("pass").status, 0);
});

test("a simulator that is not deleted fails the command", () => {
  const result = runIos("pass", { deleteStatus: "1" });
  assert.notEqual(result.status, 0, result.stdout + result.stderr);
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

test("layout runs four configurations, sets appearance and size, passes the appearance and deletes every simulator", () => {
  const calls = [];
  const result = runIos("pass", {
    args: [
      script,
      "layout",
      "--no-build",
      "--only",
      "PiUITests/LayoutTests/testScreensPaintTheTheme",
    ],
    calls,
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const se = "com.apple.CoreSimulator.SimDeviceType.iPhone-SE-3rd-generation";
  const max = "com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro-Max";
  const creates = calls.filter((c) => c.startsWith("simctl create")).map((c) => c.split(" ")[3]);
  assert.deepEqual(creates, [se, se, max, max]);
  const settings = calls
    .filter((c) => c.startsWith("simctl ui"))
    .map((c) => c.split(" ").slice(3).join(" "));
  assert.deepEqual(settings, [
    "appearance light",
    "content_size large",
    "appearance dark",
    "content_size accessibility-extra-large",
    "appearance light",
    "content_size accessibility-extra-large",
    "appearance dark",
    "content_size large",
  ]);
  assert.deepEqual(
    calls.filter((c) => c.startsWith("xcodebuild")),
    ["light", "dark", "light", "dark"].map((a) => `xcodebuild appearance=${a}`),
  );
  assert.equal(calls.filter((c) => c.startsWith("simctl delete")).length, 4);
});

test("layout exits 1 after it ran all four configurations when one fails", () => {
  const calls = [];
  const result = runIos("pass", { args: [script, "layout", "--no-build"], failRun: "2", calls });
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.equal(calls.filter((c) => c.startsWith("xcodebuild")).length, 4);
  assert.equal(calls.filter((c) => c.startsWith("simctl delete")).length, 4);
});
