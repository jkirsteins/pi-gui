# Design

## Context

See proposal.md for why. This section records what was run and what it showed. All runs were on 2026-12-09, on macOS with Node v26.4.0.

This worktree's branch is based on `jk` and contains the merge ab55ad6a of PR #59. Under `apps/`, `packages/`, `plugins/` and `scripts/` it is identical to `origin/jk` (bf259124). `origin/jk` is 4 commits ahead, and they change only backlog files. So results here are results on `jk`. The port commit c3617c7b added the `pi-gui-workflows` builtin, `createRuntimeWorkflowBridge`, `createWorkflowHostHandlers` and the `workflows` entry in `createMainHostHandlers`.

### Failure 1: the e2e run "failed before any workflow code runs"

- Source: the TASK-219 implementer's session log (`~/.pi/agent/sessions/...we-have-a-couple-o-1d8204--/2026-12-09T09-51-02-059Z_...jsonl`). All 5 e2e tests failed in `waitForWorkspaceByPath` (`tests/helpers/electron-app.ts`), called from `launchBacklogFixture`. The app under test logged `The catalog may only be written by Electron's main process, not inside a runtime process.`
- Root cause: the agent ran the tests inside a pi-gui runtime process. Its environment held `PI_GUI_PROCESS_ROLE=runtime`. The test harness passed the whole environment to the Electron app under test. `JsonCatalogStore` (`packages/catalogs/src/node/json-catalog-store.ts`) refuses writes when that variable is `runtime`, so the test project was never added and every test timed out before it reached workflow code.
- Origin: a harness problem on `jk`, not the port. Proof: on ab55ad6a^1 (`jk` before PR #59), in a throwaway worktree, `backlog-viewer.spec.ts -g "backlog nav item is shown when a repository has a backlog"` failed the same way (timeout in `waitForWorkspaceByPath`) with `PI_GUI_PROCESS_ROLE=runtime` set, and passed without it. ab55ad6a^1 has no epic-workflow test, so this other core test stands in for it.
- Status: fixed on `jk` by commit 6194bdfd ("Launch test apps without inherited app runtime variables"), after the merge. `buildDesktopLaunchEnv` now drops `PI_GUI_PROCESS_ROLE`, `PI_GUI_RUNTIME_CONFIG` and others. The same session log shows that, with those variables unset, all 5 e2e tests passed on the port branch. No change is needed.

### Failure 2: `pnpm lint` fails

- Run: `pnpm lint` (with `PI_GUI_PROCESS_ROLE`, `PI_GUI_RUNTIME_CONFIG` and `PI_GUI_LAG_PROBE` unset). Result: exit 1, `apps/desktop/src/app/App.tsx 1441:1 error File has too many lines (1441). Maximum allowed is 1440 max-lines`.
- Root cause: `eslint.config.mjs` caps `App.tsx` at 1440 lines. Line counts: 37d365da (`jk` side of the port merge) 1440; 7f64598c (PR side) 1440; c3617c7b (the port merge) 1441. The `jk` side added `RuntimeStatusLine`, the PR side added `WorkflowPane`, and the merge result is one line over.
- Origin: the port's merge commit c3617c7b. It is still on `jk` today (`origin/jk` has 1441 lines).

### Failure 3 (environment only): Electron does not install in a fresh worktree

- Run: `pnpm install --frozen-lockfile`, then any e2e command. Result: `Error: Electron failed to install correctly` at `tests/helpers/electron-app.ts:36`, before any test.
- Root cause: under Node v26.4.0, `extract-zip` (used by `node_modules/electron/install.js`) exits with code 0 before it finishes. A probe script that calls `extract-zip` on the cached Electron zip printed `exit 0 done= false` and left 260 KB of 265 MB extracted. So `path.txt` is never written. CI uses Node 22 and is not affected.
- Workaround used here: unzip the cached zip with `ditto -x -k` into `node_modules/electron/dist`, move `dist/electron.d.ts` up one folder, and write `path.txt`. Task 1.1 gives the exact commands. This is outside the change's scope; it is reported as a backlog suggestion.

### Results of the 8 epic-workflow checks

After the Electron workaround, each of the 8 `Verified by` commands in `openspec/specs/epic-workflow/spec.md` was run exactly as written, in a shell that still had `PI_GUI_PROCESS_ROLE=runtime`. All 8 exited 0, and each e2e command ran exactly 1 test. So AC 1 already holds on this branch.

`pnpm check:architecture`, `pnpm typecheck` and `pnpm test:baseline` (746 passed, 1 skipped) exited 0. Only `pnpm lint` failed (Failure 2).

### The parallel-call guarantee (AC 2)

Code path for one call: `createProposeEpicPlanTool.execute` in the runtime process calls `deps.hasWorkflow` (an early check), shows the card, then calls `deps.approve`. `createRuntimeWorkflowBridge.approve` sends `workflows.approve` to main. In main, `createWorkflowHostHandlers` resolves the caller's workspace synchronously and calls the `workflows.approve` entry in `main.ts`, which calls `DesktopAppStore.addWorkflow`. That method awaits `initialize()` and then calls `workflowOwner.addWorkflow`. There, `hasWorkflow(workflow)` and `host.saveWorkflows(...)` run in one synchronous step, and `saveWorkflows` sets `workflowRecords` before its first await.

So the guarantee holds today. The runtime's early check does not protect anything: two parallel calls both pass it. The protection is the check in main, and main handles each message on its one thread.

### Failure 4 (TASK-282): the tool fails from a thread in a task worktree

A thread's workspace id is the workspace of its folder. For a thread in a task worktree, that is the worktree's own workspace (`kind: "worktree"`, with `rootWorkspaceId` set to the project's primary workspace). The workflow code uses that id as the project in two places.

- **Backlog read.** The `workflows.loadBacklog` entry in `main.ts` calls `backlogOwner.getTasks(caller.workspaceId)`. `BacklogOwner` lists only workspaces with `kind === "primary"` as repositories (`main.ts`, `new BacklogOwner`). So `requireRepository` (`platform/backlog/backlog-owner.ts`) throws "Unknown backlog repository", and the tool replies "The backlog could not be read: Unknown backlog repository" with no card. Confirmed by the spike below.
- **Lead start.** `DesktopAppStore.addWorkflow` saves `projectWorkspaceId: ref.workspaceId`, so the worktree becomes the workflow's project. The runner then calls `baseOf(projectPath)` on the worktree. `readBase` (`plugins/lifecycle/src/state.ts`) returns `openspec/lifecycle.json`'s `base` when the repository pins one, and otherwise the folder's current branch. In a worktree, that branch is the task branch. Confirmed by the spike with only the backlog read fixed: the lead for TASK-1.2 failed with `fatal: couldn't find remote ref refs/heads/pi/run-task-1-as-a-wo-f70d44`. When the repository pins its base (pi-gui pins `jk`), the lead does start from the right commit, but `startWorktreeThread` treats the caller's worktree as the root. The new worktree then lands in a folder named after the caller's worktree (`worktrees/run-task-1-as-a-wo-b/task-1-2-second-...`) instead of the project's (`worktrees/alpha/...`). Confirmed by a spike with `openspec/lifecycle.json` pinning `main`.

