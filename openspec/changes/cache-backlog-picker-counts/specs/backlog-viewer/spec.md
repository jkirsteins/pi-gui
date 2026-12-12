## ADDED Requirements

### Requirement: Picker counts are cached until backlog files change

Main SHALL serve repeat picker opens from cached counts without the Backlog.md CLI. A change under a repository's `backlog/` or `.backlog/` folder SHALL drop only its counts and close its watcher. Failed reads and reads that overlap a change SHALL not be kept. A removed repository's watcher SHALL close at the next list call. Repositories with a root `backlog.config.yml` SHALL not be cached. A "fake watch" is a test `watch` option that records watchers and sends change events.

#### Scenario: A second picker open runs no CLI

- **WHEN** a `BacklogOwner` with two repositories "alpha" and "beta", with real temp directories where alpha has a `backlog/` folder and beta has a `.backlog/` folder, a fake watch, and an injected `run` that counts its calls, gets `listRepositories({ counts: true })` twice with no change events in between
- **THEN** both calls return the same task count and in-progress count for each repository, and `run` was called only during the first call (two calls per repository)
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a second picker open runs no backlog cli"`

#### Scenario: A backlog file change rereads only that repository

- **WHEN** the counts of "alpha" and "beta" are cached with a fake watch, the injected `run` now reports one more task for beta, the test sends one change event to beta's open watcher, and `listRepositories({ counts: true })` runs; then the test does the same for alpha
- **THEN** beta's watcher is closed right after its event while alpha's stays open; the next list call returns beta's new task count, runs `run` again for beta and not for alpha, and opens one new watcher for beta; alpha's event then reruns `run` for alpha only and returns alpha's new task count
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a backlog file change rereads only that repository"`

#### Scenario: A failed read is retried on the next open

- **WHEN** with a fake watch, the injected `run` fails for "alpha" during the first `listRepositories({ counts: true })` call and succeeds afterwards
- **THEN** the first call returns alpha with `hasBacklog: true` and no counts, the watcher it opened for alpha is closed, and the second call runs the CLI for alpha again and returns its counts
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a failed count read is retried on the next open"`

#### Scenario: A removed repository's cache watcher closes

- **WHEN** the counts of "alpha" and "beta" are cached with a fake watch, then beta is removed from the repository list and `listRepositories({ counts: true })` runs, then alpha is removed too and `listRepositories({ counts: true })` runs again
- **THEN** before beta is removed, beta has exactly one open watcher, which the test records; after the first of these list calls that same recorded watcher is closed and alpha's is open; a following list call runs no CLI for alpha; a change event to alpha's watcher then makes the next list call run the CLI for alpha again; adding beta back makes the next list call run the CLI for beta again; and after both are removed and a list call runs, no fake watcher is open
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a removed repository's cache watcher closes"`

#### Scenario: A change during a count read is not kept

- **WHEN** with a fake watch, the injected `run` for "alpha" waits on a promise; while it waits, the test checks that alpha has exactly one open watcher, sends it one change event, checks that the watcher is now closed, then releases the read
- **THEN** that call returns alpha's counts, and the next `listRepositories({ counts: true })` runs the CLI for alpha again
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a change during a count read is not kept"`

#### Scenario: A repository with a root backlog config is not cached

- **WHEN** with a fake watch, "alpha" has a root `backlog.config.yml` and also a `backlog/` folder with `backlog/tasks/`, and `listRepositories({ counts: true })` runs twice with no change events in between
- **THEN** both calls return alpha's counts, the CLI runs for alpha during both calls, and the fake watch never opened a watcher
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a repository with a root backlog config is not cached"`

#### Scenario: A real file write under backlog reaches the cache

- **WHEN** "alpha" has an empty `backlog/tasks/` folder and "beta" has an empty `.backlog/tasks/` folder; the `watch` option wraps the real `fs.watch`, records every event per watched folder, and passes to the owner's listener only events whose file name ends with `real-alpha.md` or `real-beta.md`; the injected `run` reports as many tasks as there are `.md` files in that repository's tasks folder; both repositories' counts are cached with task count 0; the test writes readiness probe files directly in each watched folder (not in `tasks/`) until that folder's wrapper has recorded a probe event; then `listRepositories({ counts: true })` runs once more and runs the CLI for neither repository; and then the test writes `backlog/tasks/real-alpha.md` under alpha once and `.backlog/tasks/real-beta.md` under beta once
- **THEN** the wrapper passes an event ending in `real-alpha.md` from alpha's `backlog/` watcher and one ending in `real-beta.md` from beta's `.backlog/` watcher to the owner, and the next `listRepositories({ counts: true })` returns task count 1 for alpha and task count 1 for beta
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a real file write under backlog reaches the cache"`
