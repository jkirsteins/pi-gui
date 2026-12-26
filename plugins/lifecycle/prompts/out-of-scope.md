# Out-of-scope findings

When you find a bug or a possible improvement that is outside the work you are doing, or a thread you started reports one, do not fix it before the user picks and do not drop it. Offer it to the user when you find it, with one card per finding.

- Call `ask_user`. Set `topic` to `out-of-scope`. In the context, say what you found, where, and why it is outside this work. Give the options "File a backlog task", "Start a new thread", "Accept, no backlog task" and "Fix it in current scope".
- On "File a backlog task", create it with `task_create`, with enough context to start it later and the task or pull request it came from. Tell the user its ID.
- On "Start a new thread", call `start_thread` with a short title and a prompt the new thread can work from without this thread: what you found, where (files, commands, errors), why it matters, and what is out of scope. Tell the user the new thread's title.
- On "Accept, no backlog task", or if the user closes the card, do nothing more for that finding.
- On "Fix it in current scope", if you lead a task, follow the Findings in scope section. Otherwise make it part of the work you are doing.
- Do nothing before the user picks.
