# Design

## Context

`DesktopAppStore.persistUiState` (apps/desktop/electron/application/app-store.ts) builds one object with all UI state and passes it to `writePersistedUiState` (apps/desktop/electron/persistence/app-store-persistence.ts). That function pretty-prints it, decodes the new payload, and calls `writeFileAtomicQueued` (apps/desktop/electron/persistence/atomic-file-write.ts). The writer reads the old file, parses it, decodes it, writes a temp file, copies the old file to `.bak`, and renames.

The lag probe tag `ui-state.write` wraps `persistUiState` (`tagOwnMethods`, app-store.ts). A probe section times only the synchronous part of a call. So the tag covers the payload build, the stringify and the payload decode. The re-read and parse of the old file run later, in the write queue, and are not tagged.

## Measurements (spikes)

All spikes ran on a read-only copy of the user's real `~/Library/Application Support/pi/ui-state.json`, copied to `/tmp/spike-279/`, with Node 26 on the user's Mac. Scripts: `/tmp/spike-279/measure.mjs`, `compare.mjs`, `samejson.mjs`, `store-io.mjs`.

| What | Result |
| --- | --- |
| File size, pretty | 17.7 MB, version 19 |
| Children | 270, all with `childSessionId`; 15.4 MB compact; per child median 55 KB, max 148 KB |
| Everything except children | 103 KB pretty, 98 KB compact (largest: `lastInteractedAtBySession` 64 KB, `lastViewedAtBySession` 29 KB) |
| `JSON.stringify` whole state, pretty / compact | 40 ms / 31 ms |
| `JSON.parse` whole file (the writer's re-read) | 32 ms |
| `JSON.stringify` state without children | 0.12 ms |
| `JSON.stringify` the largest child | 0.21 ms |
| `structuredClone` of all children | 25 ms |
| Exact JSON-equality check of all 270 children against copies with no shared objects | 4.6 to 4.8 ms |
| The same check when nested objects are shared | 0.16 ms |
| Migration: stringify all 270 children (sync part) | 21 ms |
| Migration: 270 fsynced atomic file writes (async, one time) | 0.74 s in total |
| Load 270 child files (read and parse, async) | 46 ms |
| One child file rewrite with fsync | 6 ms, async |
| Inodes after one child rewrite by temp file and rename | only that file has a new inode |
| Restore order: sort by `createdAt` descending, then `id` | equals the saved array order exactly |
| Child ids | all UUIDs, unique |

Result for one save on this data:

- Before: about 45 ms tagged plus about 32 ms untagged parse, plus the decode of the old file.
- After, when only drafts or settings changed: about 0.3 ms (payload build, compact stringify of 98 KB, payload decode).
- After, when `refreshState` replaced the children array: about 5 ms (the equality check), plus 0.2 ms per changed child.

## Decisions

### D1. Child store layout and format

- Folder: `<userData>/orchestration-children/`.
- One file per child: `<encodeURIComponent(child.id)>.json`.
- Content: compact JSON `{"version":1,"child":<persisted child>}` and a trailing newline. Nothing else is allowed in the file; the decoder rejects unknown fields and other versions, as the ui-state decoder does.
- Each file is written with `writeFileAtomicQueued`, so it gets the same temp file, fsync, `.bak` and corrupt-file handling as `ui-state.json`.
- The persisted child is the output of `toPersistedOrchestrationChildren` (app-store-orchestration.ts): transcript dropped for children with a session, evidence capped at 80, `noticeDue.runSeen` false. The format of one child is unchanged from `ui-state.json`. Evidence is not capped or pruned beyond what is done today.
- Children are never removed from `orchestrationChildren` today (every update is a `map` or a prepend). So the store never deletes child files. If a later change removes children, it must add deletion.

New module `apps/desktop/electron/persistence/orchestration-child-store.ts`:

```ts
export class OrchestrationChildStore {
  constructor(userDataDir: string);
  /** Reads every child file; recovers from `.bak`; throws on a file it cannot use. */
  load(): Promise<OrchestrationChildThread[]>;
  /** Writes the children whose persisted form differs from the last saved or loaded one. Returns their ids. */
  save(children: readonly OrchestrationChildThread[]): Promise<readonly string[]>;
}
```

- `load()` lists names that end with `.json` (this skips `.json.bak`, temp files and `.corrupt.<id>` files). It reads each with `readJsonWithBackup`. A file that is corrupt and has no usable backup makes `load()` throw an error that names the file; the file is not changed. A decoded child whose id does not match its file name also throws. `load()` returns the children sorted newest first by `createdAt`, then by `id`. It records each child as the saved baseline.
- The per-child validation moves out of `validateUiState` into an exported `decodePersistedOrchestrationChild(value: unknown, path: string): OrchestrationChildThread` in app-store-persistence.ts. `validateUiState` and the store both use it. There is one decoder for one format.

### D2. Change detection

- The store keeps `saved: Map<string, OrchestrationChildThread>`, the last persisted form it wrote or loaded per id.
- `save(children)` compares each child with `saved.get(child.id)` using `sameJson(a, b)`. `sameJson` is true when both would give the same JSON value: same primitives, same array items in order, and the same object keys, where a key whose value is `undefined` counts as absent (projection sets `nextRunAt: undefined`, which JSON drops). Key order does not matter. The spike checked these rules and checked that `sameJson(x, JSON.parse(JSON.stringify(x)))` is true for all 270 real children.
- Children that differ are decoded with `decodePersistedOrchestrationChild` (a bad child is never written), stringified, and recorded in `saved`. Then their files are written in parallel.
- If a file write fails, its id is removed from `saved`, so the next save writes it again. The error is rethrown.
- State objects are deeply `readonly` (apps/desktop/contracts/desktop-state.ts), and the store never mutates what it keeps. So `saved` holds the objects it was given, without a copy.
- In `persistUiState`, the store is called only when `this.state.orchestrationChildren` is not the same array as at the last save (field `savedOrchestrationChildren`). Draft and settings saves skip the check entirely. If the child save fails, the field is reset to `undefined`.
- Exact comparison was chosen over a cheap fingerprint (for example `updatedAt` plus evidence length). A fingerprint can miss a change, and a missed change is lost data after a restart. The exact check costs about 5 ms on the user's 270 children, and only for saves after the children changed.

### D3. Startup, migration and older builds

In `initializeInternal` (app-store.ts):

1. After `readUiState()`, in the same `try`, call `orchestrationChildStore.load()`. A failure takes the existing path for an invalid saved state: `blockPersistence()`, a startup diagnostic, and startup stops. Nothing is overwritten.
2. Merge: the stored children, plus every child from `persisted.orchestrationChildren` whose id is not stored. The store wins for an id found in both. Sort the result newest first by `createdAt`, then `id`. Pass it to `restorePersistedUiState` as `orchestrationChildren`.
3. After `migrateLegacyPersistence` and before `persistenceReadiness = "ready"`, when `persisted.orchestrationChildren !== undefined`: first `await orchestrationChildStore.save(<persisted form of this.state.orchestrationChildren>)`, then `await writePersistedUiState(this.uiStateFilePath, this.uiStatePayload())`, then set `savedOrchestrationChildren` to the current array. A failure takes the existing "Legacy UI state could not be fully migrated" path. The children are durable before `ui-state.json` loses them, because each step waits for its fsynced writes.
4. `writePersistedUiState` keeps the exact old bytes before it replaces a file that still has children. Its `preserveExistingAs` returns:
   - for a version other than 19, the existing `ui-state.pre-workbench-v<version>.<uuid>.json` path (unchanged);
   - for version 19 with `orchestrationChildren` present, `ui-state.pre-child-store.<uuid>.json` in the same folder;
   - otherwise `undefined`.
   The copy is written with `wx`, so it never replaces another copy. The rotating `.bak` stays as it is.

Why the store wins when both have an id: an older build cannot see the child store. After a downgrade it starts with no children and can only add new ids to `ui-state.json`. So an id found in both places can only come from a stale file, for example a `.bak` from before the migration. New ids from an older build are taken over on the next start, and the file is copied and rewritten again.

`ui-state.json` keeps version 19 and its schema. An older build reads it without error and shows no children. It does not touch the child store. Bumping the version would make older builds refuse to start, as every older version check does.

### D4. One save scheduler

- `schedulePersistUiState()` asks for a save soon. The save runs 250 ms after the last request, but never later than 1,000 ms after the first request of a burst. Fields: the existing `persistUiStateTimer`, plus `persistUiStateBurstStartedAt: number | undefined`. On each request: clear the timer; set the burst start if it is unset; start a timer of `min(250, burstStart + 1000 - now)` ms, at least 0. When the timer fires: clear the burst start, then call `persistUiState()` and log a failure, as today.
- `persistUiState()` saves now: it clears the timer and the burst start, saves, and resolves when the files are durable. It keeps its name, so the lag probe tag `ui-state.write` still counts one call per save.
- `blockPersistence()` also clears the burst start.

Callers that save now, and why:

| Caller | Why it waits for the write |
| --- | --- |
| `flushPersistence` (quit) | The process ends next. |
| `saveTaskWorkbenchTemplate` | It rolls the template back and reports the error when the save fails. |
| `setBuiltinExtensionEnabled` | It rolls the switch back when the save fails; new sessions read the set at once. |
| `setBundledMcpServerEnabled` | Same as above, for MCP server switches. |
| `sendMessageToThreadToolResult`, the save right after `expectChildNotice` | The notice marker must be on disk before a message is delivered. Delivery cannot be undone and can last a whole run. |
| `sendChildNotice`, the save right after `setNoticeDue(..., undefined)` | The marker must be cleared on disk before the notice is sent, so a crash cannot send it twice. |

Every other caller uses `schedulePersistUiState()`:

- app-store.ts: `refreshStateNow` (`persistState` true, the default), `runOrchestrationSupervisionTick`, `reorderWorkspaces`, `reorderPinnedSessions`, `markSessionRead`, `setSessionPinned`, `setActiveView`, `setSidebarCollapsed`, `setThreadGrouping`, `setWorkspaceCollapsed`, `setNotificationPreferences`, `setIntegratedTerminalShell`, `setEnableTransparency`, `setThemeMode`, `setThemePresetId`, `setModelSettingsScopeMode`, `handleSessionEvent` (run completed, run failed, session closed), `persistComposerAttachments` (the attachment file itself is still written and awaited at once), `withError`, `withSessionError`.
- app-store-orchestration.ts: `createChildThreadRecord` (both saves), `sendChildThreadFollowUp`, `setChildSupervisionLoopGate`, `dropChildNotice`, `archiveChildThreadsToolResult`, `stopChildThreadToolResult`, and the two later saves in `sendMessageToThreadToolResult`.
- Add `schedulePersistUiState(): void` to `OrchestrationOwnerHost` and wire it in app-store.ts. Keep `persistUiState(): Promise<void>` on the host for the two notice saves.

For these callers a crash can now lose up to 1 s of changes. Quit, window close and the draft flush paths are unchanged: quit still calls `flushPersistence`, which saves everything that is pending.

### D5. Validate the existing file once per process

- Add an option to `writeFileAtomicQueued`: `validateExistingOnce?: boolean`. The module keeps `validatedPaths: Set<string>`.
- Without the option, nothing changes.
- With the option, the first write of a path in the process does the full read, validate and preserve steps, as today, and adds the path to the set after it succeeds. Later writes of that path skip the read, the parse, the validation and `preserveExistingAs`. They still write a synced temp file, copy the current file to `.bak`, rename, and fsync the folder.
- `writePersistedUiState` and the child store pass `validateExistingOnce: true`. Other owners are not changed.
- Trade-off: if another program damages the file between two writes, the next write does not notice. It copies the damaged bytes to `.bak` and writes a valid primary. The app is the only writer of these files, and the new primary holds the current state.
- The first write still keeps a damaged primary as `.corrupt.<id>` after recovery from `.bak`, and still refuses to replace a file that is invalid without a backup.

### D6. Compact JSON

`writePersistedUiState` writes `JSON.stringify(payload)` plus a newline instead of the pretty form. Child files are compact too. Other files keep their format. Tests that match pretty-printed `ui-state.json` text change (known: `apps/desktop/tests/core/sidebar-recency.spec.ts` matches `'"threadGrouping": "workspace"'`).

### D7. All CPU work of a save stays inside the tag

`persistUiState` runs all of its CPU work before its first `await`: the payload build, the ui-state stringify and decode, the child comparison, and the child stringify and decode. It starts both writes without awaiting (`writePersistedUiState(...)` and `orchestrationChildStore.save(...)`; an async function runs synchronously up to its first `await`), and then awaits both. So the probe's `ui-state.write` section measures the whole CPU cost of a save, and the new numbers stay comparable with the old ones. `uiStatePayload()` is extracted from `persistUiState` so the migration step can reuse it; it never sets `orchestrationChildren`.

### D8. Counting saves in a core test

The core test for typing counts saves with the lag probe, which already counts `ui-state.write` calls per summary. No new test hook is needed. It launches with `PI_GUI_LAG_PROBE=1` and `PI_APP_TEST_LAG_PROBE_INTERVAL_MS=250`. It reads the main `summary` records from `<userData>/lag-probe/*.jsonl` (the `readRecordings` helper of apps/desktop/tests/core/lag-probe.spec.ts moves to a shared helper, `apps/desktop/tests/helpers/lag-probe-records.ts`). A summary with time `at` covers `(at - 250, at]` in the probe clock (`performance.timeOrigin + performance.now()`, epoch milliseconds).

Steps:

1. Create a thread.
2. Wait until the summaries of the last 1 s have no `ui-state.write` calls.
3. Note `t0 = Date.now()`.
4. Type 50 characters, 100 ms apart. 100 ms is normal typing, and it is below the renderer's 350 ms draft debounce.
5. Wait until `ui-state.json` contains the text, then 2 s more, and note `t1`.
6. Wait for a main summary with `at > t1`.
7. Sum `ui-state.write` calls over main summaries with `at > t0` and `at - 250 < t1`.

### D9. Backlog criterion 4 is replaced (user decision)

The user decided: backlog criterion 4 ("ui-state.write own time per hour at least 10x lower than jk in a lag probe recording of the scripted workload") is replaced by two scenarios of this change. Reason: it cannot be written as a "Verified by" command that needs no human:

- It needs two builds (jk and the branch) and the full workload on each: about 3 runs of several minutes, and the command refuses to run on a busy machine.
- The full-size workload fails on jk today when the thread list arrives late (TASK-281.3).
- The scripted workload creates no orchestration children, so its `ui-state.json` is a few KB. The 45 ms per save does not happen there. A 10x drop in that workload would have to come from fewer saves alone. TASK-276 measured 52 to 54 saves per full run on jk; this change cannot promise a tenth of that.

The replacement the user approved:

- the save count: "Typing 50 characters saves UI state at most twice";
- the work per save on data of the real shape: "A save writes only the children that changed" (270 children of about 55 KB each).

Together they bound saves per hour and bytes serialized per save. Expected per-save cost on the user's data drops from about 77 ms (45 tagged plus 32 untagged) to 0.3 ms for draft and settings saves, and to about 5 ms for saves after the children changed.

### D10. Found during design, out of scope (follow-ups)

- Stale `queued` status. 260 of the 270 saved children are `queued`. All 260 have `worker_report` evidence, so they did run, and their sessions are idle in the catalog (238 archived). `toOrchestrationStatus` (app-store-orchestration.ts, near line 2676) returns `queued` when `hasStartedRun` finds no worker reply in the loaded transcript. After a restart, child transcripts are not loaded, so every finished child reads as `queued`. As a result, 222 supervision loops stay `monitoring` at 60 s (iteration count up to 5,332). Their supervision ticks project and clone all children again and again. Follow-up: TASK-281.6.
- `orchestrationState()` (app-store.ts) runs `structuredClone` on all children for each projection: about 25 ms on this data. This is not part of `ui-state.write`. Follow-up: TASK-281.5.

## Tests

| Scenario | Test |
| --- | --- |
| Typing 50 characters saves UI state at most twice | apps/desktop/tests/core/ui-state-persistence.spec.ts, "typing 50 characters saves ui state at most twice" |
| Drafts, settings and child changes survive a quit right after the change | same file, "drafts, settings and child changes survive a quit right after the change" |
| Children in an older ui-state.json move into the child store | same file, "children in an older ui-state file move into the child store" |
| A save writes only the children that changed | apps/desktop/tests/unit/orchestration-child-store.spec.ts, "a save writes only the children that changed" |
| A damaged child file is recovered from its backup or left unchanged | same file, "a damaged child file is recovered from its backup or left unchanged" |
| Later writes do not read the saved file again | apps/desktop/tests/unit/persisted-data.spec.ts, "ui-state is compact and later writes do not read the saved file" |

New package script in apps/desktop/package.json: `"test:core:ui-state-persistence": "pnpm build && node scripts/run-core-spec.mjs apps/desktop/tests/core/ui-state-persistence.spec.ts"`.

## Risks

- A crash loses up to 1 s of scheduled changes instead of up to 250 ms for drafts and 0 ms for other callers. Quit and window close still flush.
- About 270 child files plus about 270 `.bak` files in one folder. The load spike read 270 files in 46 ms.
- The core tests that seed `ui-state.json` with `orchestrationChildren` now go through the migration on launch. That is intended and covers it further.
- Unit tests that build an `OrchestrationOwnerHost` by hand need `schedulePersistUiState` added.
