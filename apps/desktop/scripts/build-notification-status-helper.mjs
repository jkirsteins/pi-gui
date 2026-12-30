import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(scriptDir, "..");
const outputDir = path.join(desktopDir, "build", "native");
const helpers = [
  {
    sourcePath: path.join(desktopDir, "resources", "notification-status-helper.swift"),
    outputPath: path.join(outputDir, "pi-gui-notification-status-helper"),
  },
];

if (process.platform !== "darwin") {
  console.log("Skipping notification status helper build outside macOS.");
  process.exit(0);
}

await mkdir(outputDir, { recursive: true });
for (const helper of helpers) {
  await execFileAsync("xcrun", ["swiftc", helper.sourcePath, "-O", "-o", helper.outputPath], {
    cwd: desktopDir,
  });
  console.log(`Built native helper at ${helper.outputPath}`);
}

const processGuardPath = path.join(outputDir, "pi-gui-process-guard");
await execFileAsync(
  "xcrun",
  [
    "clang",
    "-O2",
    "-Wall",
    "-Wextra",
    "-mmacosx-version-min=11.0",
    path.join(desktopDir, "resources", "process-guard.c"),
    "-o",
    processGuardPath,
  ],
  { cwd: desktopDir },
).then(({ stderr }) => process.stderr.write(stderr));
console.log(`Built native helper at ${processGuardPath}`);
