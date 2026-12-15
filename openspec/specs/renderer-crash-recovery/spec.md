# renderer-crash-recovery Specification

## Purpose

TBD - created by archiving change fix-renderer-memory-growth. Update Purpose after archive.

## Requirements

### Requirement: Main reloads a window whose renderer crashed

When a window's renderer process ends for any reason other than a clean exit, main SHALL write one line with `console.error` that starts with `[window] renderer gone: reason=<reason> exitCode=<exit code>`. Main SHALL then load the app page in the window again. The reloaded window SHALL show the thread it showed before the crash.

#### Scenario: A crashed window reloads by itself

- **WHEN** a window shows the thread "Thread A", the test collects what main writes to stderr, and the test crashes the window's renderer with `webContents.forcefullyCrashRenderer()`
- **THEN** with no other step, the window's header shows "Thread A" again within 30 seconds, as main reads it with `webContents.executeJavaScript`
- **AND** main's stderr holds a line that matches the regular expression `\[window\] renderer gone: reason=[a-z-]+ exitCode=-?\d+`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/renderer-crash-recovery.spec.ts -g "a crashed window reloads by itself"`

### Requirement: Repeated crashes end on an error page

Main SHALL reload a crashed window by itself at most 3 times within 60 seconds. On a further crash in that period, main SHALL show an error page instead, with the text "pi-gui's window crashed several times in a row." and a "Reload" button. Reload SHALL load the app page and clear the crash count, also after the error page itself was reloaded.

#### Scenario: A fourth crash within a minute shows the error page, and Reload brings the app back

- **WHEN** a window shows the thread "Thread A", the test records the URL of each page that finishes loading in the window, and the test crashes the window's renderer 4 times with `webContents.forcefullyCrashRenderer()`, each time after the header shows "Thread A" again
- **THEN** after the 4th crash the window shows the text "pi-gui's window crashed several times in a row." and a button named "Reload"
- **AND** 5 seconds after the error page shows, the recorded loads after the first crash are still 3 loads of the app page and then 1 load of a `data:` page
- **WHEN** the test reloads the page with `webContents.reload()`, as View > Reload does
- **THEN** the window shows the text "pi-gui's window crashed several times in a row." and a button named "Reload" again
- **AND** 5 seconds after that, the recorded loads after the first crash are still 3 loads of the app page and then 2 loads of a `data:` page
- **WHEN** the test clicks "Reload" with `webContents.executeJavaScript`
- **THEN** the window's header shows "Thread A" again
- **AND** the recorded loads after the first crash are 3 loads of the app page, 2 loads of a `data:` page and 1 load of the app page, in this order
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/renderer-crash-recovery.spec.ts -g "a fourth crash within a minute shows the error page, and reload brings the app back"`
