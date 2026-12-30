## ADDED Requirements

### Requirement: The desktop sends each thread's pause to the phone

Each thread the desktop sends to a phone SHALL carry its pause state and the pause action that the desktop's thread menu offers for it. `paused_disk` SHALL mean a pause by a disk that is still full.

#### Scenario: Each row carries its pause and its pause action

- **WHEN** the projection gets these threads: R running and pausable; G pausing; P paused; C paused by the pause of P; D paused by a full disk; E pausing by a full disk; W paused by a disk that has space again; Q paused with an open question; and I idle
- **THEN** the pairs of `pause` and `pause_action` are: R none and `pause`; G `pausing` and none; P `paused` and `resume`; C `paused` and none; D `paused_disk` and `resume_anyway`; E `pausing` and none; W `paused` and `resume`; Q `paused` and `resume`; I none and none
- **AND** `needs_you` is true for Q only

### Requirement: The desktop takes pause and resume from the phone

A `pause` command SHALL do what the desktop's Pause does, and a `resume` command what its Resume does. The desktop SHALL answer when the action is done, with the real result. It SHALL refuse an action that the thread does not offer now with "This thread cannot be paused now." or "This thread cannot be resumed now." A refusal or a failure SHALL not show on the desktop.

#### Scenario: A phone pauses and resumes a thread, and an action that is not offered is refused

- **WHEN** thread A runs with its model reply, with one tool call, held, and the phone sends `pause` for A twice
- **THEN** the first answer is ok, the second is not ok with the error "This thread cannot be paused now.", and the phone gets A with `pause` `pausing` and no `pause_action`
- **AND** after the reply is released the phone gets A with `pause` `paused` and `pause_action` `resume`, and A's sidebar row has `data-sidebar-indicator="user-paused"`
- **WHEN** the phone sends `resume` for A
- **THEN** the answer is ok, the model gets exactly one next request for A, which ends with the note "Resumed after a pause.", and the phone gets A with no `pause`
- **WHEN** A's run has ended and the phone sends `resume` and then `pause` for A
- **THEN** both answers are not ok, with "This thread cannot be resumed now." and "This thread cannot be paused now.", and the desktop window shows no error
