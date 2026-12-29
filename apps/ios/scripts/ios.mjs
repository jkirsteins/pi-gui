#!/usr/bin/env node
// Builds, guards, lints and tests the iOS app. Usage: ios.mjs build | signing | record-app-attest | guardrails | lint | test [options] | simulator | prune-simulators | generate | view-cost | testflight | testflight-status. See apps/ios/README.md.
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import { once } from "node:events";
import fs from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureSwiftTools, swiftFormatVersion, swiftlintVersion } from "./swift-tools.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const iosDir = path.join(repoRoot, "apps", "ios");
const env = {
  ...process.env,
  PATH: `${path.join(homedir(), ".cargo", "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
};
const boltffiVersion = "0.32.1";
const boltffi = path.join(repoRoot, "target", "tools", "bin", "boltffi");

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

const stopSignal = "SIGTERM";
// The descriptor of the iOS test lock while a test run holds it; its children inherit it as fd 3.
let testLockFd;

// The 3 stdio entries, plus the test lock as fd 3 while a test run holds it.
function lockedStdio(stdio) {
  return testLockFd === undefined ? stdio : [...stdio, testLockFd];
}
const children = new Set();

function killChildren() {
  for (const child of children) child.kill("SIGTERM");
}

// Runs a command, streams its output and resolves with { code, output, stuck }.
// With `finish`, the command is killed `finish.ms` after its output first matches `finish.pattern`
// without having exited (xcodebuild sometimes hangs after the test summary). `stuck` is true only when
// the watchdog fired and the child ended by exactly the signal the watchdog sent. A child that exits with
// its own code, or ends by another signal (a crash), keeps a failing result.
function run(
  command,
  args,
  { cwd = repoRoot, extraEnv = {}, quiet = false, finish = null, timeoutMs = 0 } = {},
) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...env, ...extraEnv },
      stdio: lockedStdio(["pipe", "pipe", "pipe"]),
    });
    children.add(child);
    let output = "";
    let stopped = false;
    let timer = null;
    let timedOut = false;
    const limit = timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          child.kill("SIGKILL");
        }, timeoutMs)
      : null;
    const onData = (chunk) => {
      output += chunk;
      if (!quiet) process.stdout.write(chunk);
      if (finish && !timer && finish.pattern.test(output)) {
        timer = setTimeout(() => {
          stopped = true;
          child.kill(stopSignal);
        }, finish.ms);
      }
    };
    child.stdout.setEncoding("utf8").on("data", onData);
    child.stderr.setEncoding("utf8").on("data", onData);
    child.on("error", (error) => {
      children.delete(child);
      output += String(error);
      resolve({ code: 127, output, stuck: false });
    });
    child.on("close", (code, signal) => {
      children.delete(child);
      clearTimeout(timer);
      clearTimeout(limit);
      resolve({ code: code ?? 1, output, stuck: stopped && signal === stopSignal, timedOut });
    });
  });
}

async function must(command, args, options) {
  const result = await run(command, args, options);
  if (result.code !== 0) fail(`${command} ${args.join(" ")} failed with exit code ${result.code}`);
  return result;
}

function swiftWarningPattern(projectDir) {
  const dirs = new Set([projectDir, fs.realpathSync(projectDir)]);
  const escaped = [...dirs].map((dir) => dir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(
    `^(?:${escaped.join("|")})/(?:Pi|PiNotifications|PiUITests)/.+\\.swift:\\d+:\\d+: warning:`,
  );
}

// The first 7 characters of the commit being built: Xcode Cloud's CI_COMMIT, or else HEAD.
function gitCommit() {
  const full =
    process.env.CI_COMMIT ||
    spawnSync("git", ["rev-parse", "HEAD"], { cwd: repoRoot, encoding: "utf8" }).stdout.trim();
  return full.slice(0, 7);
}

// Writes generated/BuildInfo.xcconfig, which project.yml reads for the PiGitCommit Info.plist key.
// XcodeGen refuses a missing config file, so every xcodegen run needs it first.
export function writeBuildInfo(projectDir = iosDir) {
  const generated = path.join(projectDir, "generated");
  fs.mkdirSync(generated, { recursive: true });
  fs.writeFileSync(path.join(generated, "BuildInfo.xcconfig"), `PI_GIT_COMMIT = ${gitCommit()}\n`);
}

// Generates the Xcode project and builds the app and its UI tests for the simulator.
// Fails when xcodebuild fails and when the compiler warns about a Swift file of the app or its tests.
export async function buildApp(projectDir, derivedDataPath) {
  writeBuildInfo(projectDir);
  await must("xcodegen", ["generate", "--quiet"], { cwd: projectDir });
  const result = await run("xcodebuild", [
    "build-for-testing",
    "-project",
    path.join(projectDir, "Pi.xcodeproj"),
    "-scheme",
    "Pi",
    "-configuration",
    "Debug",
    "-destination",
    "generic/platform=iOS Simulator",
    "-derivedDataPath",
    derivedDataPath,
    "-skipPackagePluginValidation",
    "ARCHS=arm64",
    "ONLY_ACTIVE_ARCH=YES",
    "CODE_SIGN_IDENTITY=-",
    "CODE_SIGN_STYLE=Manual",
    "DEVELOPMENT_TEAM=",
  ]);
  const pattern = swiftWarningPattern(projectDir);
  const warnings = [...new Set(result.output.split("\n").filter((line) => pattern.test(line)))];
  if (result.code === 0 && warnings.length > 0) {
    process.stderr.write(`Swift warnings in the app or its tests:\n${warnings.join("\n")}\n`);
    return { code: 1, output: result.output };
  }
  return result;
}

// Makes the Swift types and the BoltFFI package of the core, with the device and simulator slices.
async function generateCore() {
  for (const target of ["aarch64-apple-ios", "aarch64-apple-ios-sim"]) {
    await must("rustup", ["target", "add", target]);
  }
  const installed = spawnSync(boltffi, ["--version"], { encoding: "utf8" });
  if (!(installed.stdout ?? "").includes(boltffiVersion)) {
    await must("cargo", [
      "install",
      "--locked",
      "boltffi_cli",
      "--version",
      boltffiVersion,
      "--root",
      path.join(repoRoot, "target", "tools"),
    ]);
  }
  const generated = path.join(iosDir, "generated");
  fs.rmSync(generated, { recursive: true, force: true });
  await must("cargo", [
    "run",
    "--locked",
    "-p",
    "pi-remote-core",
    "--bin",
    "codegen",
    "--features",
    "facet_typegen",
    "--",
    generated,
  ]);
  await must(boltffi, ["pack", "apple", "--release"], {
    cwd: path.join(repoRoot, "crates", "pi-remote-core"),
    extraEnv: { IPHONEOS_DEPLOYMENT_TARGET: "26.0" },
  });
}

// Streams a 50-entry thread through the core and prints what a view costs, in Rust and in Swift.
async function viewCost() {
  const out = path.join("target", "ios", "view-cost");
  await must(
    "cargo",
    [
      "test",
      "--locked",
      "--release",
      "-p",
      "pi-remote-core",
      "--test",
      "view_cost",
      "--",
      "--exact",
      "view_cost",
      "--nocapture",
    ],
    { extraEnv: { VIEW_COST_OUT: path.join(repoRoot, out, "view.bin") } },
  );
  await must("cargo", [
    "run",
    "--locked",
    "-p",
    "pi-remote-core",
    "--bin",
    "codegen",
    "--features",
    "facet_typegen",
    "--",
    out,
  ]);
  await must("swift", [
    "run",
    "-c",
    "release",
    "--package-path",
    path.join("apps", "ios", "tools", "view-cost"),
    "--scratch-path",
    path.join(out, "build"),
    "ViewCost",
    path.join(out, "view.bin"),
  ]);
}

// Makes the core, its bindings and the Xcode project (also run by Xcode Cloud after the clone).
async function generate() {
  await generateCore();
  writeBuildInfo();
  await must("xcodegen", ["generate", "--quiet"], { cwd: iosDir });
}

// Fails unless the built Info.plist at `plist` declares the remote-notification background mode.
export function requireBackgroundMode(plist) {
  const modes = spawnSync("plutil", ["-extract", "UIBackgroundModes", "json", "-o", "-", plist], {
    encoding: "utf8",
  });
  let parsed;
  try {
    parsed = JSON.parse(modes.stdout);
  } catch {
    parsed = undefined;
  }
  if (!Array.isArray(parsed) || !parsed.includes("remote-notification")) {
    fail("The built app does not declare the remote-notification background mode.");
  }
}

async function build() {
  await generateCore();
  const built = await buildApp(iosDir, path.join(repoRoot, "target", "ios"));
  if (built.code !== 0) fail("The app build failed.");
  const plist = path.join(
    repoRoot,
    "target",
    "ios",
    "Build",
    "Products",
    "Debug-iphonesimulator",
    "Pi.app",
    "Info.plist",
  );
  const read = (key) =>
    spawnSync("plutil", ["-extract", key, "raw", "-o", "-", plist], {
      encoding: "utf8",
    }).stdout.trim();
  if (read("CFBundleIdentifier") !== "me.kirsteins.pi")
    fail("The built app's bundle id is not me.kirsteins.pi.");
  if (read("NSCameraUsageDescription") === "")
    fail("The built app has no NSCameraUsageDescription.");
  requireBackgroundMode(plist);
  const commit = spawnSync("git", ["rev-parse", "HEAD"], {
    cwd: repoRoot,
    encoding: "utf8",
  }).stdout.trim();
  if (read("PiGitCommit") !== commit.slice(0, 7))
    fail(`The built app's PiGitCommit is "${read("PiGitCommit")}", not ${commit.slice(0, 7)}.`);
  process.stdout.write("ok: the app and its UI tests build\n");
}

