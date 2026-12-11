import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Resolve app-builder-lib the way electron-builder does: from electron-builder's own folder.
const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const electronBuilderPackage = createRequire(path.join(desktopDir, "package.json")).resolve(
  "electron-builder/package.json",
);
const appBuilderLibDir = path.dirname(
  createRequire(electronBuilderPackage).resolve("app-builder-lib/package.json"),
);
const requireFromAppBuilderLib = createRequire(path.join(appBuilderLibDir, "package.json"));

test("electron-builder sets the key partition list with the signing keychain password", async () => {
  const scratch = mkdtempSync(path.join(tmpdir(), "pi-gui-keychain-"));
  process.env.ELECTRON_BUILDER_CACHE = scratch;
  const certificate = path.join(scratch, "certificate.p12");
  writeFileSync(certificate, "not a real certificate");
  const builderUtil = requireFromAppBuilderLib("builder-util");
  const calls = [];
  // Record every security call instead of running it, so the user's keychains stay untouched.
  builderUtil.exec = async (file, args) => {
    calls.push([file, ...args]);
    return "";
  };
  const { createKeychain } = requireFromAppBuilderLib("./out/codeSign/macCodeSign.js");
  await createKeychain({
    tmpDir: undefined,
    cscLink: certificate,
    cscKeyPassword: "certificate-password",
    currentDir: scratch,
  });
  const security = calls.filter(([file]) => file === "/usr/bin/security").map(([, ...args]) => args);
  const created = security.find(([command]) => command === "create-keychain");
  const partitionList = security.find(([command]) => command === "set-key-partition-list");
  assert.ok(created, "create-keychain was not called");
  assert.ok(partitionList, "set-key-partition-list was not called");
  const keychainPassword = created[created.indexOf("-p") + 1];
  assert.equal(partitionList[partitionList.indexOf("-k") + 1], keychainPassword);
});
