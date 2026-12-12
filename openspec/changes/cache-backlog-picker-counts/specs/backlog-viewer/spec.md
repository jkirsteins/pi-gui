## ADDED Requirements

### Requirement: Picker counts are cached until backlog files change

Main SHALL keep each repository's picker counts and serve later picker opens from them without running the Backlog.md CLI. A change under that repository's `backlog/` or `.backlog/` folder SHALL drop only its counts and close its watcher. Failed reads and reads that overlap a change SHALL not be kept. A removed repository's cache watcher SHALL close at the next list call. A repository with a root `backlog.config.yml` SHALL not be cached.

#### Scenario: A second picker open runs no CLI

- **WHEN** a `BacklogOwner` with two repositories "alpha" and "beta", with real temp directories where alpha has a `backlog/` folder and beta has a `.backlog/` folder, and an injected `run` that counts its calls, gets `listRepositories({ counts: true })` twice with no file changes in between
- **THEN** both calls return the same task count and in-progress count for each repository, and `run` was called only during the first call (two calls per repository)
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a second picker open runs no backlog cli"`

#### Scenario: A backlog file change rereads only that repository

- **WHEN** the counts of "alpha" and "beta" are cached, the test writes a new file under beta's `.backlog/tasks/` folder and the injected `run` now reports one more task for beta, then `listRepositories({ counts: true })` runs; then the test does the same under alpha's `backlog/tasks/` folder
- **THEN** after beta's file change the number of open `FSEventWrap` handles in `process.getActiveResourcesInfo()` drops below its cached-state value, the next list call returns beta's new task count, runs `run` again for beta and not for alpha, and the handle count rises back to at least its cached-state value; alpha's change then reruns `run` for alpha only and returns alpha's new task count
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a backlog file change rereads only that repository"`

#### Scenario: A failed read is retried on the next open

- **WHEN** the injected `run` fails for "alpha" during the first `listRepositories({ counts: true })` call and succeeds afterwards
- **THEN** the first call returns alpha with `hasBacklog: true` and no counts, the number of open `FSEventWrap` handles returns to the value it had before the owner was created, and the second call runs the CLI for alpha again and returns its counts
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a failed count read is retried on the next open"`

#### Scenario: A removed repository's cache watcher closes

- **WHEN** the counts of "alpha" and "beta" are cached, then beta is removed from the repository list and `listRepositories({ counts: true })` runs, then alpha is removed too and `listRepositories({ counts: true })` runs again
- **THEN** after the first of these list calls the number of open `FSEventWrap` handles in `process.getActiveResourcesInfo()` drops below its cached-state value; a following list call runs no CLI for alpha; a file written under alpha's `backlog/tasks/` folder then makes the next list call run the CLI for alpha again; adding beta back makes the next list call run the CLI for beta again; and after alpha and beta are both removed and a list call runs, the handle count returns to the value it had before the owner was created
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a removed repository's cache watcher closes"`

#### Scenario: A change during a count read is not kept

- **WHEN** the injected `run` for "alpha" waits on a promise, the test writes a file under alpha's `backlog/` folder while the read waits, waits until the number of open `FSEventWrap` handles falls back to the value it had before the owner was created (the watcher saw the change and closed), then releases the read
- **THEN** that call returns alpha's counts, and the next `listRepositories({ counts: true })` runs the CLI for alpha again
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a change during a count read is not kept"`

#### Scenario: A repository with a root backlog config is not cached

- **WHEN** "alpha" has a root `backlog.config.yml` and also a `backlog/` folder with `backlog/tasks/`, and `listRepositories({ counts: true })` runs twice with no file changes in between
- **THEN** both calls return alpha's counts, the CLI runs for alpha during both calls, and the number of open `FSEventWrap` handles stays at the value it had before the owner was created
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a repository with a root backlog config is not cached"`
