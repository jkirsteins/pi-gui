# Spec Delta

## ADDED Requirements

### Requirement: The view model names the screen and the connection banner

The view model SHALL have a `screen` and a `banner`, so a shell draws them without logic of its own. The screen SHALL be starting before the start event is handled, threads while the core has credentials or runs the demo, and pairing otherwise, with a busy flag while a pairing attempt is still going. The banner SHALL have a title, an optional detail and a tone (neutral, good, warning or error), set by the connection state and the stale flag as the scenario's table says.

#### Scenario: The screen and the banner follow the connection

- **WHEN** test cores are brought, with the test harness and a fake desktop, into each state of the table below
- **THEN** the view's banner has exactly the title, detail and tone of that row, where `-` means no detail:

  | State                                      | Title                    | Detail                                                                                     | Tone    |
  | ------------------------------------------ | ------------------------ | ------------------------------------------------------------------------------------------ | ------- |
  | starting                                   | Starting                 | -                                                                                          | neutral |
  | unpaired                                   | Not paired               | Pair with the code from pi-gui Settings on your Mac.                                       | neutral |
  | connecting                                 | Connecting               | -                                                                                          | neutral |
  | online, before the snapshot (stale)        | Waiting for the desktop  | If pi-gui asks, allow this phone.                                                          | neutral |
  | online with a snapshot                     | Online                   | -                                                                                          | good    |
  | desktop offline                            | Desktop offline          | Showing the last view. It is read-only.                                                    | warning |
  | reconnecting, attempt 0                    | Reconnecting             | Showing the last view. It is read-only.                                                    | warning |
  | reconnecting, attempt 5                    | Reconnecting (attempt 5) | Showing the last view. It is read-only.                                                    | warning |
  | in use elsewhere, retrying                 | In use elsewhere         | Another phone is using this desktop. Retrying.                                             | warning |
  | in use elsewhere, not retrying             | In use elsewhere         | This phone is connected in another place. Open the app again to retry.                     | warning |
  | incompatible, phone 1 to 1, desktop 2 to 2 | Update needed            | Update this app. It speaks protocol 1 to 1, and the desktop speaks 2 to 2.                 | error   |
  | incompatible, phone 1 to 1, desktop 0 to 0 | Update needed            | Update pi-gui on your Mac. This app speaks protocol 1 to 1, and the desktop speaks 0 to 0. | error   |
  | revoked                                    | Access revoked           | The desktop removed this phone. Pair again.                                                | error   |
  | demo                                       | Demo                     | No desktop is connected.                                                                   | neutral |

- **AND** the screen is starting before the start event; pairing and not busy when unpaired; pairing and busy after a valid pairing code while the handshake is in flight; threads once the desktop accepted the pairing; pairing and not busy when revoked; and threads in the demo
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core screen screen_and_banner_follow_the_connection`

### Requirement: The thread view gives drawable items and folds runs of tool calls

The open thread's view SHALL have `items` next to its raw `entries`. Each user or assistant entry SHALL be one message item with its index, kind, streaming flag and raw text, without markdown parsing. Each run of consecutive tool entries SHALL be one tool group with one row per entry (index, label and running flag), a running flag that is set when any row runs, and a summary: the label for a group of one, and "N tool calls" for a group of N > 1.

#### Scenario: Consecutive tool entries fold into one group

- **WHEN** the open thread T gets a snapshot whose transcript holds entry 10 (user, text `**not bold**`), 11 (tool `Read a.ts`), 12 (tool `Ran tests`, streaming), 13 (assistant `# Done`) and 14 (tool `Edit a.ts`); and then a change carries T's transcript from index 12 with entry 12 done and a new entry 15 (tool `Ran tests again`)
- **THEN** after the snapshot the items are, in order: a user message for entry 10 with the text `**not bold**`; a running tool group with summary `2 tool calls` and rows 11 (`Read a.ts`, not running) and 12 (`Ran tests`, running); an assistant message for entry 13 with the text `# Done`; a tool group with summary `Edit a.ts` and row 14
- **AND** after the change the first group is not running, and the last group has summary `2 tool calls` and rows 14 and 15
- **AND** the view's `entries` still hold entries 10 to 15 with their raw texts
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core items consecutive_tool_entries_fold_into_one_group`
