## Context

pi-gui pins `@earendil-works/pi-ai` and `@earendil-works/pi-coding-agent` at `^1.8.0` (lockfile 1.8.0) in `packages/pi-sdk-driver/package.json` and `apps/desktop/package.json`. It bundles `pi-claude-bridge` 0.13.2 with the pnpm patch `patches/pi-claude-bridge@0.13.2.patch` (listed in `pnpm-workspace.yaml` under `patchedDependencies`). The bridge builds its model list from pi-ai's anthropic catalog. pi-ai first has `claude-opus-5-6` in 1.11.0. 1.12.0 is the latest and has both 5.6 models. pi-coding-agent 1.12.0 pins pi-ai 1.12.0 exactly.

The lifecycle role table is `plugins/lifecycle/roles.json`. It is the only place in product code with 5.5 defaults. `plugins/lifecycle/extensions/lifecycle.ts` also names `claude-bridge/claude-opus-5-5` in the `model` parameter description of `switch_worker_model`, but only as an example of the id format.

## Goals / Non-Goals

**Goals:** the user's confirmed understanding: both 5.6 models selectable under `claude-bridge` and `anthropic` with 1M context through the bridge; lead, designer, gate and reviewer fallback on Opus 5.6; implementer and babysitter on Sonnet 5.6; 5.5 models still selectable.

**Non-Goals:**

- The `switch_worker_model` description example. It is not a default.
- The OpenAI reviewer model, the Haiku 5.5 title model (`packages/pi-sdk-driver/src/small-model-session.ts`), effort defaults.
- Models saved on existing threads, and the user's own `defaultModel` in `~/.pi/agent/settings.json`.
- Rewording archived changes, archived backlog tasks, and main specs that use `claude-opus-5-5` only as fixture data (`remote-client-core`, `remote-protocol`, `provider-limit-status`, `thread-auto-title`, `desktop-remote-api`, `sidebar-model-mark`, `worker-model-switch`). They describe a thread that picked 5.5, which stays valid.
- Adopting new pi 1.9 to 1.12 features.

## Decisions

### 1. Upgrade pi to 1.12.0, not register the models in pi-gui

Change `"^1.8.0"` to `"^1.12.0"` for both `@earendil-works/pi-ai` and `@earendil-works/pi-coding-agent` in `packages/pi-sdk-driver/package.json` and `apps/desktop/package.json` (four lines). Run `pnpm install` to update `pnpm-lock.yaml`. Registering the 5.6 models ourselves would work around pi and break the rule to keep the driver thin.

### 2. Bridge 0.13.4 with the ported patch

Change `"pi-claude-bridge": "0.13.2"` to `"0.13.4"` in `packages/pi-sdk-driver/package.json`. In `pnpm-workspace.yaml` replace `pi-claude-bridge@0.13.2: patches/pi-claude-bridge@0.13.2.patch` with `pi-claude-bridge@0.13.4: patches/pi-claude-bridge@0.13.4.patch`. Delete the old patch file.

The patch has two parts: the `PI_GUI_CLAUDE_EXECUTABLE` override in `src/cc-child.ts` (TASK-160) and the served-tools sync (`src/served-tools.ts`, `src/query-state.ts`, `src/index.ts`, `src/mcp-server.ts`). Only one hunk of `src/mcp-server.ts` conflicts on 0.13.4. 0.13.4 added one comment line above the `ListToolsRequestSchema` handler: `// Keep this synchronous: inline resumes rely on it (see "await-initialize" in index.ts, #306).` The ported hunk keeps that comment above the patched handler. The patched handler stays synchronous: it only queues the waiter with `queueMicrotask`, so the comment still holds.

