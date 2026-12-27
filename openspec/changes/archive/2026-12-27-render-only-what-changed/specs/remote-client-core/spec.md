## ADDED Requirements

### Requirement: The FFI object requests no render when the view did not change

After each `update` and `resolve`, the FFI object SHALL encode the view when the core's effects hold a render request. It SHALL drop every render request when the encoded view equals the last view it sent, and otherwise keep exactly one. `view()` SHALL return the bytes of the last view it sent, and build them only when it has sent none.

#### Scenario: An event that changes nothing visible requests no render

- **WHEN** a test drives the FFI object to the connecting state with stored credentials, reads the view, sends `Event::CloseRunMenu` and `Event::CancelConfirm` while no run menu and no confirmation are open, sends the quiet `Event::EditDraft` with thread `T` and text `draft`, and then resolves the connect request with a socket closed with code 1006
- **THEN** the three events return no render request, and `view()` returns the same bytes as before them, so it does not show the draft yet
- **AND** the closed socket returns exactly one render request, and the view decoded from `view()` then shows the connection as reconnecting, attempt 1, and the draft `draft` for thread `T`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core ffi an_event_that_changes_nothing_visible_requests_no_render`

## MODIFIED Requirements

### Requirement: The thread view gives drawable items and folds runs of tool calls

The open thread's view SHALL carry the transcript only as `items`, plus `first_index`, the first loaded entry's index. A user entry SHALL be a message item, an assistant entry a reply item with its streaming flag, each with blocks. A worked time SHALL add a worked item before its entry. Consecutive tool entries SHALL be one tool group, running when any row runs, summarised by its one label or "N tool calls". Tool rows SHALL carry the desktop's glyph, status and meta.

#### Scenario: Consecutive tool entries fold into one group

- **WHEN** the open thread T gets a snapshot whose transcript holds entry 10 (user, text `**bold** see`, images `a.png`), 11 (tool `Read a.ts`, tool `read`), 12 (tool `Ran tests`, streaming, tool `bash`), 13 (assistant `# Done`, worked 125000 ms) and 14 (tool `Edit a.ts`, tool `edit`, failed); and then a change carries T's transcript from index 12 with entry 12 done and a new entry 15 (tool `Ran tests again`, no tool call)
- **THEN** after the snapshot the items are, in order: a message for entry 10 with one paragraph of a bold span `bold` and a plain span ` see`, and one attachment named `a.png` with the key `att:T:10:0`; a running tool group with summary `2 tool calls` and rows 11 (`Read a.ts`, glyph file, done, meta `read` dot `done`) and 12 (`Ran tests`, glyph terminal, running, meta `bash` dot `running`); a worked item for entry 13 labelled `Worked for 2m 5s`; a reply for entry 13, not streaming, with one heading block of level 1 and one plain span `Done`; a tool group with summary `Edit a.ts` and row 14 (glyph diff, failed, meta `edit` dot `failed`)
- **AND** after the change the first group is not running, and the last group has summary `2 tool calls` and rows 14 and 15, row 15 with glyph spark, done and meta `done`
- **AND** the thread view's `first_index` is 10, and its JSON form has no key `entries`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core items consecutive_tool_entries_fold_into_one_group`
