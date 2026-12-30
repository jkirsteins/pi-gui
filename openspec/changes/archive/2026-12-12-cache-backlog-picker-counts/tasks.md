## 1. Tests first

- [x] 1.1 Create `apps/desktop/tests/unit/backlog-picker-cache.spec.ts` with the five tests named in the delta spec. Build repositories in `mkdtempSync(join(tmpdir(), ...))` folders. Alpha gets `backlog/config.yml` and `backlog/tasks/`. Beta gets `.backlog/config.yml` and `.backlog/tasks/`. Inject `run` that counts calls per `cwd` and returns task list JSON in the shape `parseTaskList` accepts (copy the shape from `apps/desktop/tests/fixtures/backlog-viewer/alpha/list.json`) plus a statuses string for `config get statuses`. Pass `onChanged: () => {}`. Wait for watcher effects with `expect.poll`. Count watchers with `process.getActiveResourcesInfo().filter((r) => r === "FSEventWrap").length` and compare to a baseline taken at the start of the test. In `afterEach`, set the repository list to empty, call `listRepositories({ counts: true })` once so the owner closes its cache watchers, then remove the temp folders.
- [x] 1.2 Run the file and confirm the new tests fail before the change.

## 2. Count cache in BacklogOwner

- [x] 2.1 In `apps/desktop/electron/platform/backlog/backlog-owner.ts`, add a private map `countCache: Map<string, CountEntry>` keyed by repository ID. `CountEntry` holds `close(): void` (closes its watch handles) and `counts: Promise<{ taskCount: number; inProgressCount: number } | null>`.
- [x] 2.2 Add a private method `readCounts(repository)`. If an entry exists, return its promise. Otherwise open a recursive `fs.watch` on each of `backlog/` and `.backlog/` under `repository.path` that exists (same `existsSync` filter as `watch`). Each handle's change callback and `error` event call `drop(repository.id, entry)`, which closes the entry's handles and deletes the entry only if the map still holds that same entry. If no handle opened (no folder exists, or every `fs.watch` call threw), read the counts but do not store an entry. Otherwise store the entry before calling `getTasks`. When `getTasks` returns `ok: false`, call `drop` and resolve `null`. Compute counts as today (`tasks.length`, and tasks whose lowercased status is `"in progress"`).
- [x] 2.3 In `listRepositories`, first close and delete every cache entry whose ID is not in `repositories()`. Then use `readCounts` instead of calling `getTasks` directly. A `null` result returns `{ ...base, hasBacklog: true }` as today.
- [x] 2.4 Do not add a `dispose()` and do not change `apps/desktop/electron/main.ts`. Do not change `getTasks`, `getTask`, `watch`, or `hasBacklogConfig`.

## 3. Verify

