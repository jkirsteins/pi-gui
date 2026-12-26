## ADDED Requirements

### Requirement: The generated title keeps a stage tag set before it lands

When an extension puts a stage tag such as "[Discuss] " in front of the "New thread" placeholder before the generated title lands, the desktop app SHALL apply the generated title behind that tag. The sidebar SHALL show the stage badge from that first rename on.

#### Scenario: A Discuss tag stays in front of the generated title

- **WHEN** a project has an extension that, at each run start, puts "[Discuss] " in front of the session name unless it is already there, and a new thread is started with a prompt while the generated title is held back
- **THEN** before the generated title is released, the thread's sidebar row shows a badge `.session-row__stage--discuss` with the text "Discuss" and the title text "New thread"
- **AND** after the generated title "Shape the intake" is released, the session's title in the desktop state is "[Discuss] Shape the intake", and its sidebar row shows the Discuss badge and the text "Shape the intake" and not the text "[Discuss]"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:new-thread-auto-title --grep "a stage tag set before the generated title lands is kept"`

### Requirement: A late placeholder title does not replace a resolved title

When the desktop app applies a session update whose title is the "New thread" placeholder, with or without a stage tag in front, and the session's current title is not such a placeholder, the app SHALL keep the current title. Any other title in the update SHALL apply.

#### Scenario: A late plain or tagged placeholder keeps the resolved title

- **WHEN** `updateSessionRecord` applies a snapshot titled "[Discuss] New thread", and then one titled "New thread", to a session titled "[Discuss] Shape the intake"
- **THEN** both results keep the title "[Discuss] Shape the intake"
- **AND** a snapshot titled "[Discuss] New thread" applied to a session titled "New thread" gives "[Discuss] New thread"
- **AND** a snapshot titled "Renamed" applied to a session titled "[Discuss] Shape the intake" gives "Renamed"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/session-title-guard.spec.ts --grep "a late placeholder snapshot does not replace a resolved title"`
