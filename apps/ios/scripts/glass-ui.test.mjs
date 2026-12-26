import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const iosDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

function swiftFilesUnder(dir) {
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...swiftFilesUnder(full));
    else if (entry.name.endsWith(".swift")) found.push(full);
  }
  return found;
}

function deploymentProblems(yml, mjs, swiftFiles) {
  const problems = [];
  const targets = [...yml.matchAll(/^\s+deploymentTarget: "([^"]*)"$/gm)].map((m) => m[1]);
  if (targets.length !== 3) problems.push(`expected 3 deploymentTarget lines, found ${targets.length}`);
  for (const value of targets) {
    if (value !== "26.0") problems.push(`deploymentTarget ${value} is not 26.0`);
  }
  const core = [...mjs.matchAll(/IPHONEOS_DEPLOYMENT_TARGET:\s*"([^"]*)"/g)].map((m) => m[1]);
  if (core.length === 0) problems.push("ios.mjs sets no IPHONEOS_DEPLOYMENT_TARGET");
  for (const value of core) {
    if (value !== "26.0") problems.push(`IPHONEOS_DEPLOYMENT_TARGET ${value} is not 26.0`);
  }
  for (const [name, text] of Object.entries(swiftFiles)) {
    if (/#(?:un)?available\(iOS/.test(stripComments(text))) {
      problems.push(`${name} checks for an iOS version`);
    }
  }
  return problems;
}

test("deployment target: every target and the core build need iOS 26", () => {
  const yml = fs.readFileSync(path.join(iosDir, "project.yml"), "utf8");
  const mjs = fs.readFileSync(path.join(iosDir, "scripts", "ios.mjs"), "utf8");
  const swiftFiles = {};
  for (const dir of ["Pi", "PiNotifications", "PiUITests"]) {
    for (const file of swiftFilesUnder(path.join(iosDir, dir))) {
      swiftFiles[path.relative(iosDir, file)] = fs.readFileSync(file, "utf8");
    }
  }
  assert.deepEqual(deploymentProblems(yml, mjs, swiftFiles), []);
  assert.ok(
    deploymentProblems(yml.replace('"26.0"', '"18.0"'), mjs, swiftFiles).length > 0,
    "one 18.0 target is reported",
  );
  assert.ok(
    deploymentProblems(yml, mjs, { ...swiftFiles, "X.swift": "if #available(iOS 26, *) {}" })
      .length > 0,
    "an iOS availability check is reported",
  );
  assert.deepEqual(
    deploymentProblems(yml, mjs, { ...swiftFiles, "X.swift": "// if #available(iOS 26, *) {}" }),
    [],
  );
});
