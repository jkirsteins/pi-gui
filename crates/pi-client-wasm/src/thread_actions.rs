//! The JSON mapping of the thread and project action rules.
//!
//! A thread is `[workspace, session]`. A selection is `selectedWorkspaceId`, `selectedSessionId`
//! and `activeView`, as the window's state names them. A call with input that does not parse
//! throws.

#![allow(
    clippy::missing_errors_doc,
    reason = "every call that reads JSON fails the same way: see the module docs"
)]

use pi_client_core::thread_actions::{
    self as rules, Action, Candidate, Change, Edit, Field, Folder, Follow, Live, MenuEntry,
    OrderEdit, PauseAction, PauseFacts, PinTime, Question, Removal, RemovalKind, Selection, Set,
    ThreadFlags,
};
use pi_client_core::thread_tree::ThreadRef;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use wasm_bindgen::JsError;
use wasm_bindgen::prelude::wasm_bindgen;

use crate::json;

fn parse<T: DeserializeOwned>(call: &str, input: &str) -> Result<T, JsError> {
    serde_json::from_str(input)
        .map_err(|error| JsError::new(&format!("{call}: the facts do not parse: {error}")))
}

type RefText = (String, String);

fn thread_ref((workspace, session): RefText) -> ThreadRef {
    ThreadRef { workspace, session }
}

fn thread_refs(threads: Vec<RefText>) -> Vec<ThreadRef> {
    threads.into_iter().map(thread_ref).collect()
}

fn pair(thread: &ThreadRef) -> RefText {
    (thread.workspace.clone(), thread.session.clone())
}

// ---------------------------------------------------------------- small rules

/// Whether a thread's run can be stopped.
#[wasm_bindgen(js_name = canStop)]
#[must_use]
pub fn can_stop(running: bool, led: bool) -> bool {
    rules::can_stop(running, led)
}

/// Whether a thread can be forked.
#[wasm_bindgen(js_name = canFork)]
#[must_use]
pub fn can_fork(running: bool) -> bool {
    rules::can_fork(running)
}

/// Whether a trimmed name is a change.
#[wasm_bindgen(js_name = nameChanges)]
#[must_use]
pub fn name_changes(current: &[u16], next: &[u16]) -> bool {
    rules::name_changes(current, next)
}

/// Whether archiving a thread asks first.
#[wasm_bindgen(js_name = archiveAsks)]
#[must_use]
pub fn archive_asks(finished: bool) -> bool {
    rules::archive_asks(finished)
}

/// The text of a question about the thing called `name`.
#[wasm_bindgen]
pub fn question(kind: &str, name: &str) -> Result<String, JsError> {
    let kind = match kind {
        "archive" => Question::Archive,
        "removeWorktree" => Question::RemoveWorktree,
        "removeFromSidebar" => Question::RemoveFromSidebar,
        "removeFromApp" => Question::RemoveFromApp,
        _ => return Err(JsError::new(&format!("question: no question {kind}"))),
    };
    Ok(rules::question(kind, name))
}

/// The pinned order after `key` is pinned or unpinned.
#[wasm_bindgen(js_name = pinnedOrder)]
#[must_use]
pub fn pinned_order(order: Vec<String>, key: &str, pinned: bool) -> Vec<String> {
    rules::pinned_order(order, key, pinned)
}

// ---------------------------------------------------------------- the menu

fn entry_name(entry: MenuEntry) -> String {
    match entry {
        MenuEntry::Rename => "rename",
        MenuEntry::Restore => "restore",
        MenuEntry::Pin => "pin",
        MenuEntry::Unpin => "unpin",
        MenuEntry::Archive => "archive",
        MenuEntry::Pause => "pause",
        MenuEntry::Resume => "resume",
        MenuEntry::ResumeAnyway => "resumeAnyway",
        MenuEntry::MarkRead => "markRead",
        MenuEntry::AddScheduledTask => "addScheduledTask",
        MenuEntry::EditScheduledTask => "editScheduledTask",
        MenuEntry::CopyId => "copyId",
    }
    .to_owned()
}