Checked and correct for a worktree thread: `hasWorkflow`, the saved `workspaceId` and `sessionId` (the calling thread becomes the workflow thread), the board in that thread's view, the archive check (`isArchived` reads the workflow thread), and the lead's first message.

The existing e2e tests miss this because they all call the tool from a Local thread in the primary checkout.

The scripted model in `epic-workflow.spec.ts` also needed a change for this case. In a worktree of a project with OpenSpec, the lifecycle adds a user message starting with "Lifecycle: role Lead ..." after the user's prompt. The script looked only at the last user message, so it answered "Noted." instead of calling the tool. It now skips messages that start with "Lifecycle:".

## Goals / Non-Goals

**Goals:**

- `pnpm lint` passes again, with no visible change.
- A test that runs the tool in a real runtime process proves that two parallel calls save one workflow, and fails if the check in main is removed or split by an await.
- A thread in a task worktree runs its project's epic: it reads the primary checkout's backlog and starts leads as worktrees of the project.

**Non-Goals:**

- No change to the runtime bridge, the host handler wiring or `createWorkflowOwner`. Only the project id that main gives the backlog read and `addWorkflow` changes.
- No fix for the Node 26 Electron install problem.
- No change to the existing unit tests "two plans approved at once store one workflow" (`workflow-runner.spec.ts`) and "two plans proposed at once through the runtime bridge store one workflow" (`runtime-bridges.spec.ts`).

