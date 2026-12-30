# Tasks

Read `design.md` first. It names every file, function, name and string. Run `pnpm install` once in the worktree before the first check. Write each test first, see it fail, then make it pass. Commit and push after each scenario that passes.

## 1. Main process: base, fetch and counts

- [x] 1.1 Create `apps/desktop/tests/unit/base-branch-sync.spec.ts` with the repo helpers of design Decision 6 and the test "counts for a pinned base that is not checked out". Then create `apps/desktop/electron/platform/files/base-branch-sync.ts` with `readProjectBase` and `readBaseSync` (design Decision 1). Verify the scenario's command passes.
- [x] 1.2 Write the test "no status where there is nothing to compare". Verify the scenario's command passes.
- [x] 1.3 Write the test "a fetch updates the counts and the fetch time". Add `fetchBase` and the fetch time map to `base-branch-sync.ts` (design Decision 1). Verify the scenario's command passes.
- [x] 1.4 Write the test "a hung or unauthorised fetch fails fast with a message". Verify the scenario's command passes.
- [x] 1.5 In `apps/desktop/tests/unit/workflow-runner.spec.ts` write the test "a hung remote fails the subtask instead of hanging" (design Decision 6). See it fail. Then, in `apps/desktop/electron/workflows/app-store-workflows.ts`, add the optional `fetchTimeoutMs` argument to `createWorkflowOwner`, delete the private `fetchBase`, import `fetchBase` and `readProjectBase` from `../platform/files/base-branch-sync`, and make `baseOf` use `readProjectBase` (design Decision 1). Verify with `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-bridges.spec.ts apps/desktop/tests/unit/workflow-archive.spec.ts apps/desktop/tests/unit/workflow-plan.spec.ts apps/desktop/tests/unit/workflow-runner.spec.ts apps/desktop/tests/unit/workflow-questions.spec.ts`. All must still pass.

## 2. IPC

- [x] 2.1 Add `BaseSyncStatus`, the `getBaseSync` channel and the `PiDesktopApi.getBaseSync` method to `apps/desktop/contracts/ipc.ts`; the preload entry in `apps/desktop/electron/preload.ts`; the handler and the capability in `apps/desktop/electron/ipc/register-desktop-ipc.ts`; and the capability wiring in `apps/desktop/electron/main.ts` (design Decision 2). Verify with `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/ipc-request-validation.spec.ts`.

## 3. Wording

- [x] 3.1 Create `apps/desktop/tests/unit/base-sync-text.spec.ts` with the test "the sentence for each state". Then create `apps/desktop/src/app/base-sync-text.ts` (design Decision 4). Verify the scenario's command passes.

## 4. The switch, the chip and the popover

- [x] 4.1 Create `apps/desktop/src/app/base-sync-preference.ts`, the Settings row, the i18n keys in `en.ts` and `zh-CN.ts`, and the search words (design Decision 3). Verify with `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/i18n.spec.ts`.
- [x] 4.2 Create `apps/desktop/tests/core/base-sync-chip.spec.ts` with the repo helpers and the git shim of design Decision 6, and the test "with the switch off there is no chip and no sync git command". See it fail. Then add `ArrowDownIcon`, `apps/desktop/src/app/base-sync-chip.tsx`, the `Topbar` wiring and the styles in `apps/desktop/src/styles/topbar.css` (design Decision 5). Verify the scenario's command passes.
- [x] 4.3 Write the test "opening the popover fetches and shows the diverged state". Verify the scenario's command passes.
- [x] 4.4 Write the test "a failed refresh shows git's message and keeps the counts". Verify the scenario's command passes.

## 5. Sidebar quick answer bug fix

- [x] 5.1 Run the scenario command of "The sidebar quick answer follows the replacement card" and see it fail at the `data-request-id` check. In `sameEntry` in `apps/desktop/src/features/threads/thread-groups.ts`, add `a.quickAnswer === b.quickAnswer &&` right after the `a.awaitingAnswer === b.awaitingAnswer &&` line. `quickAnswerDialog` returns the dialog object itself, so identity comparison is correct. Verify the scenario's command passes, and that `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts` still passes.

## 6. Close out

