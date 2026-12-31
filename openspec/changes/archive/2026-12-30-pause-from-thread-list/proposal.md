## Why

On the phone the thread list can only archive a thread. To pause a thread the user must go to the Mac, open the thread and use its header. The phone does not even show that a thread is paused. On the Mac, too, a thread must be open before the user can pause it.

The user chose "Phone slide + Mac right-click menu". There is no backlog task.

## What Changes

- Phone: a slide to the right on a thread gives Pause or Resume. A full slide runs it at once. A long press gives the same action. There is no question.
- Phone: pausing and paused threads show a mark, in the list and under the title of the open thread. The mark changes at the tap.
- Phone: when the desktop refuses, the project's header shows why, as for Archive.
- Mac: the thread menu gets "Pause thread" and "Resume thread". This is one menu, so they are in the right-click menu, the header's menu and the command palette.
- A thread paused by a full disk offers "Resume anyway" on the phone and "Resume thread anyway" in the Mac's menu. The Mac's header says "Resume anyway" today.
- The protocol goes to version 19, with two thread actions and two optional thread fields. Older phones and desktops keep working. They get no pause.

Not in this change: a swipe on the Mac; restore, pin, rename and mark read on the phone; Pause all, Resume all and Stop now on the phone; a pause button in the phone's open thread; pause marks on the pills of a task; any change to how pausing works, except one fault: a Resume whose run cannot start now fails and keeps the pause, on the Mac too. Before, it lost the pause with no message.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ios-app`: the leading swipe action, the long-press entry and the marks.
- `remote-client-core`: the pause marks, the offered action, and what shows between the tap and the answer.
- `remote-protocol`: version 19 with `pause` and `resume`.
- `desktop-remote-api`: the desktop sends the pause of each thread and takes the two commands.
- `shared-client-core`: one rule for which pause action a thread offers.
- `thread-pause`: the thread menu also offers Pause and Resume.

## Impact

- Rust: `crates/pi-client-core`, `crates/pi-client-wasm`, `crates/pi-remote-protocol`, `crates/pi-remote-core`, the fake desktop in `crates/pi-remote-node`.
- Desktop: the thread menu, the sidebar row's action feedback, the phone projection, commands and validation, and their wiring in `main.ts`.
- iOS: `ThreadListView.swift`, `ThreadRowView.swift` and the other switches over the marks.
