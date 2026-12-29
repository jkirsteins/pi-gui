## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install` once if the worktree has no `node_modules`.
- [x] 0.2 Read `design.md` first. It names the functions, fields, files and test hooks. Use them as written.
- [x] 0.3 Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.4 Run driver and desktop unit tests with `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE` when the shell runs inside pi-gui. Otherwise the catalog refuses writes.

## 1. A finished thread stays finished (D1, D6)

- [x] 1.1 Add the test hooks of D6 (`DesktopAppStore` methods, the holds in `refreshStateNow` and `hydrateSelectedSessionAfterSelection`, and the six hooks in `main.ts`).
- [x] 1.2 Create `apps/desktop/tests/core/run-end.spec.ts` with the rig of D7. Write the test `a refresh that read the thread list during the run does not bring Working back` exactly as its scenario in `specs/run-end/spec.md` says. Poll `stateRefreshHeld` until it returns true before releasing the refresh. Run its `Verified by` command and see it fail at the check after `releaseStateRefreshes` (the composer shows "Stop run" again).
- [x] 1.2a In the same file, write the test `opening a thread whose run ends during the opening does not bring Working back` exactly as its scenario says, with the rig notes of D7. Run its `Verified by` command and see it fail at the check after `releaseSelectionHydrations`.
- [x] 1.3 Implement D1 in `session-state-map.ts`, `app-store-session-state.ts`, `app-store-utils.ts` and `app-store.ts`. Pass the new `liveStatusOf` argument (`() => undefined`) in every `buildWorkspaceRecords` call in `apps/desktop/tests/unit/workspace-records.spec.ts`.
- [x] 1.4 Run both scenarios' `Verified by` commands and see them pass. Run `apps/desktop/tests/unit/workspace-records.spec.ts`, `apps/desktop/tests/core/thread-stop.spec.ts` and `apps/desktop/tests/core/sidebar-child-activity.spec.ts`; all pass. Commit and push.

## 2. The turn snapshot does not hold the run's end (D2)

- [x] 2.1 In `packages/pi-sdk-driver/test/turn-capture.test.mts`, write the test `a slow closing capture holds neither the end of the run nor the next message` exactly as its scenario says. Hold a boundary when it has `closing` and no `opening`. Record each boundary the observer receives as `opening` or `closing` with its run. Run the scenario's `Verified by` command and see it fail (no `runCompleted` within 1 second).
- [x] 2.2 Implement D2 in `packages/pi-sdk-driver/src/turn-capture.ts`.
- [x] 2.3 Run the scenario's `Verified by` command and see it pass. Run the whole file with `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test packages/pi-sdk-driver/test/turn-capture.test.mts` (with the `env -u` prefix of 0.4); every test passes. Commit and push.

## 3. A slow extension handler is logged (D3, D5)

- [x] 3.1 In `apps/desktop/tests/core/run-end.spec.ts`, write the test `slow end-of-run handlers are logged with their step, extension and duration` exactly as its scenario says, with the extension source of D7. Poll the log file until the three lines show, for at most 5 seconds. Run its `Verified by` command and see it fail (no log file).
- [x] 3.2 Add `packages/session-driver/src/end-of-run.ts` and its export (D3). Implement `packages/pi-sdk-driver/src/compat/pi-end-of-run-timing.ts`, the `onSlowEndOfRunStep` option and its two install points in `session-supervisor.ts`, the `runtime-entry.ts` notify and the `main-host-handlers.ts` handler (D3).
- [x] 3.3 Implement `apps/desktop/electron/diagnostics/end-of-run-log.ts` and wire it in `main.ts` (D5).
- [x] 3.4 Run the scenario's `Verified by` command and see it pass. Commit and push.

## 4. A late run end is logged (D4)

