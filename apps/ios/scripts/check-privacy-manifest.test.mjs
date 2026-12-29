import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, "check-privacy-manifest.mjs");
const manifest = path.join(here, "..", "Pi", "PrivacyInfo.xcprivacy");
const folder = mkdtempSync(path.join(os.tmpdir(), "privacy-"));

function status(...edit) {
  const file = path.join(folder, `manifest-${Math.random().toString(36).slice(2)}.plist`);
  copyFileSync(manifest, file);
  if (edit.length > 0) execFileSync("plutil", [...edit, file]);
  return spawnSync(process.execPath, [script, file]).status;
}

const reasons = "NSPrivacyAccessedAPITypes.1.NSPrivacyAccessedAPITypeReasons";

test("the privacy manifest check needs each reason in an array", () => {
  assert.equal(status(), 0);
  assert.equal(status("-replace", reasons, "-string", "CA92.1"), 1);
  assert.equal(status("-replace", reasons, "-json", '["CA92.10"]'), 1);
  assert.equal(status("-remove", "NSPrivacyAccessedAPITypes.1"), 1);
  assert.equal(status("-replace", "NSPrivacyAccessedAPITypes", "-string", "x"), 1);
});