## Decisions

### 1. Prove AC 2 with an e2e test, not a unit test

The runtime is an Electron utility process (`spawn-runtime.ts` uses `utilityProcess.fork`), so only the e2e lane crosses the real boundary. The existing unit test in `runtime-bridges.spec.ts` uses an in-memory channel and a stand-in `approve` copied from `main.ts`. It would not notice a change to the real `main.ts` wiring or to `DesktopAppStore.addWorkflow`.

The new test lives in `apps/desktop/tests/core/epic-workflow.spec.ts` and reuses its `setup()`.

### 2. The scripted model sends two tool calls in one reply

`startScriptedOpenAiServer` gets a new reply kind `{ tools: [{ tool, args }, ...] }`. It sends all calls in one `tool_calls` delta, with `index` 0, 1, ... and ids `scripted-call-<n>`. pi runs tool calls from one reply in parallel by default (`toolExecution` defaults to `"parallel"` in pi-agent-core, and pi-gui does not change it), so both calls pass the runtime's early check and both cards open.

### 3. Both cards are confirmed in one step through the app's own API

A thread shows only its oldest open card. Clicking Confirm twice would send the second approval long after the first was saved. The test instead reads both cards' `requestId`s from `sessionExtensionUiBySession` in the desktop state. It then calls `window.piApp.respondToHostUiRequest` for both inside one `Promise.all` in the renderer. That is the same IPC call the card's Confirm button makes (`App.tsx`, `handleRespondToExtensionDialog`). Both approvals then reach main almost together.

The test reads the two tool results from the scripted server's later requests (messages with role `tool`). This needs no transcript scraping.

### 4. Fix the lint failure by moving the schema-skew notice into a component

The notice's markup (about 19 lines in `App.tsx`) moves to `apps/desktop/src/features/conversation/schema-skew-notice.tsx` as `SchemaSkewNotice({ onDismiss })`, next to its hook `use-schema-skew-notice.ts`. `App.tsx` drops to 1425 lines. The DOM stays the same, so `tests/core/schema-skew-notice.spec.ts` covers it.

Alternatives rejected:

- Raise the limit to 1441. The comment in `eslint.config.mjs` says the limit only goes down.
- Lower the limit to 1425 as well. Other open branches add lines to `App.tsx` and would fail lint when they merge `jk`. The limit stays at 1440.

### 5. The workflow's project is the primary checkout of the caller's workspace

Add one public method to `DesktopAppStore`:

```ts
/** The project a thread's workspace belongs to: a worktree maps to its primary checkout. */
projectWorkspaceIdOf(workspaceId: string): string
```

It returns the `rootWorkspaceId` of the workspace in `this.state.workspaces`, or `workspaceId` itself when that workspace has none (a primary checkout) or is unknown. Two places use it:

- `addWorkflow` saves `projectWorkspaceId: this.projectWorkspaceIdOf(ref.workspaceId)`. The runner then resolves the base branch from the primary checkout and starts leads with the primary workspace as root, exactly as for a Local thread.
- The `workflows.loadBacklog` entry in `main.ts` calls `backlogOwner.getTasks(store.projectWorkspaceIdOf(caller.workspaceId))`.

The workflow's own `workspaceId` and `sessionId` stay the caller's, so the worktree thread is the workflow thread.

Alternatives rejected:

- Fix only the backlog read. The spike shows leads then fail, or land in the wrong folder.
- Let `BacklogOwner` accept worktree workspaces. It serves the backlog viewer, which lists repositories; worktrees would show up there as extra repositories.
- Resolve the root in `main.ts` from `store.snapshot()`. `snapshot()` clones the whole app state on each call; the store method reads its own state.

### 6. Test the worktree case end to end

The test "a task worktree thread runs its project's epic as a workflow" starts a Worktree thread through the New thread surface (`startThreadFromSurface`) with the prompt "Run TASK-1 as a workflow". It confirms the card through the real button. It then checks the saved workflow and TASK-1.2's lead: root workspace is the primary checkout, folder is next to the caller's worktree, `HEAD` equals the origin base commit. Each part fails on its own broken path: no card without any fix, no lead with only the backlog read fixed, wrong folder when the base is pinned but the project is still the worktree.

