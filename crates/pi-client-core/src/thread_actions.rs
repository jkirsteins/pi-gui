//! The rules of the thread and project actions: what is offered, when a click does nothing,
//! what the user is asked, and what shows before the desktop answers.

use crate::thread_tree::ThreadRef;
use crate::workflow_order::is_space;

// ---------------------------------------------------------------- small rules

/// Stop is for a running thread that no other thread leads.
#[must_use]
pub fn can_stop(running: bool, led: bool) -> bool {
    running && !led
}

/// Fork is for a thread that is not running.
#[must_use]
pub fn can_fork(running: bool) -> bool {
    !running
}

/// Whether a typed name is a change, compared unit by unit. The surface trims it first.
#[must_use]
pub fn name_changes<T: PartialEq>(current: &[T], next: &[T]) -> bool {
    !next.is_empty() && next != current
}

/// A typed name as the desktop saves it.
#[must_use]
pub fn trim_name(name: &str) -> &str {
    name.trim_matches(is_space)
}

/// A thread that is not done asks before it archives.
#[must_use]
pub fn archive_asks(finished: bool) -> bool {
    !finished
}

/// What a question is about.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Question {
    /// Archiving a thread that is not done.
    Archive,
    /// Removing a git worktree.
    RemoveWorktree,
    /// Removing a project, asked in the desktop window.
    RemoveFromSidebar,
    /// Removing a project, asked on the phone.
    RemoveFromApp,
}

/// The text of a question about the thing called `name`.
#[must_use]
pub fn question(kind: Question, name: &str) -> String {
    match kind {
        Question::Archive => format!("Archive \"{name}\"? It is not done."),
        Question::RemoveWorktree => {
            format!("Remove worktree {name}? This removes the git worktree from disk.")
        }
        Question::RemoveFromSidebar => {
            format!("Remove {name} from the sidebar? This will not delete any files.")
        }
        Question::RemoveFromApp => {
            format!("Remove {name} from the desktop app? This will not delete any files.")
        }
    }
}

/// A change to an ordered list of keys: drop every entry equal to `drop`, then insert `insert`
/// at `at`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct OrderEdit {
    /// The key that leaves the list.
    pub drop: String,
    /// Where the keys go in what is left.
    pub at: usize,
    /// The keys that go in.
    pub insert: Vec<String>,
}

/// A pinned thread goes first in the pinned order; an unpinned one leaves it.
#[must_use]
pub fn pin_order_edit(key: &str, pinned: bool) -> OrderEdit {
    OrderEdit {
        drop: key.to_owned(),
        at: 0,
        insert: pinned.then(|| key.to_owned()).into_iter().collect(),
    }
}

/// The list after `edit`.
#[must_use]
pub fn apply_order_edit(order: Vec<String>, edit: &OrderEdit) -> Vec<String> {
    let mut kept: Vec<String> = order
        .into_iter()
        .filter(|entry| *entry != edit.drop)
        .collect();
    let at = edit.at.min(kept.len());
    kept.splice(at..at, edit.insert.iter().cloned());
    kept
}

/// The pinned order after `key` is pinned or unpinned: a pinned thread goes first.
#[must_use]
pub fn pinned_order(order: Vec<String>, key: &str, pinned: bool) -> Vec<String> {
    apply_order_edit(order, &pin_order_edit(key, pinned))
}

// ---------------------------------------------------------------- pause

/// What a thread's pause action reads.
#[allow(
    clippy::struct_excessive_bools,
    reason = "each flag is a separate fact"
)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct PauseFacts {
    /// It can be paused.
    pub available: bool,
    /// Its tree is paused.
    pub paused: bool,
    /// Its tree is pausing.
    pub pausing: bool,
    /// Another thread's pause holds it.
    pub child: bool,
    /// A full disk paused it, and the disk is still full.
    pub disk: bool,
}

/// The pause action a thread offers.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PauseAction {
    /// Pause its tree.
    Pause,
    /// Resume its tree.
    Resume,
    /// Resume although the disk is still full.
    ResumeAnyway,
}

