## MODIFIED Requirements

### Requirement: The project header has a Run menu

Every primary project's header row SHALL have a Run button left of `+`, labelled `Run a script in <project>` and always visible like `+` and `...`. Its menu SHALL show `Runs in <folder name> on <branch>`, a search field on name and command, and the sections Running, Pinned and All scripts, grouped by source, or `No scripts found in package.json or Makefile`. Pins SHALL be saved per project in pi-gui's user data folder and survive a restart.

#### Scenario: The menu lists, searches and pins the scripts

- **WHEN** a git project on branch `main` with root scripts, a workspace package `@acme/web` with the script `dev`, and a `Makefile` target `build` is open next to a second project with no scripts, and the user hovers the first project's header, opens its Run menu, types `dev` in the search field, clears it, pins the root script `hello`, restarts the app on the same user data folder and opens the menu again
- **THEN** the button labelled `Run a script in <project>` sits before the `New thread in <project>` button; the menu header reads `Runs in <folder> on main`; All scripts shows the groups `package.json`, `@acme/web` and `Makefile` with each command; the search leaves only the scripts whose name or command contains `dev`; after the pin and after the restart the Pinned section lists `hello`; the project folder holds no new file; the second project's Run button is disabled with the tooltip `No scripts found in package.json or Makefile`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/project-runs.spec.ts -g "the menu lists, searches and pins the scripts"`

#### Scenario: The Run button is visible without hover

- **WHEN** a project with scripts is open and the pointer is away from its header, the header has no focus and the Run menu is closed
- **THEN** the button labelled `Run a script in <project>` is enabled and has computed opacity `1`, the same as the `New thread in <project>` button
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/project-runs.spec.ts -g "the run button is visible without hover"`

## ADDED Requirements

### Requirement: The Run button is disabled when the project has no scripts

When a project has no scripts, its Run button SHALL be disabled with the tooltip `No scripts found in package.json or Makefile`. The sidebar SHALL check for scripts when it shows the project and again when the app window gets focus.

#### Scenario: A project without scripts has a disabled Run button until a script appears

- **WHEN** a project with no `package.json` and no `Makefile` is open and the pointer is away from its header; then a `package.json` with the script `hello` is written to the project folder and the app window gets focus
- **THEN** before the write, the button labelled `Run a script in <project>` is shown with the shared disabled opacity `0.45` (not `0`), is disabled, and has the tooltip `No scripts found in package.json or Makefile`; after the focus, the button is enabled with computed opacity `1`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/project-runs.spec.ts -g "a project without scripts has a disabled run button until a script appears"`