- [x] 3.1 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts apps/desktop/tests/unit/backlog-cli.spec.ts` and confirm all pass.
- [x] 3.2 Run `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer` and confirm the existing backlog-viewer scenarios still pass, including "repo picker lists repositories with and without a backlog".
- [x] 3.3 Run `pnpm --filter @pi-gui/desktop run typecheck` and confirm it passes.

## Review fix round 1

Findings from `.pi/task/review-log.md` on PR #109. All five are accepted. Scenarios 4 and 5 are reworded and scenario 6 is added in `specs/backlog-viewer/spec.md`; their names and `Verified by` commands for 4 and 5 stay the same.

All code changes are in `apps/desktop/electron/platform/backlog/backlog-owner.ts`, method `readCounts` and `BacklogOwnerOptions`. All test changes are in `apps/desktop/tests/unit/backlog-picker-cache.spec.ts`. Write each new or changed test first and confirm it fails before the code change.

- [x] R1.1 Finding 1 (no-watcher path throws `ReferenceError` on a failed read). Cause: `drop` reads `const entry`, but the `handles.length === 0` path returns `read()` before `entry` is declared, so a failed read hits the temporal dead zone. Fix: split the method. Add a private method `private async computeCounts(repository: BacklogRepositoryRef): Promise<RepositoryCounts | null>` that calls `getTasks` and returns `null` on `ok: false`, else the counts as today. It never touches the cache. In `readCounts`, every uncached path returns `this.computeCounts(repository)`. The cached path declares `let entry: CountEntry | undefined;` before `drop`, `drop` deletes only when `entry !== undefined && this.countCache.get(repository.id) === entry`, and the entry is built as `entry = { close, counts: this.computeCounts(repository).then((counts) => { if (counts === null) drop(); return counts; }) };`. Test: new test "a failed read without a cache entry returns the repository without counts". Setup: delete alpha's `backlog/` folder with `rmSync(..., { recursive: true, force: true })`, write `backlog.config.yml` at alpha's root, keep only alpha in `h.repositories`, set `h.failNext.alpha = true`. Assert `listRepositories({ counts: true })` resolves and alpha has `hasBacklog: true` and `taskCount` undefined. Before the fix the call rejects with `ReferenceError`.
- [x] R1.2 Finding 2 (root `backlog.config.yml` can point to another folder, so the watch misses changes). Checked with Backlog.md 1.57.4: `backlog init --config-location root` writes `backlog.config.yml` at the repository root with `backlog_directory: "backlog"`, and `--backlog-dir` also accepts a custom project-relative path that `BACKLOG_FOLDERS` does not list. Simplest fix: do not cache such a repository. At the start of the uncached branch in `readCounts`, add: `if (existsSync(join(repository.path, ROOT_CONFIG_FILE))) return this.computeCounts(repository);` with a new module constant `const ROOT_CONFIG_FILE = "backlog.config.yml";` Do not parse the config and do not watch the config file. Such repositories read the CLI on every open, as before this change. Test: new scenario test "a repository with a root backlog config is not cached" (spec scenario 6). Setup: write `backlog.config.yml` at alpha's root (keep alpha's `backlog/` folder), keep only alpha. Call `listRepositories({ counts: true })` twice. Assert both return `{ taskCount: 2, inProgressCount: 1 }`, `h.calls.alpha` is 4 (two CLI calls per list), and `watchHandles()` equals `h.baseline` after each call. Before the fix `h.calls.alpha` is 2.
- [x] R1.3 Finding 3 (one folder's watch fails, the other still makes the entry cacheable). Fix: cache only when every existing folder's watch opened. In the watch loop, when `watch` throws, close every handle opened so far and return `this.computeCounts(repository)`. To test this, add an option to `BacklogOwnerOptions`: `readonly watch?: typeof watch;` (the `watch` imported from `node:fs`). Store it in the constructor as `this.watchFolder = options.watch ?? watch;` in a new private readonly field `watchFolder: typeof watch`, and use `this.watchFolder` only in `readCounts`. Do not change the subscriber `watch()` method. Test: new test "a folder that cannot be watched turns off caching". Let `createHarness` take an optional `{ watch?: typeof watch }` and pass it to the owner. Setup: also create `.backlog/tasks/` under alpha, keep only alpha, and pass a `watch` that throws `Object.assign(new Error("ENOSPC"), { code: "ENOSPC" })` when the path ends with `.backlog` and otherwise calls the real `fs.watch` with the same arguments. Call `listRepositories({ counts: true })` twice. Assert `h.calls.alpha` is 4 and `watchHandles()` returns to `h.baseline` (poll). Before the fix `h.calls.alpha` is 2 and one handle stays open.
- [x] R1.4 Finding 4 (removed-repository test proves only a handle count). Rewrite test "a removed repository's cache watcher closes" to match the reworded scenario 4, in this order: cache alpha and beta, read `cached = watchHandles()`. Remove beta and list; poll `watchHandles()` below `cached`. Record `h.calls`, list again, assert `h.calls.alpha` is unchanged (alpha's entry is kept). Write `backlog/tasks/after-removal.md` under alpha, then poll: call `listRepositories({ counts: true })` until `h.calls.alpha` grows (alpha's watcher is still open). Add beta back to `h.repositories`, list, assert `h.calls.beta` grew by 2 (beta's entry was deleted). Then set `h.repositories = []`, list, poll `watchHandles()` to `h.baseline`. No owner code change.
- [x] R1.5 Finding 5 (in-flight test races a 100 ms timer). Rewrite test "a change during a count read is not kept" to match the reworded scenario 5: replace `await new Promise((resolve) => setTimeout(resolve, 100));` with `await expect.poll(watchHandles).toBe(h.baseline);`. The drop closes the entry's handles, so the count reaching the baseline proves the watcher handled the write while the read is still pending. Keep the rest. No owner code change.
- [x] R1.6 Commit the designer's edits to `openspec/changes/cache-backlog-picker-counts/` (spec and this section) together with the fixes, then run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts`, `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer`, and push.

