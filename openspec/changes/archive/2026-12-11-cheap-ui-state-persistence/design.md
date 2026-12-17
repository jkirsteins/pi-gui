# Design

## Context

`DesktopAppStore.persistUiState` (apps/desktop/electron/application/app-store.ts) builds one object with all UI state and passes it to `writePersistedUiState` (apps/desktop/electron/persistence/app-store-persistence.ts). That function pretty-prints it, decodes the new payload, and calls `writeFileAtomicQueued` (apps/desktop/electron/persistence/atomic-file-write.ts). The writer reads the old file, parses it, decodes it, writes a temp file, copies the old file to `.bak`, and renames.

The lag probe tag `ui-state.write` wraps `persistUiState` (`tagOwnMethods`, app-store.ts). A probe section times only the synchronous part of a call. So the tag covers the payload build, the stringify and the payload decode. The re-read and parse of the old file run later, in the write queue, and are not tagged.

## Measurements (spikes)

All spikes ran on a read-only copy of the user's real `~/Library/Application Support/pi/ui-state.json`, copied to `/tmp/spike-279/`, with Node 26 on the user's Mac. Scripts: `/tmp/spike-279/measure.mjs`, `compare.mjs`, `samejson.mjs`, `store-io.mjs`.

| What                                                                                | Result                                                                                                   |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| File size, pretty                                                                   | 17.7 MB, version 19                                                                                      |
| Children                                                                            | 270, all with `childSessionId`; 15.4 MB compact; per child median 55 KB, max 148 KB                      |
| Everything except children                                                          | 103 KB pretty, 98 KB compact (largest: `lastInteractedAtBySession` 64 KB, `lastViewedAtBySession` 29 KB) |
| `JSON.stringify` whole state, pretty / compact                                      | 40 ms / 31 ms                                                                                            |
| `JSON.parse` whole file (the writer's re-read)                                      | 32 ms                                                                                                    |
| `JSON.stringify` state without children                                             | 0.12 ms                                                                                                  |
| `JSON.stringify` the largest child                                                  | 0.21 ms                                                                                                  |
| `structuredClone` of all children                                                   | 25 ms                                                                                                    |
| Exact JSON-equality check of all 270 children against copies with no shared objects | 4.6 to 4.8 ms                                                                                            |
| The same check when nested objects are shared                                       | 0.16 ms                                                                                                  |
| Migration: stringify all 270 children (sync part)                                   | 21 ms                                                                                                    |
| Migration: 270 fsynced atomic file writes (async, one time)                         | 0.74 s in total                                                                                          |
| Load 270 child files (read and parse, async)                                        | 46 ms                                                                                                    |
| One child file rewrite with fsync                                                   | 6 ms, async                                                                                              |
| Inodes after one child rewrite by temp file and rename                              | only that file has a new inode                                                                           |
| Restore order: sort by `createdAt` descending, then `id`                            | equals the saved array order exactly                                                                     |
| Child ids                                                                           | all UUIDs, unique                                                                                        |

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

> Changed in review fix round 3 (see that section): every save now goes through the owner `UiStatePersistence`, with `requestSave()` and `flushNow()`. **Which callers use `flushNow()` is design policy. No scenario checks it.** This follows the user's choice of encapsulation over a list of call sites. The scenario "Only the UI state owner can write UI state" proves only that no code outside the owner can write `ui-state.json` or a child file; an extra `flushNow()` call anywhere in `DesktopAppStore` passes every check. The table below is the policy: reviewers check new `flushNow()` callers against it. The three settings saves use `flushNow({ uiStateOnly: true })` (round 1, R1.3), which is also policy.

- `schedulePersistUiState()` asks for a save soon. The save runs 250 ms after the last request, but never later than 1,000 ms after the first request of a burst. Fields: the existing `persistUiStateTimer`, plus `persistUiStateBurstStartedAt: number | undefined`. On each request: clear the timer; set the burst start if it is unset; start a timer of `min(250, burstStart + 1000 - now)` ms, at least 0. When the timer fires: clear the burst start, then call `persistUiState()` and log a failure, as today.
- `persistUiState()` saves now: it clears the timer and the burst start, saves, and resolves when the files are durable. It keeps its name, so the lag probe tag `ui-state.write` still counts one call per save.
- `blockPersistence()` also clears the burst start.

Callers that save now, and why:

| Caller                                                                    | Why it waits for the write                                                                                           |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `flushPersistence` (quit)                                                 | The process ends next.                                                                                               |
| `saveTaskWorkbenchTemplate`                                               | It rolls the template back and reports the error when the save fails.                                                |
| `setBuiltinExtensionEnabled`                                              | It rolls the switch back when the save fails; new sessions read the set at once.                                     |
| `setBundledMcpServerEnabled`                                              | Same as above, for MCP server switches.                                                                              |
| `sendMessageToThreadToolResult`, the save right after `expectChildNotice` | The notice marker must be on disk before a message is delivered. Delivery cannot be undone and can last a whole run. |
| `sendChildNotice`, the save right after `setNoticeDue(..., undefined)`    | The marker must be cleared on disk before the notice is sent, so a crash cannot send it twice.                       |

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

| Scenario                                                                 | Test                                                                                                              |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Typing 50 characters saves UI state at most twice                        | apps/desktop/tests/core/ui-state-persistence.spec.ts, "typing 50 characters saves ui state at most twice"         |
| Drafts, settings and child changes survive a quit right after the change | same file, "drafts, settings and child changes survive a quit right after the change"                             |
| Children in an older ui-state.json move into the child store             | same file, "children in an older ui-state file move into the child store"                                         |
| A save writes only the children that changed                             | apps/desktop/tests/unit/orchestration-child-store.spec.ts, "a save writes only the children that changed"         |
| A damaged child file is recovered from its backup or left unchanged      | same file, "a damaged child file is recovered from its backup or left unchanged"                                  |
| Later writes do not read the saved file again                            | apps/desktop/tests/unit/persisted-data.spec.ts, "ui-state is compact and later writes do not read the saved file" |

New package script in apps/desktop/package.json: `"test:core:ui-state-persistence": "pnpm build && node scripts/run-core-spec.mjs apps/desktop/tests/core/ui-state-persistence.spec.ts"`.

## Risks

- A crash loses up to 1 s of scheduled changes instead of up to 250 ms for drafts and 0 ms for other callers. Quit and window close still flush.
- About 270 child files plus about 270 `.bak` files in one folder. The load spike read 270 files in 46 ms.
- The core tests that seed `ui-state.json` with `orchestrationChildren` now go through the migration on launch. That is intended and covers it further.
- Unit tests that build an `OrchestrationOwnerHost` by hand need `schedulePersistUiState` added.

## Review fix round 1

Review of PR #77 at `ebee2041`: 10 BLOCKING findings. The designer checked each one. The reviewer's probes are in `/tmp/pr77-review.AXBFh2/probe.mjs` (modes `quit`, `order`, `missing`, `schema`, `rollback`, `normalization`). All six modes fail on `ebee2041`. The fix plan below was tried first in a scratch copy (`/tmp/spike-279r/`, outside the worktree). Every new unit test below failed on the PR code and passed on the scratch fix.

This section replaces the earlier text where they differ: D1 (which file names `load()` reads), D2 (change detection and the `savedOrchestrationChildren` field), D4 (the three settings callers) and D7 (the cost numbers).

### Results per finding

| #   | Finding                                                                                                  | Result                                                                                                                                                                                                                                                          |
| --- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Quit can finish while a child write is still in flight                                                   | Accepted. Probe `quit`: `outcome: flushed`, disk title `original`.                                                                                                                                                                                              |
| 2   | `mkdir` before the write queue lets an older child write land last                                       | Accepted. Probe `order`: file holds `older`, and the next save returns no ids.                                                                                                                                                                                  |
| 3   | A child with only its `.json.bak` left is dropped at startup                                             | Accepted. The writer's corrupt-recovery path renames the primary away before it installs the new file, and on Windows `renameReplace` deletes the target before the rename. A crash in either window leaves only `.bak`. Probe `missing`: zero children loaded. |
| 4   | A primary that parses but fails the child schema blocks startup despite a valid `.bak`                   | Refuted. See below.                                                                                                                                                                                                                                             |
| 5   | A child-only write failure rolls back three settings that `ui-state.json` already saved                  | Accepted. Probe `rollback`: `EISDIR` on the child, but the new switch is already in `ui-state.json`.                                                                                                                                                            |
| 6   | Change detection compares the pre-decoder object, so changes that the decoder removes still cause writes | Accepted. Probe `normalization`: the same bytes are written twice and the second save returns the id.                                                                                                                                                           |
| 7   | The quit test does not prove a changed child was written                                                 | Accepted. The child title is re-derived from the session title at startup (`projectOrchestrationChild`, `title: session?.title                                                                                                                                  |     | child.title`), so the final check passes without any child save. |
| 8   | The migration test does not prove that children are written before `ui-state.json` loses them            | Accepted. With the two awaits swapped, the test still passed.                                                                                                                                                                                                   |
| 9   | The store unit test checks too little (one evidence status, five files, no serialization check)          | Accepted.                                                                                                                                                                                                                                                       |
| 10  | The validate-once test does not prove that later writes do not read the file                             | Accepted. Spike: with `await readJsonWithBackup(filePath)` put back in the fast path, the planned read-count test fails (`Expected: 0, Received: 2`).                                                                                                           |

### Why finding 4 is refuted

- The app's own writer never leaves a file that parses but fails validation. It decodes the child before writing, writes a synced temp file, and renames. A crash leaves the old file, the new file, or a file that does not parse.
- So a primary that parses but fails validation comes from somewhere else: a newer build's format (for example `version: 2`), an outside edit, or a bug. Falling back to the older `.bak` in that case would run the app on older data, and the next write would replace the newer file. That is the data loss the repository rule forbids.
- The repository rule: `docs/architecture.md`, "Persistent data": "UI-state and attachment decoders reject malformed fields, unsupported fields, and unsupported versions instead of dropping unknown data. Startup stops with a visible diagnostic ... before ... another persistence write can replace the saved bytes."
- `ui-state.json` already works this way. `readPersistedUiState` chooses the primary on JSON syntax alone and then decodes it; a decode failure stops startup even when the `.bak` is valid. The core test "rejects malformed nested state without overwriting it and resumes after repair" (apps/desktop/tests/core/persistence.spec.ts) relies on it.
- The child store keeps the same rule. The requirement now says which files are read from `.bak` (cannot be parsed, or missing) and which make loading fail (parse but are not a valid child). A failed load stops startup through the existing path in `initializeInternal` (D3 step 1). Scenario 4 checks the refuted case.

### R1.1 One save path for children, joined to writes in flight (findings 1, 2, 6)

File `apps/desktop/electron/persistence/orchestration-child-store.ts`:

- Replace `saved` with three maps:
  - `savedInput: Map<string, OrchestrationChildThread>`: the last object passed to `save` (or loaded) per id. This is the cheap fast path.
  - `savedDecoded: Map<string, OrchestrationChildThread>`: the decoded form last written (or loaded) per id. This is what is on disk.
  - `inFlight: Map<string, Promise<void>>`: the latest write started per id, until it settles.
- `load()` fills `savedInput` and `savedDecoded` with each loaded child, and clears both maps first.
- `save(children)` loops over `children` without an `await`:
  1. If `savedInput.get(id)` is the same object or `sameJson` to the child: push `inFlight.get(id)` (when set) to `waits`, and continue.
  2. Else `decoded = decodePersistedOrchestrationChild(child, child.id)`, and set `savedInput` to the child.
  3. If `savedDecoded.get(id)` is set and `sameJson` to `decoded`: push `inFlight.get(id)` (when set) to `waits`, and continue. Nothing is written.
  4. Else set `savedDecoded` to `decoded`, push the id to the result, and push `this.startWrite(id, contents)` to `waits`. `contents` is `` `${JSON.stringify({ version: 1, child: decoded })}\n` ``.
     After the loop: `await settleAll(waits)`, then return the ids.
- `private startWrite(id, contents): Promise<void>` calls `writeFileAtomicQueued(join(this.directory, fileNameOf(id)), contents, (value) => decodeChildFile(value, id), { validateExistingOnce: true })` directly, with no `await` and no `mkdir` before it. The first-write path of `writeFileAtomicQueued` already creates the folder inside the queue. So the write joins the per-path queue in the same tick as `save` is called. On rejection: if `inFlight.get(id)` is still this write, delete `id` from `savedInput` and `savedDecoded`, then rethrow. Finally: if `inFlight.get(id)` is still this write, delete it. Set `inFlight.set(id, write)` before returning.
- Module function `async function settleAll(promises: readonly Promise<void>[]): Promise<void>`: `Promise.allSettled`, then throw the first rejection reason.
- Remove the `mkdir` import and the `writeChild` method.

File `apps/desktop/electron/application/app-store.ts`:

- Remove the field `savedOrchestrationChildren` and every use of it, in `persistUiState` and in the migration step.
- `persistUiState()` always calls the child store: `const childWrite = this.orchestrationChildStore.save(orchestration.toPersistedOrchestrationChildren(this.state.orchestrationChildren) ?? [])`, started before the first `await`, as `uiStateWrite` is. Then `await settleAll([uiStateWrite, childWrite])`. Export `settleAll` from the store module and reuse it.
- Why always call it: a later save (quit included) then waits for every child write still in flight and reports its failure. It also writes again any child whose earlier write failed. This removes the array-identity shortcut and the state that went with it. Cost on the user's data: building the persisted array takes 0.03 ms. Comparing 270 children whose evidence arrays are shared with the last save takes 0.16 ms (design spike "equalJson persisted (shared nested refs)"). `capEvidenceRecords` returns the same array when a child has 80 records or fewer. So a draft or settings save now costs about 0.5 ms, not 0.3 ms.

### R1.2 Load a child whose primary is missing (finding 3)

In `load()`, build the primary names from both forms and remove duplicates: a name that ends with `.json` is used as is. A name that ends with `.json.bak` gives the name without `.bak`. Everything else is ignored (temp files `*.json.<pid>.<uuid>.tmp` and `*.json.corrupt.<id>` end with neither). Each primary path is then read with `readJsonWithBackup`, as before. It recovers from the `.bak` when the primary is missing.

### R1.3 Settings saves wait only for their own write (finding 5)

- Add `private async persistUiStateFile(): Promise<void>` to `DesktopAppStore`. It returns when `persistenceReadiness !== "ready"`. Otherwise it runs `await writePersistedUiState(this.uiStateFilePath, this.uiStatePayload())`. It does not clear the save timer and does not touch children.
- `saveTaskWorkbenchTemplate`, `setBuiltinExtensionEnabled` and `setBundledMcpServerEnabled` call `persistUiStateFile()` in place of `persistUiState()`. Their rollback code is unchanged. These three settings live only in `ui-state.json`. So their rollback now depends only on that file's write. Child changes still waiting are written by the next scheduled save or at quit, as before.
- The two child-notice saves and `flushPersistence` keep `persistUiState()`, because they need the children durable.
- In `docs/architecture.md` ("Persistent data"), say that the three settings saves wait only for `ui-state.json`.

### R1.4 Tests

All new unit tests that hold or count file calls patch the default export of `node:fs/promises` and then call `syncBuiltinESMExports()` from `node:module`, and they restore both in `finally`. The spike proved that the store and the atomic writer see the patch under the Playwright unit runner. Patching the `import * as` namespace object does not reach them; that spike timed out.

Helper in `apps/desktop/tests/unit/orchestration-child-store.spec.ts`: `holdFirstMkdir(folder: string, failWith?: string)`. It replaces `mkdir` so that the first call whose path equals `folder` resolves `entered`, waits for `release()`, then throws `new Error(failWith)` when given, or calls the real `mkdir`. It returns `{ entered: Promise<void>, release(): void, restore(): void }`. Helper `stillPending(promise)` races the promise against a 200 ms timer and returns `"pending"` or `"done"`. It decides nothing by wall clock; it only checks that a promise held by the test has not settled.

New tests in `orchestration-child-store.spec.ts` (each fails on `ebee2041`). R1.6 below folds the first three into one scenario test, "a save waits for child writes still in flight", and the fourth into scenario 3:

- "child writes land in call order" (finding 2): fresh folder. `holdFirstMkdir(folder)`. `older = store.save([title "older"])`, `await entered`, `newer = store.save([title "newer"])`, `release()`, await both. The file's child title is `"newer"`. On `ebee2041` the hold catches the `mkdir` before the queue, so the older write lands last (spike result: `Received: "older"`).
- "a later save waits for a write in flight" (finding 1): fresh folder, `holdFirstMkdir(folder)`. `first = store.save([title "renamed"])`, `await entered`, `again = store.save([a structuredClone of the same child])`. `stillPending(again)` is `"pending"`. Then `release()`, await both. `again` returned `[]`, and the file's title is `"renamed"`. On `ebee2041`, `again` settles at once.
- "a failed write in flight fails the saves that joined it and is written again" (finding 1): `holdFirstMkdir(folder, "held failure")`. `first = store.save([child])`, `await entered`, `again = store.save([same child])`, `release()`. Both reject with "held failure". Then `store.save([same child])` returns `[child.id]` and the file exists.
- "a change the decoder removes is not written" (finding 6): save a child whose one evidence record has `detail: ""`, keep the file bytes, then save the same child with `detail` left out. The second save returns `[]`, and the bytes are unchanged.

Stronger scenario tests (their new wording is listed below and is in the spec):

- Scenario 3, "a save writes only the children that changed" (finding 9):
  - Check all 270 files, not five. Each file is one line plus a newline, and parses to an object with exactly the keys `version` and `child`, `version` 1, and `child` equal (`toEqual`) to the generated child with that id.
  - Count serializations around the second and third saves. Replace `JSON.stringify` with a wrapper that counts calls whose first argument is an object with a `child` key or a `childSessionId` key, and restore it in `finally`. The second save makes 0 such calls and the third save makes 1. Spike: 0 and 1 on the scratch fix.
  - Compare the loaded children with the expected array in full: `expect(loaded).toEqual(expected)`, where `expected` is `changed` sorted newest first by `createdAt`, then by `id`.
- Scenario 4, "a damaged child file is recovered from its backup or left unchanged" (findings 3 and 4): add a third folder that holds only a valid `<name>.json.bak` and a stray `<name>.json.123.abc.tmp`. Loading it returns the child, equal to the saved one. Add a fourth folder whose primary is `{"version":1,"child":{}}` and whose `.bak` is valid. Loading it fails with an error that names the file, and both files keep their bytes.
- Scenario 2, "drafts, settings and child changes survive a quit right after the change" (finding 7): after `firstRun.close()` and before the second launch, read `orchestration-children/child-0.json`. Its `child.title` is `"Renamed child"`. The quit itself is not held in Electron: main has no hook that can hold a file write, and the repository avoids adding test code to the app. The quit join is proven by the two unit tests "a later save waits for a write in flight" and "a failed write in flight fails the saves that joined it and is written again". `flushPersistence` reaches it through `persistUiState`, which now always calls `orchestrationChildStore.save`.
- Scenario 5, "children in an older ui-state file move into the child store" (finding 8): after seeding the store folder (with `child-a.json`), `chmod` it to `0o555` before the first start. That start must show a startup diagnostic that contains "could not be fully migrated". `ui-state.json` must still equal the seeded bytes, and no `ui-state.pre-child-store.*.json` file may exist. Then `chmod` the folder back to `0o755` (also in `finally`), and continue with the existing steps (a normal start, then a restart). Spike: on a `0o555` folder, `load()` works and a child write fails with `EACCES`. So the failure hits the migration step, not the load step. With the two migration awaits swapped, `ui-state.json` would already have lost the children, and the check fails. CI runs the core lane as a non-root user (ci.yml uses `sudo` for apt), so the folder mode applies there.
- Scenario 6, "ui-state is compact and later writes do not read the saved file" (finding 10): rewrite the test.
  - Write `{"version":19,"composerDraft":"zero"}` to a new path with plain `writeFile`.
  - Replace `readFile` to count calls whose path is the file or its `.bak`.
  - `writePersistedUiState` with drafts "first", then "second", then "third".
  - The first write reads at least once. The second and third writes read 0 times. The file parses to version 19 with draft "third", and is one line plus a newline.
  - Spike: this passes on `ebee2041` and fails on the reviewer's mutant (`Received: 2`).

### Scenario wording changed in review fix round 1

These changes are applied to `specs/ui-state-persistence/spec.md`. The test names and every "Verified by" command of the existing scenarios stay the same. Three scenarios are new: "A burst saves at least once per second and spaced requests save 250 ms after each" (R1.5), "Only the listed places save at once" and "A save waits for child writes still in flight" (R1.6). Scenario 3 gained two lines in R1.6. The changed parts:

- Requirement "Orchestration children are saved one file per child, and only when they change" now reads: "The app SHALL keep each orchestration child in `<userData>/orchestration-children/<encoded child id>.json` as compact JSON `{"version":1,"child":...}`. A save SHALL write and serialize only the children whose saved form changed since the last save or load. A file that cannot be parsed, or is missing while its `.bak` exists, SHALL be read from a valid `.bak`. A file that parses but is not a valid child, or has no usable backup, SHALL make loading fail with an error naming it and stay unchanged." It fits the 500-character limit of strict validation (R1.6 changed the last sentence from "stop startup" to the store-level rule that scenario 4 checks).
- Scenario 2, add to THEN: "**AND** after the quit and before the restart, the child's file in the child store holds the title "Renamed child"".
- Scenario 3, add to THEN after the third-save line: "**AND** the second save serializes no child and the third save serializes only the changed child". The line "a new store that loads the folder returns the 270 children as last saved" stays, and the test now checks it in full.
- Scenario 4:
  - WHEN becomes: "one store folder holds a child file with invalid JSON and a valid `.bak`, a second folder holds a child file with invalid JSON and no `.bak`, a third folder holds only a valid `.bak` of a child file, and a fourth folder holds a child file that is valid JSON but not a valid child, and a valid `.bak`".
  - Add to THEN: "**AND** loading the third folder returns the child from the `.bak`" and "**AND** loading the fourth folder fails with an error that names the file, and both of its files are unchanged".
- Scenario 5:
  - WHEN becomes: "the user data holds a pretty-printed version 19 `ui-state.json` with a draft and three orchestration children A, B and C, where A has the goal "Legacy goal", and the child store already holds A with the goal "Stored goal"; the app starts once while the child store folder is read-only; then the folder is made writable, and the app starts, quits and starts again".
  - Add first to THEN: "the read-only start shows a startup diagnostic that the legacy UI state could not be fully migrated, `ui-state.json` still equals the seeded bytes, and no `ui-state.pre-child-store.*.json` file exists". The existing THEN lines then apply to the writable starts ("after the first writable start ...", "after the restart ...").
- Scenario 6:
  - WHEN becomes: "`ui-state.json` already holds valid version 19 data, and `writePersistedUiState` writes a state with the draft "first", then "second", then "third" to it, while the test counts reads of the file and of its `.bak`".
  - THEN becomes: "the first write reads the saved file **AND** the second and third writes read neither the file nor its `.bak` **AND** the file parses to version 19 with the draft "third", and its text is one line followed by a newline".

### R1.5 The 1 s limit of the scheduler gets its own scenario (design check)

The independent design check found that no scenario proved the 1 s limit of D4. The typing scenario stays inside the renderer's 350 ms draft debounce, so a plain 250 ms trailing debounce passed every scenario. The limit stays: without it, a steady stream of requests (for example run events or a supervision tick during a long run) could delay every save until the stream stops, and a crash would lose all of it.

The scheduler moves out of `DesktopAppStore` into a small class that a unit test can drive with a test clock. Its logic does not change.

- New file `apps/desktop/electron/persistence/save-scheduler.ts`:

  ```ts
  export interface SchedulerClock {
    now(): number;
    setTimeout(callback: () => void, ms: number): unknown;
    clearTimeout(handle: unknown): void;
  }
  export class SaveScheduler {
    constructor(save: () => void, clock?: SchedulerClock);
    /** Saves 250 ms after the last request, and at most 1,000 ms after the first request of a burst. */
    request(): void;
    /** Drops a pending save and ends the burst. */
    cancel(): void;
  }
  ```

  The default clock uses `Date.now`, `setTimeout` and `clearTimeout`. `request()` and `cancel()` hold the code that is now inline in `schedulePersistUiState` and `clearPersistUiStateSchedule` (app-store.ts): fields `timer` and `burstStartedAt`, delay `max(0, min(250, burstStartedAt + 1000 - now))`. When the timer fires it calls `cancel()` and then `save()`.

- `DesktopAppStore` gets the field `uiStateSaveScheduler = new SaveScheduler(() => void this.persistUiState().catch(log))`, with the same error log as today. `schedulePersistUiState()` keeps its readiness check and then calls `request()`. `clearPersistUiStateSchedule()` calls `cancel()`. The fields `persistUiStateTimer` and `persistUiStateBurstStartedAt` are removed.
- New test `apps/desktop/tests/unit/save-scheduler.spec.ts`, "a burst saves at least once per second and spaced requests save 250 ms after each". It uses a fake clock written in the test: `now`, a map of timers, and `advanceTo(time)`, which runs due timers in time order (then in creation order) and sets `now` to each timer's time before it runs. The test calls `advanceTo(t)` and then `request()` for t = 0, 100, ..., 2,900, then `advanceTo(5000)`, and expects the saves at `[1000, 2000, 3000]`. Then it calls `advanceTo(t)` and `request()` for t = 10,000, 10,400 and 10,800, then `advanceTo(12000)`, and expects `[10250, 10650, 11050]`.
- Spike (`/tmp/spike-279s/`): the head's logic, moved unchanged into the class, passes the test. A plain 250 ms trailing debounce fails it (one save at 3,150 ms instead of three).

### R1.6 Every promise has a scenario (design check 2)

The independent design check found that no scenario proved that later writes of a child file do not read it. The designer then compared every promise in `proposal.md` and the spec with the scenarios, and closed these gaps:

| Promise                                                                                            | Gap                                                                                              | Fix                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Later writes of a child file do not read it                                                        | Only checked for `ui-state.json`                                                                 | Scenario 3: count `readFile` calls under the store folder during the second and third saves; require 0                                                                 |
| A save writes only children whose saved form changed                                               | Scenario 3 changes the input and the saved form together, so a store that compares inputs passes | Scenario 3: a fourth save adds an empty `command` to one evidence entry of another child; the saved form leaves it out, so the save returns no ids and changes no file |
| Only six places save at once; every other caller uses the scheduler                                | No check                                                                                         | New scenario "Only the listed places save at once": a source guard                                                                                                     |
| Quit writes every pending change, including a child write in flight                                | Only checked by regression tests that no scenario named                                          | New scenario "A save waits for child writes still in flight"                                                                                                           |
| A child file that parses but is not valid stops startup                                            | Scenario 4 checks the store's load, not startup                                                  | The requirement now states the store-level rule (loading fails, file unchanged); startup stopping on a failed load is the existing path (D3 step 1)                    |
| The proposal's "no child data is lost", "nothing is capped" and "an older build can still read it" | Not checkable as scenarios                                                                       | Removed from the proposal. D3 keeps the reasoning about older builds. Out of scope keeps "caps or pruning of evidence"                                                 |

Scenario 3 test additions, in `apps/desktop/tests/unit/orchestration-child-store.spec.ts`, "a save writes only the children that changed":

- Around the second and third saves, replace the default export's `readFile` of `node:fs/promises` with a counter for paths that start with the store folder, call `syncBuiltinESMExports()`, and restore both in `finally`. Require 0 calls.
- After the third save, record the inodes of all 270 files. Take `structuredClone` of the third save's array, and in a child other than the changed one, set `command: ""` on its first evidence entry. Save it. It returns `[]`, and every inode is unchanged.
- Spike (`/tmp/spike-279r/s3-*.spec.ts`): the planned store passes. The same store with `validateExistingOnce: false` fails the read count (`Received: 1`). The `ebee2041` store fails the fourth save (it returns 3 ids).

New scenario "A save waits for child writes still in flight". Test "a save waits for child writes still in flight" in `orchestration-child-store.spec.ts`. It has three parts, each with a fresh folder and the `holdFirstMkdir` helper of R1.4:

1. Order: as "child writes land in call order" in R1.4.
2. Join: as "a later save waits for a write in flight" in R1.4.
3. Failure: as "a failed write in flight fails the saves that joined it and is written again" in R1.4.

Spike: all three parts pass on the planned store and fail on `ebee2041` (`/tmp/spike-279r/order-fixed.spec.ts`, `store-fixed.spec.ts`, `store-current.spec.ts`).

New scenario "Only the listed places save at once". Test "only the listed places save ui state at once" in the new file `apps/desktop/tests/unit/ui-state-save-callers.spec.ts`:

- Parse every `.ts` file under `apps/desktop/electron/` (not `.d.ts`) with `ts.createSourceFile` from the `typescript` package.
- List each call expression whose callee is the identifier or property name `persistUiState`, `persistUiStateFile` or `writePersistedUiState`, or the property access `orchestrationChildStore.save`.
- For each call, name the nearest containing constructor (`constructor`), method, function declaration or class property declaration. Record `<path relative to apps/desktop/electron> <container> -> <callee>`.
- Sort the list and compare it with `toEqual` to exactly these 13 entries:

  ```text
  application/app-store.ts constructor -> persistUiState
  application/app-store.ts flushPersistence -> persistUiState
  application/app-store.ts initializeInternal -> orchestrationChildStore.save
  application/app-store.ts initializeInternal -> writePersistedUiState
  application/app-store.ts persistUiState -> orchestrationChildStore.save
  application/app-store.ts persistUiState -> writePersistedUiState
  application/app-store.ts persistUiStateFile -> writePersistedUiState
  application/app-store.ts saveTaskWorkbenchTemplate -> persistUiStateFile
  application/app-store.ts setBuiltinExtensionEnabled -> persistUiStateFile
  application/app-store.ts setBundledMcpServerEnabled -> persistUiStateFile
  application/app-store.ts uiStateSaveScheduler -> persistUiState
  orchestration/app-store-orchestration.ts sendChildNotice -> persistUiState
  orchestration/app-store-orchestration.ts sendMessageToThreadToolResult -> persistUiState
  ```

- This fixes two names the implementer must use. `uiStateSaveScheduler` (R1.5) is a class property with an initializer, not a field assigned in the constructor. `persistUiStateFile` (R1.3) is a method.
- Spike (`/tmp/spike-279r/guard-lib.ts`, `guard.spec.ts`): a copy of the sources changed to the planned shape passes. The same copy with one `await this.persistUiState()` put back in `setSidebarCollapsed` fails. On `ebee2041` the list differs only in the entries that R1.3 and R1.5 change.

## Review fix round 2

Review of PR #77 at `81142680`. The reviewer closed findings 1, 2, 3, 5, 6, 8, 9 and 10 of round 1 and withdrew finding 4. Three BLOCKING findings stay open: the quit check (old finding 7), the order part of "a save waits for child writes still in flight", and the call-site guard. The designer re-ran the reviewer's mutants in `/tmp/pr77-r1-review.XNpX4O/` and tried every fix below in `/tmp/spike-279q/` (outside the worktree). Each planned check failed on the reviewer's mutant in every run and passed on the planned code in every run.

| #   | Finding                                                                                                                                                    | Result                                                                                                  |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 1   | The quit scenario passes when `flushPersistence` does not save: the scheduled save writes the changes before the quit                                      | Accepted. The `no-quit` mutant passes because the 250 ms timer writes first.                            |
| 2   | The order part releases the held write right after it starts the newer save, so a newer save whose setup runs outside the write queue may still land first | Accepted. On the `old-order` mutant (`mkdir` before the queue again) the order part passed 4 of 5 runs. |
| 3   | The call-site guard misses `this["persistUiStateFile"]()` and other ways to reach a save method                                                            | Accepted. The `aliased-call` mutant passes the guard; `extra-call` fails it.                            |

### R2.1 The quit check holds the scheduled saves (finding 1)

No existing hook or variable can stop the scheduled save: the 250 ms and 1 s limits are constants in `save-scheduler.ts`, and patching `setTimeout` in main from the test cannot target only this timer. So the fix adds a test hook. This is new app code, test-only:

- It follows the existing hold hooks in the `__PI_APP_TEST_HOOKS` object of `apps/desktop/electron/main.ts` (`holdSessionEvents`, `holdHubRestarts`). That object exists only when `PI_APP_TEST_MODE` is set, so a normal app run cannot turn the hook on.
- Cost: one field, one method and one `if` in the scheduler callback of `DesktopAppStore`. The alternative, an environment variable read at start, needs the same code plus a parsed value. The hook is the smaller change and matches the existing pattern.

Changes:

- `apps/desktop/electron/application/app-store.ts`: add the field `private scheduledUiStateSavesHeld = false` and the method `holdScheduledUiStateSavesForTest(): void { this.scheduledUiStateSavesHeld = true; }`. In the `uiStateSaveScheduler` callback, return before `persistUiState()` when the field is true. A held scheduled save is dropped, not delayed. Every save writes the whole current state, so the quit flush writes everything. `flushPersistence` and the other immediate saves do not look at the field.
- `apps/desktop/electron/main.ts`: add `holdScheduledUiStateSaves: () => store.holdScheduledUiStateSavesForTest()` to `__PI_APP_TEST_HOOKS`.
- `apps/desktop/tests/core/ui-state-persistence.spec.ts`, test "drafts, settings and child changes survive a quit right after the change":
  - Right after `firstRun.firstWindow()`, call the hook through `firstRun.electronApp.evaluate`.
  - After the sidebar is collapsed, also poll until `getDesktopState(window).composerDraft` is "draft survives restart".
  - Then wait 1,500 ms, which is longer than the scheduler's 1 s limit, and check that the files do not hold the changes yet: `ui-state.json` has no `sidebarCollapsed`, its text does not contain "draft survives restart", and `child-0.json` still has the title "Child thread". This proves the hold works, so only the quit can write the changes. The wait is a negative check; on correct code its result does not depend on timing.
  - The rest of the test is unchanged.
- The guard of R2.3 is not affected: the hook does not call or name a save method.
- Spike: the built bundle of `/tmp/pr77-r1-review.XNpX4O/no-quit` was patched with the hook, once as the mutant and once with `await this.persistUiState()` put back in `flushPersistence`. `--repeat-each=5`: the mutant failed 5 of 5 (`Expected: "Renamed child"`, `Received: "Child thread"`), and the planned code passed 5 of 5.

### R2.2 The order part lets the newer save's setup finish first (finding 2)

In `apps/desktop/tests/unit/orchestration-child-store.spec.ts`, replace the order part's use of `holdFirstMkdir` with a new helper `gateMkdir(folder)`:

- While armed, it holds every `mkdir` whose path equals `folder`. Each call is recorded as `{ release(): void; done: Promise<unknown> }`, where `done` settles when the real `mkdir` has run after the release. The helper also returns `first` (resolves when the first call is recorded), `calls`, `disarm()` (later calls run at once) and `restore()`. It patches the default export of `node:fs/promises` and calls `syncBuiltinESMExports()`, as `holdFirstMkdir` does.
- Helper `flushCallbacks()`: `new Promise<void>((resolve) => setImmediate(resolve))`.

The order part becomes:

1. `older = store.save([{ ...base, title: "older" }])`, then `await gate.first`.
2. `newer = store.save([{ ...base, title: "newer" }])`, then `await flushCallbacks()`.
3. For each recorded call after the first, in order and while new ones appear: `release()`, `await done`, `await flushCallbacks()`. This lets any setup the newer save started outside the write queue finish before the older write may go on.
4. `gate.disarm()`, then release the first call.
5. `await Promise.all([older, newer])`. The child file's title is "newer".

On the planned store the newer save makes no `mkdir` call before the queue, so step 3 releases nothing. On the `old-order` mutant step 3 lets the newer write enter the queue first, so "older" lands last. Spike, `--repeat-each=10`: the mutant failed 10 of 10 (`Received: "older"`), and the store at `81142680` passed 10 of 10.

`holdFirstMkdir` stays for the join and failure parts.

### R2.3 The guard finds every reference, not only direct calls (finding 3)

In `apps/desktop/tests/unit/ui-state-save-callers.spec.ts`, replace `calleeName` with a walk that records every reference to a protected name:

- Protected method names: `persistUiState`, `persistUiStateFile`, `writePersistedUiState`. Protected store: `orchestrationChildStore`.
- Member name of a node: `a.b` gives `b`. `a["b"]` and ``a[`b`]`` give `b` when the key is a string literal or a template without substitutions.
- A member access whose member name is a protected method name is a reference to that name.
- An identifier with a protected method name is a reference, except when it is the member part of `a.b`, or the name of a method, method signature, function, property, property signature or property assignment declaration, or an import or export specifier. So a shorthand `{ persistUiState }` counts.
- A member access whose member name is `orchestrationChildStore`:
  - when its parent is a member access named `save`, that parent is a reference to `orchestrationChildStore.save`;
  - when its parent is a member access named `load`, or the left side of an `=` assignment, it is ignored;
  - in every other case it is a reference to `orchestrationChildStore`.
- A string literal or template without substitutions whose text is a protected name, and that is not the key of an element access, is recorded as `<path> <container> -> "<text>" (string)`.
- A reference that is the callee of a call expression is recorded as `<path> <container> -> <name>`. Any other reference is recorded as `<path> <container> -> <name> (reference)`.
- The expected list stays the same 13 entries. So an alias, a `bind`, a `call`, a computed key, a stored string name or a copy of the store fails the test.

Spike (`/tmp/spike-279q/unit/guard2-lib.ts`, five runs each): the sources at `81142680` pass. These fail every time: the reviewer's `aliased-call` and `extra-call`, and four more mutants in `setSidebarCollapsed`: `await this.persistUiStateFile.bind(this)()`, `const key = "persistUiState" as const; await this[key]()`, ``await this[`persistUiState`]()`` and `const children = this.orchestrationChildStore; await children.save([])`.

### Scenario wording changed in review fix round 2

These changes are applied to `specs/ui-state-persistence/spec.md`. Test names and every "Verified by" command stay the same. No requirement text changed.

- Scenario "Drafts, settings and child changes survive a quit right after the change" (R2.1):
  - WHEN becomes: "the user data holds a parent thread, a child thread and a child-store file that links the child to the parent, a test hook keeps every scheduled save from running, and the user renames the child thread from the sidebar, types "draft survives restart" into the parent's composer, collapses the sidebar, and the app quits"
  - New first THEN line: "more than 1 s after the last change and before the quit, neither `ui-state.json` nor the child's file holds the changes"
  - The existing THEN lines follow as AND lines.
- Scenario "Only the listed places save at once" (R2.3):
  - WHEN becomes: "the TypeScript files under `apps/desktop/electron/` are parsed, and every call of, and every other reference to, `persistUiState`, `persistUiStateFile`, `writePersistedUiState` and `orchestrationChildStore.save` is listed with the name of the method, function or class field that contains it. A reference written as `x["name"]`, an alias of the child store, and the name in a string count too"
  - The last THEN line becomes: "**AND** there is no other call of or reference to these four"
- Scenario "A save waits for child writes still in flight" (R2.2): no change. The scenario already says that a newer save started while the older write is held leaves the newer value. The test now covers the case where the newer save's own setup finishes first.

## Review fix round 3

Review of PR #77 at `a322a020`: two BLOCKING findings. The user decided how to solve both, by architecture rather than lists. Evidence of the reviewer: `/tmp/pr77-r2-review.jKcEnK/`. Spikes of the designer: `/tmp/spike-279h/` (finding 1) and `/tmp/spike-279e/` (finding 2), both outside the worktree.

| #   | Finding                                                                                                                           | Result                                                                                     |
| --- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 1   | The hold hook is installed when `PI_APP_TEST_MODE` has any value, also values the app treats as normal mode (for example `false`) | Accepted. Fixed by merging `origin/jk`, which has `a5deb994`.                              |
| 2   | The source guard misses a destructured alias of the child store and the qualified string `"orchestrationChildStore.save"`         | Accepted. Replaced by an owner that encapsulates the writers; the source guard is deleted. |

### R3.1 Merge origin/jk (finding 1)

- Merge `origin/jk` into the PR branch with `git merge origin/jk` (no rebase). `a5deb994` ("install test hooks only in a real test mode") changes `if (process.env.PI_APP_TEST_MODE)` to `if (appTestMode)` around the whole `__PI_APP_TEST_HOOKS` block in `main.ts`. `appTestMode` is `resolveAppTestMode(process.env.PI_APP_TEST_MODE)`, which is set only for `foreground` and `background`. `holdScheduledUiStateSaves` is inside that block, so it gets the same gate. No per-hook check.
- `git merge-tree --write-tree HEAD origin/jk` (at `c4470222`) reports no conflict. The merge adds no new save caller (no new `persistUiState`, `schedulePersistUiState` or child-store call in `app-store.ts`, `app-store-composer.ts` or `app-store-workspace.ts`).
- Spike: the reviewer's built bundle with only that one line changed, and the reviewer's probe `reviewer-hook-mode.spec.ts`, `--repeat-each=3`: with the variable unset and with `PI_APP_TEST_MODE=false`, the hook is absent and the sidebar change reaches disk, 6 of 6 passed. The same probe at `a322a020` failed for `false`.
- `a5deb994` comes with its own check in `apps/desktop/tests/core/app-lifecycle.spec.ts`. This change adds none.

### R3.2 One owner writes UI state (finding 2)

The user's decision: replace the source-text guard and its list of callers with encapsulation. One small owner holds the writers. They are not reachable from outside it, so the compiler and the existing import guard stop a bypass.

New file `apps/desktop/electron/persistence/ui-state-persistence.ts`:

```ts
export interface UiStateSnapshot {
  readonly uiState: PersistedUiState; // ui-state.json without children
  readonly children: readonly OrchestrationChildThread[]; // persisted form
}
export class UiStatePersistence {
  readonly #uiStateFilePath: string;
  readonly #children: OrchestrationChildStore;
  readonly #snapshot: () => UiStateSnapshot;
  readonly #scheduler: SaveScheduler;
  #readiness: "pending" | "ready" | "blocked" = "pending";
  #scheduledSavesHeld = false;
  constructor(userDataDir: string, snapshot: () => UiStateSnapshot);
  get ready(): boolean;
  load(): Promise<{
    persisted: LegacyPersistedUiState;
    storedChildren: OrchestrationChildThread[];
  }>;
  migrateLegacyChildren(): Promise<void>; // startup only; throws unless pending; children first, then ui-state.json
  markReady(): void;
  block(): void; // also cancels the scheduler
  requestSave(): void; // debounced; only when ready
  flushNow(options?: { readonly uiStateOnly?: boolean }): Promise<void>;
  holdScheduledSavesForTest(): void;
}
```

- Every internal field uses an ECMAScript `#private` name. TypeScript `private` is not enough: `owner["name"]` still reaches a TypeScript `private` member.
- The constructor builds the scheduler with a callback that returns when `#scheduledSavesHeld` is set, and otherwise calls `this.flushNow()` and logs a failure. It calls `tagOwnMethods(this, { flushNow: "ui-state.write" })`. So the lag probe tag `ui-state.write` now measures `flushNow`: every scheduled save and every immediate save, as `persistUiState` did. The `uiStateOnly` flushes are counted too; `persistUiStateFile` was not.
- `flushNow()` without options: cancels the scheduler, returns when not ready, takes one snapshot, starts the `ui-state.json` write and `#children.save(children)` before the first `await`, and awaits both with `settleAll`. This is the body of today's `persistUiState`. All CPU work stays before the first `await` (D7).
- `flushNow({ uiStateOnly: true })`: does not cancel the scheduler (a pending full save still has to write the children), returns when not ready, and returns the `ui-state.json` write only. This is today's `persistUiStateFile`, for the three settings that roll back on failure (round 1, R1.3).
- `migrateLegacyChildren()`: today's migration step from `initializeInternal`: `await #children.save(children)`, then `await` the `ui-state.json` write.

New file `apps/desktop/electron/persistence/ui-state-file.ts`: `writePersistedUiState` moves here unchanged from `app-store-persistence.ts`, with its `preserveExistingAs` copies. It stays exported, because `apps/desktop/tests/unit/persisted-data.spec.ts` and `workbench-persistence.spec.ts` call it about 20 times. Those two files change only their import path.

`apps/desktop/electron/application/app-store.ts`:

- Remove `uiStateFilePath`, `orchestrationChildStore`, `scheduledUiStateSavesHeld`, `uiStateSaveScheduler`, `persistenceReadiness`, `readUiState()`, `persistUiStateFile()`, `clearPersistUiStateSchedule()`, the `persistUiState: "ui-state.write"` tag entry, and the imports of `writePersistedUiState`, `readPersistedUiState`, `SaveScheduler`, `OrchestrationChildStore` and `settleAll`.
- Add `private readonly uiStatePersistence: UiStatePersistence`, built in the constructor with `() => ({ uiState: this.uiStatePayload(), children: orchestration.toPersistedOrchestrationChildren(this.state.orchestrationChildren) ?? [] })`.
- Keep `persistUiState()` and `schedulePersistUiState()` as one-line delegates to `flushNow()` and `requestSave()`. They are what the composer and orchestration hosts and about 35 call sites already use. `blockPersistence()` calls `block()`. `holdScheduledUiStateSavesForTest()` calls `holdScheduledSavesForTest()`. `main.ts` does not change.
- `initializeInternal`: `({ persisted, storedChildren } = await this.uiStatePersistence.load())`; the migration step becomes `await this.uiStatePersistence.migrateLegacyChildren()`; `this.persistenceReadiness = "ready"` becomes `markReady()`. `requireWorkbenchTask` checks `this.uiStatePersistence.ready`.
- The three settings saves (`saveTaskWorkbenchTemplate`, `setBuiltinExtensionEnabled`, `setBundledMcpServerEnabled`) call `this.uiStatePersistence.flushNow({ uiStateOnly: true })`.

How the 13 entries of the deleted guard map onto the owner:

| Old entry                                                                                                                    | Now                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `flushPersistence`, constructor (orchestration host), `sendChildNotice`, `sendMessageToThreadToolResult` -> `persistUiState` | Unchanged calls of `DesktopAppStore.persistUiState()`, which calls `flushNow()` |
| `uiStateSaveScheduler` -> `persistUiState`                                                                                   | The owner's `#scheduler` calls `flushNow()`                                     |
| `persistUiState` -> `writePersistedUiState` and `orchestrationChildStore.save`                                               | Inside `flushNow()`                                                             |
| `initializeInternal` -> `orchestrationChildStore.save` and `writePersistedUiState`                                           | Inside `migrateLegacyChildren()`                                                |
| `persistUiStateFile` -> `writePersistedUiState`; the three settings saves -> `persistUiStateFile`                            | `flushNow({ uiStateOnly: true })`                                               |

Repository guards:

- `scripts/check-host-boundary.mjs` (already run by `pnpm check:architecture`; it resolves value, type, dynamic and `require` imports): add the rule that only `apps/desktop/electron/persistence/ui-state-persistence.ts` may import `persistence/ui-state-file.ts` or `persistence/orchestration-child-store.ts`. Failure text: "Only the UI state owner (persistence/ui-state-persistence.ts) may import the raw ui-state and child-store writers." Tests are outside `electron/`, so the unit tests of the store and the writer still import them.
- `scripts/check-host-boundary.test.mjs`: add a fixture test per import form (value, `import type`, dynamic `import()`). It rejects the import in `electron/main.ts` and accepts it in `electron/persistence/ui-state-persistence.ts`.
- `scripts/state-owner-boundary.test.mjs`: in the `writeFileAtomicQueued` owners, replace `persistence/app-store-persistence.ts` with `persistence/ui-state-file.ts`. This keeps the rule that no other module calls the atomic writer.
- New unit test `apps/desktop/tests/unit/ui-state-owner.spec.ts`, "the ui state owner exposes no raw writer": build a TypeScript program for `ui-state-persistence.ts`; the module exports exactly `UiStatePersistence` and `UiStateSnapshot`; the instance members of `UiStatePersistence` whose names do not start with `#` or `__#` are exactly `block`, `flushNow`, `holdScheduledSavesForTest`, `load`, `markReady`, `migrateLegacyChildren`, `ready` and `requestSave`. TypeScript `private` members are counted on purpose, because `owner["name"]` reaches them.
- Delete `apps/desktop/tests/unit/ui-state-save-callers.spec.ts`.
- `docs/architecture.md` ("Persistent data"): the owner, its two save calls, the import rule, and that `ui-state.write` tags `flushNow`.

Size (spike on the merged tree, measured with `diff -ruN`): production code 6 files, 164 lines added and 101 removed: `app-store.ts` (about +10/-80), new `ui-state-persistence.ts` (99 lines), new `ui-state-file.ts` (32), `app-store-persistence.ts` (-33), `check-host-boundary.mjs` (+11), `state-owner-boundary.test.mjs` (1 line). Tests: delete `ui-state-save-callers.spec.ts` (about 130 lines), add `ui-state-owner.spec.ts` (about 45), add about 22 lines to `check-host-boundary.test.mjs`, change one import in each of two unit test files. The designer rates this moderate.

Spike results:

- `tsc -p tsconfig.electron.json --noEmit`, `eslint` on the changed files, `node scripts/check-host-boundary.mjs`, and `node --test scripts/check-host-boundary.test.mjs scripts/state-owner-boundary.test.mjs` pass. The unit specs `persisted-data`, `workbench-persistence`, `orchestration-child-store`, `save-scheduler` and `lag-probe` pass (63 tests).
- Mutants in `setSidebarCollapsed`, each checked 5 times with the type check plus both guards (all deterministic):

| Mutant                                                                                                        | Result                                                   |
| ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `await this.uiStatePersistence.#children.save([])`                                                            | fails 5 of 5 (TS18013, not accessible outside the class) |
| Reviewer's destructured alias: `const { orchestrationChildStore: children } = this; await children.save(...)` | fails 5 of 5 (TS2339, no such property)                  |
| Destructured writer: `const { writeUiStateFile } = this.uiStatePersistence`                                   | fails 5 of 5 (TS2339)                                    |
| Qualified string, adapted: `this["uiStatePersistence"]["#children"].save([])`                                 | fails 5 of 5 (TS7053)                                    |
| `import { OrchestrationChildStore } ...; new OrchestrationChildStore(dir).save([])`                           | fails 5 of 5 (import guard)                              |
| `import { writePersistedUiState } from "../persistence/ui-state-file"` and a call                             | fails 5 of 5 (import guard)                              |
| `import { writeFileAtomicQueued } ...` and a call with `ui-state.json`                                        | fails 5 of 5 (state-owner guard)                         |
| `#children` made a public field                                                                               | fails 5 of 5 (owner API test: extra member `children`)   |
| `#children` made a TypeScript `private` field                                                                 | fails 5 of 5 (owner API test)                            |
| A new public raw method `writeRawForTest()` on the owner                                                      | fails 5 of 5 (owner API test)                            |
| An extra `await this.uiStatePersistence.flushNow()` in `setSidebarCollapsed`                                  | passes 5 of 5                                            |

### What the owner does not prove

The owner proves that every write of `ui-state.json` and of child files goes through `requestSave()` or `flushNow()` (or the startup migration), and that no other module can write them. It does not prove which callers use `flushNow()`. An extra `flushNow()` from any method of `DesktopAppStore` passes every check, because `DesktopAppStore` holds the owner. Keeping a checked rule like "only these six places save at once" needs a list of call sites, which the user chose not to keep. So the six immediate callers become a documented rule in D4, not a requirement with a scenario. The requirement and the proposal must drop that promise, or the independent design check flags it.

### Scenario wording changed in review fix round 3

Applied to `specs/ui-state-persistence/spec.md` and `proposal.md`. The requirement also names the startup migration as the owner's third way to write, because `migrateLegacyChildren()` writes too.

- Requirement "Saves are coalesced and survive a restart" now reads: "One owner SHALL write UI state and orchestration children, only through `requestSave()`, which saves 250 ms after the last request and no later than 1,000 ms after the first request of a burst, through `flushNow()`, which saves at once, or in the startup migration. No other module SHALL be able to write `ui-state.json` or a child file. Quit SHALL write every pending change. Drafts, settings and children saved while the app runs SHALL be restored after a restart." The removed sentence is "Only quit, the three settings saves that roll back on failure, and the two child-notice saves SHALL save at once."
- Scenario "Only the listed places save at once" is replaced by a scenario with a new name, test and command:

  ```text
  #### Scenario: Only the UI state owner can write UI state

  - **WHEN** the desktop sources are type-checked, the host-boundary and state-owner guards run with their fixtures, and the exports and instance members of `persistence/ui-state-persistence.ts` are listed with the TypeScript checker
  - **THEN** the type check and both guards pass on the real sources
  - **AND** the owner module exports only `UiStatePersistence` and `UiStateSnapshot`, and the members of `UiStatePersistence` other than `#private` ones are exactly `ready`, `load`, `migrateLegacyChildren`, `markReady`, `block`, `requestSave`, `flushNow` and `holdScheduledSavesForTest`
  - **AND** the host-boundary guard rejects a fixture module other than `persistence/ui-state-persistence.ts` that imports `persistence/ui-state-file.ts` or `persistence/orchestration-child-store.ts` by value, by type or dynamically, and accepts the same import in the owner
  - **AND** the state-owner guard rejects `writeFileAtomicQueued` outside its owner modules
  - **Verified by:** `pnpm --filter @pi-gui/desktop run typecheck && node scripts/check-host-boundary.mjs && node --test scripts/check-host-boundary.test.mjs scripts/state-owner-boundary.test.mjs && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/ui-state-owner.spec.ts -g "the ui state owner exposes no raw writer"`
  ```

- `proposal.md`: the bullet "Only six places save at once ..." became "Every save goes through one owner, `UiStatePersistence`, with `requestSave()` and `flushNow()`. No other module can write `ui-state.json` or child files ("Only the UI state owner can write UI state"). The callers that must be durable at once use `flushNow()`; design D4 lists them and why." The hook bullet says the hook now calls the owner (`holdScheduledSavesForTest`, reached through the unchanged `holdScheduledUiStateSaves` hook).
- All other scenarios, test names and "Verified by" commands stay the same.
