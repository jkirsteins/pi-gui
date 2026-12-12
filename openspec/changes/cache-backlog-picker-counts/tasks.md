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