Make the new patch with `pnpm patch pi-claude-bridge@0.13.4`: in the folder it opens, apply the old patch with `patch -p1 < <worktree>/patches/pi-claude-bridge@0.13.2.patch`. Resolve the one rejected hunk of `src/mcp-server.ts` by hand: `createToolServer(name, initialTools)`, `capabilities: { tools: { listChanged: true } }`, `let tools = initialTools;`, `let onRelisted: (() => void) | undefined;` after the `assertObjectSchema` loop, then the 0.13.4 comment line, then the block-bodied `ListToolsRequestSchema` handler from the old patch. Delete `*.rej` and `*.orig`. Then run `pnpm patch-commit <that folder>`. The spike's result of this procedure is `/tmp/spike-b809e7/ported.patch` (253 lines). Its added and removed lines equal the old patch's, except the moved `onRelisted` line.

### 3. Fix the tests pi 1.12 breaks, nothing in product code

On pi 1.12, pi appends a `<model>` section (`You are powered by the model ...`) to every system prompt, also to a custom one. Two driver tests compare the exact system prompt of a small-model request: "the title request uses the guidance from thread-title-prompt" in `packages/pi-sdk-driver/test/thread-title-generator.test.mts` and "the request holds the project name and candidate paths only, and an exact answer is returned" in `packages/pi-sdk-driver/test/workspace-icon-picker.test.mts`. The title test already strips pi's `<cwd>` section with a regex. Both tests strip the `<model>` section the same way: `.replace(/\n\n<model>\n[\s\S]*?\n<\/model>/, "")` before the existing comparison. The extra section is pi's behaviour and harmless for titles, so product code does not change.

### 4. Make the bridge test file hermetic

A pi-gui thread exports `PI_GUI_CLAUDE_EXECUTABLE` (the patched bridge then runs the real `claude`, not the stand-in) and `PI_GUI_PROCESS_ROLE=runtime` (the catalog then refuses writes). With them set, "the bundled bridge launches the claude found on PATH" already fails on the base branch. At the top of `packages/pi-sdk-driver/test/bundled-claude-bridge.test.mts`, before `const bridge = bundledClaudeBridge();`, delete both from `process.env`. The spike showed all 5 existing tests then pass in a pi-gui thread's environment.

### 5. The role table and its tests

In `plugins/lifecycle/roles.json` replace `claude-opus-5-5` with `claude-opus-5-6` (lead, designer, gate, reviewer fallback) and `claude-sonnet-5-5` with `claude-sonnet-5-6` (implementer, babysitter). Tests that expect the table's model change with it: `roles.test.ts`, `lifecycle-lead-model.test.ts` (`OPUS`), `lifecycle-model-fallback.test.ts` (`OPUS` and `sonnet`). The scenario "Reviewer model has no sign-in or is unknown" merges two main-spec scenarios with the same behaviour. Its THEN holds for both cases, so the test "a reviewer whose OpenAI model is unknown runs on Opus and says so" gains the asserts the no-sign-in test already has: `r.efforts` is `["high"]`, `r.name` is "Reviewer: Ship it", `r.messages[0]?.display` is true, and the message text includes `PRIMARY` and `OPUS`. Tests that use 5.5 only as an arbitrary model (`lifecycle-worker-model.test.ts`, `lifecycle-role-recovery.test.ts`, `usage-warning.test.ts`) stay.

### 6. The desktop picker check

A new core spec `apps/desktop/tests/core/claude-bridge-models.spec.ts` with the test "the composer offers Opus 5.6 and Sonnet 5.6 on the Claude bridge". Its profile is like `setUp` in `apps/desktop/tests/core/claude-code-check.spec.ts`: only the two bridge 5.6 models enabled, a logged-in stand-in `claude` on an exact `PATH`, and `PI_APP_TEST_CLAUDE_BRIDGE: "1"`. A new thread's model picker is under `.new-thread__hint`, not `.composer__bar`. Use this file as written. It passed in the spike (see Spikes):

