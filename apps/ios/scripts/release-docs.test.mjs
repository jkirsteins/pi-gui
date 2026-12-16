import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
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
  "placeholder",
  "TASK-360.14",
];

test("the readme lists every signing item and the repository holds no key", () => {
  const readme = fs.readFileSync(path.join(repoRoot, "apps", "ios", "README.md"), "utf8");
  const start = readme.indexOf("## TestFlight release");
  assert.notEqual(start, -1, "README.md has no '## TestFlight release' section");
  const rest = readme.slice(start + 1);
  const next = rest.search(/\n## /);
  const section = next === -1 ? rest : rest.slice(0, next);
  for (const text of required)
    assert.ok(section.includes(text), `the section does not name ${text}`);

  const tracked = spawnSync("git", ["ls-files", "-z"], { cwd: repoRoot, encoding: "utf8" })
    .stdout.split("\0")
    .filter(Boolean);
  const keyFiles = tracked.filter((file) => /\.(p8|p12|cer|mobileprovision)$/.test(file));
  assert.deepEqual(keyFiles, []);
  const marker = "-----BEGIN [A-Z ]*PRIVATE " + "KEY-----";
  const found = spawnSync(
    "git",
    ["grep", "-l", "-E", "-e", marker, "--", ".", ":(exclude)openspec", ":(exclude)backlog"],
    { cwd: repoRoot, encoding: "utf8" },
  );
  assert.equal(found.stdout.trim(), "");
});
