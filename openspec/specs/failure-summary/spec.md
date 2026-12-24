# failure-summary Specification

## Purpose

TBD - created by archiving change disk-space-pause. Update Purpose after archive.

## Requirements

### Requirement: A failed setup step shows a plain summary above its raw error on the desktop

The summary of an error SHALL be "Disk full: free up space on your Mac." when it says "No space left on device" or "ENOSPC". Otherwise it SHALL be its first "fatal:" or "error:" line, else its first line that does not start with "Command failed:", else its first line, cut to 200 characters with "...". The view of a failed thread start SHALL show the summary, and below it the raw error.

#### Scenario: A failed worktree start shows the real error line above the raw error

- **WHEN** the desktop app runs with a scripted model in a git project, the file `.git/worktrees` exists so that `git worktree add` fails, and the user picks Worktree, types "Say hello" and clicks Start thread
- **THEN** the failed start's alert holds `[data-testid="thread-start-error-summary"]`, whose text starts with "fatal: could not create leading directories of" and does not contain "Command failed", and `[data-testid="thread-start-error-raw"]`, whose text contains "Command failed: git" and "worktree add"
- **AND** the top of the raw error's box is below the bottom of the summary's box
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-start.spec.ts -g "a failed worktree start shows the real error line above the raw error"`

### Requirement: A failed setup step reads plainly on the phone and carries its raw error

The phone entry of a failed setup step SHALL have the text "<step label> failed. <summary>", with the summary of the start's error. Its tool call SHALL carry the raw error as an optional `error` field, cut to its first 2000 characters. Other entries SHALL carry no `error`. The protocol version SHALL NOT change.

#### Scenario: Failed setup steps project their summary and their raw error

- **WHEN** the phone view projects five failed Worktree starts whose "Creating worktree" step failed with these errors, one each:
  1. "Command failed: git -C /r worktree add -b pi/x /w HEAD\nPreparing worktree (new branch 'pi/x')\nfatal: cannot lock ref 'refs/heads/pi/x': unable to create directory for .git/refs/heads/pi/x: No space left on device\n"
  2. "Command failed: git -C /r worktree add -b pi/x /w HEAD\nPreparing worktree (new branch 'pi/x')\nfatal: could not create leading directories of '.git/worktrees/w': Not a directory\n"
  3. "ENOSPC: no space left on device, write"
  4. "Command failed: git -C /r worktree add /w HEAD\n"
  5. "x" repeated 3000 times
- **THEN** the texts of the failed entries are, in order: "Creating worktree failed. Disk full: free up space on your Mac."; "Creating worktree failed. fatal: could not create leading directories of '.git/worktrees/w': Not a directory"; "Creating worktree failed. Disk full: free up space on your Mac."; "Creating worktree failed. Command failed: git -C /r worktree add /w HEAD"; and "Creating worktree failed. " followed by 197 "x" and "..."
- **AND** the tool calls of the first four failed entries have `error` equal to their raw error, the fifth's `error` is its first 2000 characters, and the entries of the done steps have no `error`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "failed setup steps project their summary and their raw error"`

### Requirement: The phone opens the full raw error of a failed step

On the phone, a failed tool row whose entry carries an `error` SHALL be tappable. A tap SHALL open a sheet (`failed-step-detail`) with the row's text and the raw error in full, and a "Done" button that closes it. A row with no `error` SHALL open nothing.

#### Scenario: Tapping a failed step opens its full error

- **WHEN** the demo app opens the thread "Update dependencies", whose failed tool row "Ran pnpm install" carries a raw error that contains "no space left on device", and the user expands its tool group
- **THEN** after the user taps the row "Ran pnpm install", the sheet `failed-step-detail` shows "Ran pnpm install" and a text that contains "no space left on device"
- **AND** after the user taps "Done", the sheet is gone
- **AND** after the user taps the row "Read package.json", no sheet `failed-step-detail` shows within 2 seconds
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testFailedStepOpensTheFullError`
