## REMOVED Requirements

### Requirement: A task has a kind

**Reason**: Plan is removed. Every lifecycle task is what a Spec task was, so a task has no kind, no `pi-gui-task-kind` flag and no `switch_task_kind` tool.

**Migration**: None. A saved task state with `kind: "plan"` reads as a normal task. The light path is now a Freeform thread, chosen when the thread starts (capability `thread-process`).

### Requirement: A new task takes its kind from the thread's start flag

**Reason**: Plan is removed. Every lifecycle task is what a Spec task was, so a task has no kind, no `pi-gui-task-kind` flag and no `switch_task_kind` tool.

**Migration**: None. A saved task state with `kind: "plan"` reads as a normal task. The light path is now a Freeform thread, chosen when the thread starts (capability `thread-process`).

### Requirement: The kind is shown to agents and to the user

**Reason**: Plan is removed. Every lifecycle task is what a Spec task was, so a task has no kind, no `pi-gui-task-kind` flag and no `switch_task_kind` tool.

**Migration**: None. A saved task state with `kind: "plan"` reads as a normal task. The light path is now a Freeform thread, chosen when the thread starts (capability `thread-process`).

### Requirement: Only the user switches a task's kind

**Reason**: Plan is removed. Every lifecycle task is what a Spec task was, so a task has no kind, no `pi-gui-task-kind` flag and no `switch_task_kind` tool.

**Migration**: None. A saved task state with `kind: "plan"` reads as a normal task. The light path is now a Freeform thread, chosen when the thread starts (capability `thread-process`).

### Requirement: A task switched in design reaches build

**Reason**: Plan is removed. Every lifecycle task is what a Spec task was, so a task has no kind, no `pi-gui-task-kind` flag and no `switch_task_kind` tool.

**Migration**: None. A saved task state with `kind: "plan"` reads as a normal task. The light path is now a Freeform thread, chosen when the thread starts (capability `thread-process`).

### Requirement: Threads that started before a switch follow the new kind

**Reason**: Plan is removed. Every lifecycle task is what a Spec task was, so a task has no kind, no `pi-gui-task-kind` flag and no `switch_task_kind` tool.

**Migration**: None. A saved task state with `kind: "plan"` reads as a normal task. The light path is now a Freeform thread, chosen when the thread starts (capability `thread-process`).
