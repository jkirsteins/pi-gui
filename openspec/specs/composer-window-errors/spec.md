# composer-window-errors Specification

## Purpose

TBD - created by archiving change window-owned-composer-errors. Update Purpose after archive.

## Requirements

### Requirement: A window composer error stays until the user acts

An error the window sets on the thread composer itself (an image that is too large, a `/tree` argument error) SHALL show in the composer error banner, instead of main's error. A state push from main SHALL NOT clear it, and typing SHALL NOT clear it. An accepted attachment SHALL clear it.

#### Scenario: A window error stays through state pushes and typing until an attachment is accepted

- **WHEN** a workspace has the threads "Other" and "Main", "Main" is open, and a run failure with the message "Provider rejected the request" arrives for "Main"
- **THEN** the composer error banner shows "Provider rejected the request"
- **WHEN** the user drops an image larger than 10 MB on the composer
- **THEN** the banner shows "Image is larger than 10 MB."
- **AND** main's state still holds "Provider rejected the request" as its error
- **WHEN** a session event from main renames "Other" to "Other renamed", and the sidebar shows "Other renamed"
- **THEN** the banner still shows "Image is larger than 10 MB."
- **WHEN** the user types "still typing" in the composer, and main's saved draft for the thread is "still typing"
- **THEN** the banner still shows "Image is larger than 10 MB."
- **WHEN** the user drops a small PNG image on the composer, and it shows as an attachment
- **THEN** the banner is not shown
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-window-errors.spec.ts -g "a window error stays through state pushes and typing until an attachment is accepted"`

### Requirement: A window composer error stays with its thread

A window composer error SHALL belong to the thread that was open when it was set. Sending from that thread SHALL clear it. Selecting another thread SHALL clear it: it SHALL NOT show on the other thread, and it SHALL NOT come back on return.

#### Scenario: Sending or selecting another thread clears a window error, and it does not follow the user

- **WHEN** "Main" shows "Image is larger than 10 MB." in the banner, main's send handler is held and set to fail with "forced send failure", and the user sends "hello"
- **THEN** while the send is held, the banner is not shown
- **AND** after the handler is released, the alert area under the composer shows "forced send failure" and the banner is not shown
- **WHEN** the user drops the image larger than 10 MB again, the banner shows the error, and the user selects "Other"
- **THEN** the header shows "Other" and the banner is not shown
- **WHEN** the user selects "Main" again
- **THEN** the header shows "Main" and the banner is not shown
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-window-errors.spec.ts -g "sending or selecting another thread clears a window error, and it does not follow the user"`