## Review fix round 2

Findings from `.pi/task/review-log.md` at bd9e3539. All three are accepted. Scenarios 1 to 6 are reworded to use a fake watcher, and scenario 7 "A real file write under backlog reaches the cache" is added in `specs/backlog-viewer/spec.md`. Every existing scenario keeps its name and its `Verified by` command. design.md gains decision 7 and two spikes.

Spikes (recorded in design.md): in 38 of 40 runs, FSEvents delivered setup writes made before `fs.watch()` to the new watcher. A write right after `watch()` returned was missed in 0 of 40 runs. A nested write reports the file name `tasks/real.md` on macOS and on Linux. So real watchers get events the test did not cause, and there is no ready signal. The scenario tests therefore use a fake watcher.

- [x] R2.1 Finding 1 (a root config added after caching leaves the repository cached). Accepted: in `readCounts` in `apps/desktop/electron/platform/backlog/backlog-owner.ts`, the root config check at line 187 runs only after the cache lookup misses. Fix: make the root config check the first statement of `readCounts`:
  ```ts
  if (existsSync(join(repository.path, ROOT_CONFIG_FILE))) {
    this.countCache.get(repository.id)?.close();
    this.countCache.delete(repository.id);
    return this.computeCounts(repository);
  }
  const cached = this.countCache.get(repository.id);
  if (cached) return cached.counts;
  ```
  Change no other owner code. Regression test in `apps/desktop/tests/unit/backlog-picker-cache.spec.ts`: "adding a root config to a cached repository stops caching". Use the fake harness from R2.2 with only alpha. List once and assert alpha has one open fake watcher. Write `backlog.config.yml` at alpha's root. List again and assert `h.calls.alpha` grew by 2 and alpha's fake watcher is closed. List a third time and assert `h.calls.alpha` grew by 2 again. Before the fix, the second list call runs no CLI.
