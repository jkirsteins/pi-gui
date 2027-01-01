//! The one status mark of a thread row, and the small rules that read it.

/// The status mark a row shows.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mark {
    /// The thread, or one under it, waits for the user.
    Waiting,
    /// A pause is taking effect.
    Pausing,
    /// The user paused the thread.
    UserPaused,
    /// The task has written nothing for a long time.
    Stalled,
    /// The thread, or one under it, runs.
    Running,
    /// A start waits for a free slot.
    Slot,
    /// Paused by load or disk space.
    Paused,
    /// The task is ready for the user.
    Ready,
    /// The task waits on CI checks.
    Ci,
    /// The thread sleeps until a scheduled wake-up.
    Sleeping,
    /// The last run failed.
    Failed,
    /// The thread has an update the user has not seen.
    Unseen,
    /// No mark.
    None,
}

impl Mark {
    /// Every mark, at the number the window knows it by.
    pub const ALL: [Mark; 13] = [
        Mark::Waiting,
        Mark::Pausing,
        Mark::UserPaused,
        Mark::Stalled,
        Mark::Running,
        Mark::Slot,
        Mark::Paused,
        Mark::Ready,
        Mark::Ci,
        Mark::Sleeping,
        Mark::Failed,
        Mark::Unseen,
        Mark::None,
    ];

    /// The number of the mark: its place in [`Mark::ALL`].
    #[must_use]
    pub fn number(self) -> u32 {
        self as u32
    }
}

/// Facts about a thread itself, or about the threads under it, as bits.
///
/// The nested facts use only [`QUESTION`](Self::QUESTION), [`RUNNING`](Self::RUNNING),
/// [`PAUSED_WAIT`](Self::PAUSED_WAIT), [`SLOT_WAIT`](Self::SLOT_WAIT), [`CI`](Self::CI),
/// [`SLEEPING`](Self::SLEEPING) and [`STALLED`](Self::STALLED).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Facts(pub u32);

impl Facts {
    /// A question or prompt is open.
    pub const QUESTION: u32 = 1;
    /// The stage is finished.
    pub const FINISHED: u32 = 1 << 1;
    /// A pause is set.
    pub const PAUSE: u32 = 1 << 2;
    /// The pause comes from the disk, not from the user.
    pub const PAUSE_DISK: u32 = 1 << 3;
    /// The pause is still taking effect.
    pub const PAUSING: u32 = 1 << 4;
    /// A run is going.
    pub const RUNNING: u32 = 1 << 5;
    /// A start waits because of load or disk space.
    pub const PAUSED_WAIT: u32 = 1 << 6;
    /// A start waits for a slot.
    pub const SLOT_WAIT: u32 = 1 << 7;
    /// The title says the task is ready.
    pub const READY: u32 = 1 << 8;
    /// The task is in the merge queue.
    pub const IN_MERGE_QUEUE: u32 = 1 << 9;
    /// The thread waits on CI checks.
    pub const CI: u32 = 1 << 10;
    /// A wake-up is scheduled.
    pub const SLEEPING: u32 = 1 << 11;
    /// The last run failed.
    pub const FAILED: u32 = 1 << 12;
    /// There is an unseen update.
    pub const UNSEEN: u32 = 1 << 13;

    /// A task member whose lead waits on CI checks.
    pub const TASK_CI: u32 = 1 << 14;

    /// The task is stalled.
    pub const STALLED: u32 = 1 << 15;

    /// The facts with [`CI`](Self::CI) set for a sleeping task member whose lead waits on CI.
    /// Apply it to each thread before joining the facts of several threads.
    #[must_use]
    pub fn settled(self) -> Self {
        self.with(
            Self::CI,
            self.has(Self::SLEEPING) && self.has(Self::TASK_CI),
        )
    }

    /// Whether any of `bits` is set.
    #[must_use]
    pub fn has(self, bits: u32) -> bool {
        self.0 & bits != 0
    }

    /// The same facts with `bits` set when `on`.
    #[must_use]
    pub fn with(self, bits: u32, on: bool) -> Self {
        if on { Self(self.0 | bits) } else { self }
    }
}

/// The mark of a row, and whether it comes only from threads under it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct RowMark {
    /// The mark.
    pub mark: Mark,
    /// Whether the row's own thread has no part in it.
    pub rolled_up: bool,
}

