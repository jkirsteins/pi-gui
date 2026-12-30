// One temp folder per test run. Tests make their temp folders with the system temp folder as the
// parent and most never delete them, so a run points the temp folder at a folder of its own and
// deletes that folder when it ends.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PREFIX = "pi-gui-test-run-";
const ROOT_ENV = "PI_GUI_TEST_TEMP_ROOT";
// A run that was killed leaves its folder; the next run deletes it once no run can still use it.
const STALE_MS = 24 * 60 * 60 * 1000;

// The per-user temp folder of macOS is long, and socket paths have a short limit.
const defaultParent = () => (process.platform === "darwin" ? "/private/tmp" : os.tmpdir());

function deleteStaleRuns(parent) {
  let names;
  try {
    names = fs.readdirSync(parent);
  } catch {
    return;
  }
  for (const name of names) {
    if (!name.startsWith(PREFIX)) continue;
    const folder = path.join(parent, name);
    try {
      if (Date.now() - fs.statSync(folder).mtimeMs > STALE_MS) {
        fs.rmSync(folder, { recursive: true, force: true });
      }
    } catch {
      // Another run deleted it first, or it is not ours to delete.
    }
  }
}

/**
 * Makes the run's temp folder and points `env` at it. Returns the folder for `endTestTemp`, or
 * undefined when an outer run already made one: that run owns the folder.
 */
export function startTestTemp(env = process.env, parent = defaultParent()) {
  if (env[ROOT_ENV]) return undefined;
  deleteStaleRuns(parent);
  const root = fs.mkdtempSync(path.join(parent, PREFIX));
  env[ROOT_ENV] = root;
  env.TMPDIR = root;
  env.TMP = root;
  env.TEMP = root;
  return root;
}

/**
 * Deletes the folder `startTestTemp` returned; does nothing for a run inside another run. A folder
 * that cannot be deleted (still in use, or locked by a test) is left for a later run's sweep: a
 * failed cleanup must not fail a run whose tests passed.
 */
export function endTestTemp(root) {
  if (!root) return;
  try {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  } catch (error) {
    process.stderr.write(`Kept the test temp folder ${root}: ${error?.message ?? error}\n`);
  }
}
