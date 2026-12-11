# base-branch-sync Specification

## Purpose

TBD - created by archiving change base-branch-sync-chip. Update Purpose after archive.

## Requirements

### Requirement: The main process reads the base branch's ahead and behind counts

The app SHALL compare the project's base branch with that branch's own upstream, also when the base is not the checked-out branch. The base branch SHALL be `base` from `openspec/lifecycle.json`, or else the branch checked out in the project's primary checkout. The read SHALL count the local branch `refs/heads/<base>` against its upstream ref, so a tag with the same name changes nothing. The read without a fetch SHALL run only local git commands.

#### Scenario: Counts for a pinned base that is not checked out

- **WHEN** a project is checked out on `main`, `openspec/lifecycle.json` pins the base to `jk`, and local `jk` tracks `origin/jk`; the read without a fetch runs four times: with `jk` equal to `origin/jk`; after another clone pushes a commit to origin's `jk` and the project fetches it; after the project moves `jk` to `origin/jk` and adds two commits on top; and after another clone pushes one more commit to origin's `jk` and the project fetches it
- **THEN** every result has `base` "jk" and `upstream` "origin/jk", and ahead/behind are 0/0 (in sync), then 0/1 (behind), then 2/0 (ahead), then 2/1 (diverged); after every read the project is still on `main`
- **AND WHEN** another clone pushes one more commit to origin's `jk` and the read without a fetch runs again
- **THEN** the result is still 2/1 and the project's `refs/remotes/origin/jk` is unchanged
- **AND WHEN** the read without a fetch runs on a second project that has no `openspec/lifecycle.json`, is checked out on `jk` tracking `origin/jk`, has one local commit on `jk`, and has a tag named `jk` on `origin/jk`
- **THEN** the result has `base` "jk", `upstream` "origin/jk" and ahead/behind 1/0
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/base-branch-sync.spec.ts -g "counts for a pinned base that is not checked out"`

#### Scenario: No status where there is nothing to compare

- **WHEN** the read runs on a folder that is not a git repository; on a repository whose base branch `jk` has no upstream; and on a repository whose primary checkout is a detached HEAD and has no `openspec/lifecycle.json`
- **THEN** each read returns `null`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/base-branch-sync.spec.ts -g "no status where there is nothing to compare"`

### Requirement: The fetch is bounded and never prompts

A read with a fetch SHALL first fetch `+refs/heads/<base>:refs/remotes/origin/<base>` from origin with no tags, no configured refmap, no submodule fetch, no prompt or askpass program, and a timeout (30 s by default). A fetch for a project that already has one running SHALL join it, not start a second. The status SHALL carry the time of the last successful fetch. A failed fetch SHALL return git's message, or "git fetch timed out after <N> s", in `fetchError`, with the local counts.

#### Scenario: A fetch updates the counts and the fetch time

- **WHEN** a pinned-base project is equal to `origin/jk`, has a branch `fixture-backup` at `origin/jk`, and has a second fetch refspec `+refs/heads/jk:refs/heads/fixture-backup` for origin; another clone pushes a commit and a tag `test-release` on it to origin; and the read runs with a fetch
- **THEN** the result has ahead 0, behind 1, no `fetchError`, and a `fetchedAt` between the times taken just before and just after the call; `refs/remotes/origin/jk` equals origin's `jk`; `fixture-backup` has not moved; and the project has no tag `test-release`
- **AND WHEN** a second project is a recursive clone of a superproject whose `jk` has an initialized submodule `child`, another clone pushes a new submodule commit and a superproject commit on `jk` that moves `child` to it, and the read runs with a fetch on the second project
- **THEN** the result has ahead 0 and behind 1, and `refs/remotes/origin/jk` inside `child` has not moved
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/base-branch-sync.spec.ts -g "a fetch updates the counts and the fetch time"`

#### Scenario: A hung or unauthorised fetch fails with a message and never prompts

- **WHEN** after one successful fetch, the project's origin URL is changed to an ssh remote whose `core.sshCommand` never ends, and the read runs with a fetch and a 1000 ms timeout; then the origin URL is changed to a local HTTP server that answers 401 with a Basic challenge, `credential.helper` is set to empty, `core.askPass` is set to a script that records each run, and the read runs with a fetch and the default timeout
- **THEN** the first read returns with `fetchError` "git fetch timed out after 1 s"; the second read returns with a `fetchError` that contains "terminal prompts disabled", and the askpass script never ran; both results keep the local counts and the `fetchedAt` of the first successful fetch
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/base-branch-sync.spec.ts -g "a hung or unauthorised fetch fails with a message and never prompts"`

### Requirement: The epic-workflow base fetch is bounded

Before it starts a subtask lead, the epic workflow SHALL fetch the base branch with the shared bounded fetch that the chip uses. A fetch that does not finish within the timeout SHALL fail the subtask with "git fetch timed out after <N> s" and SHALL NOT start a lead.

#### Scenario: A hung remote fails the subtask instead of hanging

- **WHEN** a project pins the base to `jk`, its origin URL is an ssh remote whose `core.sshCommand` never ends, and a workflow owner created with a fetch timeout of 1000 ms runs one tick for a workflow with one waiting subtask
- **THEN** the tick ends, the subtask's status is "failed" with the error "git fetch timed out after 1 s", and `startLead` was not called
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a hung remote fails the subtask instead of hanging"`

### Requirement: Each state has one plain sentence

