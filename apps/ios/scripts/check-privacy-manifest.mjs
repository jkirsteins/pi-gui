#!/usr/bin/env node
// Fails unless the privacy manifest declares the required-reason APIs the app uses.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const manifest =
  process.argv[2] ??
  path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "Pi", "PrivacyInfo.xcprivacy");
const json = JSON.parse(
  execFileSync("plutil", ["-convert", "json", "-o", "-", manifest], { encoding: "utf8" }),
);
const declared = Array.isArray(json.NSPrivacyAccessedAPITypes)
  ? json.NSPrivacyAccessedAPITypes
  : [];
const required = [
  ["NSPrivacyAccessedAPICategoryUserDefaults", "CA92.1"],
  ["NSPrivacyAccessedAPICategoryFileTimestamp", "C617.1"],
];
const missing = required.filter(
  ([type, reason]) =>
    !declared.some(
      (entry) =>
        entry.NSPrivacyAccessedAPIType === type &&
        Array.isArray(entry.NSPrivacyAccessedAPITypeReasons) &&
        entry.NSPrivacyAccessedAPITypeReasons.some((candidate) => candidate === reason),
    ),
);
if (missing.length > 0) {
  process.stderr.write(
    `The privacy manifest lacks: ${missing.map(([type, reason]) => `${type} (${reason})`).join(", ")}\n`,
  );
  process.exit(1);
}
process.stdout.write(
  "ok: the privacy manifest declares UserDefaults (CA92.1) and file timestamps (C617.1)\n",
);
