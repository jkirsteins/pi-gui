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

// The per-user install block of app-builder-lib 26.18.1, one instruction per entry, comments left out.
const expectedPerUserBlock = [
  'ReadRegStr $perUserInstallationFolder HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation',
  '${if} $perUserInstallationFolder != ""',
  "StrCpy $INSTDIR $perUserInstallationFolder",
  "${else}",
  'StrCpy $0 "$LocalAppData\\Programs"',
  "Push $1",
  "Push $2",
  "StrCpy $2 0",
  `System::Call 'SHELL32::SHGetKnownFolderPath(g "\${FOLDERID_UserProgramFiles}", i \${KF_FLAG_CREATE}, p 0, *p .r2)i.r1'`,
  "${If} $1 == 0",
  "System::Call 'KERNEL32::lstrcpynW(w .r0, p r2, i ${NSIS_MAX_STRLEN})p'",
  "${endif}",
  "${If} $2 != 0",
  "System::Call 'OLE32::CoTaskMemFree(p r2)'",
  "${endif}",
  "Pop $2",
  "Pop $1",
  'StrCpy $INSTDIR "$0\\${APP_FILENAME}"',
];

// Returns the script's instructions without comments: `/* ... */` blocks, and `;` or `#` where a word
// starts outside quotes, up to the end of the line (or further, when the line ends with a backslash).
// Joins lines that end with a backslash. Collapses spaces.
function activeInstructions(script) {
  const lines = [];
  let line = "";
  let quote = null;
  for (let i = 0; i < script.length; i += 1) {
    const char = script[i];
    if (quote) {
      line += char;
      if (char === quote) quote = null;
      continue;
    }
    if (char === "/" && script[i + 1] === "*") {
      const end = script.indexOf("*/", i + 2);
      i = end < 0 ? script.length : end + 1;
      line += " ";
      continue;
    }
    if ((char === ";" || char === "#") && (line.length === 0 || /\s$/.test(line))) {
      // A comment that ends with a backslash continues on the next line.
      while (i + 1 < script.length && (script[i + 1] !== "\n" || script[i] === "\\")) i += 1;
      continue;
    }
    if (char === "\\" && script[i + 1] === "\n") {
      i += 1;
      line += " ";
      continue;
    }
    if (char === "\n") {
      lines.push(line);
      line = "";
      continue;
    }
    if (char === "'" || char === '"' || char === "`") quote = char;
    line += char;
  }
  lines.push(line);
  return lines.map((entry) => entry.replace(/\s+/g, " ").trim()).filter((entry) => entry.length > 0);
}

test("the nsis per-user install keeps the known folder path", () => {
  const template = readFileSync(path.join(appBuilderLibDir, "templates", "nsis", "multiUser.nsh"), "utf8");
  const instructions = activeInstructions(template);
  const start = instructions.indexOf(expectedPerUserBlock[0]);
  assert.ok(start >= 0, "no active per-user install block in multiUser.nsh");
  const end = instructions.indexOf(expectedPerUserBlock.at(-1), start);
  assert.ok(end > start, "the per-user install block does not end by setting $INSTDIR from $0");
  // Comments may change; the active instructions must be exactly the fixed ones.
  assert.deepEqual(instructions.slice(start, end + 1), expectedPerUserBlock);
});
