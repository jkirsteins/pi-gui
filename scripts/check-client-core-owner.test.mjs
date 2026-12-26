import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkClientCoreOwner, crateErrors } from "./check-client-core-owner.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ratchetFile = "scripts/client-core-ratchet.json";

function put(root, file, text) {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), text);
}

function copy(root, file) {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  copyFileSync(path.join(repo, file), path.join(root, file));
}

/** A temporary tree with the given files, each with its own baseline. */
function tree(files, baseline) {
  const root = mkdtempSync(path.join(tmpdir(), "client-core-owner-"));
  for (const [file, text] of Object.entries(files)) put(root, file, text);
  put(root, ratchetFile, JSON.stringify({ version: 1, files: baseline }));
  return root;
}

function ratchet(files, baseline) {
  const root = tree(files, baseline);
  try {
    return checkClientCoreOwner(root, { area: "ratchet" });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function areaTree(area, files, edit) {
  const root = mkdtempSync(path.join(tmpdir(), "client-core-owner-"));
  try {
    for (const file of files) copy(root, file);
    for (const [file, change] of Object.entries(edit)) {
      put(root, file, change(readFileSync(path.join(repo, file), "utf8")));
    }
    return checkClientCoreOwner(root, { area });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const REMOTE = [
  "crates/pi-remote-core/src/app.rs",
  "crates/pi-remote-core/src/mirror.rs",
  "crates/pi-remote-core/src/queue.rs",
  "crates/pi-remote-core/src/uploads.rs",
  "crates/pi-remote-core/src/connection.rs",
];
const DESKTOP_STATE = "apps/desktop/contracts/desktop-state.ts";
const APP_STATE = "apps/desktop/src/app/desktop-app-state.ts";
const DRAFT_HOOK = "apps/desktop/src/features/conversation/hooks/use-composer-draft-sync.ts";
const COMPOSER_HOOK = "apps/desktop/src/features/conversation/hooks/use-session-composer.tsx";

function assertNames(errors, file) {
  assert.ok(
    errors.some(
      (error) => error.includes(file) && error.includes("new client logic belongs in the core"),
    ),
    errors.join("\n") || "the guard found nothing",
  );
}

test("the shared core sits under both surfaces and depends on neither", () => {
  assert.deepEqual(crateErrors(repo), []);
});

test("one more if in a .ts file under the window fails", () => {
  const file = "apps/desktop/src/a.ts";
  assertNames(
    ratchet(
      { [file]: "export const f = (x: number) => { if (x) return 1; return 0; };" },
      {
        [file]: { decisions: 0, state: 0 },
      },
    ),
    file,
  );
});

test("one more && inside the JSX of a .tsx view fails", () => {
  const file = "apps/desktop/src/view.tsx";
  assertNames(
    ratchet(
      {
        [file]:
          "export function V({ open }: { open: boolean }) { return <div>{open && <span />}</div>; }",
      },
      { [file]: { decisions: 0, state: 0 } },
    ),
    file,
  );
});

test("one more useState in a .tsx file fails", () => {
  const file = "apps/desktop/src/stateful.tsx";
  assertNames(
    ratchet(
      {
        [file]:
          'import { useState } from "react"; export function S() { const [a] = useState(0); const [b] = useState(1); return <i>{a + b}</i>; }',
      },
      { [file]: { decisions: 0, state: 1 } },
    ),
    file,
  );
});

test("a new .tsx file with a decision and no baseline entry fails", () => {
  const file = "apps/desktop/src/fresh.tsx";
  assertNames(ratchet({ [file]: "export const f = (x: number) => (x ? 1 : 0);" }, {}), file);
});

test("a baseline entry for a file that does not exist fails", () => {
  assertNames(
    ratchet({}, { "apps/desktop/src/gone.ts": { decisions: 0, state: 0 } }).map(
      (e) => `${e} belongs in the shared core`,
    ),
    "apps/desktop/src/gone.ts",
  );
});

test("applySelectedTranscriptPatch with a body of its own fails", () => {
  const errors = areaTree("transcript", [...REMOTE, DESKTOP_STATE, APP_STATE], {
    [DESKTOP_STATE]: (text) =>
      text.replace(
        "return applyTranscriptPatch(record, patch);",
        "if (!record) return undefined; return applyTranscriptPatch(record, patch);",
      ),
  });
  assertNames(errors, DESKTOP_STATE);
});

test("use-session-composer.tsx declaring windowError again fails", () => {
  const errors = areaTree("outgoing", [...REMOTE, COMPOSER_HOOK], {
    [COMPOSER_HOOK]: (text) =>
      text.replace(
        "const [, renderAgain]",
        "const [windowError, setWindowError] = useState(undefined);\n  const [, renderAgain]",
      ),
  });
  assertNames(errors, COMPOSER_HOOK);
});

test("use-composer-draft-sync.ts without its windowCore.draftEdit call fails", () => {
  const errors = areaTree("drafts", [...REMOTE, DRAFT_HOOK], {
    [DRAFT_HOOK]: (text) => text.replaceAll("windowCore.draftEdit(", "windowCore.draftTimerFired("),
  });
  assertNames(errors, DRAFT_HOOK);
});

test("the guard passes on the repository", () => {
  assert.deepEqual(checkClientCoreOwner(repo), []);
});

test("the rule is written in apps/desktop/AGENTS.md", () => {
  const rules = readFileSync(path.join(repo, "apps/desktop/AGENTS.md"), "utf8");
  assert.ok(
    rules.includes(
      "Client logic and client state go in the shared Rust core (`crates/pi-client-core`), never in the window's TypeScript.",
    ),
  );
});

test("pnpm check and the guard tests run the guard", () => {
  const manifest = JSON.parse(readFileSync(path.join(repo, "package.json"), "utf8"));
  assert.ok(manifest.scripts.check.includes("node scripts/check-client-core-owner.mjs"));
  assert.ok(manifest.scripts["test:guards"].includes("scripts/check-client-core-owner.test.mjs"));
});