The app SHALL describe each state in one sentence. The same sentence SHALL be the chip's accessible label and the popover's main text, so no state is shown by colour or icon alone. A count of 1 SHALL read "1 commit", any other count "<N> commits".

#### Scenario: The sentence for each state

- **WHEN** the sentence is built for base "jk" and upstream "origin/jk" with ahead/behind 0/0, 1/0, 0/3 and 2/1
- **THEN** the sentences are, in order: "Up to date with origin/jk."; "jk has 1 commit not pushed to origin/jk."; "origin/jk has 3 commits not in your local jk."; "jk and origin/jk have diverged. jk has 2 commits not pushed, and origin/jk has 1 commit not in your local jk."
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/base-sync-text.spec.ts -g "the sentence for each state"`

### Requirement: An experimental switch shows the topbar chip

Settings > Experimental features SHALL show a switch "Show base branch sync status", off by default. While it is off, there SHALL be no sync chip and no `git rev-list --left-right` or `git fetch` for it. While it is on and the selected project has a status, the topbar SHALL show the chip next to `project / branch`, with a check mark when in sync. Searching Settings for "sync" SHALL find the Experimental features page.

#### Scenario: With the switch off there is no chip and no sync git command

- **WHEN** on a fresh profile, with a logging `git` shim first on `PATH`, a pinned-base project equal to `origin/jk` is added and selected, the New thread screen shows it, and the user then opens Settings, types "sync" into "Search settings", opens Experimental features, turns on "Show base branch sync status" and closes Settings
- **THEN** before Settings opens, the topbar has no element with test id `base-sync-chip` and the git log has no line that contains `--left-right` and no line that starts with `fetch`; the search lists the "Experimental features" button; the switch is unchecked before the click and checked after it; after Settings closes, the chip is visible with the accessible name "Up to date with origin/jk.", the chip contains the element `base-sync-check` and no element `base-sync-ahead` or `base-sync-behind`, and the git log has a line that contains `--left-right`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/base-sync-chip.spec.ts -g "with the switch off there is no chip and no sync git command"`

### Requirement: The popover fetches and explains the state

When not in sync, the chip SHALL show an up arrow with the ahead count and a down arrow with the behind count, each only when above 0. Clicking the chip SHALL open a popover named "Base branch sync". Only opening it and its Refresh button SHALL fetch, and never while a fetch runs. The popover SHALL fit in the window. The popover SHALL show the state sentence and the last fetch time. A failed fetch SHALL show "Fetch failed: <git's message>" in the popover, and the chip SHALL keep the last counts.

#### Scenario: Opening the popover fetches and shows the diverged state

- **WHEN** the switch is on; a pinned-base project has two local commits on `jk`; another clone has pushed one commit to origin's `jk` that the project has not fetched; the project is selected; and the user clicks the chip
- **THEN** before the click the chip's accessible name is "jk has 2 commits not pushed to origin/jk.", the chip's `base-sync-ahead` text is "2", the chip has no `base-sync-behind` and no `base-sync-check` element, and `refs/remotes/origin/jk` in the project is still the old commit; after the click the chip's `base-sync-ahead` text is "2" and its `base-sync-behind` text is "1", the dialog "Base branch sync" is visible, `refs/remotes/origin/jk` equals origin's `jk`, the chip's accessible name and the `base-sync-sentence` text are both "jk and origin/jk have diverged. jk has 2 commits not pushed, and origin/jk has 1 commit not in your local jk.", and the `base-sync-fetched` text starts with "Last fetched at "
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/base-sync-chip.spec.ts -g "opening the popover fetches and shows the diverged state"`

#### Scenario: A failed refresh shows git's message and keeps the counts

- **WHEN** the switch is on, a pinned-base project has one local commit on `jk`, the user opens the popover and waits for its fetch, then the project's origin URL is changed to a path that does not exist, and the user clicks "Refresh"
- **THEN** after the click the `base-sync-error` text starts with "Fetch failed: " and contains "does not appear to be a git repository"; the chip's accessible name is still "jk has 1 commit not pushed to origin/jk."; and the `base-sync-fetched` text is the same "Last fetched at ..." text it showed before the click
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/base-sync-chip.spec.ts -g "a failed refresh shows git's message and keeps the counts"`

#### Scenario: Reopening the popover during a fetch starts no second fetch

- **WHEN** the switch is on, a `git` shim on `PATH` logs each `git fetch` and holds it until the test releases it, and the user opens the popover, presses Escape and opens it again while the fetch is held; then presses Escape, turns the switch off and on again in Settings, and opens the popover of the new chip while the fetch is still held
- **THEN** while the fetch is held, after each open the log has exactly one fetch, the `base-sync-fetched` text is "Fetching..." and "Refresh" is disabled; after the test releases it, the `base-sync-fetched` text starts with "Last fetched at ", "Refresh" is enabled, and the log still has exactly one fetch
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/base-sync-chip.spec.ts -g "reopening the popover during a fetch starts no second fetch"`

#### Scenario: The popover fits a narrow window

- **WHEN** the switch is on, the base is diverged, a thread with a title of more than 80 characters is open, the window is 560 px wide with the sidebar drawer closed, and the user opens the popover and waits for its fetch
- **THEN** the popover's left edge is at or right of the main area's left edge, and its right edge is at or left of both the main area's right edge and the window's width
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/base-sync-chip.spec.ts -g "the popover fits a narrow window"`
