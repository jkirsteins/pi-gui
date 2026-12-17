## Context

`createRuntimeViewHost` in `packages/pi-sdk-driver/src/process/runtime-view-host.ts` runs once per runtime process. One process serves several threads (targets). Each thread has a desktop extension bridge. On `session_start` the bridge makes a new random generation and publishes the full list of declarations for its target through `observer.onChanged`. Register and unregister events publish the full list again for the current target and generation. `session_shutdown` calls `observer.onInvalidated({ target, generation })`.

Today the host stores every declaration in `declarations: Map<string, DesktopViewDeclaration>` and never removes one. Backend hosts are keyed by `generation:id` and are disposed on invalidation, but the declarations stay.

Main (`extension-view-owner.ts`) only calls `views.dispose` for dropped views that have assets. So the runtime cannot rely on main to dispose a backend host whose declaration was dropped.

## Goals / Non-Goals

**Goals:**

- The runtime holds no reference to a declaration or its backend after unregister, reload or invalidation.
- A test proves the held declarations do not grow across reloads.

**Non-Goals:**

- Changes to main, the wire protocol, `desktop-extension-bridge.ts` or the renderer.
- Other memory work in the epic.

## Decisions

### Track declarations per generation

Replace the global `declarations` map with `generations: Map<string, { target: SessionRef; declarations: Map<string, DesktopViewDeclaration> }>`, keyed by generation. Keep the `ids` WeakMap so the same declaration object keeps the same id within its generation.

`onChanged(runtime)`:

1. For every other generation whose target has the same `workspaceId` and `sessionId` as `runtime.target`, release the whole generation. This is the reload case when no invalidation came first.
2. Build the new id -> declaration map for `runtime.generation` from `runtime.declarations`.
3. Release every id that was in the old map for this generation but is not in the new map. This is the unregister case.
4. Store the new map, then send `views.changed` as today.

`onInvalidated({ generation })`: release the whole generation, then send `views.invalidated` as today. Keep the existing order: start the cleanup without awaiting it, then notify main.

Releasing an id removes it from the generation's map and calls the existing `disposeHost(hostKeyOf(generation, id))` without awaiting it (errors ignored), so a stalled backend cannot hold back a publish. Releasing a whole generation also deletes the generation entry. `disposeHost` already does nothing for a missing key, so a later `views.dispose` from main stays harmless.

`views.activate([, generation, id])` looks up `generations.get(generation)?.declarations.get(id)`. A miss throws "Desktop view declaration is unknown", as today.

Alternative considered: keep the global map and delete entries on release. Rejected because finding the entries of a generation or target needs extra bookkeeping that the per-generation map gives for free.

### Prove release with WeakRef and forced garbage collection

The test holds each declaration only through a `WeakRef`, runs gc a few times with short waits, and checks `deref()`. The test file gets gc itself: `setFlagsFromString("--expose-gc")` from `node:v8`, then `const gc = runInNewContext("gc")` from `node:vm`. So it works under plain `node --test` and under the package `test` script, with no extra flag.

The declaration and its backend must be created inside a helper function, so no test variable keeps them alive.

### Anchor the release output ignore rule to apps/desktop

`.gitignore` line 9 is `release-*/` (commit 6a032aca, "Ignore generated release launch output"). It matches any folder named `release-*` anywhere, so it ignores `openspec/changes/release-runtime-view-declarations/`. We keep the change name and anchor the rule instead.

The output the rule is for is created under `apps/desktop/`:

- `apps/desktop/release-notification-onboarding` (`apps/desktop/package.json`, script `test:prod:notification-onboarding`, `-c.directories.output=release-notification-onboarding`).
- `apps/desktop/release-candidate` (`.github/workflows/ci.yml` and `release.yml`, `release-artifacts.mjs --output apps/desktop/release-candidate`).

So the rule becomes `/apps/desktop/release-*/`. A root anchor `/release-*/` would stop ignoring both folders. `git ls-files | grep -E '(^|/)release-[^/]*/'` is empty, so no tracked file changes state.

The release workflow also downloads artifacts into a root `release-candidate` folder. That happens only in CI and is never committed, so it needs no ignore rule. The `release/` rule on line 8 stays as it is.

## Spikes

All spikes ran in `/tmp/spike-242` against the built `dist` of the primary checkout (same source as this worktree), with Node v26.4.0.

