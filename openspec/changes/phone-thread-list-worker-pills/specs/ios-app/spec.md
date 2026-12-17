## ADDED Requirements

### Requirement: The thread screen shows pill rows and a read-only box for workers

The thread screen SHALL draw the core's `pills` as a row of buttons right above the composer, with the selected pill marked. A tap SHALL open that thread. When the view has `read_only`, the screen SHALL draw the notice and a "Chat with Lead" button in place of the composer. A list row SHALL draw rolled-up running as a grey spinner labelled "Running in subthreads". The demo SHALL have a workflow "Run epic TASK-30" whose subtask lead "Add a pricing page" has a designer and a running implementer.

#### Scenario: Workflow pills open the subtask lead, a worker pill is read-only, and Chat with Lead returns

- **WHEN** the user taps "Try demo"
- **THEN** the thread list shows "Run epic TASK-30" with the mark "Running in subthreads", and no row for `demo-5`, `demo-6` or `demo-7`
- **WHEN** the user opens "Run epic TASK-30"
- **THEN** the pills "Workflow" and "TASK-30.1" show in that order above the composer field, only "Workflow" is selected, and the "TASK-30.1" pill has the value `running-rolled-up`
- **WHEN** the user taps the "TASK-30.1" pill
- **THEN** within 10 seconds the pills "Lead", "Designer" and "Implementer" show in that order above the composer field, only "Lead" is selected, and the "Implementer" pill has the value `running`
- **WHEN** the user taps the "Implementer" pill
- **THEN** within 10 seconds only "Implementer" is selected, the notice "Subagents are read-only. The Lead Agent coordinates with them as necessary." and the "Chat with Lead" button show, and the composer field does not exist
- **WHEN** the user taps "Chat with Lead"
- **THEN** within 10 seconds only "Lead" is selected, the composer field shows, and the notice does not exist
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testTaskPillsAndReadOnlyWorker`

### Requirement: A pill row wider than the screen scrolls on one line

The pill row SHALL stay one line that scrolls sideways, and SHALL never wrap. It SHALL fade any edge that cuts pills off. It SHALL scroll the selected pill into view when the thread opens and when the selection changes. When a pill that needs the user is out of view, a needs-you dot SHALL show at that edge. The demo SHALL have a task whose pills are wider than any iPhone screen: lead "Write the release notes" with a helper "Check every link in the release notes draft" and a helper "Spell check the release notes before they ship" that needs the user.

#### Scenario: An overflowing pill row fades, scrolls the selected pill into view and points to an off-screen needs-you pill

- **WHEN** the user taps "Try demo" and opens "Write the release notes"
- **THEN** the pill row's value is `fade-trailing`, the pill "Lead" is selected and lies inside the window, all pills share one line (the same vertical centre), and the trailing needs-you dot shows while the leading one does not
- **WHEN** the user swipes the pill row to its end and taps the pill "Spell check the release notes before they ship"
- **THEN** within 10 seconds that pill is selected and lies inside the window, the pill row's value is `fade-leading`, and neither needs-you dot shows
- **WHEN** the user taps "Chat with Lead"
- **THEN** within 10 seconds "Lead" is selected and lies inside the window, the pill row's value is `fade-trailing`, and the trailing needs-you dot shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testTaskPillsAndReadOnlyWorker`
