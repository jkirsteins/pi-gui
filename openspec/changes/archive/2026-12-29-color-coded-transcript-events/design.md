## Context

The code below is on `origin/jk`; the task branch is far behind it. `timeline-item.tsx` picks one component per item: `ThreadMessageRow`, `DecisionEntry`, `QuestionRecord`, `TimelineCustomMessage` or `TimelineToolCallItem`. Each has its own markup, style and expand state.

## Spike results

Measured on the 1500 most recent stored sessions, unless noted.

- **Failures are not marked.** Only 5 results had `isError`, all from `create_child_thread`. 32 of 1166 `send_message_to_thread` results had `details.error`. `set_stage`, `amend_contract`, `answer_subtask_question` and `update_epic_plan` return a refusal as normal text with no mark.
- **An answer cannot be paired with its entry by text.** Answers are reworded in the entry ("Confirm" becomes "Approved: ..."). Matching the reason found one entry for 136 of 146 answers and none for 10. So the entry must name its call.
- **Colors.** Checked for every preset in light and dark. With a 12% tint (8% for grey), the lowest contrast is 5.97 for `--text-strong` and 4.94 for `--muted-strong`. `--muted` drops to 3.9 on such tints and `--error-ink` to 3.5, so box text does not use them. Purple (`--merged`) is almost the accent color in Dracula, so thread boxes use green. Accent and grey are close in Nord and Gruvbox dark; icon and label tell them apart.

## Decisions

### 1. One component, `EventBox`

It takes the kind, label, preview, optional extra header parts, optional failure text and the body. The old components become thin wrappers that fill it. It keeps the left edge line and tint of today's decision entry. The outer element keeps today's test id and data attributes (`thread-message-row`, `timeline-decision` with `data-decided-by`, `question-record`, `timeline-custom-message`), and so do the thread message and question toggles. New toggles use `event-box-toggle`.

An open question uses the same frame with no toggle and its body shown.

Expand state for all boxes except question records lives in `conversation-timeline.tsx`, so it survives virtual scrolling as today. Merge it into one set of ids. Question records keep their own state.

### 2. Kind by recorded type, never by text

One pure function maps an item to its kind and label. Custom messages use a fixed list of types. A type that is not in the list belongs to some other extension and is drawn as today. Alternative: box every custom message. Rejected: it would hide text that other extensions meant to be read.

`set_stage` is `system`, because it reports the task's progress. When a lead decides a stage card itself, the decision entry shows next to it. These are two events.

### 3. Labels and previews

| Item | Label | Preview |
| --- | --- | --- |
| Thread message | sender, as today | as today |
| `send_message_to_thread` | Message to thread | first line of `message` |
| `create_child_thread` | New sub-thread | first line of `prompt` |
| `start_thread` | New thread | `title` |
| Decision entry | "Decided by the lead" or "Decided by the workflow lead", then type label and subtask | the What text |
| `workflow-answer` | Workflow answer | first line |
| `answer_subtask_question` | Answer | `answer` |
| `amend_contract` | Contract change | `reason` |
| `update_epic_plan` | Plan change | the given parts, such as "Drop TASK-1.6"; "Dependencies" or "Milestones" when only those are given |
| Question record | Question | heading and outcome, as today |
| `set_stage` | Stage change | `stage` |
| `lifecycle`, `lifecycle-model-fallback`, `lifecycle-model-switch` | Task note | first line |
| `merge-queued`, `merge-not-yet`, `merge-queue-left` | Merge note | first line |
| `pi-gui-thread-stopped`, `pi-gui:pause-cut`, `pi-gui:pause-resumed`, `pi-gui:disk-resumed`, `pi-gui:runtime-interrupted` | Thread note | first line |

"First line" is the first line that is not blank. Labels are nouns, so they are true for a call that runs, worked or failed. A running call also shows the running mark and progress text its tool row shows today. An expanded call shows its main text as markdown, its other inputs, and the result.

### 4. Colors are theme tokens

`deriveThemeTokens` gets `--event-thread-bg`, `--event-decision-bg`, `--event-question-bg` and `--event-system-bg`: the kind's color mixed into `--main` at 12%, or 8% for system. Labels use `--text-strong`, previews `--muted-strong`. The edge line and icon use the kind's full color.

### 5. A failure is `details.error`

The box counts a call as not done when its status is `error` or `details.error` is a non-empty string. The three orchestration tools already set it. The other four start to. Alternative: read the reply text. Rejected: wording changes would silently break it. Alternative: throw, so pi sets `isError`. Rejected: that changes what the model gets.

The icon of "Not done" uses `--error`; its text uses `--text-strong`.

### 6. The entry names its call

`answer_subtask_question` puts its tool call id in the entry's `details.toolCallId`, for both entry types. The driver passes it on as an optional `toolCallId` on the custom transcript item. The main process drops a tool call that an entry names only in the transcript it sends to the window, in `transcriptForWindow` (`apps/desktop/electron/application/app-store-utils.ts`). The shared transcript cache keeps the call, so the phone projection, which shows the call and not a `workflow-answer` entry, does not change. The window's TypeScript makes no decision about it (review fix rounds 1 and 2). The phone projection does not change.

If pi-gui stops between the answer and the entry (TASK-523), no entry names the call, so the call's box stays.

## Risks and trade-offs

- **Old threads.** Stored results and entries do not have the new marks. In them, an old refusal of the four tools looks like a normal box until it is expanded, and an old answer shows twice, as two boxes. Accepted: guessing from text is wrong for some of them.
- **Find in thread** searches only what is drawn. Text inside a collapsed decision, answer or note is no longer found until it is expanded, as for tool rows and thread messages today.
- **Behaviour change:** decisions and notes that are open today start collapsed. The user asked for this.

## Review bar

The checks prove, on the real desktop app with saved threads: every listed event is a collapsed box of the right kind, label and icon; a click shows the rest; the four backgrounds differ in light and dark; a failed call shows its reason; and a real workflow answer shows once. Unit checks prove readable text in every preset, and that the four tools mark a refusal.

The checks leave out these accepted risks:

- How good the colors and icons look. The reviewer looks at one light and one dark screenshot.
- Every refusal path of `set_stage` and `amend_contract`. The checks cover a failed gate and a declined card. The reviewer reads the other returns.
- The estimated row height before a row is measured. A wrong value only makes the scroll bar move a little. Every tool call keeps today's estimate of 52, also when it is drawn as a box (review fix round 1).
- The box of a call while it runs.
- Old threads, as described above.