/// The pause action a thread offers, or none.
#[must_use]
pub fn pause_action(facts: PauseFacts) -> Option<PauseAction> {
    if facts.pausing || facts.child {
        None
    } else if facts.paused {
        Some(if facts.disk {
            PauseAction::ResumeAnyway
        } else {
            PauseAction::Resume
        })
    } else {
        facts.available.then_some(PauseAction::Pause)
    }
}

// ---------------------------------------------------------------- the menu

/// What a thread's menu reads.
#[allow(
    clippy::struct_excessive_bools,
    reason = "each flag is a separate fact"
)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct ThreadFlags {
    /// The user archived it.
    pub archived: bool,
    /// The user pinned it.
    pub pinned: bool,
    /// It has an update the user has not seen.
    pub unseen: bool,
    /// A task's worker or helper, which has no sidebar row to rename.
    pub task_member: bool,
    /// Its worktree was removed: it cannot be restored.
    pub worktree_removed: bool,
    /// It has a scheduled task that is not completed.
    pub scheduled: bool,
    /// The pause action it offers.
    pub pause: Option<PauseAction>,
}

/// An entry of a thread's menu.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MenuEntry {
    /// Rename the thread.
    Rename,
    /// Restore an archived thread.
    Restore,
    /// Pin the thread.
    Pin,
    /// Unpin the thread.
    Unpin,
    /// Archive the thread.
    Archive,
    /// Pause the thread's tree.
    Pause,
    /// Resume the thread's tree.
    Resume,
    /// Resume although the disk is still full.
    ResumeAnyway,
    /// Mark it as read.
    MarkRead,
    /// Add a scheduled task.
    AddScheduledTask,
    /// Edit the scheduled task.
    EditScheduledTask,
    /// Copy the session ID.
    CopyId,
}

/// The archive or restore button of a thread's row; none for a thread that cannot be restored.
#[must_use]
pub fn row_button(archived: bool, worktree_removed: bool) -> Option<MenuEntry> {
    if !archived {
        return Some(MenuEntry::Archive);
    }
    (!worktree_removed).then_some(MenuEntry::Restore)
}

/// The entries of a thread's menu, in order.
#[must_use]
pub fn thread_menu(flags: ThreadFlags) -> Vec<MenuEntry> {
    let mut entries = Vec::new();
    if !flags.task_member {
        entries.push(MenuEntry::Rename);
    }
    let button = row_button(flags.archived, flags.worktree_removed);
    if flags.archived {
        entries.extend(button);
    } else {
        entries.push(if flags.pinned {
            MenuEntry::Unpin
        } else {
            MenuEntry::Pin
        });
        entries.extend(button);
        entries.extend(flags.pause.map(|action| match action {
            PauseAction::Pause => MenuEntry::Pause,
            PauseAction::Resume => MenuEntry::Resume,
            PauseAction::ResumeAnyway => MenuEntry::ResumeAnyway,
        }));
    }
    if flags.unseen {
        entries.push(MenuEntry::MarkRead);
    }
    entries.push(if flags.scheduled {
        MenuEntry::EditScheduledTask
    } else {
        MenuEntry::AddScheduledTask
    });
    entries.push(MenuEntry::CopyId);
    entries
}

// ---------------------------------------------------------------- the selection

/// What the window has selected, and the view it shows.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Selection {
    /// The selected project or worktree.
    pub workspace: Option<String>,
    /// The selected thread.
    pub session: Option<String>,
    /// The view.
    pub view: Option<String>,
}

const THREADS: &str = "threads";
const NEW_THREAD: &str = "new-thread";

impl Selection {
    fn of(workspace: &str, session: &str, view: &str) -> Self {
        Self {
            workspace: Some(workspace.to_owned()),
            session: Some(session.to_owned()),
            view: Some(view.to_owned()),
        }
    }

    fn workspace_text(&self) -> &str {
        self.workspace.as_deref().unwrap_or_default()
    }