// Generates the project and checks that only `Pi` signs, with the team and the App Attest entitlement.
async function signing() {
  if (!fs.existsSync(path.join(iosDir, "generated", "PiRemoteCore"))) await generateCore();
  writeBuildInfo();
  await must("xcodegen", ["generate", "--quiet"], { cwd: iosDir });
  const settings = async (target, configuration) => {
    const { output } = await must(
      "xcodebuild",
      [
        "-project",
        path.join(iosDir, "Pi.xcodeproj"),
        "-target",
        target,
        "-configuration",
        configuration,
        "-showBuildSettings",
      ],
      { quiet: true },
    );
    return (key) => output.match(new RegExp(`^\\s+${key} = (.*)$`, "m"))?.[1] ?? "";
  };
  const shared = "$(AppIdentifierPrefix)me.kirsteins.pi.shared";
  const expected = {
    Pi: {
      DEVELOPMENT_TEAM: "FN5YR78T7X",
      CODE_SIGN_STYLE: "Automatic",
      PRODUCT_BUNDLE_IDENTIFIER: "me.kirsteins.pi",
    },
    PiNotifications: {
      DEVELOPMENT_TEAM: "FN5YR78T7X",
      CODE_SIGN_STYLE: "Automatic",
      PRODUCT_BUNDLE_IDENTIFIER: "me.kirsteins.pi.notifications",
    },
    PiUITests: { DEVELOPMENT_TEAM: "" },
  };
  const entitlementFiles = {
    Pi: { Debug: "Pi/Pi.entitlements", Release: "Pi/PiRelease.entitlements" },
    PiNotifications: {
      Debug: "PiNotifications/PiNotifications.entitlements",
      Release: "PiNotifications/PiNotifications.entitlements",
    },
  };
  for (const [target, values] of Object.entries(expected)) {
    for (const configuration of ["Debug", "Release"]) {
      const read = await settings(target, configuration);
      const file = entitlementFiles[target]?.[configuration];
      const wantedValues = file ? { ...values, CODE_SIGN_ENTITLEMENTS: file } : values;
      for (const [key, value] of Object.entries(wantedValues)) {
        if (read(key) !== value)
          fail(`${target} ${configuration}: ${key} is "${read(key)}", expected "${value}".`);
      }
    }
  }
  for (const [file, wanted] of [
    [
      "Pi/Pi.entitlements",
      {
        "aps-environment": "development",
        "com.apple.developer.devicecheck.appattest-environment": "development",
        "keychain-access-groups": [shared],
      },
    ],
    [
      "Pi/PiRelease.entitlements",
      {
        "aps-environment": "production",
        "com.apple.developer.devicecheck.appattest-environment": "production",
        "keychain-access-groups": [shared],
      },
    ],
    ["PiNotifications/PiNotifications.entitlements", { "keychain-access-groups": [shared] }],
  ]) {
    const entitlements = path.join(iosDir, file);
    if (!fs.existsSync(entitlements)) fail(`apps/ios/${file} does not exist.`);
    const json = spawnSync("plutil", ["-convert", "json", "-o", "-", entitlements], {
      encoding: "utf8",
    });
    if (json.status !== 0) fail(`${file} is not a property list: ${json.stderr}`);
    const parsed = JSON.parse(json.stdout);
    const sorted = (object) =>
      JSON.stringify(
        Object.fromEntries(
          Object.keys(object)
            .sort()
            .map((key) => [key, object[key]]),
        ),
      );
    if (sorted(parsed) !== sorted(wanted))
      fail(`${file} holds ${sorted(parsed)}, expected ${sorted(wanted)}.`);
  }
  process.stdout.write(
    "ok: Pi and PiNotifications sign with team FN5YR78T7X and the shared keychain group, and Pi has the App Attest and push entitlements\n",
  );
}

