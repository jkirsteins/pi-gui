import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

const required = [
  "pnpm ios:testflight",
  "testflight-status",
  "Xcode Cloud",
  "xcode-cloud.json",
  "every push to jk",
  "ci_post_clone.sh",
  "Pi.xcworkspace",
  "jkirsteins/pi-gui",
  "6848133447",
  "3VV9UBJX9L",
  "~/.appstoreconnect/private_keys/AuthKey_3VV9UBJX9L.p8",
  "7c4a2934-306b-4167-b087-30af3e9dea1c",
  "Cloud Managed Apple Distribution",
  "Apple Development",
  "PiRelease.entitlements",
  "ITSAppUsesNonExemptEncryption",
  "/v1/apps/6848133447/buildUploads",
  "PiGuiCommit",
  "check-running-build.mjs",
  "pi-gui.app.previous",
  "TestFlight and App Store",
  "approved it as the final icon",
];

// Tracked files (as staged) that hold private key text, outside openspec and backlog.
function keyTextFiles(cwd) {
  const marker = "-----BEGIN [A-Z ]*PRIVATE " + "KEY-----";
  const found = spawnSync(
    "git",
    [
      "grep",
      "--cached",
      "-l",
      "-E",
      "-e",
      marker,
      "--",
      ".",
      ":(exclude)openspec",
      ":(exclude)backlog",
    ],
    { cwd, encoding: "utf8" },
  );
  return found.stdout.split("\n").filter(Boolean);
}

test("the readme lists every signing item and the repository holds no key", () => {
  const readme = fs.readFileSync(path.join(repoRoot, "apps", "ios", "README.md"), "utf8");
  const start = readme.indexOf("## TestFlight release");
  assert.notEqual(start, -1, "README.md has no '## TestFlight release' section");
  const rest = readme.slice(start + 1);
  const next = rest.search(/\n## /);
  const section = next === -1 ? rest : rest.slice(0, next);
  for (const text of required)
    assert.ok(section.includes(text), `the section does not name ${text}`);
  assert.ok(!section.includes("placeholder"), "the section still says placeholder");

  const tracked = spawnSync("git", ["ls-files", "-z"], { cwd: repoRoot, encoding: "utf8" })
    .stdout.split("\0")
    .filter(Boolean);
  const keyFiles = tracked.filter((file) => /\.(p8|p12|cer|mobileprovision)$/.test(file));
  assert.deepEqual(keyFiles, []);
  assert.deepEqual(keyTextFiles(repoRoot), []);
});

test("the key-text search reads staged content", () => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), "release-docs-key-"));
  try {
    assert.equal(spawnSync("git", ["init", "-q"], { cwd: dir }).status, 0);
    fs.writeFileSync(path.join(dir, "key.txt"), "-----BEGIN " + "PRIVATE KEY-----\nabc\n");
    assert.equal(spawnSync("git", ["add", "key.txt"], { cwd: dir }).status, 0);
    fs.writeFileSync(path.join(dir, "key.txt"), "clean\n");
    assert.deepEqual(keyTextFiles(dir), ["key.txt"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function sectionOf(readme, heading, level) {
  const marker = `${"#".repeat(level)} ${heading}`;
  const start = readme.indexOf(`\n${marker}\n`);
  assert.notEqual(start, -1, `README.md has no '${marker}' section`);
  const rest = readme.slice(start + 1 + marker.length);
  const next = rest.search(new RegExp(`\\n#{1,${level}} `));
  return next === -1 ? rest : rest.slice(0, next);
}

test("the readme describes the App Store release", () => {
  const readme = fs.readFileSync(path.join(repoRoot, "apps", "ios", "README.md"), "utf8");
  const release = sectionOf(readme, "App Store release", 2);
  for (const text of [
    "ios.mjs screenshots",
    "store.mjs upload",
    "store.mjs status",
    "branding/brand.json",
    "review-contact.json",
    "The user submits the version for review by hand in App Store Connect",
  ])
    assert.ok(release.includes(text), `the section does not name ${text}`);
  const privacy = sectionOf(readme, "App Privacy", 3);
  for (const text of [
    "Device ID",
    "App Functionality",
    "Not linked",
    "No tracking",
    "Enter them by hand",
  ])
    assert.ok(privacy.includes(text), `App Privacy does not name ${text}`);
  const exportCompliance = sectionOf(readme, "Export compliance", 3);
  for (const text of [
    "ITSAppUsesNonExemptEncryption",
    "false",
    "76f822d9-7101-4c1a-a5a8-ca120617619a",
  ])
    assert.ok(exportCompliance.includes(text), `Export compliance does not name ${text}`);
  const size = sectionOf(readme, "App size", 3);
  assert.match(size, /\|\s*\d{4}-\d{2}-\d{2}\s*\|\s*\d+\s*\|[^\n]*\d+\.\d MB[^\n]*\d+\.\d MB/);
  assert.ok(size.includes("TASK-360.51"));
  const cost = sectionOf(readme, "Mermaid cost", 2);
  assert.ok(cost.includes("TASK-360.51") && !cost.includes("TASK-360.14"));
});