    fn session_text(&self) -> &str {
        self.session.as_deref().unwrap_or_default()
    }

    fn is_on(&self, thread: &ThreadRef) -> bool {
        self.workspace.as_deref() == Some(thread.workspace.as_str())
            && self.session.as_deref() == Some(thread.session.as_str())
    }

    /// The same selection on the threads view.
    fn on_threads(&self) -> Self {
        Self::of(self.workspace_text(), self.session_text(), THREADS)
    }
}

/// A thread the next selection may go to.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Candidate {
    /// The session ID.
    pub id: String,
    /// Archived, or being archived.
    pub gone: bool,
    /// The place of its last update; a later time has a higher place.
    pub updated: u32,
    /// The place of its title.
    pub title: u32,
}

/// A project or worktree, as far as the next selection reads it.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Folder {
    /// The workspace ID.
    pub id: String,
    /// Whether it is a worktree.
    pub worktree: bool,
    /// The project of a worktree.
    pub root: Option<String>,
    /// A worktree that was removed; it goes with its project.
    pub removed: bool,
    /// The threads.
    pub sessions: Vec<Candidate>,
}

/// Where the window goes after the user archives a thread and its family: the New thread screen
/// of `root` when the thread on screen was one of them, else it stays.
#[must_use]
pub fn selection_after_family(
    current: &Selection,
    archived: &[ThreadRef],
    root: &str,
) -> Selection {
    if archived.iter().any(|thread| current.is_on(thread)) {
        Selection::of(root, "", NEW_THREAD)
    } else {
        current.on_threads()
    }
}

/// Where the window goes after one thread, with no family, is archived: the next thread of its
/// project, or the New thread screen of the root project when none is left. A worktree whose root
/// project is not in the app counts as the project.
#[must_use]
pub fn selection_after_archiving(
    current: &Selection,
    folders: &[Folder],
    target: &ThreadRef,
) -> Selection {
    let unchanged = current.on_threads();
    if !current.is_on(target) {
        return unchanged;
    }
    let Some(folder) = folders.iter().find(|folder| folder.id == target.workspace) else {
        return unchanged;
    };
    let root = match &folder.root {
        Some(root) if folder.worktree => root,
        _ => &folder.id,
    };
    let mut candidates: Vec<(&str, &Candidate)> = folders
        .iter()
        .filter(|folder| folder.id == *root || folder.root.as_ref() == Some(root))
        .flat_map(|folder| {
            folder
                .sessions
                .iter()
                .filter(|session| {
                    !session.gone && (session.id != target.session || folder.id != target.workspace)
                })
                .map(|session| (folder.id.as_str(), session))
        })
        .collect();
    candidates.sort_by(|left, right| {
        let own = |folder: &str| folder != target.workspace;
        own(left.0)
            .cmp(&own(right.0))
            .then_with(|| right.1.updated.cmp(&left.1.updated))
            .then_with(|| left.1.title.cmp(&right.1.title))
    });
    // A worktree whose root project left the app stands as its own project.
    let project = if folders.iter().any(|folder| folder.id == *root) {
        root
    } else {
        &folder.id
    };
    candidates.first().map_or_else(
        || Selection::of(project, "", NEW_THREAD),
        |(folder, session)| Selection::of(folder, &session.id, THREADS),
    )
}

/// Where the window goes when `target` and `family` are archived.
#[must_use]
pub fn selection_after_archive(
    current: &Selection,
    folders: &[Folder],
    target: &ThreadRef,
    family: &[ThreadRef],
) -> Selection {
    let mut next = if family.is_empty() {
        selection_after_archiving(current, folders, target)
    } else {
        let root = folders
            .iter()
            .find(|folder| folder.id == target.workspace)
            .and_then(|folder| folder.root.as_deref())
            .unwrap_or(&target.workspace);
        let archived: Vec<ThreadRef> = std::iter::once(target).chain(family).cloned().collect();
        selection_after_family(current, &archived, root)
    };
    if current.view.as_deref() == Some(NEW_THREAD) {
        next.view = Some(NEW_THREAD.to_owned());
    }
    next
}