```ts
import { chmod, mkdir, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  openNewThread,
  seedAgentDir,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

test("the composer offers Opus 5.6 and Sonnet 5.6 on the Claude bridge", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("claude-bridge-models-workspace");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir, {
    enabledModels: ["claude-bridge/claude-opus-5-6", "claude-bridge/claude-sonnet-5-6"],
  });
  const bin = join(userDataDir, "bin");
  await mkdir(bin, { recursive: true });
  const claude = join(bin, "claude");
  await writeFile(claude, `#!/bin/sh\necho '{"loggedIn": true}'\nexit 0\n`);
  await chmod(claude, 0o755);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: {
      PATH: `${bin}${delimiter}/usr/bin${delimiter}/bin`,
      PI_APP_TEST_EXACT_PATH: "1",
      PI_APP_TEST_CLAUDE_BRIDGE: "1",
    },
  });
  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await openNewThread(window);
    const scope = window.locator(".new-thread__hint").first();
    await scope.locator(".model-selector__badge").first().click();
    const dropdown = scope.locator(".model-selector__dropdown").first();
    await expect(dropdown).toBeVisible();
    await expect(dropdown).toContainText("Claude Opus 5.6");
    await expect(dropdown).toContainText("Claude Sonnet 5.6");
    await dropdown.getByRole("button", { name: /Claude Opus 5\.6/ }).click();
    await expect(window.getByRole("button", { name: "claude-bridge:claude-opus-5-6" }).first()).toBeVisible();
  } finally {
    await harness.close();
  }
});
```

Script in `apps/desktop/package.json`, next to the other `test:core:*` scripts: `"test:core:claude-bridge-models": "pnpm build && node scripts/run-core-spec.mjs apps/desktop/tests/core/claude-bridge-models.spec.ts"`.

## Spikes

All in `/tmp/spike-b809e7`, a copy of the tracked files of this worktree.

| Spike | Result |
|---|---|
| Old patch on 0.13.4 with `git apply --check` | Fails on `src/index.ts` (context offset only) and `src/mcp-server.ts`. With `patch -p1`, only 1 of 4 hunks of `src/mcp-server.ts` fails. Cause: one new comment line in 0.13.4. |
| Ported patch (Decision 2) | `git apply --check` clean on 0.13.4. `pnpm install` with it in `patchedDependencies` succeeds. A first attempt with `diff -ruN` headers was rejected by pnpm (`ERR_PNPM_PATCH_FAILED`); a `git diff` patch works. |
| `pnpm typecheck` on pi 1.12 + bridge 0.13.4 | Exit 0. No type errors. |
| Driver tests (`pnpm --filter @pi-gui/pi-sdk-driver test`), `PI_*` unset | Base 1.8: 341/341 pass. 1.12: 339/341. The 2 failures are the exact system prompt tests of Decision 3. The served-tools tests (`claude-bridge-tool-server`, `claude-bridge-deferred-tools`) pass, so the ported patch works. |
| Lifecycle plugin tests (`pnpm --dir plugins/lifecycle test`) | 513/513 on both. |
| Desktop unit tests (`pnpm test:desktop-unit`) | 1167 passed, 1 skipped on both. |
| Model list and session on 1.12 + 0.13.4 | Model list has `claude-opus-5-6`, `claude-sonnet-5-6` and the 5.5 models under `claude-bridge` and `anthropic`. Session `claude-bridge` models: every 5.5 and 5.6 Opus and Sonnet at `contextWindow` 1000000. Base 1.8 lists no 5.6 model. |
| Turn on each 5.6 model with a stand-in `claude` | Launched with `--model=claude-opus-5-6[1m]` and `--model=claude-sonnet-5-6[1m]`. `setModel` to a `claude-bridge` model works with an empty `auth.json`. |
| Bridge tests in a pi-gui thread's environment | "the bundled bridge launches the claude found on PATH" fails on base. Deleting `PI_GUI_CLAUDE_EXECUTABLE` and `PI_GUI_PROCESS_ROLE` at the top of the test file: 5/5 pass. |
| pi-ai 1.12 catalog names | "Claude Opus 5.6" and "Claude Sonnet 5.6". |
| Desktop core spec of Decision 6, `pnpm --filter @pi-gui/desktop run test:core:claude-bridge-models` (`PI_*` unset) | On 1.12 + 0.13.4: build, then 1 passed (56 s). The same spec on the 1.8 base: failed. The new-thread picker shows "No models available" (screenshot), so the test times out at the "Claude Opus 5.6" step. A first draft used `.composer__bar`; a new thread's picker is `.new-thread__hint`. |



## Risks / Trade-offs

- pi 1.9 to 1.12 also change behaviour pi-gui does not test, for example codemode's prompt section and Radius defaults. -> The full driver, plugin and desktop unit suites pass. CI runs the core e2e lane on the pull request.
- The bridge patch must be ported again on the next bridge bump. -> Unchanged from today (TASK-160 tracks getting the override upstream).

## Review bar

The checks prove:

- The model list and a session register both 5.6 models under `claude-bridge` and `anthropic`, next to the 5.5 models, at the 1M context window.
- A turn on each 5.6 model launches `claude` with its `[1m]` model id.
- The desktop composer lists and selects `claude-bridge/claude-opus-5-6`.
- The role table resolves every role to its 5.6 model, the reviewer falls back to Opus 5.6, and a lead gets Opus 5.6.
- `request_mcp_server` is always declared, the hidden MCP note is added only when the list changes and reaches the model after the user's message, and a request for a server with no open row answers at once with the list.

They leave out, as accepted risk:

- A real Claude reply on a 5.6 model. It needs a real sign-in; only the opt-in `live` lane or a manual run can show it.
- That Anthropic really serves 1M on the `[1m]` ids. The bridge upstream measured it (`MEASURED_ONE_M`, issue #334).
- The packaged app. The opt-in `test:prod:packaged-claude-bridge` lane covers it.
- Whether a real model calls `request_mcp_server` at the right time. Only the note text and the tool description guide it.

## Size

The change has 24 scenarios: 13 role-models, 3 bundled-claude-bridge and 8 mcp-sign-in (review round 3, of which 4 are copied unchanged). 13 are role-models scenarios copied from the main spec. They keep their tests and `Verified by` commands; only the model id changes in their text. The exception is the reviewer fallback requirement: it is removed and added again as "The reviewer falls back to Opus 5.6 when its model cannot be used", because OpenSpec cannot drop a scenario from a MODIFIED block, and its two scenarios for an unknown and a refused reviewer model are merged into one. Keep one change: the pi upgrade, the bridge bump and the new defaults must land together. Defaults on 5.6 without the upgrade fail to set the model, and the upgrade alone delivers nothing the user asked for.

## Review fix round 1

The reviewer's three blocking findings are accepted. The fix plan is in `tasks.md` under "Review fix round 1". Finding 1 is a pi 1.12 change: the `codemode` tool's `reachesTools` now returns `[]`, so the driver's MCP attention extension recognizes a searching script by the source of the script, using pi's own `DISCOVERY_GLOBALS` from `@earendil-works/pi-codemode/discovery`. Spike in `/tmp/spike-b809e7/repo` (pi 1.12): the reviewer's check `check-codemode-attention.mjs` fails on the current driver and passes with that fix (the result ends with the hint and `request_mcp_server` is active). The fake `codemode` tool in `mcp-attention.test.mts` hid the break, so the test now uses pi's real tool. Findings 2 and 3 tighten two bridge test assertions. No scenario changes.

## Review fix round 2

Both new blocking findings are accepted. The fix plan is in `tasks.md` under "Review fix round 2". Finding 1: the round 1 regex also matched discovery names inside strings, comments, regex literals and property calls. pi records no discovery calls in the codemode result and exports no tokenizer, so `packages/pi-sdk-driver/src/codemode-discovery.ts` scans the script, skips strings, template text, comments and regex literals, and matches only a call `name(` that is not a property access, for a name in pi's `DISCOVERY_GLOBALS`. Spike in `/tmp/spike-b809e7` (pi 1.12): a table of 24 scripts passes, both reviewer probes exit 0, and the extended MCP attention test fails on the round 1 code and passes with the scanner. Finding 2: the stand-in `claude` logs each argument NUL-terminated, and the test compares whole arguments. Spike: the reviewer's one-argument mutation now fails the test, and the other tests still pass. No scenario changes.

## Review fix round 3

The user decided this round: no search detection. `request_mcp_server` is always declared with a fixed description. A hidden note (custom message `pi-gui.mcp-attention`, `display: false`) lists the servers that need the user. The fix plan, with the full files, is in `tasks.md` under "Review fix round 3". The contract change is `specs/mcp-sign-in/spec.md` in this change.

Placement, with prompt caching in mind: the note is returned from `before_agent_start`. pi 1.12 puts handler messages after the run's first message and saves them in the session (`_prepareRun` in pi's `agent-session.js`), and sends a custom message to the model as a user message. So the system prompt and the tool list stay the same. The cached prefix grows only by appended messages. A note is added only when the list differs from the last note on the branch, read from `getBranch()`, so a restart or fork does not repeat it. With no server needing the user there is no note; once a listed server is fixed, one note says `No MCP server in this thread needs the user now.`. A change during a run reaches the agent at the next run. Until then, a call that names the server still waits on the card. `request_mcp_server` for a server with no open row, or an unknown name, answers at once with that fact and the current list.

Spike in `/tmp/spike-b809e7/repo` (pi 1.12 + bridge 0.13.4, synced with the PR head):

| Check | Result |
|---|---|
| New driver test, `mcp-attention.test.mts` | 2/2 pass |
| Driver suite | 343/343 pass |
| `mcp-thread-cards.spec.ts` with the new unit test | 23 passed |
| `test:core:mcp-thread-card` with the changed composer test | 15 passed |
| `mcp-use-hold.spec.ts` (request scenarios unchanged) | 6 passed |
| Phone scenario in `remote-api.spec.ts` | 1 passed |
| `pnpm typecheck` | exit 0 |
| `pnpm test:desktop-unit` | 1176 passed, 1 skipped |

Each new or changed check fails on the round 2 code. The driver test imports constants the old code lacks and expects no `defaultActive: false`. The unit test expects the list after the first sentence. The composer test expects `request_mcp_server` in the first request.

## Review fix round 4

All four findings are accepted. The plan and diffs are in `tasks.md` under "Review fix round 4". `request_mcp_server` gets `exposure: "model-only"`, which pi documents for interactive tools and declares even when `codemode.mode` is `only`. Every answer without an open row now has the same shape: one sentence, then the current list. A skipped row's sentence is the skip text. The known or unknown lookup is gone, because the folder's status may not be read yet. The note test compares whole messages, so a visible note fails it.

Spike in `/tmp/spike-b809e7/repo`, synced with the round 3 head:

| Check | Result |
|---|---|
| Reviewer's declaration probe (codemode modes `on` and `only`) | Fails before the fix, passes after |
| Driver test file | 3/3 pass. Without `model-only`, 2 fail. With the empty-list note set to `display: true`, the note test fails. |
| `mcp-thread-cards.spec.ts` | 25 passed. On the round 3 code, the 3 request tests fail. |
| Driver suite | 344/344 pass |
| `pnpm typecheck` | Exit 0 |
| `test:core:mcp-thread-card` | 15 passed |
| `mcp-use-hold.spec.ts` | 6 passed |

## Amendment check after round 4

The answer for an unknown name changed in round 4. It used to be `This thread has no MCP server named "<name>".`. Now it is `MCP server "<name>" does not need sign-in or a reconnect in this thread.` plus the current list, the same as for a configured server with no open row. Reason: `host.status()` returns no servers until the folder's first status read finishes, so the app cannot know a name is unknown, and the old answer could call a configured, connected server unknown (review finding 3). The proposal says this too. The scenario now states the new answer as an exact claim: the answer for "nope" is exactly the answer for "works" with the name swapped, before and after the status read, and neither answer says the server is connected or does not exist. The tightened unit tests pass on the round 4 code. On the round 3 code all three request tests fail (spike in `/tmp/spike-b809e7/repo`).