- [x] 6.1 Run `pnpm --filter @pi-gui/desktop run typecheck`, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/base-branch-sync.spec.ts apps/desktop/tests/unit/base-sync-text.spec.ts apps/desktop/tests/unit/i18n.spec.ts apps/desktop/tests/unit/thread-groups.spec.ts apps/desktop/tests/unit/workflow-runner.spec.ts`, and the core e2e files `apps/desktop/tests/core/base-sync-chip.spec.ts` and `apps/desktop/tests/core/sidebar-quick-answers.spec.ts` with the runner command the scenarios use. All must pass.

## Review fix round 1

Every finding below was accepted. The scenarios in `specs/` already carry the new wording; each task names the scenario whose command proves it. Spikes: `/tmp/r1spike.zrPj` (git 2.54). Write each test change first and see it fail on the current code, except R1.6 and R1.8, which change only tests.

Shared fixture changes:

- In `apps/desktop/tests/unit/base-branch-sync.spec.ts` and `apps/desktop/tests/unit/workflow-runner.spec.ts`, the "never ends" ssh stand-in is the config value `sh -c 'echo $$ > "<root>/held.pid"; exec sleep 3600' --` set as `core.sshCommand` (`<root>` is the test's temp root). Git returns when the timeout kills it, but the stand-in keeps running (spike), so each test kills it in a `finally`: read `<root>/held.pid` if it exists and call `process.kill(Number(pid))` inside a `try` that ignores errors.

- [x] R1.1 Fetch changes only `refs/remotes/origin/<base>` (finding 1). In `fetchBase` in `apps/desktop/electron/platform/files/base-branch-sync.ts`, the git arguments become exactly `["fetch", "--no-tags", "--refmap=", "origin", `+refs/heads/${base}:refs/remotes/origin/${base}`]`. `--refmap=` stops the configured refspecs from updating other refs, and `--no-tags` stops tag auto-follow. Spike: with a second refspec `+refs/heads/jk:refs/heads/fixture-backup` and a new tag on origin, only `refs/remotes/origin/jk` (and `origin/HEAD`, which points at it) changed. In a single-branch clone, only `refs/remotes/origin/jk` was added. Test: in "a fetch updates the counts and the fetch time", before `pushFromSeed`, run `git(project, "branch", "fixture-backup", "origin/jk")` and `git(project, "config", "--add", "remote.origin.fetch", "+refs/heads/jk:refs/heads/fixture-backup")`, and save `git(project, "rev-parse", "fixture-backup")`. After `pushFromSeed("a.txt")`, run `git(seed, "tag", "test-release")` and `git(seed, "push", "-q", "origin", "test-release")`. Return `seed` from `makeRepo` if it is not returned already. After the read, assert that `rev-parse fixture-backup` equals the saved value, `git(project, "tag", "--list", "test-release")` is `""`, and `rev-parse refs/remotes/origin/jk` equals `git(project, "--git-dir", origin, "rev-parse", "jk")`. It fails today because `fixture-backup` moves and the tag is imported. Verify with that scenario's command.
- [x] R1.2 Count the local branch, not a same-named tag (finding 2). In `readBaseSync`, replace the `rev-parse --abbrev-ref <base>@{upstream}` and `rev-list` calls with:
  1. `const line = await git(projectPath, ["for-each-ref", "--format=%(upstream) %(upstream:short)", `refs/heads/${base}`]);` then `const [upstreamRef, upstream] = line.split(" ");` and `if (!upstreamRef || !upstream) return null;`.
  2. `const counts = await git(projectPath, ["rev-list", "--left-right", "--count", `refs/heads/${base}...${upstreamRef}`, "--"]);`
     Ref names cannot contain spaces, so the split is safe. The `refs/heads/` prefix means the argument can never start with `-`, and the trailing `--` ends option parsing, so no extra guard is needed. Spike: with local `jk` ahead and a tag `jk` on `origin/jk`, plain `jk...jk@{upstream}` gave `0 0`, and this form gave the right counts. A branch with no upstream, a missing branch, and a single-branch clone whose `branch.jk.merge` has no tracking ref all give an empty line, so the read returns `null` and the hidden cases still hold. (`refs/heads/jk@{upstream}` is not valid git syntax; do not use it.) Test: in "counts for a pinned base that is not checked out", in the second project, run `git(second, "tag", "jk", "origin/jk")` before its read. Expect 1/0. It returns 0/0 today. Verify with that scenario's command, and also with "no status where there is nothing to compare".
- [x] R1.3 No askpass program (finding 3). In `base-branch-sync.ts`, add `const NO_PROMPT = { GIT_ASKPASS: "", SSH_ASKPASS_REQUIRE: "never" };` and make the `git` helper use `env: isolatedGitEnvironment(NO_PROMPT)` for every call. An empty `GIT_ASKPASS` makes git skip `core.askPass` and `SSH_ASKPASS` (spike: the askpass script ran without it and did not run with it). The error still contains "terminal prompts disabled". Test: in the HTTP part of the renamed test (R1.9), write `<root>/askpass` as `#!/bin/sh\ntouch "<root>/askpass-ran"\necho x\n`, `chmod 0o755`, and run `git(project, "config", "core.askPass", <that path>)` before the read. Assert `existsSync(join(root, "askpass-ran"))` is false. It is true today. Return `root` from `makeRepo` if needed.
- [x] R1.4 A reopen during a fetch starts no second fetch, and only the latest request updates the popover (finding 4). In `apps/desktop/src/app/base-sync-chip.tsx`:
  - Replace the `current` ref with `const latest = useRef(0);`.
  - In `load`, start with `const id = ++latest.current;` then `if (fetch) setFetching(true);`. After the `await`, return when `id !== latest.current`. In `finally`, call `setFetching(false)` only when `id === latest.current`, for both fetch and local reads.
  - In the chip's `onClick`, call `load(true)` only when `next && !fetching`.
  - Keep the workspace-change effect as it is. Its `load(false)` takes a new id, so an older request from another project cannot update the popover.
    Test: in `apps/desktop/tests/core/base-sync-chip.spec.ts`, add "reopening the popover during a fetch starts no second fetch". Launch with a shim directory first on `PATH` and `BASE_SYNC_ROOT=<root>`. The shim `git` is `#!/bin/sh\nif [ "$1" = fetch ]; then echo fetch >> "$BASE_SYNC_ROOT/fetch.log"; while [ ! -f "$BASE_SYNC_ROOT/release" ]; do sleep 0.05; done; fi\nexec "<real git>" "$@"\n`. Steps:
  1. Call `turnOnChipInSettings` (R1.8) and click the chip.
  2. Poll until `fetch.log` has exactly 1 line. Expect `base-sync-fetched` to read "Fetching..." and "Refresh" to be disabled.
  3. Press Escape, expect the dialog hidden, then click the chip again. Expect "Fetching..." and a disabled "Refresh". Read `fetch.log` and expect 1 line.
  4. Write `<root>/release`. Expect `base-sync-fetched` to match `/^Last fetched at /` and "Refresh" to be enabled. Read `fetch.log` and expect 1 line.
     In a `finally`, write `<root>/release` before `harness.close()`. It fails today at step 3, because the second open starts a second fetch. Verify with that scenario's command.