/// Like [`selection_after_archive`], but `None` when the window moved while the archive was held.
/// The starts are the new threads shown before the desktop knows them.
#[must_use]
pub fn selection_after_held_archive(
    before: &Selection,
    before_start: Option<&str>,
    current: &Selection,
    current_start: Option<&str>,
    folders: &[Folder],
    target: &ThreadRef,
    family: &[ThreadRef],
) -> Option<Selection> {
    let moved = current.workspace_text() != before.workspace_text()
        || current.session_text() != before.session_text()
        || current.view != before.view
        || current_start.unwrap_or_default() != before_start.unwrap_or_default();
    (!moved).then(|| selection_after_archive(current, folders, target, family))
}

// ---------------------------------------------------------------- removals

/// What a removal takes out.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RemovalKind {
    /// A project.
    Project,
    /// A worktree's own folder.
    Worktree,
}

/// The folders a removal drops and where the window goes, worked out once at the click.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Removal {
    /// The workspaces that leave the list.
    pub folders: Vec<String>,
    /// The selection at the click.
    pub before: Selection,
    /// Where it goes.
    pub next: Selection,
}

/// What removing `folder` shows early; `None` for a worktree whose project is listed, which the
/// desktop keeps under the project.
#[must_use]
pub fn removal(
    kind: RemovalKind,
    folder: &str,
    folders: &[Folder],
    current: &Selection,
) -> Option<Removal> {
    let target = folders.iter().find(|entry| entry.id == folder)?;
    let dropped = |entry: &Folder| {
        entry.id == folder
            || (kind == RemovalKind::Project
                && entry.removed
                && entry.root.as_deref() == Some(folder))
    };
    let listed = |id: &str| folders.iter().any(|entry| entry.id == id);
    if kind == RemovalKind::Worktree && target.root.as_deref().is_some_and(listed) {
        return None;
    }
    let moves =
        kind == RemovalKind::Project || current.workspace.as_deref() == Some(target.id.as_str());
    let next = if moves {
        let first = folders.iter().find(|entry| !dropped(entry));
        // The desktop's fallback names the first folder but the removed one. When that is a
        // removed worktree which goes too, the desktop resolves the folder left on its own.
        let gone_too = folders
            .iter()
            .find(|entry| entry.id != folder)
            .filter(|entry| dropped(entry));
        let session = first.and_then(|first| match gone_too {
            None => first.sessions.first(),
            Some(left) => {
                let preferred = left
                    .sessions
                    .first()
                    .map(|session| session.id.as_str())
                    .or(current.session.as_deref());
                first
                    .sessions
                    .iter()
                    .find(|session| Some(session.id.as_str()) == preferred)
                    .or_else(|| first.sessions.iter().find(|session| !session.gone))
            }
        });
        Selection {
            workspace: Some(first.map_or_else(String::new, |entry| entry.id.clone())),
            session: Some(session.map_or_else(String::new, |session| session.id.clone())),
            view: current.view.clone(),
        }
    } else {
        current.clone()
    };
    Some(Removal {
        folders: folders
            .iter()
            .filter(|entry| dropped(entry))
            .map(|entry| entry.id.clone())
            .collect(),
        before: current.clone(),
        next,
    })
}

// ---------------------------------------------------------------- what shows early

