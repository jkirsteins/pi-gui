import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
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

test("the nsis per-user install keeps the known folder path", () => {
  const template = readFileSync(path.join(appBuilderLibDir, "templates", "nsis", "multiUser.nsh"), "utf8");
  const start = template.indexOf("ReadRegStr $perUserInstallationFolder");
  const end = template.indexOf('StrCpy $INSTDIR "$0\\${APP_FILENAME}"', start);
  assert.ok(start >= 0 && end > start, "per-user install block not found in multiUser.nsh");
  const block = template.slice(start, end);
  // System::Store L restores $0 and throws the known folder path away.
  assert.ok(!block.includes("System::Store"), "per-user block restores $0 with System::Store");
  // A fixed-size read past the shell's string can read unallocated memory.
  assert.ok(!block.includes("&w${NSIS_MAX_STRLEN}"), "per-user block reads a fixed-size buffer");
  assert.ok(
    block.includes("KERNEL32::lstrcpynW(w .r0, p r2, i ${NSIS_MAX_STRLEN})"),
    "per-user block does not copy the known folder path into $0 with a bounded copy",
  );
  assert.ok(block.includes("OLE32::CoTaskMemFree(p r2)"), "per-user block does not free the shell's string");
});
