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

// Returns the script's instructions as makensis 3.04 reads them (Source/utf.cpp, script.cpp, lineparse.cpp):
// - A line ends at CR or LF. CR LF and LF CR each end one line.
// - Spaces and tabs at both ends of a line are dropped. A line that then ends with a backslash continues:
//   the backslash is dropped and the next line is appended with no separator, even inside a comment.
// - A token is a run of characters up to a space or a tab, or a string in "", '' or `` with $\ escapes.
// - At the start of a token, ; or # comments out the rest of the joined line, and /* comments out
//   everything up to the next */, across lines. Elsewhere in a token these characters are literal.
// Each instruction is its tokens joined by one space. Control characters that some makensis modes
// read as line breaks (form feed, vertical tab) are refused, so the result never depends on the mode.
function activeInstructions(script) {
  const control = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.exec(script);
  assert.equal(
    control,
    null,
    `multiUser.nsh holds control character ${JSON.stringify(control?.[0])}`,
  );
  const lines = [];
  let pending = null;
  for (const physical of script.replace(/^\uFEFF/, "").split(/\r\n|\n\r|\r|\n/)) {
    const line = (pending ?? "") + physical.replace(/^[ \t]+|[ \t]+$/g, "");
    if (line.endsWith("\\")) {
      pending = line.slice(0, -1);
      continue;
    }
    lines.push(line);
    pending = null;
  }
  // makensis never parses a joined line that is still open at the end of the file.
  const quotes = "\"'`";
  const instructions = [];
  let inBlockComment = false;
  for (const line of lines) {
    const tokens = [];
    let i = 0;
    const skipSpaces = () => {
      while (line[i] === " " || line[i] === "\t") i += 1;
    };
    skipSpaces();
    while (i < line.length) {
      if (inBlockComment) {
        const end = line.indexOf("*/", i);
        if (end < 0) break;
        inBlockComment = false;
        i = end + 2;
        skipSpaces();
        continue;
      }
      if (line[i] === ";" || line[i] === "#") break;
      if (line[i] === "/" && line[i + 1] === "*") {
        inBlockComment = true;
        i += 2;
        continue;
      }
      const start = i;
      const quote = quotes.includes(line[i]) ? line[i] : null;
      if (quote) i += 1;
      while (i < line.length) {
        if (line[i] === "$" && line[i + 1] === "\\" && quotes.includes(line[i + 2] ?? "")) {
          i += 3;
          continue;
        }
        if (quote ? line[i] === quote : line[i] === " " || line[i] === "\t") break;
        i += 1;
      }
      if (quote) {
        assert.ok(i < line.length, `unterminated string in multiUser.nsh: ${line}`);
        i += 1;
      }
      tokens.push(line.slice(start, i));
      skipSpaces();
    }
    if (tokens.length > 0) instructions.push(tokens.join(" "));
  }
  return instructions;
}

test("the nsis per-user install keeps the known folder path", () => {
  const template = readFileSync(
    path.join(appBuilderLibDir, "templates", "nsis", "multiUser.nsh"),
    "utf8",
  );
  const instructions = activeInstructions(template);
  const start = instructions.indexOf(expectedPerUserBlock[0]);
  assert.ok(start >= 0, "no active per-user install block in multiUser.nsh");
  const end = instructions.indexOf(expectedPerUserBlock.at(-1), start);
  assert.ok(end > start, "the per-user install block does not end by setting $INSTDIR from $0");
  // Comments may change; the active instructions must be exactly the fixed ones.
  assert.deepEqual(instructions.slice(start, end + 1), expectedPerUserBlock);
});
