# collapsed-folder-activity Specification

## Purpose

TBD - created by archiving change collapsed-folder-activity. Update Purpose after archive.

## Requirements

### Requirement: Folder activity follows the thread status marks

The sidebar SHALL derive a folder's activity from the status marks of the folder's top-level threads. A thread counts as waiting when its mark is "waiting", and as running when its mark is "running". The folder's count SHALL be the number of its top-level threads that are waiting or running. Threads marked "ready", "failed", "unseen" or "none" SHALL NOT count. A nested worker SHALL count only through its lead's mark.

#### Scenario: Waiting and running threads are counted once each

- **WHEN** the folder activity logic is given these top-level threads: an idle thread with an open question; a running thread; an idle lead whose nested worker runs; an idle "[Done] Ship it" thread with an open question; a failed thread; an unseen thread; an idle "[Ready] Land it" thread; and an idle thread
- **THEN** the result is waiting true, running true, count 3; for only the idle thread it is waiting false, running false, count 0; for only the thread with an open question it is waiting true, running false, count 1
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "folder activity counts waiting and running threads"`

### Requirement: A collapsed folder shows its active threads through its name

While the experimental switch is on and a folder row is collapsed, the row SHALL show its activity. A waiting thread SHALL make the name amber (`--status-warning`) and set `data-folder-waiting="true"`. A running thread SHALL make the name pulse (`folder-name-pulse`) and set `data-folder-running="true"`. A count above zero SHALL show as a muted number right after the name, on the same line. With a count of zero, the row SHALL look as it does today. An expanded row SHALL look as it does today.

#### Scenario: A waiting thread and a running thread make the name amber and pulsing

- **WHEN** the switch is on, a folder is collapsed, one of its threads opens a question for the user and another of its threads starts a run
- **THEN** the folder row has `data-folder-waiting="true"` and `data-folder-running="true"`, the name's color equals the computed color of `var(--status-warning)`, the name's animation is `folder-name-pulse` with an infinite iteration count, and `.workspace-row__activity-count` reads "2"; the count sits on the name's line (their vertical centers differ by less than 3 px), its left edge is 0 to 8 px right of the name element's right edge, and its right edge is inside the folder button, both for a folder without a project icon and for a folder whose project icon has loaded
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/collapsed-folder-activity.spec.ts -g "a waiting and a running thread make a collapsed folder name amber and pulsing"`

#### Scenario: A running thread makes the name pulse until its run ends

- **WHEN** the switch is on, a folder is collapsed and idle, then one of its threads starts a run, then that run completes
- **THEN** while idle, the row has no `data-folder-waiting` or `data-folder-running` attribute and no count; while the run is live, the row has `data-folder-running="true"` and no `data-folder-waiting`, the name pulses with `folder-name-pulse` with an infinite iteration count, its color is the same as while idle, and the count reads "1"; after the run completes, the row again has no activity attributes and no count, and the name's color and animation name equal the idle values
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/collapsed-folder-activity.spec.ts -g "a running thread makes a collapsed folder name pulse until the run ends"`

#### Scenario: An expanded folder shows no folder activity

- **WHEN** the switch is on, a folder is expanded, one of its threads waits and another runs, and then the user collapses the folder
- **THEN** while expanded, the row has no activity attributes and no count, and the name's color and animation name equal those before the threads became active; after the collapse, the row has `data-folder-waiting="true"` and `data-folder-running="true"` and the count reads "2"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/collapsed-folder-activity.spec.ts -g "an expanded folder shows no folder activity"`

### Requirement: Folder activity does not move under reduced motion

When the system asks for reduced motion, the folder name SHALL NOT animate. The amber color and the count SHALL still show.

#### Scenario: Reduced motion stops the pulse but keeps color and count

- **WHEN** the window emulates `prefers-reduced-motion: reduce`, the switch is on, a folder is collapsed, one of its threads waits and another runs
- **THEN** the row has `data-folder-running="true"`, the name's animation name is "none", the name's color equals the computed color of `var(--status-warning)`, and the count reads "2"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/collapsed-folder-activity.spec.ts -g "reduced motion stops the folder pulse but keeps color and count"`

### Requirement: An experimental switch turns folder activity on

Settings > Experimental features SHALL show a switch named "Show activity on collapsed folders". Searching Settings for "folder", "collapsed" or "activity" SHALL find that page. The switch SHALL be off by default. The choice SHALL be kept across app restarts. While it is off, a collapsed folder SHALL look and render as it does today, whatever its threads do.

#### Scenario: With the switch off a busy collapsed folder looks as today

- **WHEN** the switch was never set, a folder is collapsed, one of its threads waits and another runs, the switch is then turned on and the row shows `data-folder-waiting="true"`, `data-folder-running="true"` and the count "2", and the stored choice is then removed so the switch is back to never set
- **THEN** the row has no `data-folder-waiting` or `data-folder-running` attribute, there is no `.workspace-row__activity-count`, and the name's color and animation name equal those before the threads became active
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/collapsed-folder-activity.spec.ts -g "with the switch off a busy collapsed folder looks as today"`

#### Scenario: The switch is off by default, turns the feature on and survives a restart

- **WHEN** on a fresh profile a thread in a collapsed folder is already running, the user opens Settings > Experimental features, turns on "Show activity on collapsed folders", returns to the sidebar without any new thread event, and then restarts the app with the same profile
- **THEN** the switch is first unchecked; after it is turned on, the folder row gets `data-folder-running="true"` and the count reads "1"; after the restart, the switch is still checked
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/collapsed-folder-activity.spec.ts -g "the folder activity switch is off by default, turns the feature on and survives a restart"`

#### Scenario: Searching Settings for the feature finds the Experimental page

- **WHEN** the user opens Settings and types "folder", then "collapsed", then "activity" into "Search settings"
- **THEN** for each word, the "Settings sections" navigation lists exactly one button, "Experimental features"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/collapsed-folder-activity.spec.ts -g "searching settings for folder activity finds the experimental page"`
