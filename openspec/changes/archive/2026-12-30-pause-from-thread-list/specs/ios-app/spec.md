## ADDED Requirements

### Requirement: The thread list pauses and resumes a thread by a swipe or a long press

A thread row with a pause action SHALL offer it as a swipe action on the leading edge, with the identifier `pause-<thread id>`, and in the row's long-press menu, with the identifier `pause-menu-<thread id>`. The label SHALL be "Pause", "Resume" or "Resume anyway". A full swipe SHALL run it. The app SHALL ask no question. The row's mark SHALL have the label "Pausing", "Paused", "Paused, disk almost full" or "Resuming", and the open thread SHALL show the same label under its title.

#### Scenario: On the simulator, a row pauses with a full swipe and resumes with a short one

- **WHEN** the app is online with the fake desktop, whose thread "running" offers Pause and whose thread "idle-1" offers nothing, and the test swipes the row "running" fully to the right
- **THEN** the mark `thread-running-mark` gets the label "Paused", and the thread list still shows
- **AND** after the test opens that thread, its navigation bar shows "Paused" under the title
- **WHEN** the test goes back to the list, swipes that row a short way to the right and taps `pause-running`, which has the label "Resume"
- **THEN** the mark gets the label "Running"
- **WHEN** the test holds the row and taps `pause-menu-running`, which has the label "Pause"
- **THEN** the mark gets the label "Paused"
- **WHEN** the test swipes the row "idle-1" to the right
- **THEN** no button `pause-idle-1` shows, and after a swipe to the left the button `archive-idle-1` shows

#### Scenario: On the simulator, a pausing thread and one paused by a full disk show their marks

- **WHEN** the app is online with the fake desktop, whose thread "idle-2" is `pausing` with no action and whose thread "idle-3" is `paused_disk` with the action `resume_anyway`
- **THEN** the marks `thread-idle-2-mark` and `thread-idle-3-mark` have the labels "Pausing" and "Paused, disk almost full", and each thread, when open, shows that label under its title
- **AND** a swipe to the right on "idle-2" shows no button `pause-idle-2`, and a short one on "idle-3" shows `pause-idle-3` with the label "Resume anyway"
