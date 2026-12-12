import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { actionHelperBypasses, stateMethodNames } from "./check-action-helper.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SAMPLE = `import type { PiDesktopApi } from "../../contracts/ipc";
import type { RunStateAction, StateActionRequest } from "../app/actions/use-desktop-actions";
declare const api: PiDesktopApi; declare const runStateAction: RunStateAction;
export const ok1 = () => runStateAction({ key: "k", label: "l", run: () => api.archive("a") });
export const ok2 = () => runStateAction({ key: "k", label: "l", run: async () => { await api.archive("a"); return api.archive("b").then((s) => s); } });
const start = (build: (desktopApi: PiDesktopApi) => StateActionRequest) => void runStateAction(build(api));
export const ok3 = () => start((desktopApi) => ({ key: "k", label: "l", run: () => desktopApi.archive("x") }));
export const ok4 = (): StateActionRequest => ({ key: "k", label: "l", run() { return api.archive("m"); } });
export const read = () => api.getState();
export const pingOk = () => api.ping();
export const BAD_direct = () => api.archive("x"); // BAD
export const BAD_untyped = () => ({ run: () => api.archive("y") }); // BAD
export const BAD_ref = api.archive; // BAD
const { archive: BAD_destructure } = api; // BAD
export const BAD_elem = () => api["archive"]("z"); // BAD
export { BAD_destructure };
`;

function writeFixture(root, extraFiles = {}) {
  const files = {
    "apps/desktop/tsconfig.json": JSON.stringify({
      compilerOptions: {
        strict: true,
        target: "ES2022",
        module: "ESNext",
        moduleResolution: "Bundler",
        noEmit: true,
        lib: ["ES2022", "DOM"],
      },
      include: ["src"],
    }),
    "apps/desktop/contracts/desktop-state.ts":
      "export interface DesktopAppState { readonly revision: number }\n",
    "apps/desktop/contracts/ipc.ts": `import type { DesktopAppState } from "./desktop-state";
export interface PiDesktopApi { getState(): Promise<DesktopAppState>; archive(id: string): Promise<DesktopAppState>; ping(): Promise<string>; updateComposerDraft(draft: string): Promise<DesktopAppState>; }
`,
    "apps/desktop/src/app/actions/use-desktop-actions.ts": `import type { DesktopAppState } from "../../../contracts/desktop-state";
export interface StateActionRequest { readonly key: string; readonly label: string; readonly run: (release: () => void) => Promise<DesktopAppState>; }
export type RunStateAction = (request: StateActionRequest) => Promise<unknown>;
`,
    "apps/desktop/src/features/sample.ts": SAMPLE,
    ...extraFiles,
  };
  for (const [file, text] of Object.entries(files)) {
    const target = path.join(root, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
}

const DIRECT = (
  name,
) => `import type { PiDesktopApi } from "${name === "helper" ? "../../../contracts/ipc" : name === "draft" ? "../../../../contracts/ipc" : "../../contracts/ipc"}";
declare const api: PiDesktopApi;
export const x = () => api.${name === "helper" ? "archive" : "updateComposerDraft"}("a");
`;

test("a call outside the action helper fails the check", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "action-helper-"));
  try {
    writeFixture(root, {
      "apps/desktop/src/app/actions/helper.ts": DIRECT("helper"),
      "apps/desktop/src/features/conversation/hooks/use-composer-draft-sync.ts": DIRECT("draft"),
      "apps/desktop/src/features/other-draft.ts": DIRECT("other"),
    });
    const expected = SAMPLE.split("\n")
      .flatMap((line, index) =>
        line.endsWith("// BAD")
          ? [`apps/desktop/src/features/sample.ts:${index + 1}: archive`]
          : [],
      )
      .concat("apps/desktop/src/features/other-draft.ts:3: updateComposerDraft");
    assert.equal(expected.length, 6);
    assert.deepEqual(actionHelperBypasses(root).sort(), expected.sort());

    writeFileSync(
      path.join(root, "apps/desktop/src/features/missing-import.ts"),
      'import "./missing";\n',
    );
    assert.throws(() => actionHelperBypasses(root), /does not resolve/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the renderer calls main for app state only through the action helper", () => {
  assert.deepEqual(actionHelperBypasses(repoRoot), []);
  const names = stateMethodNames(repoRoot);
  for (const name of [
    "submitComposer",
    "selectSession",
    "forkThread",
    "reorderPinnedSessions",
    "respondToHostUiRequest",
  ]) {
    assert.ok(names.includes(name), `missing ${name}`);
  }
});

test("pnpm check runs both renderer IPC guards", () => {
  const scripts = JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8")).scripts;
  assert.match(scripts["test:guards"], /scripts\/check-action-helper\.test\.mjs/);
  assert.match(scripts["test:guards"], /scripts\/renderer-sync-ipc\.test\.mjs/);
  assert.match(scripts["test:baseline"], /pnpm test:guards/);
  assert.match(scripts.check, /pnpm test:baseline/);
});