const bundleId = "me.kirsteins.pi";
const base64UrlPattern = (length) => new RegExp(`^[A-Za-z0-9_-]{${length}}$`);

function fixtureError(fixture, startedAt) {
  if (typeof fixture !== "object" || fixture === null) return "the fixture is not an object";
  const fields = Object.keys(fixture).sort().join(",");
  if (fields !== "assertions,attestation,key,phone,recordedAt,room")
    return `the fixture has the fields ${fields}`;
  const bad = (name, value, length) =>
    typeof value === "string" && base64UrlPattern(length).test(value)
      ? null
      : `${name} is not ${length} base64url characters`;
  const proof = (name, entry) => {
    if (typeof entry !== "object" || entry === null) return `${name} is not an object`;
    return (
      bad(`${name}.nonce`, entry.nonce, 43) ??
      (typeof entry.object === "string" && /^[A-Za-z0-9_-]+$/.test(entry.object)
        ? null
        : `${name}.object is not base64url`)
    );
  };
  if (!Array.isArray(fixture.assertions) || fixture.assertions.length !== 2)
    return "the fixture has no two assertions";
  const recorded = Date.parse(fixture.recordedAt);
  if (!Number.isFinite(recorded) || recorded < startedAt - 5000)
    return "recordedAt is not from this run";
  return (
    bad("room", fixture.room, 43) ??
    bad("phone", fixture.phone, 22) ??
    bad("key", fixture.key, 43) ??
    proof("attestation", fixture.attestation) ??
    proof("assertions[0]", fixture.assertions[0]) ??
    proof("assertions[1]", fixture.assertions[1])
  );
}

// Signs `Pi` for one physical iPhone, installs it there, launches it in recorder mode and copies the
// App Attest fixture off the device. It never uninstalls anything and never touches another device.
async function recordAppAttest(argv) {
  const deviceAt = argv.indexOf("--device");
  const udid = deviceAt >= 0 ? argv[deviceAt + 1] : undefined;
  if (!udid) {
    process.stderr.write("usage: ios.mjs record-app-attest --device <udid>\n");
    process.exit(2);
  }
  const temp = fs.mkdtempSync(path.join(tmpdir(), "pi-record-app-attest-"));
  try {
    const listFile = path.join(temp, "devices.json");
    await run("xcrun", ["devicectl", "list", "devices", "--json-output", listFile], {
      quiet: true,
    });
    const devices = fs.existsSync(listFile)
      ? (JSON.parse(fs.readFileSync(listFile, "utf8")).result?.devices ?? [])
      : [];
    const device = devices.find(
      (d) => d.hardwareProperties?.udid === udid && d.hardwareProperties?.reality === "physical",
    );
    if (!device) {
      process.stderr.write(`${udid} is not a physical device that devicectl lists.\n`);
      process.exit(2);
    }
    const startedAt = Date.now();
    await generateCore();
    writeBuildInfo();
    await must("xcodegen", ["generate", "--quiet"], { cwd: iosDir });
    const derived = path.join(repoRoot, "target", "ios-device");
    await must("xcodebuild", [
      "build",
      "-project",
      path.join(iosDir, "Pi.xcodeproj"),
      "-scheme",
      "Pi",
      "-configuration",
      "Debug",
      "-destination",
      `id=${udid}`,
      "-derivedDataPath",
      derived,
      "-skipPackagePluginValidation",
      "-allowProvisioningUpdates",
    ]);
    const app = path.join(derived, "Build", "Products", "Debug-iphoneos", "Pi.app");
    await must("xcrun", ["devicectl", "device", "install", "app", "--device", udid, app]);
    const launch = await run("xcrun", [
      "devicectl",
      "device",
      "process",
      "launch",
      "--device",
      udid,
      "--terminate-existing",
      bundleId,
      "--record-app-attest",
    ]);
    if (/Locked/.test(launch.output)) {
      process.stderr.write(
        "Unlock the iPhone and keep it unlocked, then run this command again.\n",
      );
      process.exit(3);
    }
    if (
      /not (been )?(explicitly )?trusted|invalid code signature|profile has not been/i.test(
        launch.output,
      )
    ) {
      process.stderr.write(
        "The iPhone does not trust the developer yet: Settings > General > VPN & Device Management > Apple Development: Janis Kirsteins > Trust. Then run this command again.\n",
      );
      process.exit(3);
    }
    if (launch.code !== 0) fail("The app did not launch on the iPhone.");
    const copy = path.join(temp, "app-attest-fixture.json");
    let lastError = "no fixture copied yet";
    for (let waited = 0; waited <= 90_000; waited += 2000) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      fs.rmSync(copy, { force: true });
      const result = await run(
        "xcrun",
        [
          "devicectl",
          "device",
          "copy",
          "from",
          "--device",
          udid,
          "--domain-type",
          "appDataContainer",
          "--domain-identifier",
          bundleId,
          "--source",
          "Documents/app-attest-fixture.json",
          "--destination",
          copy,
        ],
        { quiet: true },
      );
      if (result.code !== 0 || !fs.existsSync(copy)) continue;
      let fixture;
      try {
        fixture = JSON.parse(fs.readFileSync(copy, "utf8"));
      } catch {
        lastError = "the fixture is not JSON";
        continue;
      }
      const problem = fixtureError(fixture, startedAt);
      if (problem) {
        lastError = problem;
        continue;
      }
      const target = path.join(repoRoot, "apps", "relay", "test", "fixtures", "app-attest.json");
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, `${JSON.stringify(fixture, null, 2)}\n`);
      process.stdout.write(`ok: the App Attest fixture is in ${path.relative(repoRoot, target)}\n`);
      return;
    }
    fail(`No App Attest fixture within 90 seconds: ${lastError}`);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