/// The pause facts in the bits of `bits` from `first`: available, paused, pausing, child, disk.
fn pause_facts(bits: u32, first: u32) -> PauseFacts {
    let flag = |bit: u32| bits & (1 << (first + bit)) != 0;
    PauseFacts {
        available: flag(0),
        paused: flag(1),
        pausing: flag(2),
        child: flag(3),
        disk: flag(4),
    }
}

/// The pause action a thread offers, or undefined for none. The bits of `bits` are: available,
/// paused, pausing, child, disk.
#[wasm_bindgen(js_name = pauseAction)]
#[must_use]
pub fn pause_action(bits: u32) -> Option<String> {
    let entry = match rules::pause_action(pause_facts(bits, 0))? {
        PauseAction::Pause => MenuEntry::Pause,
        PauseAction::Resume => MenuEntry::Resume,
        PauseAction::ResumeAnyway => MenuEntry::ResumeAnyway,
    };
    Some(entry_name(entry))
}

/// The entries of a thread's menu, in order. The bits of `flags` are: archived, pinned, unseen,
/// task member, worktree removed, scheduled, and then the five of `pauseAction`.
#[wasm_bindgen(js_name = threadMenu)]
#[must_use]
pub fn thread_menu(flags: u32) -> Vec<String> {
    let flag = |bit: u32| flags & (1 << bit) != 0;
    rules::thread_menu(ThreadFlags {
        archived: flag(0),
        pinned: flag(1),
        unseen: flag(2),
        task_member: flag(3),
        worktree_removed: flag(4),
        scheduled: flag(5),
        pause: rules::pause_action(pause_facts(flags, 6)),
    })
    .into_iter()
    .map(entry_name)
    .collect()
}

/// The archive or restore button of a thread's row, or undefined for none.
#[wasm_bindgen(js_name = rowButton)]
#[must_use]
pub fn row_button(archived: bool, worktree_removed: bool) -> Option<String> {
    rules::row_button(archived, worktree_removed).map(entry_name)
}

// ---------------------------------------------------------------- the selection

#[derive(Deserialize, Serialize, Default, Clone)]
#[serde(rename_all = "camelCase", default)]
struct SelectionJson {
    #[serde(skip_serializing_if = "Option::is_none")]
    selected_workspace_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    selected_session_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    active_view: Option<String>,
}

impl From<SelectionJson> for Selection {
    fn from(input: SelectionJson) -> Self {
        Self {
            workspace: input.selected_workspace_id,
            session: input.selected_session_id,
            view: input.active_view,
        }
    }
}