- [x] R1.5 The popover fits a narrow window (finding 5).
  - In `apps/desktop/src/styles/topbar.css`, add `max-width: calc(100vw - 16px);` to `.base-sync__popover`.
  - In `base-sync-chip.tsx`, add `const popoverRef = useRef<HTMLDivElement | null>(null);` and `const [shift, setShift] = useState(0);`. Put `ref={popoverRef}` and `style={{ left: shift }}` on the popover `div`.
  - Add a `useLayoutEffect` with dependencies `[open, status, fetching]`. When `!open`, return. Otherwise define `place()`:
    - Read `popover = popoverRef.current` and `chip = rootRef.current`, and return when either is missing.
    - `const area = chip.closest(".main")?.getBoundingClientRect();`
    - `const minLeft = (area?.left ?? 0) + 8;`
    - `const maxRight = Math.min(window.innerWidth, area?.right ?? window.innerWidth) - 8;`
    - `const chipLeft = chip.getBoundingClientRect().left;`
    - `setShift(Math.max(minLeft - chipLeft, Math.min(0, maxRight - chipLeft - popover.offsetWidth)));`
  - Call `place()`, add it as a `resize` listener on `window`, and remove the listener in the cleanup.
    Test: add "the popover fits a narrow window" to `base-sync-chip.spec.ts`. Make the base diverged (commit on `jk` plus a push from the seed). Launch, then call `createNamedThread(window, <a title longer than 80 characters>)`. Run `harness.electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(560, 700))` and poll until `innerWidth` is 560. If `sidebar-drawer-backdrop` is visible, click it, then expect it hidden. Call `turnOnChipInSettings`, click the chip, and wait for `base-sync-fetched` to match `/^Last fetched at /`. Measure the dialog's rect and its closest `.main` rect in one `evaluate`. Assert `rect.left >= main.left`, `rect.right <= main.right` and `rect.right <= innerWidth`. The reviewer saw `right = 586.86` at width 560 today. Verify with that scenario's command.