async function guardrails() {
  await build();
  const expected = {
    SWIFT_VERSION: "6.0",
    SWIFT_STRICT_CONCURRENCY: "complete",
    SWIFT_TREAT_WARNINGS_AS_ERRORS: "YES",
    GCC_TREAT_WARNINGS_AS_ERRORS: "YES",
  };
  for (const target of ["Pi", "PiNotifications", "PiUITests"]) {
    for (const configuration of ["Debug", "Release"]) {
      const { output } = await must(
        "xcodebuild",
        [
          "-project",
          path.join(iosDir, "Pi.xcodeproj"),
          "-target",
          target,
          "-configuration",
          configuration,
          "-showBuildSettings",
        ],
        { quiet: true },
      );
      for (const [key, value] of Object.entries(expected)) {
        const found = output.match(new RegExp(`^\\s+${key} = (.*)$`, "m"))?.[1];
        if (found !== value)
          fail(`${target} ${configuration}: ${key} is ${found ?? "unset"}, expected ${value}.`);
      }
    }
  }
  process.stdout.write("ok: the build settings of the three targets and both configurations\n");

  const temp = fs.mkdtempSync(path.join(tmpdir(), "pi-ios-guardrails-"));
  try {
    for (const name of ["project.yml", "Pi", "PiNotifications", "PiUITests"]) {
      fs.cpSync(path.join(iosDir, name), path.join(temp, name), { recursive: true });
    }
    fs.symlinkSync(path.join(iosDir, "generated"), path.join(temp, "generated"));
    const derived = path.join(repoRoot, "target", "ios-guardrails");
    const unused = "func guardrailProbe() { let unused = 1 }\n";
    const probes = [
      ["Pi", unused],
      ["PiNotifications", unused],
      ["PiUITests", unused],
      ["PiUITests", "import XCTest\nfunc guardrailProbe() { _ = XCUIApplication() }\n"],
    ];
    for (const [folder, source] of probes) {
      const file = path.join(temp, folder, "GuardrailProbe.swift");
      fs.writeFileSync(file, source);
      try {
        const result = await buildApp(temp, derived);
        if (result.code === 0) fail(`The probe in ${folder} did not fail the build.`);
        if (!result.output.includes("GuardrailProbe.swift"))
          fail(`The probe in ${folder} failed the build without naming the probe file.`);
      } finally {
        fs.rmSync(file, { force: true });
      }
      process.stdout.write(`ok: the probe in ${folder} fails the build\n`);
    }
    const clean = await buildApp(temp, derived);
    if (clean.code !== 0) fail("The copy without a probe did not build.");
    process.stdout.write("ok: the copy without a probe builds\n");
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

// Runs the pinned SwiftLint and swift-format over the app folder's Pi and PiUITests. Changes no file.
async function lint(appFolder) {
  const folder = path.resolve(appFolder ?? iosDir);
  const { swiftlint, swiftFormat } = await ensureSwiftTools();
  process.stdout.write(`SwiftLint ${swiftlintVersion} (${swiftlint})\n`);
  process.stdout.write(`swift-format ${swiftFormatVersion} (${swiftFormat})\n`);
  const sources = ["Pi", "PiNotifications", "PiUITests"].map((name) => path.join(folder, name));
  const lintResult = await run(swiftlint, [
    "lint",
    "--strict",
    "--quiet",
    "--no-cache",
    "--config",
    path.join(folder, ".swiftlint.yml"),
    ...sources,
  ]);
  const formatResult = await run(swiftFormat, [
    "lint",
    "--strict",
    "--recursive",
    "--configuration",
    path.join(folder, ".swift-format"),
    ...sources,
  ]);
  const skipped = [
    ...new Set(
      [...lintResult.output.matchAll(/Skipping enabled rule '([^']+)'/g)].map((m) => m[1]),
    ),
  ];
  if (skipped.length > 0) {
    process.stderr.write(`error: SwiftLint skipped enabled rules: ${skipped.join(", ")}\n`);
  }
  if (lintResult.code !== 0 || formatResult.code !== 0 || skipped.length > 0) process.exit(1);
  process.stdout.write("ok: SwiftLint and swift-format found nothing\n");
}

function newestRuntime() {
  const { stdout } = spawnSync("xcrun", ["simctl", "list", "runtimes", "-j"], {
    encoding: "utf8",
    stdio: lockedStdio(["ignore", "pipe", "pipe"]),
  });
  const version = (r) => r.version.split(".").map(Number);
  const usable = JSON.parse(stdout).runtimes.filter((r) => r.isAvailable && r.platform === "iOS");
  usable.sort((a, b) => {
    const [x, y] = [version(a), version(b)];
    for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
      if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
    }
    return 0;
  });
  return usable[0];
}

function runtimeFor(version) {
  if (!version) return newestRuntime();
  const { stdout } = spawnSync("xcrun", ["simctl", "list", "runtimes", "-j"], {
    encoding: "utf8",
    stdio: lockedStdio(["ignore", "pipe", "pipe"]),
  });
  const found = JSON.parse(stdout).runtimes.find(
    (r) =>
      r.isAvailable &&
      r.platform === "iOS" &&
      (r.version === version || r.version.startsWith(`${version}.`)),
  );
  if (!found) fail(`No iOS ${version} simulator runtime is installed.`);
  return found;
}

function newestDevice(version, family) {
  const runtime = runtimeFor(version);
  const device = runtime?.supportedDeviceTypes.find((d) => d.productFamily === family);
  if (!runtime || !device) fail(`No iOS runtime with an ${family} device type is installed.`);
  return { runtime: runtime.identifier, deviceType: device.identifier };
}

function parseTestArgs(argv) {
  const options = { noBuild: false, only: null, runtime: null, ipad: false, testEnv: {} };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--no-build") options.noBuild = true;
    else if (argv[i] === "--ipad") options.ipad = true;
    else if (argv[i] === "--only") options.only = argv[++i];
    else if (argv[i] === "--runtime")
      options.runtime = argv[++i] ?? fail("--runtime needs a version");
    else if (argv[i] === "--env") {
      const [name, ...rest] = (argv[++i] ?? "").split("=");
      if (!name) fail("--env needs NAME=VALUE");
      options.testEnv[`TEST_RUNNER_${name}`] = rest.join("=");
    } else fail(`Unknown option ${argv[i]}`);
  }
  return options;
}