- [x] R2.2 Finding 2 (`settle()` timers and rewriting files on each poll). Accepted: `settle()` at line 16 waits 300 ms for FSEvents, and lines 134 and 246 write a new file on every poll attempt. Both break the rule in `apps/desktop/tests/AGENTS.md`. Fix the tests only. In `apps/desktop/tests/unit/backlog-picker-cache.spec.ts`:
  - Delete `settle`, every call to it, `watchHandles`, and the `baseline` field of `Harness`.
  - Add a fake watcher class at the top of the file:
    ```ts
    class FakeWatcher extends EventEmitter {
      closed = false;
      constructor(
        readonly dir: string,
        private readonly listener: (event: string, filename: string) => void,
      ) {
        super();
      }
      close(): void {
        this.closed = true;
      }
      ref(): this {
        return this;
      }
      unref(): this {
        return this;
      }
      emitChange(): void {
        if (this.closed) throw new Error("watcher is closed");
        this.listener("change", "tasks/change.md");
      }
    }
    ```
    Import `EventEmitter` from `node:events` and `dirname` from `node:path`.
  - Change `createHarness` to a plain function (not async) with the signature `createHarness(options: { watch?: (fake: typeof watch) => typeof watch; countFromFiles?: boolean } = {}): Harness`. Inside it, build `fakeWatch` as `((dir: string, _options: unknown, listener: (event: string, filename: string) => void) => { const watcher = new FakeWatcher(String(dir), listener); h.watchers.push(watcher); return watcher as unknown as FSWatcher; }) as unknown as typeof watch`. Pass `watch: options.watch ? options.watch(fakeWatch) : fakeWatch` to the owner.
  - Add to `Harness`: `readonly watchers: FakeWatcher[]` (starts empty); `open(key: "alpha" | "beta"): FakeWatcher[]`, which returns the watchers with `!closed` and `dirname(watcher.dir) === h.dirs[key]`; and `fire(key)`, which runs `const open = h.open(key); expect(open).toHaveLength(1); open[0]!.emitChange();`.
  - When `countFromFiles` is true, `run` returns for alpha as many tasks as `readdirSync(join(alpha, "backlog", "tasks")).filter((name) => name.endsWith(".md")).length`, all "To Do", instead of `h.counts.alpha`.
  - Change every `await createHarness(...)` to `createHarness(...)`.
  - Rewrite the scenario tests to match scenarios 1 to 6 in the spec. Replace each file write that stands for a change with `h.fire(key)`. Replace each `FSEventWrap` count with checks on `h.open(key)` or on a specific watcher's `closed`. Use no `expect.poll` in these tests: the fake runs its listener synchronously.
    - "a backlog file change rereads only that repository": after caching, keep `const alphaWatcher = h.open("alpha")[0]`. Set beta's new count and call `h.fire("beta")`. Assert `h.open("beta")` is empty and `alphaWatcher.closed` is false. List, then assert beta's count is new, `h.calls.beta` grew by 2, `h.calls.alpha` is unchanged, and `h.open("beta")` has length 1. Do the same for alpha, firing it once.
    - "a failed count read is retried on the next open": after the failed first call, assert `h.open("alpha")` is empty and `h.watchers.length` is 1.
    - "a removed repository's cache watcher closes": follow scenario 4 step by step, using `h.fire("alpha")` for the change event. At the end, assert `h.watchers.every((watcher) => watcher.closed)`.
    - "a repository with a root backlog config is not cached": assert `h.watchers.length` is 0.
    - "a folder that cannot be watched turns off caching" (round 1 regression): pass `watch: (fake) => ((dir: string, ...rest: unknown[]) => { if (String(dir).endsWith(".backlog")) throw Object.assign(new Error("ENOSPC"), { code: "ENOSPC" }); return (fake as (...args: unknown[]) => FSWatcher)(dir, ...rest); }) as unknown as typeof watch`. After the first list, assert `h.open("alpha")` is empty. After the second, assert `h.calls.alpha` is 4.
    - "a failed read without a cache entry returns the repository without counts" (round 1 regression): keep it, minus `await` on `createHarness`.
  - Add the scenario 7 test "a real file write under backlog reaches the cache". Use `createHarness({ countFromFiles: true, watch: () => recordingWatch })` with only alpha. `recordingWatch` is `((dir: string, opts: unknown, listener: (event: string, filename: string | null) => void) => watch(dir, opts as { recursive: boolean }, (event, filename) => { names.push(String(filename)); listener(event, filename as string); })) as unknown as typeof watch`, where `const names: string[] = []`. Steps: list once and assert alpha's task count is 0. Then `writeFileSync(join(h.dirs.alpha, "backlog", "tasks", "real.md"), "x\n")`, exactly once. Then `await expect.poll(async () => { await h.owner.listRepositories({ counts: true }); return names.some((name) => name.endsWith("real.md")); }).toBe(true);`. Then list once more and assert alpha's task count is 1. Write no file inside the poll and use no timer.
  - `afterEach` stays: empty the repository list, list once, then remove the temp folders.
