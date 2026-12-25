import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadBrand, renderStoreText } from "../branding/brand.mjs";
import { writeBrandConfig } from "../apps/ios/scripts/ios.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const brandFile = path.join(repoRoot, "branding", "brand.json");

function tracked() {
  const listed = spawnSync("git", ["ls-files", "-z"], { cwd: repoRoot, encoding: "utf8" });
  assert.equal(listed.status, 0, listed.stderr);
  return listed.stdout
    .split("\0")
    .filter(
      (file) => file && fs.statSync(path.join(repoRoot, file), { throwIfNoEntry: false })?.isFile(),
    );
}

const exempt = (file) =>
  file === "branding/brand.json" ||
  file.startsWith("openspec/") ||
  file.startsWith("backlog/") ||
  file.endsWith(".md");

const isBinary = (buffer) => buffer.subarray(0, 8000).includes(0);

// Returns one text per tracked file or path that holds the app name or, in generic places, "pi-gui".
function brandProblems(files, readFile, appName) {
  const name = appName.toLowerCase();
  const problems = [];
  for (const file of files) {
    if (file.toLowerCase().includes(name)) problems.push(`${file}: the path holds the app name`);
    const genericPlace =
      file.startsWith("branding/") ||
      file.startsWith("apps/site/") ||
      file === "apps/ios/scripts/store.mjs" ||
      file === "apps/ios/scripts/asc.mjs";
    if (genericPlace && file.toLowerCase().includes("pi-gui"))
      problems.push(`${file}: the path holds pi-gui`);
    const buffer = readFile(file);
    if (buffer === null || isBinary(buffer)) continue;
    const text = buffer.toString("utf8").toLowerCase();
    if (!exempt(file) && text.includes(name))
      problems.push(`${file}: the content holds the app name`);
    if (genericPlace && text.includes("pi-gui")) problems.push(`${file}: the content holds pi-gui`);
  }
  return problems;
}

const readFromRepo = (file) => fs.readFileSync(path.join(repoRoot, file));

test("the app name appears only in the brand file", () => {
  const { appName } = loadBrand(brandFile);
  const files = tracked();
  assert.deepEqual(brandProblems(files, readFromRepo, appName), []);

  const probe = "apps/ios/Pi/BrandProbe.swift";
  const probed = brandProblems(
    [...files, probe],
    (file) => (file === probe ? Buffer.from(`let name = "${appName}"\n`) : readFromRepo(file)),
    appName,
  );
  assert.equal(probed.length, 1);
  assert.match(probed[0], /BrandProbe\.swift/);
});

export { brandFile, repoRoot, tmpdir };

test("a new name in the brand file reaches every surface", () => {
  const real = loadBrand(brandFile);
  const temp = fs.mkdtempSync(path.join(tmpdir(), "brand-rename-"));
  try {
    const copy = path.join(temp, "brand.json");
    fs.writeFileSync(
      copy,
      JSON.stringify({ ...real, appName: "Zzrename", publisher: "Test Publisher" }),
    );
    const iosDir = path.join(temp, "ios");
    writeBrandConfig(iosDir, copy);
    const xcconfig = fs.readFileSync(path.join(iosDir, "generated", "Brand.xcconfig"), "utf8");
    assert.match(xcconfig, /^APP_DISPLAY_NAME = Zzrename$/m);

    const text = renderStoreText(loadBrand(copy));
    assert.ok(text.name === "Zzrename");
    assert.ok(text.description.includes("Zzrename"));
    assert.ok(text.reviewNotes.includes("Zzrename"));
    assert.equal(text.copyright, "2026 Test Publisher");

    const site = path.join(temp, "site");
    const built = spawnSync(
      process.execPath,
      [path.join(repoRoot, "apps", "site", "build.mjs"), "--brand", copy, "--out", site],
      { encoding: "utf8" },
    );
    assert.equal(built.status, 0, built.stderr);
    for (const page of ["privacy.html", "support.html", "index.html"]) {
      assert.ok(fs.readFileSync(path.join(site, page), "utf8").includes("Zzrename"), page);
    }

    const outputs = [
      ["Brand.xcconfig", xcconfig],
      ...Object.entries(text),
      ...fs.readdirSync(site).map((name) => [name, fs.readFileSync(path.join(site, name), "utf8")]),
    ];
    for (const [name, value] of outputs) {
      assert.ok(
        !value.toLowerCase().includes(real.appName.toLowerCase()),
        `${name} has the old name`,
      );
      assert.ok(!/\{appName\}|\{publisher\}|\{\{/.test(value), `${name} has a placeholder`);
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
