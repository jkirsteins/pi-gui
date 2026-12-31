import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { endTestTemp, startTestTemp } from "./test-temp.mjs";

function parent() {
  return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "test-temp-parent-")));
}

test("a test run gets its own temp folder, and the folder goes when the run ends", () => {
  const base = parent();
  try {
    const env = {};
    const root = startTestTemp(env, base);
    assert.ok(root.startsWith(path.join(base, "pi-gui-test-run-")));
    assert.ok(fs.statSync(root).isDirectory());
    assert.deepEqual(env, {
      PI_GUI_TEST_TEMP_ROOT: root,
      TMPDIR: root,
      TMP: root,
      TEMP: root,
    });

    fs.mkdirSync(path.join(root, "lifecycle-kind-abc", "nested"), { recursive: true });
    fs.writeFileSync(path.join(root, "lifecycle-kind-abc", "nested", "file"), "x");
    endTestTemp(root);
    assert.equal(fs.existsSync(root), false);
    assert.deepEqual(fs.readdirSync(base), []);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("a run started inside another run uses the outer run's folder and does not delete it", () => {
  const base = parent();
  try {
    const outer = {};
    const root = startTestTemp(outer, base);
    const inner = { ...outer };
    assert.equal(startTestTemp(inner, base), undefined);
    assert.equal(inner.TMPDIR, root);
    endTestTemp(undefined);
    assert.ok(fs.existsSync(root));
    assert.deepEqual(fs.readdirSync(base), [path.basename(root)]);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("starting a run deletes the folders of runs that ended without cleaning up, and no others", () => {
  const base = parent();
  try {
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const stale = path.join(base, "pi-gui-test-run-stale");
    const fresh = path.join(base, "pi-gui-test-run-fresh");
    const other = path.join(base, "someone-elses-folder");
    for (const dir of [stale, fresh, other]) fs.mkdirSync(dir);
    fs.utimesSync(stale, twoDaysAgo, twoDaysAgo);
    fs.utimesSync(other, twoDaysAgo, twoDaysAgo);

    const root = startTestTemp({}, base);

    assert.equal(fs.existsSync(stale), false, "a run folder older than a day is deleted");
    assert.ok(fs.existsSync(fresh), "another run that may still be going is kept");
    assert.ok(fs.existsSync(other), "a folder that is not a run folder is kept");
    assert.ok(fs.existsSync(root));
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test(
  "a run folder that cannot be deleted does not fail the run",
  { skip: process.platform === "win32" },
  () => {
    const base = parent();
    const locked = path.join(base, "pi-gui-test-run-locked", "read-only");
    try {
      fs.mkdirSync(locked, { recursive: true });
      fs.writeFileSync(path.join(locked, "file"), "x");
      fs.chmodSync(locked, 0o500);
      assert.doesNotThrow(() => endTestTemp(path.dirname(locked)));
    } finally {
      fs.chmodSync(locked, 0o700);
      fs.rmSync(base, { recursive: true, force: true });
    }
  },
);