function simulatorNameFor(runtime, ipad = false) {
  const parts = ["pi-ios-test", ...(ipad ? ["@ipad"] : []), ...(runtime ? [`@${runtime}`] : [])];
  return `${parts.join("")} ${repoRoot}`;
}
let simulatorHooks = false;

function installSimulatorHooks() {
  if (simulatorHooks) return;
  simulatorHooks = true;
  const onSignal = (signal) => {
    killChildren();
    process.exit(signal === "SIGINT" ? 130 : 143);
  };
  process.on("exit", killChildren);
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);
}

function listDevices() {
  const list = spawnSync("xcrun", ["simctl", "list", "devices", "-j"], {
    encoding: "utf8",
    stdio: lockedStdio(["ignore", "pipe", "pipe"]),
  });
  if (list.status !== 0) fail(`Could not list simulators: ${list.stderr}`);
  return Object.values(JSON.parse(list.stdout).devices).flat();
}

// Finds this worktree's simulator by name, or creates it, and boots it when it is not booted.
async function ensureSimulator(runtimeVersion = null, ipad = false) {
  const simulatorName = simulatorNameFor(runtimeVersion, ipad);
  let device = listDevices().find((d) => d.name === simulatorName && d.isAvailable !== false);
  let udid = device?.udid;
  if (!udid) {
    const { runtime, deviceType } = newestDevice(runtimeVersion, ipad ? "iPad" : "iPhone");
    const created = spawnSync("xcrun", ["simctl", "create", simulatorName, deviceType, runtime], {
      encoding: "utf8",
      stdio: lockedStdio(["ignore", "pipe", "pipe"]),
    });
    udid = created.stdout.trim();
    if (created.status !== 0 || !udid) fail(`Could not create a simulator: ${created.stderr}`);
    device = { state: "Shutdown" };
  }
  if (device.state !== "Booted") {
    spawnSync("xcrun", ["simctl", "boot", udid], {
      stdio: lockedStdio(["inherit", "inherit", "inherit"]),
    });
    await must("xcrun", ["simctl", "bootstatus", udid, "-b"], { quiet: true });
  }
  return udid;
}

// Removes the app and its keychain items, so each run starts unpaired. Returns false when the simulator
// did not answer: a simulator that stays booted for days can wedge, and every simctl call then hangs.
async function resetApp(udid) {
  const limit = { quiet: true, timeoutMs: Number(process.env.PI_IOS_SIMCTL_MS) || 60_000 };
  const steps = [
    ["terminate", bundleId],
    ["uninstall", bundleId],
    ["keychain", "reset"],
  ];
  for (const [command, arg] of steps) {
    const result = await run("xcrun", ["simctl", command, udid, arg], limit);
    if (result.timedOut) return false;
    if (command === "keychain" && result.code !== 0) {
      fail(`xcrun simctl keychain ${udid} reset failed with exit code ${result.code}`);
    }
  }
  return true;
}

// Deletes the worktree's simulator, so the next `ensureSimulator` creates a fresh one.
async function discardSimulator(udid) {
  process.stderr.write("The test simulator did not answer; replacing it.\n");
  await run("xcrun", ["simctl", "shutdown", udid], { quiet: true, timeoutMs: 30_000 });
  const deleted = await run("xcrun", ["simctl", "delete", udid], {
    quiet: true,
    timeoutMs: 60_000,
  });
  if (deleted.timedOut || deleted.code !== 0) {
    fail(
      `Could not delete the test simulator ${udid}. Delete it with: xcrun simctl delete ${udid}`,
    );
  }
}