/// An action, with the facts its early result needs.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Action {
    /// Archive `threads`. `selection` is what was selected at the click and where the window goes;
    /// a surface with no selection gives none.
    Archive {
        /// The thread and its family.
        threads: Vec<ThreadRef>,
        /// The selection at the click and after.
        selection: Option<(Selection, Selection)>,
    },
    /// Restore a thread.
    Restore(ThreadRef),
    /// Mark a thread as read.
    MarkRead(ThreadRef),
    /// Pin or unpin a thread.
    Pin {
        /// The thread.
        thread: ThreadRef,
        /// Pin, or unpin.
        pinned: bool,
    },
    /// Fork a thread.
    Fork(ThreadRef),
    /// Rename a thread.
    RenameThread(ThreadRef),
    /// Rename a project.
    RenameProject(String),
    /// Remove a project, as [`removal`] worked it out.
    RemoveProject(Removal),
    /// Remove a worktree, as [`removal`] worked it out.
    RemoveWorktree(Removal),
    /// Archive or restore a script run.
    ArchiveRun {
        /// The run.
        run: String,
        /// Archive, or restore.
        archived: bool,
    },
    /// Pause a scheduled task.
    PauseTask(String),
    /// Resume a scheduled task.
    ResumeTask(String),
    /// Delete a scheduled task.
    DeleteTask(String),
    /// Stop a run.
    Stop(ThreadRef),
}

/// The field a change sets.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Field {
    /// A thread's title.
    Title,
    /// A project's name.
    ProjectName,
    /// The pin time and the pinned order.
    Pin {
        /// Pin, or unpin.
        pinned: bool,
    },
    /// The thread is being archived.
    ArchivePending,
    /// The thread is no longer archived.
    NotArchived,
    /// The thread's update is seen.
    Read,
    /// The folders leave the list.
    Removed,
    /// A script run is archived or restored.
    RunArchived {
        /// Archived, or restored.
        archived: bool,
    },
    /// A scheduled task is active or paused.
    TaskStatus {
        /// Active, or paused.
        active: bool,
    },
    /// A scheduled task is gone.
    TaskGone,
}

/// How the selection moves with a change.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Follow {
    /// To `next`, if the user has not moved it from `before`.
    Move {
        /// The selection at the click.
        before: Selection,
        /// Where it goes.
        next: Selection,
    },
    /// Opens the thread when its project has no open thread.
    Open(ThreadRef),
}

/// What an action shows before the desktop answers. It holds no title and no app object.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Change {
    /// The threads it touches.
    pub threads: Vec<ThreadRef>,
    /// The project it touches.
    pub project: Option<String>,
    /// The script run or scheduled task it touches.
    pub item: Option<String>,
    /// The folders it takes out of the list.
    pub folders: Vec<String>,
    /// The field it sets.
    pub field: Field,
    /// How the selection moves.
    pub follow: Option<Follow>,
}

impl Change {
    /// Whether the change takes this thread out of the lists.
    #[must_use]
    pub fn takes_away(&self, session: &str) -> bool {
        self.field == Field::ArchivePending
            && self.threads.iter().any(|thread| thread.session == session)
    }
}

/// What an action shows before the desktop answers; `None` shows nothing early.
#[must_use]
pub fn change_of(action: Action) -> Option<Change> {
    let change = |threads, field, follow| {
        Some(Change {
            threads,
            project: None,
            item: None,
            folders: Vec::new(),
            field,
            follow,
        })
    };
    let item = |id, field| {
        change(Vec::new(), field, None).map(|change| Change {
            item: Some(id),
            ..change
        })
    };
    let removed = |removal: Removal| {
        change(
            Vec::new(),
            Field::Removed,
            Some(Follow::Move {
                before: removal.before,
                next: removal.next,
            }),
        )
        .map(|change| Change {
            folders: removal.folders,
            ..change
        })
    };
    match action {
        Action::Archive { threads, selection } => change(
            threads,
            Field::ArchivePending,
            selection.map(|(before, next)| Follow::Move { before, next }),
        ),
        Action::Restore(thread) => change(
            vec![thread.clone()],
            Field::NotArchived,
            Some(Follow::Open(thread)),
        ),
        Action::MarkRead(thread) => change(vec![thread], Field::Read, None),
        Action::Pin { thread, pinned } => change(vec![thread], Field::Pin { pinned }, None),
        Action::RenameThread(thread) => change(vec![thread], Field::Title, None),
        Action::RenameProject(project) => {
            change(Vec::new(), Field::ProjectName, None).map(|change| Change {
                project: Some(project),
                ..change
            })
        }
        Action::RemoveProject(removal) | Action::RemoveWorktree(removal) => removed(removal),
        Action::ArchiveRun { run, archived } => item(run, Field::RunArchived { archived }),
        Action::PauseTask(task) => item(task, Field::TaskStatus { active: false }),
        Action::ResumeTask(task) => item(task, Field::TaskStatus { active: true }),
        Action::DeleteTask(task) => item(task, Field::TaskGone),
        Action::Fork(_) | Action::Stop(_) => None,
    }
}

