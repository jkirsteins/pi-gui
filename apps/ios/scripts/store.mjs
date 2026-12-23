#!/usr/bin/env node
// Uploads the App Store listing of the iOS version and checks that it is ready to submit.
// Usage: store.mjs upload | status. See apps/ios/README.md, "App Store release". Never submits.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ascRequest } from "./asc.mjs";

export const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);

// The display types of the store screenshots, in capture order. `size` is portrait width x height.
export const screenshotDisplays = [
  {
    type: "APP_IPHONE_67",
    deviceType: "iPhone-18-Pro-Max",
    size: [1320, 2868],
    names: ["01-threads", "02-streaming", "03-approval", "04-reply"],
  },
  {
    type: "APP_IPHONE_61",
    deviceType: "iPhone-18-Pro",
    size: [1206, 2622],
    names: ["01-threads", "02-streaming", "03-approval", "04-reply"],
  },
  {
    type: "APP_IPAD_PRO_3GEN_129",
    deviceType: "iPad-Pro-13-inch-M5-12GB",
    size: [2064, 2752],
    names: ["01-approval", "02-streaming", "03-reply"],
  },
];

export const screenshotsFolder = () =>
  process.env.PI_STORE_SCREENSHOTS_DIR ?? path.join(repoRoot, "target", "store-screenshots");

function imageFacts(file) {
  const result = spawnSync(
    "sips",
    ["-g", "pixelWidth", "-g", "pixelHeight", "-g", "hasAlpha", file],
    { encoding: "utf8" },
  );
  const read = (key) => new RegExp(`${key}: (\\S+)`).exec(result.stdout ?? "")?.[1];
  return {
    ok: result.status === 0,
    width: Number(read("pixelWidth")),
    height: Number(read("pixelHeight")),
    alpha: read("hasAlpha") !== "no",
  };
}

// One text per problem of the screenshots in `folder` for `displayType`: wrong, missing and extra files.
export function screenshotProblems(folder, displayType) {
  const display = screenshotDisplays.find((item) => item.type === displayType);
  if (!display) return [`${displayType} is not a display type of the screenshot script.`];
  const wanted = display.names.map((name) => `${name}.jpg`);
  const present = fs.existsSync(folder) ? fs.readdirSync(folder).sort() : [];
  const problems = [];
  for (const name of wanted) {
    if (!present.includes(name)) problems.push(`${displayType}: ${name} is missing.`);
  }
  for (const name of present) {
    if (!wanted.includes(name)) {
      problems.push(`${displayType}: ${name} is not an expected file.`);
      continue;
    }
    const facts = imageFacts(path.join(folder, name));
    if (!facts.ok) problems.push(`${displayType}: ${name} is not an image.`);
    else if (facts.width !== display.size[0] || facts.height !== display.size[1])
      problems.push(
        `${displayType}: ${name} is ${facts.width} x ${facts.height}, expected ${display.size[0]} x ${display.size[1]}.`,
      );
    else if (facts.alpha) problems.push(`${displayType}: ${name} has an alpha channel.`);
  }
  return problems;
}

// Paths that submit, release or phase a version. Only a GET may reach them.
const submissionPattern =
  /reviewSubmission|reviewSubmissionItem|appStoreVersionSubmission|appStoreVersionReleaseRequest|appStoreVersionPhasedRelease/;

// Every request of this script goes through here. It throws before any network call for a non-GET
// method on a submission path.
export async function storeRequest(method, apiPath, body, options = {}) {
  const pathOnly = apiPath.split("?")[0];
  if (method !== "GET" && submissionPattern.test(pathOnly))
    throw new Error(`This script never submits: ${method} ${pathOnly} is refused.`);
  return ascRequest(method, apiPath, body, options);
}
