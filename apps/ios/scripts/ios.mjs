#!/usr/bin/env node
// Builds, guards, lints and tests the iOS app. Usage: ios.mjs build | signing | record-app-attest | guardrails | lint | test [options] | generate | testflight | testflight-status. See apps/ios/README.md.
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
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
const children = new Set();

function killChildren() {
  for (const child of children) child.kill("SIGTERM");
}

// Runs a command, streams its output and resolves with { code, output, stuck }.
// With `finish`, the command is killed `finish.ms` after its output first matches `finish.pattern`
// without having exited (xcodebuild sometimes hangs after the test summary). `stuck` is true only when
// the watchdog fired and the child ended by exactly the signal the watchdog sent. A child that exits with
// its own code, or ends by another signal (a crash), keeps a failing result.
function run(command, args, { cwd = repoRoot, extraEnv = {}, quiet = false, finish = null } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env: { ...env, ...extraEnv } });
    children.add(child);
    let output = "";
    let stopped = false;
    let timer = null;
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
      resolve({ code: code ?? 1, output, stuck: stopped && signal === stopSignal });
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
  return new RegExp(`^(?:${escaped.join("|")})/(?:Pi|PiUITests)/.+\\.swift:\\d+:\\d+: warning:`);
}

// Generates the Xcode project and builds the app and its UI tests for the simulator.
// Fails when xcodebuild fails and when the compiler warns about a Swift file of the app or its tests.
export async function buildApp(projectDir, derivedDataPath) {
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
    extraEnv: { IPHONEOS_DEPLOYMENT_TARGET: "18.0" },
  });
}

// Makes the core, its bindings and the Xcode project (also run by Xcode Cloud after the clone).
async function generate() {
  await generateCore();
  await must("xcodegen", ["generate", "--quiet"], { cwd: iosDir });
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
  process.stdout.write("ok: the app and its UI tests build\n");
}

// Generates the project and checks that only `Pi` signs, with the team and the App Attest entitlement.
async function signing() {
  if (!fs.existsSync(path.join(iosDir, "generated", "PiRemoteCore"))) await generateCore();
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
  const expected = {
    Pi: {
      DEVELOPMENT_TEAM: "FN5YR78T7X",
      CODE_SIGN_STYLE: "Automatic",
      PRODUCT_BUNDLE_IDENTIFIER: "me.kirsteins.pi",
    },
    PiUITests: { DEVELOPMENT_TEAM: "" },
  };
  const entitlementFiles = { Debug: "Pi/Pi.entitlements", Release: "Pi/PiRelease.entitlements" };
  for (const [target, values] of Object.entries(expected)) {
    for (const configuration of ["Debug", "Release"]) {
      const read = await settings(target, configuration);
      const wantedValues =
        target === "Pi"
          ? { ...values, CODE_SIGN_ENTITLEMENTS: entitlementFiles[configuration] }
          : values;
      for (const [key, value] of Object.entries(wantedValues)) {
        if (read(key) !== value)
          fail(`${target} ${configuration}: ${key} is "${read(key)}", expected "${value}".`);
      }
    }
  }
  for (const [file, environment] of [
    ["Pi.entitlements", "development"],
    ["PiRelease.entitlements", "production"],
  ]) {
    const entitlements = path.join(iosDir, "Pi", file);
    if (!fs.existsSync(entitlements)) fail(`apps/ios/Pi/${file} does not exist.`);
    const json = spawnSync("plutil", ["-convert", "json", "-o", "-", entitlements], {
      encoding: "utf8",
    });
    if (json.status !== 0) fail(`${file} is not a property list: ${json.stderr}`);
    const found = JSON.stringify(JSON.parse(json.stdout));
    const wanted = JSON.stringify({
      "com.apple.developer.devicecheck.appattest-environment": environment,
    });
    if (found !== wanted) fail(`${file} holds ${found}, expected ${wanted}.`);
  }
  process.stdout.write("ok: only Pi signs, with team FN5YR78T7X and the App Attest entitlement\n");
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
  for (const target of ["Pi", "PiUITests"]) {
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
  process.stdout.write("ok: the build settings of both targets and both configurations\n");

  const temp = fs.mkdtempSync(path.join(tmpdir(), "pi-ios-guardrails-"));
  try {
    for (const name of ["project.yml", "Pi", "PiUITests"]) {
      fs.cpSync(path.join(iosDir, name), path.join(temp, name), { recursive: true });
    }
    fs.symlinkSync(path.join(iosDir, "generated"), path.join(temp, "generated"));
    const derived = path.join(repoRoot, "target", "ios-guardrails");
    const unused = "func guardrailProbe() { let unused = 1 }\n";
    const probes = [
      ["Pi", unused],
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
  const sources = [path.join(folder, "Pi"), path.join(folder, "PiUITests")];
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
  if (lintResult.code !== 0 || formatResult.code !== 0) process.exit(1);
  process.stdout.write("ok: SwiftLint and swift-format found nothing\n");
}

function newestPhone() {
  const { stdout } = spawnSync("xcrun", ["simctl", "list", "runtimes", "-j"], { encoding: "utf8" });
  const version = (r) => r.version.split(".").map(Number);
  const usable = JSON.parse(stdout).runtimes.filter((r) => r.isAvailable && r.platform === "iOS");
  usable.sort((a, b) => {
    const [x, y] = [version(a), version(b)];
    for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
      if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
    }
    return 0;
  });
  const runtime = usable[0];
  const phone = runtime?.supportedDeviceTypes.find((d) => d.productFamily === "iPhone");
  if (!runtime || !phone) fail("No iOS runtime with an iPhone device type is installed.");
  return { runtime: runtime.identifier, deviceType: phone.identifier };
}

async function test(argv) {
  let noBuild = false;
  let only = null;
  const testEnv = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--no-build") noBuild = true;
    else if (argv[i] === "--only") only = argv[++i];
    else if (argv[i] === "--env") {
      const [name, ...rest] = (argv[++i] ?? "").split("=");
      if (!name) fail("--env needs NAME=VALUE");
      testEnv[`TEST_RUNNER_${name}`] = rest.join("=");
    } else fail(`Unknown option ${argv[i]}`);
  }
  if (!noBuild) await build();

  const { runtime, deviceType } = newestPhone();
  const name = `pi-ios-test-${process.pid}`;
  const created = spawnSync("xcrun", ["simctl", "create", name, deviceType, runtime], {
    encoding: "utf8",
  });
  const udid = created.stdout.trim();
  if (created.status !== 0 || !udid) fail(`Could not create a simulator: ${created.stderr}`);
  let deleted = null;
  const cleanup = () => {
    if (deleted !== null) return deleted;
    spawnSync("xcrun", ["simctl", "shutdown", udid]);
    spawnSync("xcrun", ["simctl", "delete", udid]);
    const list = spawnSync("xcrun", ["simctl", "list", "devices", "-j"], { encoding: "utf8" });
    deleted = list.status === 0 && !list.stdout.includes(udid);
    if (!deleted) process.stderr.write(`The simulator ${udid} was not deleted.\n`);
    return deleted;
  };
  const onSignal = (signal) => {
    killChildren();
    cleanup();
    process.exit(signal === "SIGINT" ? 130 : 143);
  };
  process.on("exit", killChildren);
  process.on("exit", cleanup);
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  let code = 1;
  try {
    spawnSync("xcrun", ["simctl", "boot", udid], { stdio: "inherit" });
    await must("xcrun", ["simctl", "bootstatus", udid, "-b"], { quiet: true });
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
        only ? `-only-testing:${only}` : "-skip-testing:PiUITests/DesktopE2ETests",
      ],
      {
        extraEnv: testEnv,
        finish: {
          pattern: /Test Suite 'Selected tests' (passed|failed)/,
          ms: Number(process.env.PI_IOS_FINISH_MS) || 120_000,
        },
      },
    );
    code = result.code;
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
  } finally {
    if (!cleanup()) code = 1;
  }
  process.exit(code);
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
const teamId = "FN5YR78T7X";

