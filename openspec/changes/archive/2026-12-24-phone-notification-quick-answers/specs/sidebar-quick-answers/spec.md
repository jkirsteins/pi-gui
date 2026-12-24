## MODIFIED Requirements

### Requirement: An experimental switch turns quick answers on

Settings > Experimental features SHALL show a switch named "Answer simple questions from the sidebar and phone notifications". It SHALL be off by default. Main SHALL keep the switch in its saved app state, so the sidebar and the phone push read the same value. While it is off, no row SHALL show a quick-answer area and no phone push SHALL carry a quick answer. Searching Settings for "quick" or "answers" SHALL find the Experimental features page.

#### Scenario: With the switch off a pending merge card stays out of the sidebar

- **WHEN** on a fresh profile a lead at stage monitor is offered the merge card, the user opens the New thread screen, then opens Settings, types "quick" and then "answers" into "Search settings", opens Experimental features, turns the switch "Answer simple questions from the sidebar and phone notifications" on, closes Settings (which shows the lead thread again), and opens the New thread screen
- **THEN** before Settings opens, the lead's row has `data-sidebar-indicator="waiting"` and the sidebar has no group named "PR #21 is ready. Merge it?"; for each search word the "Settings sections" navigation lists exactly one button, "Experimental features"; the switch is unchecked before the click and checked after it; after the click the app state's `quickAnswers` is true; after the New thread screen opens, the group named "PR #21 is ready. Merge it?" is visible in the lead's row
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "with the switch off a pending merge card stays out of the sidebar"`