// Runs the UI tests on the worktree's simulator, which stays for the next run. Resolves with the exit code.
async function runOnSimulator({ only, runtime, ipad, testEnv }) {
  installSimulatorHooks();
  let udid = await ensureSimulator(runtime, ipad);
  if (!(await resetApp(udid))) {
    await discardSimulator(udid);
    udid = await ensureSimulator(runtime, ipad);
    if (!(await resetApp(udid))) fail("The new test simulator did not answer either.");
  }
  const result = await run(
    "xcodebuild",
    [
      "test-without-building",
      "-project",
      path.join(iosDir, "Pi.xcodeproj"),
      "-scheme",
      "Pi",
      "-destination",
      `id=${udid}`,
      "-derivedDataPath",
      path.join(repoRoot, "target", "ios"),
      // Without --only, --ipad runs only the iPad test; the others find tabs as tab bar buttons.
      ...(only
        ? [`-only-testing:${only}`]
        : ipad
          ? ["-only-testing:PiUITests/GlassTests/testTabsAndSplitOnIPad"]
          : [
              "-skip-testing:PiUITests/DesktopE2ETests",
              "-skip-testing:PiUITests/GlassTests/testTabsAndSplitOnIPad",
            ]),
    ],
    {
      extraEnv: testEnv,
      finish: {
        pattern: /Test Suite 'Selected tests' (passed|failed)/,
        ms: Number(process.env.PI_IOS_FINISH_MS) || 120_000,
      },
    },
  );
  let code = result.code;
  if (result.stuck) {
    process.stderr.write("xcodebuild did not exit after the test summary and was stopped.\n");
    const passed = /Test Suite 'Selected tests' passed/.test(result.output);
    const failed =
      /\*\* TEST EXECUTE FAILED \*\*|Test Suite '[^']+' failed|Test Case '[^']+' failed/.test(
        result.output,
      );
    code = passed && !failed ? 0 : 1;
  }
  if (code === 0 && !/Executed [1-9]\d* tests?/.test(result.output)) {
    process.stderr.write("xcodebuild ran no test.\n");
    code = 1;
  }
  return code;
}

// Deletes the test simulators of worktrees that no longer exist. Every test run does this first, so
// a removed worktree's simulators go with the next run of any worktree; then a failed delete is
// only reported.
async function pruneSimulators({ strict = true } = {}) {
  const pattern = /^pi-ios-test(?:@[^ ]+)? (\/.*)$/;
  let failed = false;
  for (const device of listDevices()) {
    const match = pattern.exec(device.name);
    if (!match) continue;
    if (fs.existsSync(match[1])) continue;
    spawnSync("xcrun", ["simctl", "shutdown", device.udid]);
    const deleted = spawnSync("xcrun", ["simctl", "delete", device.udid]);
    if (deleted.status === 0) process.stdout.write(`deleted ${device.name}\n`);
    else {
      process.stderr.write(`Could not delete ${device.name}\n`);
      failed = true;
    }
  }
  if (failed && strict) process.exit(1);
}

// One worktree has one simulator and one derived data folder, so test runs of the worktree take turns.
// The lock is a kernel flock on a descriptor of this process, which every child of the run inherits as
// fd 3. It is free only when the last of them ends, also when this process is killed.
async function lockTests() {
  const lockFile = process.env.PI_IOS_TEST_LOCK || path.join(repoRoot, "target", "ios-test.flock");
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  testLockFd = fs.openSync(lockFile, "a");
  const stdio = ["ignore", "ignore", "inherit", testLockFd];
  if (spawnSync("/usr/bin/lockf", ["-s", "-t", "0", "3"], { stdio }).status !== 0) {
    process.stderr.write("Another iOS test run of this worktree is going; waiting for it.\n");
    const waited = spawnSync("/usr/bin/lockf", ["-s", "3"], { stdio });
    if (waited.status !== 0) {
      fail(`Could not take the iOS test lock: lockf exited with ${waited.status}`);
    }
  }
  const release = () => {
    if (testLockFd === undefined) return;
    fs.closeSync(testLockFd);
    testLockFd = undefined;
  };
  process.on("exit", release);
  return release;
}

// Starts the fake desktop of the FakeDesktop UI tests and resolves with its pairing. It ends when its
// stdin closes, so also when this process is killed. It does not get the test lock.
async function startFakeDesktop() {
  const args = ["--locked", "-p", "pi-remote-node", "--example", "fake_desktop"];
  await must("cargo", ["build", ...args]);
  const program = path.join(repoRoot, "target", "debug", "examples", "fake_desktop");
  const child = spawn(program, { stdio: ["pipe", "pipe", "inherit"] });
  child.on("exit", () => fail("The fake desktop ended."));
  const [line] = await once(child.stdout, "data");
  return String(line).trim();
}

async function test(argv) {
  const { noBuild, only, runtime, ipad, testEnv } = parseTestArgs(argv);
  const release = await lockTests();
  try {
    await pruneSimulators({ strict: false });
    if (!noBuild) await build();
    if (only ? /^PiUITests(\/FakeDesktop|$)/.test(only) : !ipad) {
      testEnv.TEST_RUNNER_PI_FAKE_DESKTOP_PAIRING = await startFakeDesktop();
    }
    process.exitCode = await runOnSimulator({ only, runtime, ipad, testEnv });
  } finally {
    release();
  }
  process.exit(process.exitCode);
}

// Makes sure the simulator exists and is booted, and prints its UDID.
async function simulator(argv) {
  let runtime = null;
  let ipad = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--runtime") runtime = argv[++i] ?? fail("--runtime needs a version");
    else if (argv[i] === "--ipad") ipad = true;
    else fail(`Unknown option ${argv[i]}`);
  }
  process.stdout.write(`${await ensureSimulator(runtime, ipad)}\n`);
}

const ascAppId = "6848133447";
const ascKeyId = process.env.ASC_KEY_ID ?? "3VV9UBJX9L";
const ascIssuerId = process.env.ASC_ISSUER_ID ?? "7c4a2934-306b-4167-b087-30af3e9dea1c";
const ascKeyPath = path.join(
  homedir(),
  ".appstoreconnect",
  "private_keys",
  `AuthKey_${ascKeyId}.p8`,
);
function requireAscKey() {
  if (!fs.existsSync(ascKeyPath)) fail(`The App Store Connect API key is missing: ${ascKeyPath}`);
}