- [x] 4.1 In `apps/desktop/tests/core/run-end.spec.ts`, write the test `a run end that reaches the window late is logged` exactly as its scenario says, with the existing test hooks `holdSessionEvents` and `releaseSessionEvents`. Run its `Verified by` command and see it fail (no `window-state` line).
- [x] 4.2 Implement D4 in `app-store.ts`, with the `recordEndOfRunStep` option wired in `main.ts` (D5).
- [x] 4.3 Run the scenario's `Verified by` command and see it pass. Commit and push.

## 5. Finish

- [x] 5.1 Run every `Verified by` command in `specs/run-end/spec.md`; all pass.
- [x] 5.2 Run `pnpm check`. Fix what it reports in the files this change touched.
- [x] 5.3 Start the built app (`pnpm --filter @pi-gui/desktop run dev` or the build from `pnpm --filter @pi-gui/desktop build`) with a scripted or real model, send a message, and take a screenshot after the reply: no "Working" in the header or the transcript, Send in the composer, no spinner on the row. Report the screenshot path.
- [x] 5.4 Review the diff for unused code, duplicate paths and leftover debug output. Commit and push.

## Review fix round 1

- [x] R1.1 (finding 1, accepted under blocking rule 2: a reachable trigger, a broken invariant, a material consequence) Apply the live status when the refresh writes the state, not when it builds the records.
  - **Why:** `refreshStateNow` (`apps/desktop/electron/application/app-store.ts`) builds `workspaces` with `buildWorkspaceRecords` and reads the live status at that moment. It then awaits `ensureRuntimeLoaded`, `loadLiveGlobalModelSettings`, `restoreGlobalModelSettings`, `loadScopedModelSettingsByWorkspace` and `serializeEffectiveRuntimeState` before `this.state = { ...this.state, workspaces, ... }`.
    - Trigger: a run's `runCompleted` is applied during one of those awaits.
    - Broken invariant: the requirement says a rebuild uses the newest applied status.
    - Consequence: the write puts back `running`, and the thread shows Working until its next event. This is the 2026-12-12 symptom.
  - **Simpler design:** apply the status once, at the write, and drop it from record building. That leaves one path instead of two.
  - **Steps:**
    1. In `apps/desktop/electron/conversation/app-store-session-state.ts`, add and export:
       `withLiveSessionStatus(workspaces: readonly WorkspaceRecord[], live: { readonly liveStatusOf: (key: string) => SessionRecord["status"] | undefined; readonly runningSinceBySession: ReadonlyMap<string, string>; readonly transcriptCache: ReadonlyMap<string, readonly TranscriptMessage[]>; readonly lastViewedAtBySession: ReadonlyMap<string, string> }): WorkspaceRecord[]`
       - For each workspace, and each session in it, compute `key = sessionKey({ workspaceId: workspace.id, sessionId: session.id })`, `status = live.liveStatusOf(key) ?? session.status` and `runningSince = live.runningSinceBySession.get(key)`.
       - If `status === session.status` and `runningSince === session.runningSince`, return the same session object.
       - Otherwise return `{ ...session, status, runningSince, hasUnseenUpdate: hasUnseenSessionUpdate(status, session.updatedAt, live.lastViewedAtBySession.get(key), live.transcriptCache.get(key) ?? []) }`.
       - Return the same workspace object when none of its sessions changed.
       - Import `WorkspaceRecord` from `../../contracts/desktop-state`.
    2. In `refreshStateNow`:
       - Move `await waitOnTestHold(this.stateRefreshHold);` from right after the catalog read to right before `this.state = {` (after `const composerDraftSync = this.resolveComposerDraftSync(...)`).
       - Right after the hold, with no `await` until the state write, add `const liveWorkspaces = withLiveSessionStatus(workspaces, { liveStatusOf: (key) => this.sessionState.liveStatusOf(key), runningSinceBySession: this.sessionState.runningSinceBySession, transcriptCache: this.sessionState.transcriptCache, lastViewedAtBySession: this.sessionState.lastViewedAtBySession });`.
       - In the state object, write `workspaces: liveWorkspaces`.
    3. In `apps/desktop/electron/application/app-store-utils.ts`, remove the `liveStatusOf` parameter from `buildWorkspaceRecords` and `buildSessionRecord`. `buildSessionRecord` goes back to `status: session.status` and `hasUnseenSessionUpdate(session.status, ...)`. Remove the argument from the `refreshStateNow` call and from `apps/desktop/tests/unit/workspace-records.spec.ts`.
  - **Test:** add the new scenario "A run end applied while a refresh finishes its last steps does not bring Working back" (`specs/run-end/spec.md`) to `apps/desktop/tests/core/run-end.spec.ts`, using the rig of scenario 1, and commit the spec edits with it.
    - Hold the session events and the refresh before releasing the reply, so main cannot apply `runCompleted` before the refresh builds its records. After the release, poll `stateRefreshHeld` until true (timeout 15 s).
    - If `stateRefreshHeld` never becomes true with session events held, stop and report to the lead. Do not add sleeps or retries.
    - It fails before the fix: the PR code builds the records while the live status is still `running` and writes them after `runCompleted` was applied, so the composer shows "Stop run" after `releaseStateRefreshes`.
    - Run its `Verified by` command and the commands of the other two status scenarios. All pass.
