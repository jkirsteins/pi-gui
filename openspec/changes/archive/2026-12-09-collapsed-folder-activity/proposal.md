## Why

In the desktop sidebar, a folder (workspace) row can be collapsed when threads are grouped by folder. A collapsed folder hides its thread rows. The user then cannot see whether a thread in that folder waits for their answer or is still working. They want a quiet sign on the collapsed folder row itself, shown through the folder name text, without extra spinners.

## What Changes

- **Amber name for waiting work.** When a collapsed folder holds a thread that waits for the user's answer, the folder name text turns amber. The amber is the same color as the waiting dot on a thread row (`--status-warning`).
- **Pulsing name for running work.** When a collapsed folder holds a running thread, the folder name text slowly fades in and out. No spinner is added.
- **Both at once.** When one thread waits and another runs, the name is amber and pulses.
- **Active thread count.** A small muted number right after the folder name, on the same line, shows how many of the folder's threads are waiting or running. It shows only when that number is above zero.
- **Same thread states as the thread rows.** A thread counts as waiting or running when its own sidebar mark would be "waiting" or "running". So a lead whose worker runs counts once, and a finished task ("[Done]", "[Merged]", "[Closed]") never counts as waiting. Ready, failed and unseen threads do not count.
- **Only while collapsed.** An expanded folder looks exactly as today. An idle collapsed folder looks exactly as today.
- **Reduced motion.** When the system asks for reduced motion, the name does not pulse. The amber color and the count still show.
- **Experimental switch, off by default.** Settings > Experimental features gets a switch "Show activity on collapsed folders". While it is off, collapsed folders look exactly as today. The choice is kept across app restarts.

Out of scope: the time-grouped sidebar (it has no collapsible folders), pinned threads (they show in the Pinned section, not under their folder), and any change to thread rows.

## Capabilities

### New Capabilities

- `collapsed-folder-activity`: a collapsed folder row shows whether its threads wait or run, behind an experimental switch.

### Modified Capabilities

None.

## Impact

- `apps/desktop/src/features/threads/thread-groups.ts`: new pure function `folderActivity()` built on `threadIndicator()`.
- `apps/desktop/src/features/threads/folder-activity-preference.ts` (new): the renderer-only switch, stored in `localStorage`, like the spec layout preference.
- `apps/desktop/src/features/threads/sidebar.tsx`: the folder row reads the switch and the activity, sets data attributes and draws the count.
- `apps/desktop/src/styles/sidebar.css`: amber name, pulse animation, count style, reduced-motion rule.
- `apps/desktop/src/features/settings/settings-experimental-section.tsx`, `settings-sections.tsx`, `apps/desktop/src/i18n/messages/en.ts`: the new switch, its search keywords and its English copy.
- No main-process, IPC or persisted-state change.