function requireAscKey() {
  if (!fs.existsSync(ascKeyPath)) fail(`The App Store Connect API key is missing: ${ascKeyPath}`);
}

// Reads one App Store Connect API path with an ES256 token made from the key file. Prints no key material.
async function ascGet(apiPath) {
  requireAscKey();
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const body = `${encode({ alg: "ES256", kid: ascKeyId, typ: "JWT" })}.${encode({
    iss: ascIssuerId,
    iat: now,
    exp: now + 1200,
    aud: "appstoreconnect-v1",
  })}`;
  const signature = crypto
    .sign("sha256", Buffer.from(body), {
      key: crypto.createPrivateKey(fs.readFileSync(ascKeyPath)),
      dsaEncoding: "ieee-p1363",
    })
    .toString("base64url");
  const response = await fetch(`https://api.appstoreconnect.apple.com${apiPath}`, {
    headers: { Authorization: `Bearer ${body}.${signature}` },
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    const details = (json.errors ?? []).map((error) => error.detail).join("; ");
    fail(`App Store Connect answered ${response.status} for ${apiPath}: ${details}`);
  }
  return json;
}

// Archives the app in Release, checks its entitlement and uploads it to TestFlight for internal testers.
async function testflight() {
  const dirty = spawnSync("git", ["status", "--porcelain", "--untracked-files=no"], {
    cwd: repoRoot,
    encoding: "utf8",
  }).stdout.trim();
  if (dirty !== "") fail("Commit or stash your changes first: the build must match a commit.");
  requireAscKey();
  await generateCore();
  await must("xcodegen", ["generate", "--quiet"], { cwd: iosDir });
  const out = path.join(repoRoot, "target", "ios-release");
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const buildNumber = new Date().toISOString().replace(/\D/g, "").slice(0, 12);
  const keyFlags = [
    "-authenticationKeyPath",
    ascKeyPath,
    "-authenticationKeyID",
    ascKeyId,
    "-authenticationKeyIssuerID",
    ascIssuerId,
  ];
  const archive = path.join(out, "Pi.xcarchive");
  const built = await run("xcodebuild", [
    "archive",
    "-project",
    path.join(iosDir, "Pi.xcodeproj"),
    "-scheme",
    "Pi",
    "-configuration",
    "Release",
    "-destination",
    "generic/platform=iOS",
    "-archivePath",
    archive,
    "-derivedDataPath",
    path.join(out, "dd"),
    "-skipPackagePluginValidation",
    "-allowProvisioningUpdates",
    ...keyFlags,
    `CURRENT_PROJECT_VERSION=${buildNumber}`,
  ]);
  if (built.code !== 0) fail("The archive failed.");
  const pattern = swiftWarningPattern(iosDir);
  const warnings = [...new Set(built.output.split("\n").filter((line) => pattern.test(line)))];
  if (warnings.length > 0) fail(`Swift warnings in the app:\n${warnings.join("\n")}`);
  const signed = spawnSync(
    "codesign",
    [
      "-d",
      "--entitlements",
      "-",
      "--xml",
      path.join(archive, "Products", "Applications", "Pi.app"),
    ],
    { encoding: "utf8" },
  );
  const converted = spawnSync("plutil", ["-convert", "json", "-o", "-", "-"], {
    input: signed.stdout,
    encoding: "utf8",
  });
  const attest = JSON.parse(converted.stdout || "{}")[
    "com.apple.developer.devicecheck.appattest-environment"
  ];
  if (attest !== "production")
    fail(`The archived app's App Attest environment is "${attest}", expected "production".`);
  const options = path.join(out, "ExportOptions.plist");
  const entries = [
    ["method", "<string>app-store-connect</string>"],
    ["destination", "<string>upload</string>"],
    ["teamID", `<string>${teamId}</string>`],
    ["signingStyle", "<string>automatic</string>"],
    ["uploadSymbols", "<true/>"],
    ["manageAppVersionAndBuildNumber", "<false/>"],
    ["testFlightInternalTestingOnly", "<true/>"],
  ];
  fs.writeFileSync(
    options,
    `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n${entries
      .map(([key, value]) => `\t<key>${key}</key>\n\t${value}`)
      .join("\n")}\n</dict>\n</plist>\n`,
  );
  await must("xcodebuild", [
    "-exportArchive",
    "-archivePath",
    archive,
    "-exportPath",
    path.join(out, "export"),
    "-exportOptionsPlist",
    options,
    "-allowProvisioningUpdates",
    ...keyFlags,
  ]);
  process.stdout.write(
    `ok: uploaded build ${buildNumber}. App Store Connect processes it in about 5 to 30 minutes; then run node apps/ios/scripts/ios.mjs testflight-status.\n`,
  );
}

// Fails unless the newest build is processed, available to internal testers and newer than the app's code.
async function testflightStatus() {
  const result = await ascGet(
    `/v1/builds?filter[app]=${ascAppId}&sort=-uploadedDate&limit=1&include=buildBetaDetail&fields[builds]=version,uploadedDate,processingState,buildBetaDetail&fields[buildBetaDetails]=internalBuildState`,
  );
  const build = result.data?.[0];
  if (!build)
    fail(
      `No build of app ${ascAppId} yet. Upload errors show at /v1/apps/${ascAppId}/buildUploads.`,
    );
  const { version, uploadedDate, processingState } = build.attributes;
  if (processingState !== "VALID") fail(`Build ${version} is ${processingState}, not VALID.`);
  const detail = (result.included ?? []).find((item) => item.type === "buildBetaDetails");
  const state = detail?.attributes?.internalBuildState;
  if (state !== "IN_BETA_TESTING")
    fail(`Build ${version} is ${state} for internal testers, not IN_BETA_TESTING.`);
  const newest = spawnSync(
    "git",
    [
      "log",
      "-1",
      "--format=%cI",
      "--",
      "apps/ios/Pi",
      "apps/ios/project.yml",
      "crates/pi-remote-core",
      "crates/pi-remote-protocol",
    ],
    { cwd: repoRoot, encoding: "utf8" },
  ).stdout.trim();
  if (!(Date.parse(uploadedDate) > Date.parse(newest)))
    fail(`Build ${version} was uploaded before the newest app commit ${newest}.`);
  process.stdout.write(`ok: build ${version} is VALID and IN_BETA_TESTING for internal testers\n`);
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (command === "build") await build();
  else if (command === "signing") await signing();
  else if (command === "record-app-attest") await recordAppAttest(rest);
  else if (command === "guardrails") await guardrails();
  else if (command === "lint") await lint(rest[0]);
  else if (command === "test") await test(rest);
  else if (command === "generate") await generate();
  else if (command === "testflight") await testflight();
  else if (command === "testflight-status") await testflightStatus();
  else
    fail(
      "usage: ios.mjs build | signing | record-app-attest --device <udid> | guardrails | lint [<app folder>] | test [--no-build] [--only <Target/Class/test>] [--env NAME=VALUE]... | generate | testflight | testflight-status",
    );
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