- [x] R1.6 Prove that the read without a fetch stays local (finding 6, test only). In "counts for a pinned base that is not checked out", after `await expectCounts(2, 1)`: save `const cached = git(project, "rev-parse", "refs/remotes/origin/jk")`, run `pushFromSeed("c.txt")`, run `await expectCounts(2, 1)` again, and assert `rev-parse refs/remotes/origin/jk` still equals `cached`. A read that fetched would give 2/2. To confirm, temporarily change `if (options.fetch)` to `if (true)`, see the test fail, and revert.
- [x] R1.7 Deterministic proof of the cached-row fix (finding 7, test only). This unit test is the first half of the chained Verified by command of "The sidebar quick answer follows the replacement card"; keep its name exactly. In `apps/desktop/tests/unit/thread-groups.spec.ts`, add "a changed quick answer is not served from the cached row" with the file's existing `workspace`, `session`, `state`, `isoDaysAgo` and `nowMs` helpers:
  1. `const workspaces = [workspace("ws", "Main", [session("lead", "Lead", { updatedAt: isoDaysAgo(0) })])];`
  2. `snapshot(requestId)` returns `state(workspaces, { sessionExtensionUiBySession: { "ws:lead": { statuses: [], widgets: [], notices: [], pendingDialogs: [{ kind: "select", title: "Merge it?", options: ["Merge", "Not yet"], quickAnswer: true, requestId }] } } })`.
  3. Build `old = buildThreadSidebarModel(snapshot("old"), nowMs)`, then `next = buildThreadSidebarModel(snapshot("replacement"), nowMs, old)`.
  4. Assert that `next.recencyOrder[0]?.session` is `old.recencyOrder[0]?.session`, `awaitingAnswer` is true, and `quickAnswer?.requestId` is "replacement".
     The reviewer showed it fails without `a.quickAnswer === b.quickAnswer` (it returns "old"). To confirm, remove that line temporarily, see the test fail, and restore it. The core scenario stays as it is.
- [x] R1.8 Turn the switch on through Settings (finding 8, test only). In `base-sync-chip.spec.ts`, delete `turnOnChip`. Add `turnOnChipInSettings(window)`:
  1. Press `desktopShortcut(",")` and expect `settings-surface` to be visible.
  2. Click the "Experimental features" button in the "Settings sections" navigation.
  3. Click the switch "Show base branch sync status" and expect it to be checked.
  4. Press Escape and expect the surface to be hidden.
     Use it in "opening the popover fetches and shows the diverged state", "a failed refresh shows git's message and keeps the counts", and the two new tests. The first test keeps its own inline steps, because it also checks the search.
- [x] R1.9 No wall-clock deadlines (finding 9, test only).
  - Rename the unit test to "a hung or unauthorised fetch fails with a message and never prompts".
  - Replace its `sleep 30` sshCommand with the never-ending stand-in above, and delete both `started` variables and both `toBeLessThan(5000)` assertions.
  - In "a hung remote fails the subtask instead of hanging" in `workflow-runner.spec.ts`, do the same: use the stand-in and delete `started` and its assertion.
  - The transport never ends, so only the timeout's kill can return the call, and a broken timeout hangs until Playwright's test timeout. Add the `finally` cleanup in both tests.
    Verify with both scenarios' commands.
- [x] R1.10 Run task 6.1 again, adding the two new core tests and the new `thread-groups.spec.ts` test, and run the full Verified by command of "The sidebar quick answer follows the replacement card". All must pass.