1. **WeakRef plus `--expose-gc` detects the leak.** 20 reloads of one target, each with one declaration and an active backend. Current code: 20 of 20 declarations alive after gc, in 3 of 3 runs. A patched copy with the per-generation design above: 1 of 20 alive, in 3 of 3 runs, both with and without `onInvalidated` before each new generation. 19 backend hosts were disposed in each run.
2. **A test file can enable gc itself.** A `node:test` file that calls `setFlagsFromString("--expose-gc")` and `runInNewContext("gc")`, run with plain `node --test`, collected a dropped `WeakRef` target in 3 of 3 runs. `node --expose-gc --test` also works, but the package `test` script does not pass that flag, so the test enables gc itself.
3. **Unregister test fails before and passes after.** Publishing A and B, activating B, then publishing only A: the current code fails ("backend host disposed", 0 !== 1). The patched copy passes: B's host is disposed, B is collected, and activating B rejects with "Desktop view declaration is unknown".

4. **The ignore check tells the rules apart, also when the change folder is tracked.** The check uses `git check-ignore --no-index`. Without `--no-index`, git reports a tracked file as not ignored, whatever `.gitignore` says. The scratch repo had the change file committed, and only the rule line differed:
   - `release-*/`: exit 1. The old command without `--no-index` gave exit 0 here, so it proved nothing once the folder was tracked.
   - `/release-*/`: exit 1, because the desktop folders are no longer ignored.
   - `/apps/desktop/release-*/`: exit 0.
   - This worktree, with the fixed `.gitignore` and the folder tracked (commit c5f496cb): exit 0.
   - `git check-ignore` also works on paths that do not exist.

## Risks / Trade-offs

- [Garbage collection timing could make the test flaky] -> The spikes were stable in every run. The test runs gc five times with 10 ms waits after a 20 ms settle.
- [Main may activate a view of a generation the runtime already released] -> It gets the existing "unknown" error, which main already handles as an activation failure.

## Review fix round 1

The review of PR #108 at e4a62e62 raised three blocking findings. All three are accepted. The checkbox tasks are in `tasks.md`, section "Review fix round 1". No scenario text and no `Verified by` command changes. The two races break the existing rule "Releasing a declaration SHALL dispose the backend host built from it", so they get regression tests, not new scenarios.

### Finding 1: a connect that waits on a host can outlive its release (accepted)

`views.connect` awaits `hosts.get(key)`. While it waits, an unregister can call `disposeHost(key)`, which removes the host and sweeps connections. The connect then resumes and adds a connection to a disposed host.

Fix: keep the promise before the await, and after the await check that `hosts.get(key)` is still that same promise. If not, throw "Desktop view backend is unavailable". This also closes the same race on invalidation, which existed before this change.

### Finding 2: a re-registered declaration object keeps its wire ID (accepted)

The `ids` WeakMap gives one object the same wire ID forever. After unregister and re-register of the same object in one generation, main sees the same ID and reuses its pending activation (`extension-view-owner.ts`, `runtime.pending.get(id)`), but the runtime already disposed that host.

Fix in the runtime only: remove the `ids` WeakMap. An ID lives only in the generation's `declarations` map. In `onChanged`, a declaration reuses its ID only when the same object is in this generation's previous map. Otherwise it gets a new `randomUUID()`. So a re-registered object gets a new ID. Main then starts a new activation for the new ID. Main already drops the old activation, because the old ID is no longer in `runtime.desired` (checks at `extension-view-owner.ts` lines 420, 429 and 468). No main change is needed.

### Finding 3: the reload test counts disposals but not which ones (accepted)

`assert.equal(disposed.length, 19)` passes even if the latest backend is disposed and one older backend is not. Fix: compare the sorted list of disposed view ids with `view-0` to `view-18`.

### Spike results (round 1)

Run in `/tmp/spike-242-r1` against this worktree's built host, and against a copy patched as described above.

- Finding 1, current code: connect fulfilled, and `views.receive` found the orphan connection. Patched: connect rejected with "Desktop view backend is unavailable", and receive found no connection.
- Finding 2, current code: the republished ID was the same as the old one. Patched: the ID was new. Activating the new ID and connecting to it both succeeded, and the old backend was disposed once.
