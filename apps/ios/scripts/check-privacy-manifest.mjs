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
const collected = Array.isArray(json.NSPrivacyCollectedDataTypes)
  ? json.NSPrivacyCollectedDataTypes
  : [];
const collectedProblems = [];
if (json.NSPrivacyTracking !== false) collectedProblems.push("NSPrivacyTracking is not false");
if (collected.length !== 1)
  collectedProblems.push(`NSPrivacyCollectedDataTypes has ${collected.length} entries, expected 1`);
else {
  const [entry] = collected;
  if (entry.NSPrivacyCollectedDataType !== "NSPrivacyCollectedDataTypeDeviceID")
    collectedProblems.push("the collected data type is not NSPrivacyCollectedDataTypeDeviceID");
  if (entry.NSPrivacyCollectedDataTypeLinked !== false)
    collectedProblems.push("the collected data type is linked to the user");
  if (entry.NSPrivacyCollectedDataTypeTracking !== false)
    collectedProblems.push("the collected data type is used for tracking");
  const purposes = entry.NSPrivacyCollectedDataTypePurposes;
  if (
    !Array.isArray(purposes) ||
    purposes.length !== 1 ||
    purposes[0] !== "NSPrivacyCollectedDataTypePurposeAppFunctionality"
  )
    collectedProblems.push(
      "the purposes are not exactly NSPrivacyCollectedDataTypePurposeAppFunctionality",
    );
}
if (collectedProblems.length > 0) {
  process.stderr.write(
    `The privacy manifest differs from the App Privacy answers: ${collectedProblems.join("; ")}\n`,
  );
  process.exit(1);
}
if (missing.length > 0) {
  process.stderr.write(
    `The privacy manifest lacks: ${missing.map(([type, reason]) => `${type} (${reason})`).join(", ")}\n`,
  );
  process.exit(1);
}
process.stdout.write(
  "ok: the privacy manifest declares UserDefaults (CA92.1), file timestamps (C617.1) and the collected DeviceID for app functionality\n",
);
