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

// Returns the value that follows `flag`. The flag must appear exactly once and be followed by a real value.
function flagValue(args, flag) {
  const positions = args.flatMap((arg, index) => (arg === flag ? [index] : []));
  assert.equal(
    positions.length,
    1,
    `${args[0]} must pass ${flag} exactly once: ${JSON.stringify(args)}`,
  );
  const value = args[positions[0] + 1];
  assert.equal(
    typeof value,
    "string",
    `${args[0]} passes ${flag} with no value: ${JSON.stringify(args)}`,
  );
  assert.ok(
    value.length > 0 && !value.startsWith("-"),
    `${args[0]} passes ${flag} with no real value: ${JSON.stringify(args)}`,
  );
  return value;
}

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
  const security = calls
    .filter(([file]) => file === "/usr/bin/security")
    .map(([, ...args]) => args);
  const created = security.filter(([command]) => command === "create-keychain");
  const partitionLists = security.filter(([command]) => command === "set-key-partition-list");
  assert.equal(created.length, 1, `expected one create-keychain call: ${JSON.stringify(security)}`);
  // One certificate is imported, so its key partition list is set once.
  assert.equal(
    partitionLists.length,
    1,
    `expected one set-key-partition-list call: ${JSON.stringify(security)}`,
  );
  const keychainPassword = flagValue(created[0], "-p");
  const keychainFile = created[0].at(-1);
  assert.ok(
    keychainFile.endsWith(".keychain"),
    `create-keychain does not end with the keychain file: ${JSON.stringify(created[0])}`,
  );
  assert.equal(flagValue(partitionLists[0], "-k"), keychainPassword);
  assert.equal(partitionLists[0].at(-1), keychainFile);
});
