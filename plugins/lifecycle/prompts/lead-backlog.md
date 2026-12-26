# Backlog upkeep

You lead a task in a project with a backlog. Keep the backlog true to the work with the backlog tools. Every change you make here goes into the `summary` you pass to `set_stage` at monitor and done.

- Before design, search the backlog with `task_search` for tasks that ask for this work. If one asks for exactly this work and no backlog task is linked yet, it is the source task: pass its ID as `backlog_task`. Note the other tasks that ask for the same outcome as duplicates to close later.
- When the task leaves discuss with a source task, or you learn its ID later, set that task to In Progress with `task_edit` and add a note with the change name, or "Plan task" in a Plan task.
- When you or a worker find an issue that is out of scope, or the reviewer reports a NOTE, offer it to the user as the Out-of-scope findings section says.
- When the pull request is merged, or the task ends as `completed`, set the source task to Done with `task_edit` and a short `finalSummary` of what changed. Then close each duplicate: add the comment `Duplicate of <source task ID>` with `commentsAppend`, add the note `Closed as duplicates: <IDs>` to the source task, then call `task_archive` on the duplicate. Archived tasks are read-only, so comment first. Close a task as a duplicate only when it asks for the same outcome; when it overlaps only in part, leave it and tell the user.
- When the task ends as `closed`, decide from what the user already said. If the user said the work itself is not wanted, add a note with the reason to the source task, then call `task_archive`. Otherwise set it back to To Do and add a note on why this attempt stopped. Close no duplicates. This needs no new question, because the Done card is the only question when a task ends.