## Spikes

All spikes ran in a throwaway worktree `/tmp/t270-spike` (detached at this branch's HEAD, later at ab55ad6a^1). Its final diff is in `/tmp/t270-spike.diff`.

| Spike                                                                  | Command                                                                                                                  | Result                                                                                                                                               |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| New e2e test against current code                                      | `... epic-workflow.spec.ts -g "two parallel plan calls"`                                                                 | Passed. Both cards were open at once. Tool results: one "The user approved the plan", one "This thread already runs a workflow. Nothing was stored." |
| Same test, check removed from `addWorkflow`                            | same                                                                                                                     | Failed: 2 approved replies, 2 workflows                                                                                                              |
| Same test, check kept but `await setTimeout(0)` between check and save | same, `--repeat-each=3`                                                                                                  | Failed 3 of 3 runs with 2 workflows. A 20 ms gap also failed 3 of 3                                                                                  |
| Same test, current code, stability                                     | same, `--repeat-each=5`                                                                                                  | 5 passed                                                                                                                                             |
| Schema-skew notice moved to a component                                | `pnpm lint`; `... schema-skew-notice.spec.ts`                                                                            | lint exit 0 (App.tsx 1425 lines); 2 passed                                                                                                           |
| Harness env leak on `jk` before PR #59                                 | at ab55ad6a^1: `backlog-viewer.spec.ts -g "backlog nav item is shown..."` with and without `PI_GUI_PROCESS_ROLE=runtime` | Failed with it (timeout in `waitForWorkspaceByPath`), passed without it                                                                              |
| Electron unzip under Node 26                                           | probe script calling `extract-zip` on the cached zip                                                                     | `exit 0 done= false`, 260 KB extracted                                                                                                               |

TASK-282 spikes ran in a second throwaway worktree `/tmp/t282-spike`, at this branch's commit b4f7d1e5 (with the implementer's two commits). The fix diff is in `/tmp/t282-fix.diff` and the test diff in `/tmp/t282-test.diff`. `<cmd>` below is this change's new `Verified by` command.

| Spike                                                                       | Command                                                                              | Result                                                                                                                                                              |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Worktree thread, today's code                                               | `<cmd>`                                                                              | Failed at the card. Tool result: "The backlog could not be read: Unknown backlog repository"                                                                        |
| Backlog read fixed only (root resolved in `main.ts`)                        | `<cmd>`                                                                              | Card shown and workflow saved, but TASK-1.2 failed: `fatal: couldn't find remote ref refs/heads/pi/run-task-1-as-a-wo-f70d44`. The test failed waiting for the lead |
| Backlog read fixed only, fixture pins `openspec/lifecycle.json` base `main` | logging spike                                                                        | Lead started at the origin base commit, but in `worktrees/run-task-1-as-a-wo-b/...` while the caller is in `worktrees/alpha/...`                                    |
| Full fix (Decision 5)                                                       | `<cmd>`, `--repeat-each=3`                                                           | 3 passed                                                                                                                                                            |
| Full fix, whole file                                                        | `... epic-workflow.spec.ts`                                                          | 7 passed (5 old, parallel calls, worktree thread)                                                                                                                   |
| Full fix, repo checks                                                       | `pnpm lint`, `typecheck`, `check:architecture`, `test:baseline` (app env vars unset) | All exit 0; test:baseline 746 passed, 1 skipped                                                                                                                     |

## Risks / Trade-offs

- [The new test depends on pi running tool calls in parallel] -> If pi ever runs them one after another, the second card opens only after the first call ends, and the test's poll for two open cards times out. The test then fails loudly instead of passing silently.
- [`Promise.all` does not force both approvals into the same instant] -> The spike showed that even a 0 ms await between check and save is caught 3 of 3 times, which is enough for a regression test.
- [A workflow thread that is a task lead can end before its epic] -> If the worktree thread is archived when its own task ends, `isArchived` stops new leads, as for any archived workflow thread. This is today's rule, unchanged here. It is listed for the user, not fixed.
- [The scripted model skips messages starting with "Lifecycle:"] -> If the lifecycle note changes its first word, the worktree test fails at the card, not silently.