/// The pushed state a change is applied to, as far as it matters.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Live {
    /// What is selected.
    pub selection: Selection,
    /// Whether the thread, project, run or task is in the state.
    pub present: bool,
    /// Whether the thread is pinned.
    pub pinned: bool,
}

/// What the new pin time is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PinTime {
    /// The time it has.
    Keep,
    /// The time of the click.
    New,
    /// None: it is not pinned.
    Clear,
}

/// What to set on the thread or project.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Set {
    /// The typed title.
    Title,
    /// The typed name.
    ProjectName,
    /// The pin time, and whether the thread goes first in the pinned order or leaves it.
    Pin {
        /// The time.
        time: PinTime,
        /// The change to the pinned order.
        order: OrderEdit,
    },
    /// The thread is being archived.
    ArchivePending,
    /// The thread is not archived.
    NotArchived,
    /// The thread's update is seen.
    Read,
    /// The change's folders leave the list.
    Removed,
    /// The script run is archived or not.
    RunArchived {
        /// Archived, or restored.
        archived: bool,
    },
    /// The scheduled task is active or paused, with no next run yet.
    TaskStatus {
        /// Active, or paused.
        active: bool,
    },
    /// The scheduled task leaves the list.
    TaskGone,
}

/// What a change does to one pushed state.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Edit {
    /// What to set on the threads or project the change names.
    pub set: Set,
    /// The new selection, when it moves.
    pub selection: Option<Selection>,
    /// Whether the composer is emptied, because another thread opens.
    pub clear_composer: bool,
}

/// What `change` does to the pushed state `live`; `None` leaves the state as it is.
#[must_use]
pub fn edit(change: &Change, live: &Live) -> Option<Edit> {
    // An archive or a removal moves the selection even when the target is gone already.
    if !live.present && !matches!(change.field, Field::ArchivePending | Field::Removed) {
        return None;
    }
    let (selection, clear_composer) = follow(change.follow.as_ref(), &live.selection);
    let pin_thread = change.threads.first();
    let set = match change.field {
        Field::Title => Set::Title,
        Field::ProjectName => Set::ProjectName,
        Field::Pin { pinned } => Set::Pin {
            time: match (pinned, live.pinned) {
                (false, _) => PinTime::Clear,
                (true, true) => PinTime::Keep,
                (true, false) => PinTime::New,
            },
            order: pin_order_edit(&pin_thread?.key(), pinned),
        },
        Field::ArchivePending => Set::ArchivePending,
        Field::NotArchived => Set::NotArchived,
        Field::Read => Set::Read,
        Field::Removed => Set::Removed,
        Field::RunArchived { archived } => Set::RunArchived { archived },
        Field::TaskStatus { active } => Set::TaskStatus { active },
        Field::TaskGone => Set::TaskGone,
    };
    Some(Edit {
        set,
        selection,
        clear_composer,
    })
}

/// The new selection and whether the composer is emptied.
fn follow(follow: Option<&Follow>, live: &Selection) -> (Option<Selection>, bool) {
    match follow {
        Some(Follow::Move { before, next }) if live == before && next != before => {
            (Some(next.clone()), next.session != live.session)
        }
        Some(Follow::Open(thread)) => {
            let opens = live.workspace.as_deref() == Some(thread.workspace.as_str())
                && live.session_text().is_empty();
            let next = Selection {
                workspace: live.workspace.clone(),
                session: if opens {
                    Some(thread.session.clone())
                } else {
                    live.session.clone()
                },
                view: Some(THREADS.to_owned()),
            };
            (Some(next), opens)
        }
        _ => (None, false),
    }
}
