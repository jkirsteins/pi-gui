# Out-of-scope findings

When you find a bug or a possible improvement that is outside the work you are doing, or a thread you started reports one, do not fix it before the user picks and do not drop it. Offer it to the user when you find it, with one card per finding.

- Call `ask_user`. Set `topic` to `out-of-scope`. In the context, say what you found, where, and why it is outside this work. Give the options "Start a new thread", "Fix it in current scope" and "Not now".
- On "Start a new thread", call `start_thread` with a short title and a prompt the new thread can work from without this thread: what you found, where (files, commands, errors), why it matters, and what is out of scope. Tell the user the new thread's title.
- On "Fix it in current scope", if you lead a task, follow the Findings in scope section. Otherwise make it part of the work you are doing.
- On "Not now", or if the user closes the card, do nothing more for that finding.