## Review fix round 2

Both findings were accepted. The scenarios in `specs/` already carry the new wording. Spike: `/tmp/r2spike.pxNU` (git 2.54).

- [x] R2.1 No submodule fetch (finding 1). In `fetchBase` in `apps/desktop/electron/platform/files/base-branch-sync.ts`, add `"--no-recurse-submodules"` right after `"--refmap="`. The workflow uses the same `fetchBase`, so it gets the flag too. Spike: in a recursive clone whose new superproject commit moves an initialized submodule, the current fetch moved the submodule's `refs/remotes/origin/jk` (the reviewer's probe, rerun by me: `submoduleRefMoved: true`). With the flag, the submodule ref stayed and the counts were still 0/1.
      Test: in `apps/desktop/tests/unit/base-branch-sync.spec.ts`, extend "a fetch updates the counts and the fetch time" with a new helper `makeSubmoduleRepo()`. All of its git calls pass `-c protocol.file.allow=always` (newer git blocks file-URL submodules without it):
  1. Create bare `sub.git` and `super.git` with default branch `jk`. Clone each, make an empty commit, and push `jk`.
  2. In the `super` clone, run `submodule add <root>/sub.git child`, commit and push.
  3. Run `clone --recurse-submodules super.git project`, write `project/openspec/lifecycle.json` as `{"base":"jk"}`, and run `git -C project/child config protocol.file.allow always`. Without this config, a recursing fetch would fail instead of moving the ref.
  4. Save `before = rev-parse refs/remotes/origin/jk` in `project/child`.
  5. Commit and push in the `sub` clone. Run `pull --ff-only` in `super/child`, then commit `-am` and push in `super`.
     Then call `readBaseSync(project, { fetch: true })`. Assert `ahead` 0, `behind` 1, and that `rev-parse refs/remotes/origin/jk` in `project/child` still equals `before`. It fails today. Verify with that scenario's command.
- [x] R2.2 Join a running fetch for the same project (finding 2). This is done in the main process, so no renderer state is added. In `base-branch-sync.ts`:
  - Add `const running = new Map<string, Promise<void>>();`.
  - Rename the current body of `fetchBase` to a private `runFetch(cwd, base, timeoutMs)`.
  - `fetchBase` builds `const key = `${cwd}\n${base}`;`. If `running.get(key)` exists, it returns that promise. Otherwise it sets `const job = runFetch(cwd, base, timeoutMs).finally(() => running.delete(key));`, stores `running.set(key, job)` and returns `job`.
    A caller that joins gets the same success or the same error. `readBaseSync` sets the fetch time after its own `await`, so it needs no change. Change nothing in `base-sync-chip.tsx`. Its open guard and its latest-request rule stay as they are.
    Test: extend "reopening the popover during a fetch starts no second fetch" in `apps/desktop/tests/core/base-sync-chip.spec.ts`. After the existing reopen checks, and before writing `release`:
  1. Press Escape and expect the dialog to be hidden.
  2. Open Settings with `desktopShortcut(",")`, click "Experimental features" (exact name), click the switch "Show base branch sync status", and expect it unchecked. Press Escape and expect the surface hidden. Expect `base-sync-chip` to have count 0.
  3. Call `turnOnChipInSettings(window)` and click the chip.
  4. Expect `base-sync-fetched` to read "Fetching..." and "Refresh" to be disabled. Add no fixed wait.
     Then the existing release step and checks run as they are. They are what makes the test deterministic. The new chip's "Refresh" becomes enabled only when its own request returns. A wrong second fetch writes its log line before it runs git, so by the time "Refresh" is enabled, that line is already in `fetch.log`. The final `fetches()` check then sees 2 and fails. Without the fix the test fails this way, as the reviewer's probe showed (2 fetches). Verify with that scenario's command.
- [x] R2.3 Run `pnpm --filter @pi-gui/desktop run typecheck`, the scenario commands of "a fetch updates the counts and the fetch time", "a hung or unauthorised fetch fails with a message and never prompts", "a hung remote fails the subtask instead of hanging" and "reopening the popover during a fetch starts no second fetch", and the full `apps/desktop/tests/core/base-sync-chip.spec.ts` with the core runner command. All must pass.
