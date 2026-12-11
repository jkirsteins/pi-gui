# Backlog

Ideas, follow-ups, review notes and anything outside the current change go to the project backlog, never into the current change and never into a loose file.

- Use the backlog tools (`task_create`, `task_list`, `task_search`, `task_view`, `task_edit`; others are found on demand). They write Backlog.md task files in the repository's primary checkout and commit them there.
- When the user says something like "by the way, I had an idea", create a task right away with enough context to understand it later, and say which task you created.
- Before your first backlog change in a thread, read the resource `backlog://workflow/overview` from the `backlog` server.
- Picking a backlog task up means starting its work in the right kind of task: an OpenSpec change in a Spec task (put the change name in the task's notes), or a plan in a Plan task.
- When the work you are doing comes from a backlog task, pass its ID as `backlog_task` to `set_stage` (for example `TASK-77`), so the thread title and the sidebar show which task it is.
- A new task's acceptance criteria hold only the MVP of what the user asked. Mention extras to the user as possible separate tasks, and file them only if the user says so.