// Calls the App Store Connect API with an ES256 token made from the key file. Prints no key material.
async function ascRequest(method, apiPath, body, { allow404 = false } = {}) {
  requireAscKey();
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const head = `${encode({ alg: "ES256", kid: ascKeyId, typ: "JWT" })}.${encode({
    iss: ascIssuerId,
    iat: now,
    exp: now + 1200,
    aud: "appstoreconnect-v1",
  })}`;
  const signature = crypto
    .sign("sha256", Buffer.from(head), {
      key: crypto.createPrivateKey(fs.readFileSync(ascKeyPath)),
      dsaEncoding: "ieee-p1363",
    })
    .toString("base64url");
  const url = apiPath.startsWith("https://")
    ? apiPath
    : `https://api.appstoreconnect.apple.com${apiPath}`;
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${head}.${signature}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (allow404 && response.status === 404) return null;
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    const details = (json.errors ?? []).map((error) => error.detail).join("; ");
    fail(`App Store Connect answered ${response.status} for ${method} ${apiPath}: ${details}`);
  }
  return json;
}

const ascGet = (apiPath) => ascRequest("GET", apiPath);

async function ascAll(apiPath) {
  const items = [];
  for (let next = apiPath; next;) {
    const page = await ascGet(next);
    items.push(...(page.data ?? []));
    next = page.links?.next;
  }
  return items;
}

// Reads the workflow whose id apps/ios/xcode-cloud.json names. Never looks it up by name.
async function findWorkflow() {
  const { workflowId } = JSON.parse(fs.readFileSync(path.join(iosDir, "xcode-cloud.json"), "utf8"));
  const apiPath = `/v1/ciWorkflows/${workflowId}?fields[ciWorkflows]=name,isEnabled,containerFilePath,branchStartCondition,manualBranchStartCondition,actions`;
  const response = await ascRequest("GET", apiPath, undefined, { allow404: true });
  if (response === null)
    fail(`Xcode Cloud workflow ${workflowId} from apps/ios/xcode-cloud.json was not found.`);
  return { workflow: workflowId, attributes: response.data.attributes };
}

// One text per difference from the agreed workflow setup; empty when it matches.
export function workflowProblems(attributes) {
  const problems = [];
  if (attributes.isEnabled !== true) problems.push("The workflow is not enabled.");
  if (attributes.containerFilePath !== "apps/ios/Pi.xcworkspace")
    problems.push(
      `The workflow's container is ${attributes.containerFilePath}, not apps/ios/Pi.xcworkspace.`,
    );
  const branch = attributes.branchStartCondition?.source;
  if (
    branch?.isAllMatch !== false ||
    attributes.branchStartCondition?.filesAndFoldersRule != null ||
    JSON.stringify(branch?.patterns) !== JSON.stringify([{ pattern: "jk", isPrefix: false }])
  )
    problems.push("The workflow does not start on every push to jk (and only jk).");
  if (attributes.manualBranchStartCondition?.source?.isAllMatch !== true)
    problems.push("The workflow cannot be started by hand on any branch.");
  const actions = attributes.actions ?? [];
  const [action] = actions;
  if (
    actions.length !== 1 ||
    action.actionType !== "ARCHIVE" ||
    action.scheme !== "Pi" ||
    action.platform !== "IOS" ||
    action.buildDistributionAudience !== "INTERNAL_ONLY"
  )
    problems.push(
      "The workflow must have exactly one action: an iOS archive of scheme Pi for internal testing only.",
    );
  return problems;
}

async function checkedWorkflow() {
  const found = await findWorkflow();
  const problems = workflowProblems(found.attributes);
  if (problems.length > 0) fail(problems.join("\n"));
  return found.workflow;
}

const buildDetailPath = (id) =>
  `/v1/builds/${id}?include=buildBetaDetail&fields[builds]=version,processingState&fields[buildBetaDetails]=internalBuildState`;