- [x] R2.3 Finding 3 (the in-flight check passes with no watcher at all). Accepted: the reviewer's `ENOSPC` probe shows the old assertions pass with zero watchers. Fix the test only. Rewrite "a change during a count read is not kept" to match scenario 5. Start the gated list call, then `await expect.poll(() => h.calls.alpha).toBeGreaterThan(0)` (this waits for the read to start; it does not race a deadline). Then assert `h.open("alpha")` has length 1, keep it as `const watcher = h.open("alpha")[0]!`, call `watcher.emitChange()`, and assert `watcher.closed` is true. Then release the gate, await the call, and assert its counts. Assert the next list grows `h.calls.alpha` by 2. With the `ENOSPC` injection, the length-1 assertion fails, which is the reviewer's case.
- [x] R2.4 Commit the designer's edits in `openspec/changes/cache-backlog-picker-counts/` (spec.md, design.md, this section) together with the fixes. Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts` three times in a row, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-cli.spec.ts`, `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer`. Then push.
- [x] R2.5 Amendment fix, revised after the flaky first attempt: scenario 7 covers both folder names and is deterministic. Test changes only, in `apps/desktop/tests/unit/backlog-picker-cache.spec.ts`. Owner code does not change. Cause of the flakiness (see the design.md spike "Real writes in two folders"): FSEvents replays stale setup events, which closed beta's watcher before the real write. It also misses writes in the first moments after `fs.watch()` returns (3 of 100 runs).
  - In `createHarness`, extend `countFromFiles` to beta. When `options.countFromFiles` is true, `run` returns for each repository as many tasks as there are `.md` files in its tasks folder, all "To Do". The folder is `join(alpha, "backlog", "tasks")` for alpha and `join(beta, ".backlog", "tasks")` for beta. Remove the `key === "alpha"` condition.
  - Rewrite "a real file write under backlog reaches the cache" as follows. Do not call `onlyAlpha(h)`.
    1. `const seen: Array<{ dir: string; name: string }> = []` and `const passed: Array<{ dir: string; name: string }> = []`. The wrapper:
       ```ts
       const recordingWatch = ((
         dir: string,
         opts: unknown,
         listener: (event: string, filename: string | null) => void,
       ) =>
         watch(dir, opts as { recursive: boolean }, (event, filename) => {
           const name = String(filename);
           seen.push({ dir, name });
           if (/real-(alpha|beta)\.md$/.test(name)) {
             passed.push({ dir, name });
             listener(event, filename);
           }
         })) as unknown as typeof watch;
       ```
       Create the harness with `createHarness({ countFromFiles: true, watch: () => recordingWatch })`.
    2. List once. Assert task count 0 for alpha and for beta.
    3. Readiness, for each `[key, folder]` of `[["alpha", "backlog"], ["beta", ".backlog"]]`: `const watched = join(h.dirs[key], folder); let probe = 0; await expect.poll(() => { writeFileSync(join(watched, `probe-${key}-${probe++}.md`), "p\n"); return seen.some((event) => event.dir === watched && /probe-/.test(event.name)); }).toBe(true);`. Probes go in the watched folder itself, not in `tasks/`, so they do not change the counts. The wrapper does not pass them to the owner. This loop only waits for the stream to go live. It is not the asserted write.
    4. Write `join(h.dirs.alpha, "backlog", "tasks", "real-alpha.md")` once and `join(h.dirs.beta, ".backlog", "tasks", "real-beta.md")` once.
    5. `await expect.poll(() => passed.some((event) => event.dir === join(h.dirs.alpha, "backlog") && event.name.endsWith("real-alpha.md")) && passed.some((event) => event.dir === join(h.dirs.beta, ".backlog") && event.name.endsWith("real-beta.md"))).toBe(true);`. Write nothing inside this poll, and do not call `listRepositories` in it.
    6. List once. Assert task count 1 for alpha and task count 1 for beta.
  - The test uses no `setTimeout` or other timer of its own. The only polls are step 3 (readiness, with a new probe file each try) and step 5 (the outcome of the single real writes).
  - Commit the designer's spec.md, design.md and tasks.md edits with this change. Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a real file write under backlog reaches the cache" --repeat-each 30`, then the whole cache spec once and `pnpm --filter @pi-gui/desktop run typecheck`. Then push.

