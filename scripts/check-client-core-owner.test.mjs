import assert from "node:assert/strict";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkClientCoreOwner, countLogic, crateErrors } from "./check-client-core-owner.mjs";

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
    for (const file of [
      ...files,
      ratchetFile,
      "apps/desktop/contracts/client-core.ts",
      WINDOW_CLIENT,
    ])
      copy(root, file);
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
const WINDOW_CLIENT = "crates/pi-client-wasm/src/client.rs";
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

test("the guard runs when called through a symlinked path", () => {
  const file = "apps/desktop/src/a.ts";
  const root = tree(
    { [file]: "export const f = (x: number) => { if (x) return 1; return 0; };" },
    { [file]: { decisions: 0, state: 0 } },
  );
  const links = mkdtempSync(path.join(tmpdir(), "client-core-link-"));
  try {
    symlinkSync(realpathSync(repo), path.join(links, "link"));
    const result = spawnSync(
      process.execPath,
      [path.join(links, "link", "scripts", "check-client-core-owner.mjs"), "--area", "ratchet"],
      { cwd: root, encoding: "utf8" },
    );
    assert.equal(result.status, 1, `${result.stdout}${result.stderr}`);
    assert.ok(result.stderr.includes(file), result.stderr);
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(links, { recursive: true, force: true });
  }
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

test("a transcript store in the window's client fails", () => {
  const files = [...REMOTE, DESKTOP_STATE, APP_STATE];
  assert.deepEqual(areaTree("transcript", files, {}), []);
  for (const [field, name] of [
    ["held", "held"],
    ["r#type", "type"],
  ]) {
    const errors = areaTree("transcript", files, {
      [WINDOW_CLIENT]: (text) =>
        text.replace(
          "pub struct DesktopClient<C, V> {",
          `pub struct DesktopClient<C, V> {\n    ${field}: Transcript<u32>,`,
        ),
    });
    assert.equal(errors.length, 1, errors.join("\n"));
    assert.ok(errors[0].includes(WINDOW_CLIENT) && errors[0].includes(`field ${name};`), errors[0]);
  }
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

test("a transcript listener that throws away transcriptPayload fails", () => {
  const errors = areaTree("transcript", [...REMOTE, DESKTOP_STATE, APP_STATE], {
    [APP_STATE]: (text) =>
      text
        .replace("const decision = windowCore.transcriptPayload(", "windowCore.transcriptPayload(")
        .concat(
          "\nlet askedForCopy = false;\nif (!askedForCopy) { askedForCopy = true; api.resendSelectedTranscript(); }\n",
        ),
  });
  assertNames(errors, APP_STATE);
  assert.ok(
    errors.some((error) => error.includes("does not use the result")),
    errors.join("\n"),
  );
});

test("a composer that throws away composerError and keeps its own error state fails", () => {
  const errors = areaTree("outgoing", [...REMOTE, COMPOSER_HOOK], {
    [COMPOSER_HOOK]: (text) =>
      text
        .replace(
          "? windowCore.composerError(workspaceId, selectedSessionId)",
          "? void windowCore.composerError(workspaceId, selectedSessionId)",
        )
        .replace(
          "const [, renderAgain]",
          "const [localError, setLocalError] = useState<string | undefined>(undefined);\n  const [, renderAgain]",
        ),
  });
  assertNames(errors, COMPOSER_HOOK);
  assert.ok(
    errors.some((error) => error.includes("does not use the result")),
    errors.join("\n"),
  );
});

test("a wrapper that decides in the core call's arguments fails", () => {
  const errors = areaTree("drafts", [...REMOTE, DRAFT_HOOK], {
    [DRAFT_HOOK]: (text) =>
      text.replace(
        "return shouldAdoptInCore(source, localEditPending);",
        'return shouldAdoptInCore("persist", localEditPending && (source === "persist" || source === "state" || source === "command"));',
      ),
  });
  assert.ok(
    errors.some((error) => error.includes("shouldAdoptComposerSnapshot")),
    errors.join("\n"),
  );
});

test("a useState imported under another name still counts", () => {
  const file = "apps/desktop/src/aliased.tsx";
  assertNames(
    ratchet(
      {
        [file]:
          'import { useState, useState as makeState } from "react"; export function S() { const [a] = useState(0); const [b] = makeState(1); return <i>{a + b}</i>; }',
      },
      { [file]: { decisions: 0, state: 1 } },
    ),
    file,
  );
});

test("every counted form of a React state hook counts", () => {
  const text = `import React, { useState, useReducer as makeReducer } from "react";
const { useState: makeState } = React;
const makeRef = React.useRef;
export function C() {
  useState(0);
  React.useState(1);
  makeReducer((s: number) => s, 0);
  makeState(2);
  makeRef(null);
  const { useRef } = React;
  useRef(null);
  return null;
}
`;
  assert.deepEqual(countLogic(text, "apps/desktop/src/hooks.tsx"), {
    decisions: 0,
    state: 6,
    compares: 0,
  });
});

test("a hook destructured from React adds to the count", () => {
  const file = "apps/desktop/src/destructured.tsx";
  assertNames(
    ratchet(
      {
        [file]:
          'import React from "react"; export function C() { React.useState(0); const { useState } = React; useState(1); return null; }',
      },
      { [file]: { decisions: 0, state: 1 } },
    ),
    file,
  );
});

const contracts = "apps/desktop/contracts";
const groups = `${contracts}/thread-groups.ts`;
const mirror = "crates/pi-remote-core/src/mirror.rs";
const files = [
  ...[
    "archive-family",
    "lead-decisions",
    "stage-title",
    "task-threads",
    "thread-groups",
    "thread-list-facts",
    "thread-recency",
    "workflow-cards",
    "workflow-order",
    "workflow-progress",
    "workflows",
  ].map((name) => `${contracts}/${name}.ts`),
  ...[...REMOTE, ...["header", "archive"].map((name) => `crates/pi-remote-core/src/${name}.rs`)],
];
const fails = (file, edit) => assertNames(areaTree("thread-list", files, { [file]: edit }), file);
const replaced = (body, next) => (text) => {
  assert.ok(text.includes(body));
  return text.replace(body, next);
};
test("thread list rules", () => {
  assert.deepEqual(areaTree("thread-list", files, {}), []);
  fails(groups, (text) => `${text}\nexport function extra(a) {\n  if (a) return 1;\n}\n`);
  fails(groups, (text) => {
    const body = "return rowMark(thread).indicator;";
    assert.ok(text.includes(body));
    return text.replace(body, 'return "none";');
  });
  fails(mirror, (text) => `${text}\nfn quiet_indicator() {}\n`);
  assert.deepEqual(checkClientCoreOwner(repo, { area: "thread-list" }), []);
});

test("thread list rules: a discarded core result or an early phone mark fails", () => {
  assert.deepEqual(areaTree("thread-list", files, {}), []);
  fails(
    groups,
    replaced(
      "return rowMark(thread).indicator;",
      'const ignored = rowMark(thread);\n  return "none";',
    ),
  );
  fails(
    mirror,
    replaced(
      "let found = thread_mark(own, nested);",
      "if facts.needs_you {\n        return ThreadIndicatorView::Waiting;\n    }\n    let found = thread_mark(own, nested);",
    ),
  );
  fails(groups, (text) => `${text}\nexport const THREAD_HISTORY_PREVIEW_LIMIT = 4;\n`);
});

test("thread list rules: a late phone mark or a TypeScript comparison fails", () => {
  const found = "let found = thread_mark(own, nested);";
  const arm = "(Mark::Waiting, _) => ThreadIndicatorView::Waiting,";
  assert.deepEqual(areaTree("thread-list", files, {}), []);
  fails(
    mirror,
    replaced(
      found,
      `${found}\n    if facts.needs_you {\n        return ThreadIndicatorView::Waiting;\n    }`,
    ),
  );
  fails(
    mirror,
    replaced(arm, `${arm}\n        (_, _) if facts.needs_you => ThreadIndicatorView::Waiting,`),
  );
  fails(
    mirror,
    replaced(found, "let mut found = thread_mark(own, nested);\n    found.mark = Mark::Waiting;"),
  );
  fails(
    groups,
    replaced("overflow: previewOverflows(threads.length),", "overflow: threads.length > 4,"),
  );
  assert.deepEqual(checkClientCoreOwner(repo, { area: "thread-list" }), []);
});

test("thread action rules", () => {
  const desktop = "apps/desktop/src";
  const patches = `${desktop}/app/actions/state-patches.ts`;
  const menu = `${desktop}/features/threads/thread-actions.tsx`;
  const projectHook = `${desktop}/features/threads/hooks/use-workspace-menu.tsx`;
  const header = "crates/pi-remote-core/src/header.rs";
  const actionFiles = [
    ...["archive-family", "thread-action-facts", "thread-list-facts"].map(
      (name) => `apps/desktop/contracts/${name}.ts`,
    ),
    patches,
    menu,
    projectHook,
    COMPOSER_HOOK,
    `${desktop}/features/threads/hooks/use-thread-actions.ts`,
    `${desktop}/features/conversation/composer-panel.tsx`,
    `${desktop}/app/App.tsx`,
    header,
    "crates/pi-remote-core/src/app.rs",
    "crates/pi-remote-core/src/archive.rs",
  ];
  const run = (edit) => areaTree("thread-actions", actionFiles, edit);
  assert.deepEqual(run({}), []);
  const restore = /export function restoreSessionPatch[\s\S]*?\n}\n/;
  assertNames(
    run({
      [patches]: (text) => {
        assert.match(text, restore);
        return text.replace(
          restore,
          "export function restoreSessionPatch(target: WorkspaceSessionTarget): StatePatch {\n  return (state) => state;\n}\n",
        );
      },
    }),
    patches,
  );
  assertNames(
    run({ [menu]: (text) => `${text}\nexport function extra(a) {\n  if (a) return 1;\n}\n` }),
    menu,
  );
  assertNames(
    run({
      [COMPOSER_HOOK]: replaced(
        '!canStop(selectedSession.status === "running", Boolean(selectedSession.subThread))',
        'selectedSession.status !== "running"',
      ),
    }),
    COMPOSER_HOOK,
  );
  assertNames(
    run({
      [projectHook]: replaced(
        'question("removeWorktree", worktree.name)',
        "`Remove worktree ${worktree.name}? This removes the git worktree from disk.`",
      ),
    }),
    projectHook,
  );
  assertNames(
    run({
      [header]: replaced("!name_changes(current.as_bytes(), name.as_bytes())", "current == name"),
    }),
    header,
  );
  const archive = "crates/pi-remote-core/src/archive.rs";
  assertNames(
    run({
      [archive]: (text) =>
        replaced(
          "archive_asks, ",
          "",
        )(replaced("!archive_asks(finished(&row))", "finished(&row)")(text)),
    }),
    archive,
  );
  assert.deepEqual(checkClientCoreOwner(repo, { area: "thread-actions" }), []);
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

function wiringErrors(manifest) {
  const errors = [];
  const parts = (script) => {
    const split = script.split(" && ");
    if (split.some((part) => /\|\||;|\||&/.test(part)))
      errors.push(`${script} chains with more than &&`);
    return split.map((part) => part.trim());
  };
  if (!parts(manifest.scripts.check).includes("node scripts/check-client-core-owner.mjs")) {
    errors.push("check does not run the guard");
  }
  const guards = parts(manifest.scripts["test:guards"]).some(
    (part) =>
      part.startsWith("node --test ") &&
      part.split(" ").includes("scripts/check-client-core-owner.test.mjs"),
  );
  if (!guards) errors.push("test:guards does not run the guard test");
  return errors;
}

test("pnpm check and the guard tests run the guard", () => {
  const manifest = JSON.parse(readFileSync(path.join(repo, "package.json"), "utf8"));
  assert.deepEqual(wiringErrors(manifest), []);
  const broken = structuredClone(manifest);
  broken.scripts.check = broken.scripts.check.replace(
    "node scripts/check-client-core-owner.mjs",
    "false || node scripts/check-client-core-owner.mjs",
  );
  assert.ok(wiringErrors(broken).length > 0);
});