- [x] R1.2 (finding 2, accepted under blocking rule 5: `apps/desktop/tests/AGENTS.md` says "Wait on the app's real state" and "Do not race product calls against wall-clock deadlines") Synchronize the late-run-end test on pi's settle point. This replaces the first R1.2 plan (a `runEndsReceived` hook in main), which cannot work.
  - **Why the first plan failed:** while `holdSessionEvents` holds one event, main's subscribe callback returns the held promise. The runtime then sends the thread's next event only after main handled the previous one, so `runCompleted` waits in the runtime's driver queue and never reaches main's callback.
  - **Why the new plan works:** pi's `_emitAgentSettled` awaits the extension `agent_settled` handlers, then calls `_emit`. The driver stamps the run's end event in that call (`mapAgentEvent`, `const timestamp = nowIso()`), with no await in between. The turn-capture handler no longer awaits anything. So a marker file written by an `agent_settled` handler appears a few milliseconds before the event's timestamp, while the event still waits in the runtime. `durationMs` is the publish time minus that timestamp, so it is at least the test's wait from the marker minus that gap.
  - **Steps:**
    1. Leave product code unchanged: no new hook in main. Remove any leftover `runEndsReceived` code if some remains.
    2. In `apps/desktop/tests/core/run-end.spec.ts`, test "a run end that reaches the window late is logged":
       - Before the rig starts, create a marker folder with `makeUserDataDir("pi-gui-settle-marker-")`, and set `markerPath = join(markerFolder, "settled")`.
       - Write the project extension with `writeProjectExtension(workspacePath, "settle-marker.ts", source)`, where `source` is:
         `import { writeFileSync } from "node:fs";\nexport default function (pi) { pi.on("agent_settled", () => { writeFileSync(${JSON.stringify(markerPath)}, "settled"); }); }`
       - Create the workspace with `makeWorkspace("run-end-late")` before the rig, and pass it as `workspacePath`.
    3. Replace `await window.waitForTimeout(1_300);` with these steps:
       - `await expect.poll(() => existsSync(markerPath), { timeout: 30_000, intervals: [20] }).toBe(true);`
       - `await window.waitForTimeout(1_000);`
       - then the existing `releaseSessionEvents` call.
       - Keep `durationMs >= 900`. The 100 ms margin covers the gap from the marker to the event's timestamp, which is a few milliseconds.
    4. Commit the reworded scenario in `specs/run-end/spec.md` (already edited by the designer) with this fix. Its name and `Verified by` line stay the same.
  - **Proof:** run the scenario's `Verified by` command 3 times; all pass. Note the logged `durationMs` values in the report; they must be at least 1000 minus a few milliseconds.
- [x] R1.3 Run every `Verified by` command in `specs/run-end/spec.md` and `pnpm check`. Commit and push.