## Review fix round 3

Two test-proof findings from `.pi/task/review-log.md` at 4452862c, both accepted. Scope set by the user: test assertions and the matching scenario wording only, no app code. Only scenarios 4 and 7 are reworded in `specs/backlog-viewer/spec.md`. Their names and `Verified by` commands are unchanged. Do not change `apps/desktop/electron/` or any other test.

- [x] R3.1 Finding 1 (scenario 4 never shows beta had a watcher). In `apps/desktop/tests/unit/backlog-picker-cache.spec.ts`, test "a removed repository's cache watcher closes": right after the first `await h.owner.listRepositories({ counts: true })` and before `onlyAlpha(h)`, add `const betaOpen = h.open("beta"); expect(betaOpen).toHaveLength(1); const betaWatcher = betaOpen[0]!;`. After the second list call, replace `expect(h.open("beta")).toHaveLength(0);` with `expect(betaWatcher.closed).toBe(true);`. Keep every other line.
- [x] R3.2 Finding 2 (scenario 7 never shows the counts are served from the cache). Same file, test "a real file write under backlog reaches the cache": after the readiness `for` loop ends and before the two `real-*.md` writes, add:
  ```ts
  const callsBeforeWrites = { ...h.calls };
  await h.owner.listRepositories({ counts: true });
  expect(h.calls).toEqual(callsBeforeWrites);
  ```
  The wrapper passes neither probe events nor stale setup events to the owner, so the cache is still filled at this point. Keep every other line.
- [x] R3.3 Prove each strengthened test against the reviewer's mutations in a scratch copy outside the worktree. The designer checked that this setup runs the tests. From the worktree root:
  ```sh
  W="$PWD"; M=/tmp/t230-mutant
  rm -rf "$M" && mkdir "$M"
  git ls-files -z | tar --null -T - -cf - | tar -x -C "$M"
  ln -s "$W/node_modules" "$M/node_modules"
  ln -s "$W/apps/desktop/node_modules" "$M/apps/desktop/node_modules"
  for d in packages/* plugins/*; do [ -d "$W/$d/node_modules" ] && ln -s "$W/$d/node_modules" "$M/$d/node_modules"; done
  ```
  (`git ls-files` plus `tar` copies the working-tree versions, so the R3.1 and R3.2 test edits are included before they are committed.) Then, in `$M/apps/desktop/electron/platform/backlog/backlog-owner.ts`:
  - Mutation A (beta bypasses cache and watch): add `if (repository.id === "beta") return this.computeCounts(repository);` as the first line of `readCounts`. From `$M`, run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a removed repository's cache watcher closes"`. It must FAIL at `expect(betaOpen).toHaveLength(1)`. Then undo mutation A.
  - Mutation B (change callbacks do nothing, every request rereads): change `if (cached) return cached.counts;` to `if (cached && false) return cached.counts;`, and change `this.watchFolder(dir, { recursive: true }, drop)` to `this.watchFolder(dir, { recursive: true }, () => {})`. Run the same command with `--grep "a real file write under backlog reaches the cache"`. It must FAIL at `expect(h.calls).toEqual(callsBeforeWrites)`. Then undo mutation B.
  - With no mutation in `$M`, run both greps there and confirm both pass. Then run both greps in the worktree and confirm both pass. Then `rm -rf /tmp/t230-mutant`.
  - Report each of the four results (A fails, B fails, both pass in `$M`, both pass in the worktree) with the failing assertion's line.
- [x] R3.4 Commit the designer's spec.md and tasks.md edits with the R3.1 and R3.2 test changes. Run the whole cache spec once, plus `pnpm --filter @pi-gui/desktop run typecheck`. Push.