function buildStates(result) {
  const detail = (result.included ?? []).find((item) => item.type === "buildBetaDetails");
  return {
    version: result.data.attributes.version,
    processingState: result.data.attributes.processingState,
    internalState: detail?.attributes?.internalBuildState,
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function gitOut(args) {
  return spawnSync("git", args, { cwd: repoRoot, encoding: "utf8" }).stdout.trim();
}

// Starts the Xcode Cloud workflow TestFlight on the pushed HEAD and waits until the build is available to internal testers.
async function testflight() {
  if (gitOut(["status", "--porcelain", "--untracked-files=no"]) !== "")
    fail("Commit your changes first.");
  const branch = gitOut(["rev-parse", "--abbrev-ref", "HEAD"]);
  if (branch === "HEAD") fail("Check out a branch first.");
  const fetched = spawnSync("git", ["fetch", "origin", branch], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  if (fetched.status !== 0)
    fail(
      `Could not fetch ${branch} from origin, so the pushed commit is unknown: ${(fetched.stderr ?? "").trim()}`,
    );
  const head = gitOut(["rev-parse", "HEAD"]);
  if (head !== gitOut(["rev-parse", `origin/${branch}`]))
    fail(`Push ${branch} first: Xcode Cloud builds what GitHub has.`);
  const workflow = await checkedWorkflow();
  const repository = (
    await ascGet(
      `/v1/ciWorkflows/${workflow}/repository?fields[scmRepositories]=ownerName,repositoryName`,
    )
  ).data;
  if (!repository) fail("The Xcode Cloud workflow has no repository.");
  const references = await ascAll(
    `/v1/scmRepositories/${repository.id}/gitReferences?fields[scmGitReferences]=name,kind,isDeleted&limit=200`,
  );
  const reference = references.find(
    (item) =>
      item.attributes.kind === "BRANCH" &&
      item.attributes.name === branch &&
      !item.attributes.isDeleted,
  );
  if (!reference)
    fail(`Xcode Cloud does not list branch ${branch} yet. Wait a minute and run this again.`);
  const started = await ascRequest("POST", "/v1/ciBuildRuns", {
    data: {
      type: "ciBuildRuns",
      relationships: {
        workflow: { data: { type: "ciWorkflows", id: workflow } },
        sourceBranchOrTag: { data: { type: "scmGitReferences", id: reference.id } },
      },
    },
  });
  const run = started.data.id;
  process.stdout.write(`started Xcode Cloud build ${started.data.attributes?.number ?? run}\n`);
  let progress = "";
  const deadline = Date.now() + 90 * 60_000;
  let result;
  for (;;) {
    result = (
      await ascGet(
        `/v1/ciBuildRuns/${run}?fields[ciBuildRuns]=number,executionProgress,completionStatus,sourceCommit`,
      )
    ).data;
    if (result.attributes.executionProgress !== progress) {
      progress = result.attributes.executionProgress;
      process.stdout.write(`${progress}\n`);
    }
    if (progress === "COMPLETE") break;
    if (Date.now() > deadline) fail("The Xcode Cloud build did not finish in 90 minutes.");
    await sleep(30_000);
  }
  if (result.attributes.completionStatus !== "SUCCEEDED") {
    const lines = [];
    for (const action of await ascAll(`/v1/ciBuildRuns/${run}/actions`)) {
      for (const issue of await ascAll(`/v1/ciBuildActions/${action.id}/issues`))
        lines.push(issue.attributes.message);
    }
    fail(`The Xcode Cloud build ${result.attributes.completionStatus}:\n${lines.join("\n")}`);
  }
  if (result.attributes.sourceCommit?.commitSha !== head)
    fail(`The Xcode Cloud build is of ${result.attributes.sourceCommit?.commitSha}, not ${head}.`);
  const builds = (await ascGet(`/v1/ciBuildRuns/${run}/builds`)).data ?? [];
  if (builds.length !== 1) fail(`The Xcode Cloud build made ${builds.length} builds, expected 1.`);
  const buildDeadline = Date.now() + 60 * 60_000;
  for (;;) {
    const states = buildStates(await ascGet(buildDetailPath(builds[0].id)));
    if (["INVALID", "FAILED"].includes(states.processingState))
      fail(
        `Build ${states.version} is ${states.processingState}. See /v1/apps/${ascAppId}/buildUploads.`,
      );
    if (states.processingState === "VALID" && states.internalState !== "PROCESSING") {
      if (states.internalState !== "IN_BETA_TESTING")
        fail(
          `Build ${states.version} is ${states.internalState} for internal testers, not IN_BETA_TESTING.`,
        );
      process.stdout.write(
        `ok: Xcode Cloud build ${result.attributes.number} uploaded build ${states.version}; it is IN_BETA_TESTING for internal testers.\n`,
      );
      return;
    }
    if (Date.now() > buildDeadline)
      fail("App Store Connect did not finish processing in 60 minutes.");
    await sleep(30_000);
  }
}

// Fails unless the newest successful Xcode Cloud build of the app is processed, available to internal testers and from the app's current code.
async function testflightStatus() {
  const workflow = await checkedWorkflow();
  const run = (
    await ascGet(
      `/v1/ciWorkflows/${workflow}/buildRuns?sort=-number&limit=20&fields[ciBuildRuns]=number,completionStatus,sourceCommit`,
    )
  ).data.find((item) => item.attributes.completionStatus === "SUCCEEDED");
  if (!run) fail(`No successful run of Xcode Cloud workflow ${workflow} yet.`);
  const commit = run.attributes.sourceCommit?.commitSha ?? "";
  if (spawnSync("git", ["cat-file", "-e", `${commit}^{commit}`], { cwd: repoRoot }).status !== 0)
    fail(`Run git fetch: commit ${commit} is not here.`);
  const paths = [
    "apps/ios/Pi",
    "apps/ios/project.yml",
    "crates/pi-remote-core",
    "crates/pi-remote-protocol",
  ];
  if (
    spawnSync("git", ["diff", "--quiet", commit, "HEAD", "--", ...paths], { cwd: repoRoot })
      .status !== 0
  )
    fail(
      `The newest successful run built ${commit}, and the app changed since in: ${gitOut([
        "diff",
        "--name-only",
        commit,
        "HEAD",
        "--",
        ...paths,
      ])
        .split("\n")
        .join(", ")}`,
    );
  const builds = (await ascGet(`/v1/ciBuildRuns/${run.id}/builds`)).data ?? [];
  if (builds.length !== 1)
    fail(`Xcode Cloud build ${run.attributes.number} made ${builds.length} builds.`);
  const states = buildStates(await ascGet(buildDetailPath(builds[0].id)));
  if (states.processingState !== "VALID")
    fail(`Build ${states.version} is ${states.processingState}, not VALID.`);
  if (states.internalState !== "IN_BETA_TESTING")
    fail(
      `Build ${states.version} is ${states.internalState} for internal testers, not IN_BETA_TESTING.`,
    );
  process.stdout.write(
    `ok: Xcode Cloud build ${run.attributes.number} (build ${states.version}, commit ${commit}) is VALID and IN_BETA_TESTING for internal testers\n`,
  );
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (command === "build") await build();
  else if (command === "signing") await signing();
  else if (command === "record-app-attest") await recordAppAttest(rest);
  else if (command === "guardrails") await guardrails();
  else if (command === "lint") await lint(rest[0]);
  else if (command === "test") await test(rest);
  else if (command === "simulator") await simulator(rest);
  else if (command === "prune-simulators") await pruneSimulators();
  else if (command === "generate") await generate();
  else if (command === "view-cost") await viewCost();
  else if (command === "testflight") await testflight();
  else if (command === "testflight-status") await testflightStatus();
  else
    fail(
      "usage: ios.mjs build | signing | record-app-attest --device <udid> | guardrails | lint [<app folder>] | test [--no-build] [--only <Target/Class/test>] [--runtime <version>] [--ipad] [--env NAME=VALUE]... | simulator [--runtime <version>] [--ipad] | prune-simulators | generate | view-cost | testflight | testflight-status",
    );
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
