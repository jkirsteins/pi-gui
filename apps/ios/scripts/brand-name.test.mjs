import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadBrand } from "../../../branding/brand.mjs";
import { builtAppProblems, writeBrandConfig } from "./ios.mjs";

const iosDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { appName } = loadBrand();

function must(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8" });
  assert.equal(
    result.status,
    0,
    `${command} ${args.join(" ")}\n${result.stdout}\n${result.stderr}`,
  );
  return result.stdout;
}

const plistValue = (file, key) =>
  JSON.parse(must("plutil", ["-convert", "json", "-o", "-", file], iosDir))[key];

test("the home screen label is the brand name", () => {
  const temp = fs.mkdtempSync(path.join(tmpdir(), "brand-name-"));
  try {
    for (const name of ["project.yml", "Pi", "PiNotifications", "PiUITests"]) {
      fs.cpSync(path.join(iosDir, name), path.join(temp, name), { recursive: true });
    }
    for (const pkg of ["PiRemoteCore", "PiRemoteTypes"]) {
      fs.mkdirSync(path.join(temp, "generated", pkg), { recursive: true });
    }
    writeBrandConfig(temp);
    must("xcodegen", ["generate", "--quiet"], temp);
    assert.equal(
      fs.readFileSync(path.join(temp, "generated", "Brand.xcconfig"), "utf8"),
      `APP_DISPLAY_NAME = ${appName}\n`,
    );
    const generatedPi = path.join(temp, "Pi", "Info.plist");
    const generatedExtension = path.join(temp, "PiNotifications", "Info.plist");
    assert.equal(plistValue(generatedPi, "CFBundleDisplayName"), "$(APP_DISPLAY_NAME)");
    assert.equal(
      plistValue(generatedExtension, "CFBundleDisplayName"),
      "$(APP_DISPLAY_NAME) Notifications",
    );
    const pbx = fs.readFileSync(path.join(temp, "Pi.xcodeproj", "project.pbxproj"), "utf8");
    assert.match(pbx, /PRODUCT_BUNDLE_IDENTIFIER = me\.kirsteins\.pi;/);
    const projectConfigurations = pbx.match(
      /\/\* Build configuration list for PBXProject[^}]*?buildConfigurations = \(([^)]*)\)/,
    )?.[1];
    assert.ok(projectConfigurations, "no project configuration list");
    const ids = [...projectConfigurations.matchAll(/([0-9A-F]{24})/g)].map((m) => m[1]);
    assert.equal(ids.length, 2);
    for (const id of ids) {
      const block = pbx.match(
        new RegExp(
          `${id} /\\* (Debug|Release) \\*/ = \\{[^}]*?baseConfigurationReference = [0-9A-F]{24} /\\* Brand.xcconfig \\*/`,
        ),
      );
      assert.ok(block, `configuration ${id} has no Brand.xcconfig base`);
    }
    assert.equal(
      fs.readFileSync(path.join(iosDir, "Pi", "Info.plist"), "utf8"),
      fs.readFileSync(generatedPi, "utf8"),
    );
    assert.equal(
      fs.readFileSync(path.join(iosDir, "PiNotifications", "Info.plist"), "utf8"),
      fs.readFileSync(generatedExtension, "utf8"),
    );
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("the build refuses an app whose display name is not the brand name", () => {
  const temp = fs.mkdtempSync(path.join(tmpdir(), "brand-plist-"));
  try {
    const make = (name, entries) => {
      const file = path.join(temp, `${name}.plist`);
      fs.writeFileSync(file, '<?xml version="1.0"?><plist version="1.0"><dict/></plist>');
      for (const [key, value] of Object.entries(entries)) {
        if (value !== undefined) must("plutil", ["-insert", key, "-string", value, file], temp);
      }
      return file;
    };
    const good = {
      CFBundleIdentifier: "me.kirsteins.pi",
      NSCameraUsageDescription: "Scan the code.",
      CFBundleDisplayName: appName,
    };
    assert.deepEqual(builtAppProblems(make("good", good)), []);
    for (const [name, display] of [
      ["pi", "Pi"],
      ["none", undefined],
      ["literal", "$(APP_DISPLAY_NAME)"],
    ]) {
      const problems = builtAppProblems(make(name, { ...good, CFBundleDisplayName: display }));
      assert.equal(problems.length, 1, name);
      assert.match(problems[0], /CFBundleDisplayName/);
    }
    assert.match(
      builtAppProblems(make("id", { ...good, CFBundleIdentifier: "x.y" })).join("\n"),
      /bundle id/,
    );
    assert.match(
      builtAppProblems(make("camera", { ...good, NSCameraUsageDescription: undefined })).join("\n"),
      /NSCameraUsageDescription/,
    );
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