impl From<&Selection> for SelectionJson {
    fn from(selection: &Selection) -> Self {
        Self {
            selected_workspace_id: selection.workspace.clone(),
            selected_session_id: selection.session.clone(),
            active_view: selection.view.clone(),
        }
    }
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct CandidateInput {
    id: String,
    gone: bool,
    updated: u32,
    title: u32,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct FolderInput {
    id: String,
    worktree: bool,
    root: Option<String>,
    removed: bool,
    sessions: Vec<CandidateInput>,
}

fn folders(input: Vec<FolderInput>) -> Vec<Folder> {
    input
        .into_iter()
        .map(|folder| Folder {
            id: folder.id,
            worktree: folder.worktree,
            root: folder.root,
            removed: folder.removed,
            sessions: folder
                .sessions
                .into_iter()
                .map(|session| Candidate {
                    id: session.id,
                    gone: session.gone,
                    updated: session.updated,
                    title: session.title,
                })
                .collect(),
        })
        .collect()
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct FamilyInput {
    current: SelectionJson,
    threads: Vec<RefText>,
    root: String,
}

/// Where the window goes after the user archives a thread and its family.
#[wasm_bindgen(js_name = selectionAfterFamily)]
pub fn selection_after_family(input: &str) -> Result<String, JsError> {
    let input: FamilyInput = parse("selectionAfterFamily", input)?;
    let next = rules::selection_after_family(
        &input.current.into(),
        &thread_refs(input.threads),
        &input.root,
    );
    Ok(json(&SelectionJson::from(&next)))
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct ArchiveInput {
    current: SelectionJson,
    current_start: Option<String>,
    before: SelectionJson,
    before_start: Option<String>,
    folders: Vec<FolderInput>,
    target: RefText,
    family: Vec<RefText>,
}

/// Where the window goes after one thread, with no family, is archived.
#[wasm_bindgen(js_name = selectionAfterArchiving)]
pub fn selection_after_archiving(input: &str) -> Result<String, JsError> {
    let input: ArchiveInput = parse("selectionAfterArchiving", input)?;
    let next = rules::selection_after_archiving(
        &input.current.into(),
        &folders(input.folders),
        &thread_ref(input.target),
    );
    Ok(json(&SelectionJson::from(&next)))
}

/// Where the window goes when a thread and its family are archived.
#[wasm_bindgen(js_name = selectionAfterArchive)]
pub fn selection_after_archive(input: &str) -> Result<String, JsError> {
    let input: ArchiveInput = parse("selectionAfterArchive", input)?;
    let next = rules::selection_after_archive(
        &input.current.into(),
        &folders(input.folders),
        &thread_ref(input.target),
        &thread_refs(input.family),
    );
    Ok(json(&SelectionJson::from(&next)))
}

/// Like `selectionAfterArchive`, but `null` when the window moved while the archive was held.
#[wasm_bindgen(js_name = selectionAfterHeldArchive)]
pub fn selection_after_held_archive(input: &str) -> Result<String, JsError> {
    let input: ArchiveInput = parse("selectionAfterHeldArchive", input)?;
    let next = rules::selection_after_held_archive(
        &input.before.into(),
        input.before_start.as_deref(),
        &input.current.into(),
        input.current_start.as_deref(),
        &folders(input.folders),
        &thread_ref(input.target),
        &thread_refs(input.family),
    );
    Ok(json(&next.as_ref().map(SelectionJson::from)))
}

// ---------------------------------------------------------------- removals

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct RemovalJson {
    folders: Vec<String>,
    before: SelectionJson,
    next: SelectionJson,
}

impl From<RemovalJson> for Removal {
    fn from(input: RemovalJson) -> Self {
        Self {
            folders: input.folders,
            before: input.before.into(),
            next: input.next.into(),
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemovalInput {
    remove: String,
    folder: String,
    folders: Vec<FolderInput>,
    current: SelectionJson,
}

/// What removing a project or worktree takes out and selects, or `null` for no early result.
#[wasm_bindgen]
pub fn removal(input: &str) -> Result<String, JsError> {
    let input: RemovalInput = parse("removal", input)?;
    let kind = match input.remove.as_str() {
        "project" => RemovalKind::Project,
        "worktree" => RemovalKind::Worktree,
        other => return Err(JsError::new(&format!("removal: no removal {other}"))),
    };
    let removal = rules::removal(
        kind,
        &input.folder,
        &folders(input.folders),
        &input.current.into(),
    );
    Ok(json(&removal.map(|removal| RemovalJson {
        folders: removal.folders,
        before: (&removal.before).into(),
        next: (&removal.next).into(),
    })))
}

// ---------------------------------------------------------------- what shows early

#[derive(Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum ActionInput {
    Archive {
        threads: Vec<RefText>,
        #[serde(default)]
        before: Option<SelectionJson>,
        #[serde(default)]
        next: Option<SelectionJson>,
    },
    Restore {
        thread: RefText,
    },
    MarkRead {
        thread: RefText,
    },
    Pin {
        thread: RefText,
        pinned: bool,
    },
    Fork {
        thread: RefText,
    },
    RenameThread {
        thread: RefText,
    },
    RenameProject {
        project: String,
    },
    RemoveProject {
        removal: RemovalJson,
    },
    RemoveWorktree {
        removal: RemovalJson,
    },
    ArchiveRun {
        run: String,
        archived: bool,
    },
    PauseTask {
        task: String,
    },
    ResumeTask {
        task: String,
    },
    DeleteTask {
        task: String,
    },
    Stop {
        thread: RefText,
    },
}

#[derive(Deserialize, Serialize, Clone, Copy)]
#[serde(rename_all = "camelCase")]
enum FieldName {
    Title,
    ProjectName,
    Pin,
    Unpin,
    ArchivePending,
    NotArchived,
    Read,
    Removed,
    RunArchived,
    RunRestored,
    TaskPaused,
    TaskResumed,
    TaskGone,
}

#[derive(Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
enum FollowJson {
    Move {
        before: SelectionJson,
        next: SelectionJson,
    },
    Open {
        thread: RefText,
    },
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ChangeOut {
    threads: Vec<RefText>,
    #[serde(skip_serializing_if = "Option::is_none")]
    project: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    item: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    folders: Vec<String>,
    field: FieldName,
    #[serde(skip_serializing_if = "Option::is_none")]
    follow: Option<FollowJson>,
}

/// What an action shows before the desktop answers, or `null` for nothing.
#[wasm_bindgen(js_name = changeOf)]
pub fn change_of(input: &str) -> Result<String, JsError> {
    let action = match parse("changeOf", input)? {
        ActionInput::Archive {
            threads,
            before,
            next,
        } => Action::Archive {
            threads: thread_refs(threads),
            selection: before
                .zip(next)
                .map(|(before, next)| (before.into(), next.into())),
        },
        ActionInput::Restore { thread } => Action::Restore(thread_ref(thread)),
        ActionInput::MarkRead { thread } => Action::MarkRead(thread_ref(thread)),
        ActionInput::Pin { thread, pinned } => Action::Pin {
            thread: thread_ref(thread),
            pinned,
        },
        ActionInput::Fork { thread } => Action::Fork(thread_ref(thread)),
        ActionInput::RenameThread { thread } => Action::RenameThread(thread_ref(thread)),
        ActionInput::RenameProject { project } => Action::RenameProject(project),
        ActionInput::RemoveProject { removal } => Action::RemoveProject(removal.into()),
        ActionInput::RemoveWorktree { removal } => Action::RemoveWorktree(removal.into()),
        ActionInput::ArchiveRun { run, archived } => Action::ArchiveRun { run, archived },
        ActionInput::PauseTask { task } => Action::PauseTask(task),
        ActionInput::ResumeTask { task } => Action::ResumeTask(task),
        ActionInput::DeleteTask { task } => Action::DeleteTask(task),
        ActionInput::Stop { thread } => Action::Stop(thread_ref(thread)),
    };
    Ok(json(&rules::change_of(action).map(change_out)))
}

fn change_out(change: Change) -> ChangeOut {
    ChangeOut {
        threads: change.threads.iter().map(pair).collect(),
        project: change.project,
        item: change.item,
        folders: change.folders,
        field: match change.field {
            Field::Title => FieldName::Title,
            Field::ProjectName => FieldName::ProjectName,
            Field::Pin { pinned: true } => FieldName::Pin,
            Field::Pin { pinned: false } => FieldName::Unpin,
            Field::ArchivePending => FieldName::ArchivePending,
            Field::NotArchived => FieldName::NotArchived,
            Field::Read => FieldName::Read,
            Field::Removed => FieldName::Removed,
            Field::RunArchived { archived: true } => FieldName::RunArchived,
            Field::RunArchived { archived: false } => FieldName::RunRestored,
            Field::TaskStatus { active: false } => FieldName::TaskPaused,
            Field::TaskStatus { active: true } => FieldName::TaskResumed,
            Field::TaskGone => FieldName::TaskGone,
        },
        follow: change.follow.map(|follow| match follow {
            Follow::Move { before, next } => FollowJson::Move {
                before: (&before).into(),
                next: (&next).into(),
            },
            Follow::Open(thread) => FollowJson::Open {
                thread: pair(&thread),
            },
        }),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct EditInput {
    field: FieldName,
    #[serde(default)]
    follow: Option<FollowJson>,
    #[serde(flatten)]
    selection: SelectionJson,
    present: bool,
    #[serde(default)]
    pinned: bool,
    #[serde(default)]
    thread: Option<(String, String)>,
}

#[derive(Serialize)]
struct OrderEditJson {
    drop: String,
    at: usize,
    insert: Vec<String>,
}

impl From<&OrderEdit> for OrderEditJson {
    fn from(edit: &OrderEdit) -> Self {
        Self {
            drop: edit.drop.clone(),
            at: edit.at,
            insert: edit.insert.clone(),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EditOut {
    set: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    time: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    order: Option<OrderEditJson>,
    #[serde(skip_serializing_if = "Option::is_none")]
    selection: Option<SelectionJson>,
    clear_composer: bool,
}

fn edit_out(edit: &Edit) -> EditOut {
    let (set, time, order) = match &edit.set {
        Set::Title => ("title", None, None),
        Set::ProjectName => ("projectName", None, None),
        Set::Pin { time, order } => {
            let time = match time {
                PinTime::Keep => "keep",
                PinTime::New => "new",
                PinTime::Clear => "clear",
            };
            ("pin", Some(time), Some(OrderEditJson::from(order)))
        }
        Set::ArchivePending => ("archivePending", None, None),
        Set::NotArchived => ("notArchived", None, None),
        Set::Read => ("read", None, None),
        Set::Removed => ("removed", None, None),
        Set::RunArchived { archived: true } => ("runArchived", None, None),
        Set::RunArchived { archived: false } => ("runRestored", None, None),
        Set::TaskStatus { active: false } => ("taskPaused", None, None),
        Set::TaskStatus { active: true } => ("taskResumed", None, None),
        Set::TaskGone => ("taskGone", None, None),
    };
    EditOut {
        set,
        time,
        order,
        selection: edit.selection.as_ref().map(SelectionJson::from),
        clear_composer: edit.clear_composer,
    }
}

/// What a pending change does to one pushed state, or `null` to leave it as it is. The input
/// names one touched thread at most, so its size does not grow with them.
#[wasm_bindgen]
pub fn edit(input: &str) -> Result<String, JsError> {
    let input: EditInput = parse("edit", input)?;
    let change = Change {
        threads: input
            .thread
            .into_iter()
            .map(|(workspace, session)| ThreadRef::new(workspace, session))
            .collect(),
        project: None,
        item: None,
        folders: Vec::new(),
        field: match input.field {
            FieldName::Title => Field::Title,
            FieldName::ProjectName => Field::ProjectName,
            FieldName::Pin => Field::Pin { pinned: true },
            FieldName::Unpin => Field::Pin { pinned: false },
            FieldName::ArchivePending => Field::ArchivePending,
            FieldName::NotArchived => Field::NotArchived,
            FieldName::Read => Field::Read,
            FieldName::Removed => Field::Removed,
            FieldName::RunArchived => Field::RunArchived { archived: true },
            FieldName::RunRestored => Field::RunArchived { archived: false },
            FieldName::TaskPaused => Field::TaskStatus { active: false },
            FieldName::TaskResumed => Field::TaskStatus { active: true },
            FieldName::TaskGone => Field::TaskGone,
        },
        follow: input.follow.map(|follow| match follow {
            FollowJson::Move { before, next } => Follow::Move {
                before: before.into(),
                next: next.into(),
            },
            FollowJson::Open { thread } => Follow::Open(thread_ref(thread)),
        }),
    };
    let live = Live {
        selection: input.selection.into(),
        present: input.present,
        pinned: input.pinned,
    };
    Ok(json(&rules::edit(&change, &live).as_ref().map(edit_out)))
}