/// The one mark of a row. First match wins: own question, nested question (not for a finished
/// row), the thread's own pause, own stall, nested stall (neither for a finished row), own run, a start waiting at the turn gate, ready (not while in
/// the merge queue), nested run, nested turn-gate wait, own CI wait, own sleep, nested CI wait,
/// nested sleep, own failure, own unseen update.
#[must_use]
pub fn thread_mark(own: Facts, nested: Facts) -> RowMark {
    let own = own.settled();
    let mine = |mark| RowMark {
        mark,
        rolled_up: false,
    };
    let below = |mark| RowMark {
        mark,
        rolled_up: true,
    };
    if !own.has(Facts::FINISHED) {
        if own.has(Facts::QUESTION) {
            return mine(Mark::Waiting);
        }
        if nested.has(Facts::QUESTION) {
            return below(Mark::Waiting);
        }
    }
    if own.has(Facts::PAUSE) {
        return mine(if own.has(Facts::PAUSING) {
            Mark::Pausing
        } else if own.has(Facts::PAUSE_DISK) {
            Mark::Paused
        } else {
            Mark::UserPaused
        });
    }
    if !own.has(Facts::FINISHED) {
        if own.has(Facts::STALLED) {
            return mine(Mark::Stalled);
        }
        if nested.has(Facts::STALLED) {
            return below(Mark::Stalled);
        }
    }
    if own.has(Facts::RUNNING) {
        return mine(Mark::Running);
    }
    if own.has(Facts::PAUSED_WAIT) {
        return mine(Mark::Paused);
    }
    if own.has(Facts::SLOT_WAIT) {
        return mine(Mark::Slot);
    }
    // A task in the merge queue waits for the queue, not for the user.
    if own.has(Facts::READY) && !own.has(Facts::IN_MERGE_QUEUE) {
        return mine(Mark::Ready);
    }
    if nested.has(Facts::RUNNING) {
        return below(Mark::Running);
    }
    if nested.has(Facts::PAUSED_WAIT) {
        return below(Mark::Paused);
    }
    if nested.has(Facts::SLOT_WAIT) {
        return below(Mark::Slot);
    }
    if own.has(Facts::CI) {
        return mine(Mark::Ci);
    }
    if own.has(Facts::SLEEPING) {
        return mine(Mark::Sleeping);
    }
    if nested.has(Facts::CI) {
        return below(Mark::Ci);
    }
    if nested.has(Facts::SLEEPING) {
        return below(Mark::Sleeping);
    }
    if own.has(Facts::FAILED) {
        return mine(Mark::Failed);
    }
    mine(if own.has(Facts::UNSEEN) {
        Mark::Unseen
    } else {
        Mark::None
    })
}

/// Whether a stage label names a finished task.
#[must_use]
pub fn is_finished_stage(stage: &str) -> bool {
    matches!(stage, "Done" | "Merged" | "Closed")
}

/// The stage a thread's row shows. A merged pull request shows "Merged"; a task in the merge queue
/// shows "Queued", because "Ready" would say that it waits for the user. A workflow row shows only
/// a finished stage: each subtask has its own stage.
#[must_use]
pub fn shown_stage(stage: &str, merged: bool, queued: bool, workflow: bool) -> Option<&str> {
    if is_finished_stage(stage) {
        Some(stage)
    } else if workflow {
        None
    } else if merged {
        Some("Merged")
    } else if queued {
        Some("Queued")
    } else {
        Some(stage)
    }
}

/// Whether a thread has a row of its own at the top of a list: it is no task member and is not
/// nested under another row.
#[must_use]
pub fn has_top_row(task_member: bool, nested: bool) -> bool {
    !task_member && !nested
}

/// What a folded folder says about its rows.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Activity {
    /// A row waits for the user.
    pub waiting: bool,
    /// A row runs.
    pub running: bool,
    /// How many rows wait or run.
    pub count: u32,
}

/// The activity of rows with these marks.
#[must_use]
pub fn folder_activity(marks: impl IntoIterator<Item = Mark>) -> Activity {
    let mut activity = Activity::default();
    for mark in marks {
        match mark {
            Mark::Waiting => activity.waiting = true,
            Mark::Running | Mark::Stalled => activity.running = true,
            _ => continue,
        }
        activity.count += 1;
    }
    activity
}

/// The earliest of some ISO 8601 times.
#[must_use]
pub fn earliest<'a>(times: impl IntoIterator<Item = &'a str>) -> Option<&'a str> {
    times.into_iter().min()
}

/// A thread under a row, as the rolled-up text reads it.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Worker {
    /// The thread runs.
    pub running: bool,
    /// The backlog subtask a workflow lead works on, with its place in the sort order.
    pub task: Option<(u32, String)>,
    /// The worker role, as a place in the list of role labels.
    pub role: Option<usize>,
    /// The threads under this one.
    pub children: Vec<Worker>,
}

impl Worker {
    fn any_running(&self) -> bool {
        self.children
            .iter()
            .any(|child| child.running || child.any_running())
    }
}

/// Names who works under a row: the subtasks, then the roles in the order of `role_labels`, then
/// the helpers. `None` when nobody works.
#[must_use]
pub fn rolled_up_workers(workers: &[Worker], role_labels: &[String]) -> Option<String> {
    fn visit(
        worker: &Worker,
        tasks: &mut Vec<(u32, String)>,
        roles: &mut Vec<usize>,
        helpers: &mut u32,
    ) {
        if let Some(task) = &worker.task {
            if (worker.running || worker.any_running()) && !tasks.iter().any(|t| t.1 == task.1) {
                tasks.push(task.clone());
            }
            return;
        }
        if worker.running {
            match worker.role {
                Some(role) => roles.push(role),
                None => *helpers += 1,
            }
        }
        for child in &worker.children {
            visit(child, tasks, roles, helpers);
        }
    }
    let mut tasks = Vec::new();
    let mut roles = Vec::new();
    let mut helpers = 0;
    for worker in workers {
        visit(worker, &mut tasks, &mut roles, &mut helpers);
    }
    tasks.sort_by_key(|task| task.0);
    let mut parts: Vec<String> = tasks.into_iter().map(|task| task.1).collect();
    parts.extend(
        role_labels
            .iter()
            .enumerate()
            .filter(|(index, _)| roles.contains(index))
            .map(|(_, label)| label.clone()),
    );
    match helpers {
        0 => {}
        1 => parts.push("1 helper".to_owned()),
        n => parts.push(format!("{n} helpers")),
    }
    (!parts.is_empty()).then(|| parts.join(", "))
}
