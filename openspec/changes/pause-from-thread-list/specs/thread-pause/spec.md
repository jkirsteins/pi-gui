## ADDED Requirements

### Requirement: The thread menu offers Pause and Resume

The thread menu, in the sidebar row, the header and the command palette, SHALL offer "Pause thread" or "Resume thread" when the header offers Pause or Resume, and "Resume thread anyway" for a tree paused by a full disk. It SHALL offer none of them while the tree is pausing or for an archived thread. The sidebar row SHALL show the progress and the error of these actions.

#### Scenario: The sidebar's thread menu pauses and resumes a thread that is not open

- **WHEN** thread A's first model reply, with one tool call, is held, thread B is selected, and the user right-clicks A's sidebar row and clicks "Pause thread"
- **THEN** A's row has `data-sidebar-indicator="pausing"`, B is still selected, and A's row menu has no "Pause thread" and no "Resume thread"
- **AND** after the reply is released, A's row has `data-sidebar-indicator="user-paused"`, and with A selected the header's thread menu and A's row menu have the same titles, with "Resume thread" and no "Pause thread"
- **AND** with A still selected, the command palette with the query "Resume thread" has the option "Resume thread"
- **AND** after the user selects B and clicks "Resume thread" in A's row menu, the model gets exactly one next request for A, and it ends with the note "Resumed after a pause."

#### Scenario: A slow pause from the menu shows progress on the row, and a failed one its error

- **WHEN** main's pause handler is held, and the user clicks "Pause thread" in the row menu of running thread A while thread B is selected
- **THEN** A's row shows a status named "Pausing..."
- **AND WHEN** the handler then fails with "Pause broke"
- **THEN** A's row shows no such status and shows an error that contains "Pause broke", and A's row menu has "Pause thread"
- **AND** after the user selects A, the command palette with the query "Pause thread" has the option "Pause thread"

#### Scenario: The menu names the resume of a thread that a full disk paused

- **WHEN** the unit test builds the thread menu of a top-level thread paused with the cause `disk`, of one with the cause `disk-cleared`, and of the first one archived
- **THEN** the first menu has "Resume thread anyway" and no "Resume thread", the second has "Resume thread" and no "Resume thread anyway", and the third has neither
- **AND** clicking the entry of the first and of the second each calls the resume of that thread once

### Requirement: A Resume that cannot start a run fails and keeps the pause

When a thread's run cannot start on Resume, Resume SHALL fail with the reason and the tree SHALL stay paused with that thread still to continue. This SHALL hold for a Resume from the desktop and from the phone.

#### Scenario: The driver reports a resume that did not start

- **WHEN** a pause ended a thread's run, and the driver resumes it once while the thread's provider has no credential for its billing type, and in a second case while an extension makes the start of the run fail
- **THEN** each resume rejects with the reason, and the model gets no request
- **AND** the first case reports no failed run, and the second reports one that is marked as a resume that did not start
- **AND** after the cause is gone, a second resume in each case resolves, and the model gets exactly one next request, which holds "Resumed after a pause." exactly once

## MODIFIED Requirements

### Requirement: Pause and Resume on a top-level thread cover its whole tree

A top-level thread has no parent thread and is no workflow's lead. Its tree SHALL be the thread and, recursively, its child threads and its workflow's leads. Pause SHALL ask every running thread of the tree to pause. Resume SHALL continue each thread whose run the pause ended, as the user's start. Only the top-level thread SHALL offer Pause, Stop now and Resume; a child's header SHALL link to it. A run a pause ended SHALL send no completion notice until its continued run ends.

#### Scenario: A parent and its child pause together and resume together

- **WHEN** thread A calls `create_child_thread` in an earlier step, its child C calls `create_child_thread` in an earlier step of its own, the next model replies of A, C and grandchild G each with one tool call are held, and the user clicks "Pause" in A's thread header
- **THEN** the sidebar rows of A, C and G have `data-sidebar-indicator="pausing"` and a status mark titled "Pausing - finishing current step", A's header shows that text and a "Stop now" button, and with G selected G's header shows "Pausing - finishing current step" and no "Stop now" button
- **AND** after C's and G's replies are released and before A's is, the rows of C and G have `data-sidebar-indicator="user-paused"` and A's row still has `data-sidebar-indicator="pausing"`
- **AND** after A's reply is released, the three rows have `data-sidebar-indicator="user-paused"` and a status mark titled "Paused", A's header shows "Paused" and a "Resume" button, and the model gets no further request for A, C or G within 3 seconds
- **AND** the "Paused" status mark's computed border colour equals the value of the CSS variable `--muted-strong` on the document root, and neither its border colour, its background colour nor the text colour of the "Paused" header chip equals the value of `--status-error`
- **AND** with C selected, and then with G selected, the header shows "Paused" and A's title as a link and no "Pause", "Stop now" or "Resume" button, and clicking the link selects A
- **AND** A's transcript holds no completion notice for C
- **AND** after the turn limit is set to 1, another thread D's model reply is held open so D holds the only slot, and the user clicks "Resume" in A's header, A, C and G each get exactly one next request while D's reply is still held, and each holds that thread's tool result exactly once and ends with the note "Resumed after a pause."
- **AND** after C's continued run ends with the reply "C done 5R", A's transcript holds exactly one notice for C, and it contains "C done 5R"

#### Scenario: A pause on a workflow thread covers its running leads and starts no new lead

- **WHEN** workflow thread W has a running subtask lead L, L has a running child M, and the workflow with concurrency 3 has two waiting subtasks with no dependencies
- **THEN** the pause tree of W is W, L and M, the pause root of L and of M is W, L is not a top-level thread, and a pause asked for L is refused
- **AND** after W's tree is paused, the owner has asked L and M to pause, L and M are pausing, and the workflow runner starts no subtask
- **AND** after L's and M's runs are reported as ended by the pause, L and M are paused and not cut off
- **AND** after W's tree is resumed, the owner continues L and M with the note "Resumed after a pause.", and the runner then starts both waiting subtasks in ordinal order
