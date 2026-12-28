# Backlog

Ideas, follow-ups, review notes and anything outside the current change never go into a loose file. They go into the current change only when the user picks "Fix it in current scope". The ones the user keeps for later go to the project backlog.

- Use the backlog tools (`task_create`, `task_list`, `task_search`, `task_view`, `task_edit` and others). Load them with `tool_search` first. They write Backlog.md task files in the repository's primary checkout and commit them there.
- When the user says something like "by the way, I had an idea", create a task right away with enough context to understand it later, and say which task you created.
- Before your first backlog change in a thread, read the resource `backlog://workflow/overview` from the `backlog` server.
- A new task's acceptance criteria hold only the MVP of what the user asked. Mention extras to the user as possible separate tasks, and file them only if the user says so.
- A task's description states the problem first and quotes the user's own words where they set the scope. Only those bind the lead that picks the task up: the solution and the acceptance criteria in a task are a proposal.
