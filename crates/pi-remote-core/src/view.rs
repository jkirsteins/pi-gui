use crate::effects::AttachKind;
use facet::Facet;
use pi_remote_protocol::{LimitLine, LimitTone};
use serde::{Deserialize, Serialize};

/// A range of protocol versions.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct VersionView {
    /// The lowest version.
    pub min: u32,
    /// The highest version.
    pub max: u32,
}

/// How the phone is connected to the desktop.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
#[repr(C)]
pub enum ConnectionView {
    /// The app is starting.
    #[default]
    Starting,
    /// The phone is not paired.
    Unpaired,
    /// The phone is connecting.
    Connecting,
    /// The phone is online.
    Online,
    /// The desktop is offline.
    DesktopOffline,
    /// The phone is reconnecting.
    Reconnecting {
        /// The number of the reconnect attempt.
        attempt: u32,
    },
    /// Another phone uses the desktop.
    InUseElsewhere {
        /// Whether the phone retries.
        retrying: bool,
    },
    /// The two sides share no protocol version.
    Incompatible {
        /// The versions the phone supports.
        phone: VersionView,
        /// The versions the desktop supports.
        desktop: VersionView,
    },
    /// The desktop revoked the phone.
    Revoked,
}

/// Why pairing failed.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum PairingError {
    /// The pairing code is not valid.
    InvalidCode,
    /// The desktop refused the pairing.
    Refused,
}

/// The run state of a thread.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum ThreadStatusView {
    /// The thread is not running.
    Idle,
    /// The thread is running.
    Running,
    /// The last run failed.
    Failed,
}

/// The sidebar's one status mark of a thread.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum ThreadIndicatorView {
    /// No mark.
    None,
    /// The thread needs the user.
    Waiting,
    /// The thread is running.
    Running,
    /// The thread is ready.
    Ready,
    /// Threads under this one run; it does not run itself. Drawn as the grey spinner.
    RunningRolledUp,
    /// The thread waits on CI checks. Drawn as the dashed ring.
    CiWaiting,
    /// A thread under this one waits on CI checks. Drawn as the muted dashed ring.
    CiWaitingRolledUp,
    /// The thread sleeps until a scheduled wake-up. Drawn as the moon.
    Sleeping,
    /// A thread under this one sleeps until a scheduled wake-up. Drawn as the faint moon.
    SleepingRolledUp,
    /// The last run failed.
    Failed,
    /// A pause takes effect: the running steps are finishing.
    Pausing,
    /// The thread is paused.
    Paused,
    /// A full disk paused the thread, and the disk is still full.
    PausedDisk,
    /// A resume was asked for and the desktop's list does not show it yet.
    Resuming,
}

/// The pause action a thread row offers.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum PauseActionView {
    /// Pause the thread's tree.
    Pause,
    /// Resume it.
    Resume,
    /// Resume it although the disk is still full.
    ResumeAnyway,
}

/// The colour family of a stage badge.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum StageToneView {
    /// The default tone.
    Neutral,
    /// The stage is done.
    Done,
    /// The stage is merged.
    Merged,
    /// The stage is closed.
    Closed,
}

/// The sidebar's stage badge of a thread.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct StageBadgeView {
    /// The label to show.
    pub label: String,
    /// The tone to draw it in.
    pub tone: StageToneView,
}

/// The queue mark inside the stage badge of a thread in the merge queue.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct QueueMarkView {
    /// The place in the lane, "Head" or "Fixing".
    pub text: String,
    /// The task is being fixed.
    pub attention: bool,
}

/// One row of the thread list.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ThreadRow {
    /// The id.
    pub id: String,
    /// The title.
    pub title: String,
    /// The relay status.
    pub status: ThreadStatusView,
    /// The stage badge, when the thread has a stage.
    pub stage: Option<StageBadgeView>,
    /// The sidebar's status mark.
    pub indicator: ThreadIndicatorView,
    /// When the thread wakes, as an ISO 8601 time, when its quiet mark says.
    pub wakes_at: Option<String>,
    /// The backlog task, when there is one.
    pub backlog_task: Option<String>,
    /// The progress text of a workflow thread; the row shows the Workflow tag when it is set.
    pub workflow_progress: Option<String>,
    /// The "Approved for merge - ..." line of a task in the merge queue.
    pub merge_status: Option<String>,
    /// The disk space line of a task that takes a lot of space, for example "38 GB on disk".
    pub disk_size: Option<String>,
    /// The queue mark of a task in the merge queue.
    pub queue_mark: Option<QueueMarkView>,
    /// Whether needs you.
    pub needs_you: bool,
    /// Whether the row offers Archive now.
    pub can_archive: bool,
    /// Whether Archive asks first, because the thread is not done.
    pub archive_asks: bool,
    /// The pause action the row offers now, when it offers one.
    pub pause_action: Option<PauseActionView>,
}

/// A project and its threads.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ProjectView {
    /// The id.
    pub id: String,
    /// The name.
    pub name: String,
    /// The threads.
    pub threads: Vec<ThreadRow>,
    /// The image key of the project's icon, when it has one.
    pub icon: Option<String>,
    /// Whether the user folded the project on this phone.
    pub folded: bool,
    /// The threads that wait, run or have running threads under them; counted only while folded.
    pub active: u32,
    /// The header menu, while header actions are possible.
    pub menu: Option<ProjectMenuView>,
    /// Whether a header command of the project waits for the desktop's answer.
    pub pending: bool,
    /// Why the last header action failed.
    pub error: Option<String>,
    /// Whether the header offers the Lead decisions sheet.
    pub can_decide: bool,
}

/// What a project header's menu offers.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ProjectMenuView {
    /// Whether the menu offers Hide icon: the project has an icon.
    pub hide_icon: bool,
    /// Whether the menu offers Remove worktree.
    pub remove_worktree: bool,
    /// Whether the header has a Run button.
    pub run: bool,
}

/// A question the phone asks before a header action.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ConfirmView {
    /// The question.
    pub title: String,
    /// The label of the destructive button.
    pub button: String,
}

/// One script of the Run menu.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ScriptRowView {
    /// The script id.
    pub id: String,
    /// The name.
    pub name: String,
    /// The command.
    pub command: String,
    /// The id of the script's active run, when it runs.
    pub run: Option<String>,
}

/// The scripts of one source in the Run menu.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ScriptGroupView {
    /// `package.json`, a package name or `Makefile`.
    pub label: String,
    /// The scripts.
    pub scripts: Vec<ScriptRowView>,
}

/// How the backlog list is sorted.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum BacklogSort {
    /// The desktop's manual order.
    Manual,
    /// By priority.
    Priority,
    /// Recently updated first.
    Updated,
    /// Newest first.
    Newest,
    /// By task number.
    Id,
}

/// How the backlog list is grouped.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum BacklogGrouping {
    /// By status.
    Status,
    /// By priority.
    Priority,
    /// By milestone.
    Milestone,
    /// By type.
    Type,
    /// By epic.
    Epic,
    /// One group with every task; the desktop's "none".
    Ungrouped,
}

/// A project in the backlog picker.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BacklogProjectView {
    /// The project id.
    pub id: String,
    /// The name.
    pub name: String,
    /// Whether the backlog shows this project.
    pub selected: bool,
}

/// A sort the sort menu offers.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BacklogSortChoice {
    /// The sort.
    pub sort: BacklogSort,
    /// The menu label.
    pub label: String,
    /// Whether it is the chosen sort.
    pub selected: bool,
}

/// A grouping the group menu offers.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BacklogGroupingChoice {
    /// The grouping.
    pub grouping: BacklogGrouping,
    /// The menu label.
    pub label: String,
    /// Whether it is the chosen grouping.
    pub selected: bool,
}

/// A choice of the filter menu.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BacklogFilterChoice {
    /// The desktop's key of the choice.
    pub key: String,
    /// The menu section: Type, Priority, Label, Milestone or Readiness.
    pub group: String,
    /// The menu label.
    pub label: String,
    /// Whether the choice is on.
    pub active: bool,
}

/// A task row of the backlog list.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BacklogRowView {
    /// The task id.
    pub id: String,
    /// The title.
    pub title: String,
    /// The status.
    pub status: String,
    /// Whether the status is the done status.
    pub done: bool,
    /// The priority in lower case.
    pub priority: Option<String>,
    /// Whether a dependency in the list is not done.
    pub blocked: bool,
    /// The labels.
    pub labels: Vec<String>,
}

/// A group of task rows.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BacklogGroupView {
    /// The key.
    pub key: String,
    /// The header text.
    pub label: String,
    /// The rows.
    pub tasks: Vec<BacklogRowView>,
}

/// A message that takes the place of the list.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BacklogMessageView {
    /// The title.
    pub title: String,
    /// More text.
    pub detail: Option<String>,
    /// A command to show in monospace.
    pub command: Option<String>,
}

/// A link to another task.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BacklogLinkView {
    /// The task id.
    pub id: String,
    /// Whether the list has the task.
    pub found: bool,
    /// Whether the task is found and not done.
    pub open: bool,
}

/// An acceptance criterion.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BacklogCriterionView {
    /// The text.
    pub text: String,
    /// Whether it is checked.
    pub checked: bool,
}

/// A comment on a task.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BacklogCommentView {
    /// The author.
    pub author: Option<String>,
    /// The date as the desktop sent it.
    pub created: Option<String>,
    /// The comment's blocks.
    pub blocks: Vec<BlockView>,
}

/// The detail of one task.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BacklogDetailView {
    /// The task id.
    pub id: String,
    /// The title.
    pub title: String,
    /// Why the task is not shown: the list does not have it.
    pub notice: Option<String>,
    /// Whether the text is still on its way.
    pub loading: bool,
    /// Why the desktop cannot send the text.
    pub problem: Option<String>,
    /// The status.
    pub status: String,
    /// The priority, title-cased, or "None".
    pub priority: String,
    /// The type, title-cased, or "None".
    pub task_type: String,
    /// The milestone, or "None".
    pub milestone: String,
    /// The labels.
    pub labels: Vec<String>,
    /// The tasks this one depends on.
    pub depends_on: Vec<BacklogLinkView>,
    /// The parent task.
    pub parent: Option<BacklogLinkView>,
    /// The subtasks.
    pub subtasks: Vec<BacklogLinkView>,
    /// The creation date.
    pub created: Option<String>,
    /// The update date.
    pub updated: Option<String>,
    /// The description.
    pub description: Vec<BlockView>,
    /// The acceptance criteria.
    pub criteria: Vec<BacklogCriterionView>,
    /// The implementation plan.
    pub plan: Vec<BlockView>,
    /// The implementation notes.
    pub notes: Vec<BlockView>,
    /// The final summary.
    pub summary: Vec<BlockView>,
    /// The comments.
    pub comments: Vec<BacklogCommentView>,
    /// The references.
    pub references: Vec<String>,
}

/// The backlog screen.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BacklogView {
    /// The projects that have a backlog.
    pub projects: Vec<BacklogProjectView>,
    /// The shown project.
    pub project: Option<String>,
    /// The shown project's name, else "Backlog".
    pub title: String,
    /// The search text.
    pub query: String,
    /// The sorts.
    pub sorts: Vec<BacklogSortChoice>,
    /// The groupings.
    pub groupings: Vec<BacklogGroupingChoice>,
    /// Whether done tasks show.
    pub show_done: bool,
    /// Every filter choice of the shown list.
    pub filters: Vec<BacklogFilterChoice>,
    /// Whether the groups have headers.
    pub headers: bool,
    /// The groups.
    pub groups: Vec<BacklogGroupView>,
    /// A message instead of the list.
    pub message: Option<BacklogMessageView>,
    /// The open task, when there is one.
    pub detail: Option<BacklogDetailView>,
}

/// A project's Run menu.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct RunMenuView {
    /// The project id.
    pub project: String,
    /// The project name.
    pub name: String,
    /// "Runs in <folder> on <branch>", or "Runs in <folder>"; none while loading.
    pub subtitle: Option<String>,
    /// Whether the script list is still on its way.
    pub loading: bool,
    /// Whether a start or stop waits for the desktop's answer.
    pub pending: bool,
    /// The scripts, grouped.
    pub groups: Vec<ScriptGroupView>,
    /// "No scripts found in package.json or Makefile", or the desktop's error.
    pub message: Option<String>,
    /// Why the last start or stop failed.
    pub error: Option<String>,
}

/// The state of a script run.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum RunStateView {
    /// The run is going.
    Running,
    /// The run ended with exit code 0.
    Succeeded,
    /// The run ended with an error.
    Failed,
    /// The run was stopped.
    Stopped,
}

/// The open run's output.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct RunScreenView {
    /// The run id.
    pub id: String,
    /// The project id.
    pub project: String,
    /// The script name.
    pub name: Option<String>,
    /// The command line.
    pub command: Option<String>,
    /// The state of the run.
    pub state: Option<RunStateView>,
    /// The desktop's end label.
    pub ended: Option<String>,
    /// The output as plain text.
    pub text: String,
    /// True until the first output arrives.
    pub loading: bool,
    /// Why the run cannot be shown.
    pub missing: Option<String>,
    /// Whether Stop is possible now.
    pub can_stop: bool,
    /// Whether a command for the run's project waits for the desktop's answer.
    pub pending: bool,
    /// Why the last stop failed.
    pub error: Option<String>,
}

/// A project the New thread sheet offers.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct NewThreadProjectView {
    /// The id.
    pub id: String,
    /// The name.
    pub name: String,
    /// Whether the project offers a worktree.
    pub worktree: bool,
    /// Whether the project offers the Lifecycle / Freeform choice for a worktree.
    pub process: bool,
    /// The image key of the project's icon, when it has one.
    pub icon: Option<String>,
}

/// A suggested base folder of the New project form.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BaseFolderView {
    /// The absolute path.
    pub path: String,
    /// Which projects the folder holds, for example "Has one and two".
    pub hint: Option<String>,
    /// Whether the form chooses this folder first.
    pub is_default: bool,
}

/// The New project part of the view.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct NewProjectView {
    /// Whether New project is possible now.
    pub available: bool,
    /// The suggested base folders, default first.
    pub folders: Vec<BaseFolderView>,
    /// Whether a create or a thread start waits for the desktop's answer.
    pub pending: bool,
    /// Why the last create failed.
    pub error: Option<String>,
}

/// The New thread part of the view.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct NewThreadView {
    /// Whether a start is possible now.
    pub available: bool,
    /// The projects with what each offers, in the order the sheet lists them.
    pub projects: Vec<NewThreadProjectView>,
    /// How many of the first projects form the Recent group; 0 shows one plain list.
    pub recent: u32,
    /// Whether a start waits for the desktop's answer.
    pub pending: bool,
    /// Why the last start failed.
    pub error: Option<String>,
    /// The project the sheet starts on.
    pub project: Option<String>,
    /// Whether the user can add attachments.
    pub can_attach: bool,
    /// The attachments waiting to be sent, in order.
    pub attachments: Vec<ComposerAttachmentView>,
    /// The upload of a running start, when there is one.
    pub upload: Option<UploadView>,
    /// The models of the chosen project.
    pub models: Vec<NewThreadModelView>,
    /// The model the user picked, when the shown models hold it.
    pub picked_model: Option<NewThreadModelView>,
    /// The thinking levels of the chosen project.
    pub thinking_levels: Vec<String>,
    /// The thinking level the user picked, when the shown levels hold it.
    pub picked_thinking_level: Option<String>,
    /// The thinking level a start without a pick uses.
    pub default_thinking_level: Option<String>,
}

/// A model the New thread sheet offers.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct NewThreadModelView {
    /// The provider id.
    pub provider: String,
    /// The model id.
    pub model: String,
    /// The name shown in the picker.
    pub label: String,
    /// Whether a start without a pick uses it.
    pub is_default: bool,
}

/// What the composer of a thread can do.
#[allow(
    clippy::struct_excessive_bools,
    reason = "the flags are independent: which actions the thread allows, and whether a command is pending"
)]
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ComposerView {
    /// The open thread's draft held by the core, or an empty text.
    pub draft: String,
    /// Whether the user can send.
    pub can_send: bool,
    /// Whether the user can steer.
    pub can_steer: bool,
    /// Whether the user can queue.
    pub can_queue: bool,
    /// Whether the user can stop.
    pub can_stop: bool,
    /// Whether a command other than a stop is waiting for the desktop's answer.
    pub pending: bool,
    /// Whether the thread runs and the user pressed Stop.
    pub stopping: bool,
    /// The error of the last command, when there is one.
    pub error: Option<String>,
    /// The thread's model as `provider:model`, when it has one.
    pub model: Option<String>,
    /// The thread's thinking level, when it has one.
    pub thinking_level: Option<String>,
    /// Whether the thread is running and the view is current.
    pub running: bool,
    /// Whether the desktop's state is not current, so the composer is read-only.
    pub stale: bool,
    /// Whether the user can add attachments.
    pub can_attach: bool,
    /// The attachments waiting to be sent, in order.
    pub attachments: Vec<ComposerAttachmentView>,
    /// The upload of a running send, when there is one.
    pub upload: Option<UploadView>,
    /// The models the picker offers for the open thread; empty when the desktop offers none.
    pub models: Vec<ModelOptionView>,
    /// The thinking levels the picker offers for the open thread.
    pub thinking_levels: Vec<String>,
    /// Whether the user can pick a model or thinking level now.
    pub can_pick: bool,
    /// Whether the composer edits a queued message.
    pub editing: bool,
    /// Text the shell puts into the composer field when `id` changes.
    pub fill: Option<ComposerFillView>,
}

/// Text for the shell to put into the composer field.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ComposerFillView {
    /// Raised for each fill.
    pub id: u32,
    /// The text.
    pub text: String,
}

/// A message the desktop did not take, at the end of its thread.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct FailedMessageView {
    /// The id the shell retries or edits it with.
    pub id: String,
    /// The text.
    pub text: String,
    /// The names of its attachments.
    pub attachments: Vec<String>,
    /// Why it failed.
    pub reason: String,
    /// Whether Retry is offered.
    pub can_retry: bool,
    /// Whether Edit is offered.
    pub can_edit: bool,
}

/// A message on its way or waiting for a connection, at the end of its thread.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct WaitingMessageView {
    /// The id the shell cancels it with.
    pub id: String,
    /// The text.
    pub text: String,
    /// The names of its attachments.
    pub attachments: Vec<String>,
    /// What happens to it now.
    pub label: String,
    /// Whether Cancel is offered.
    pub can_cancel: bool,
}

/// A queued message under the composer.
#[allow(
    clippy::struct_excessive_bools,
    reason = "the flags are independent: which actions the item offers, and whether it is edited"
)]
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct QueuedItemView {
    /// The id the shell sends the actions with.
    pub id: String,
    /// The text the queue shows.
    pub text: String,
    /// How many attachments the message has.
    pub attachments: u32,
    /// Whether Steer is offered.
    pub can_steer: bool,
    /// Whether Edit is offered.
    pub can_edit: bool,
    /// Whether Delete is offered.
    pub can_delete: bool,
    /// Whether this message is being edited on the phone.
    pub editing: bool,
}

/// A model the composer picker offers.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ModelOptionView {
    /// The provider id.
    pub provider: String,
    /// The model id.
    pub model: String,
    /// The label.
    pub label: String,
}

/// An attachment in the composer.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ComposerAttachmentView {
    /// The id the shell removes it with.
    pub id: u32,
    /// Whether it is an image or a file.
    pub kind: AttachKind,
    /// The name.
    pub name: String,
    /// The size in bytes.
    pub size: u32,
    /// The image key of a thumbnail the shell holds, for an image.
    pub key: Option<String>,
}

/// How far the upload of a send is.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub struct UploadView {
    /// The attachment being uploaded, from 1.
    pub current: u32,
    /// How many attachments the send has.
    pub count: u32,
    /// How many percent of the bytes the desktop has.
    pub percent: u32,
}

/// What the jump-to-latest button shows.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum JumpButtonView {
    /// No button.
    Hidden,
    /// The button reads "Jump to latest".
    Latest,
    /// The button reads "New activity below".
    NewActivity,
}

/// Where the transcript view goes.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub struct TranscriptScrollView {
    /// The jump-to-latest button.
    pub button: JumpButtonView,
    /// Rises each time the view must scroll to the bottom.
    pub to_bottom: u32,
    /// Rises each time the view must scroll to the card's context.
    pub to_context: u32,
}

/// The card of an MCP server that the open thread's run waits for.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct McpCardView {
    /// The id of the wait.
    pub wait: String,
    /// The heading, with the server's name.
    pub heading: String,
    /// What is going on, when there is something to say.
    pub status: Option<String>,
    /// The last thing that went wrong.
    pub message: Option<String>,
    /// The sign-in button's label, when a sign-in is offered.
    pub sign_in_label: Option<String>,
    /// Whether "Check again" is offered.
    pub can_check_again: bool,
    /// The label of the button that lets the run go on without the server.
    pub skip_label: String,
    /// Whether a command of this card waits for the desktop.
    pub pending: bool,
}

/// An open thread.
#[allow(
    clippy::struct_excessive_bools,
    reason = "each flag is one fact the view shows"
)]
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ThreadView {
    /// The id.
    pub id: String,
    /// The title.
    pub title: String,
    /// The relay status.
    pub status: ThreadStatusView,
    /// Whether the host has not answered for the thread since it opened and no rows are cached.
    pub loading: bool,
    /// Whether the rows shown are not yet confirmed by a desktop page since the thread opened or the session began.
    pub refreshing: bool,
    /// The items.
    pub items: Vec<ItemView>,
    /// The index of the first loaded transcript entry; none when no entry is loaded.
    pub first_index: Option<u32>,
    /// Whether it has older.
    pub has_older: bool,
    /// Whether loading older.
    pub loading_older: bool,
    /// The composer.
    pub composer: ComposerView,
    /// The first open card, when there is one.
    pub card: Option<CardView>,
    /// The first MCP server the run waits for, when no question card shows.
    pub mcp_card: Option<McpCardView>,
    /// The pill row; empty when the thread is not part of a task.
    pub pills: Vec<PillView>,
    /// The index in `pills` of the selected pill.
    pub selected_pill: Option<u32>,
    /// The lowest index in `pills` of a pill with the `Waiting` mark.
    pub first_waiting_pill: Option<u32>,
    /// The highest index in `pills` of a pill with the `Waiting` mark.
    pub last_waiting_pill: Option<u32>,
    /// Set when the thread is a worker or helper.
    pub read_only: Option<ReadOnlyView>,
    /// The state of every image the shell asked for, sorted by key.
    pub images: Vec<ImageStatusView>,
    /// The full-screen image viewer, while it is open.
    pub viewer: Option<ViewerView>,
    /// The thread's intent; the empty intent when the desktop sent none.
    pub intent: IntentView,
    /// The board of the thread, when it is a workflow thread and the desktop sent one.
    pub workflow: Option<WorkflowBoardView>,
    /// The open thread's queued messages, in queue order.
    pub queue: Vec<QueuedItemView>,
    /// The messages of this thread the desktop did not take, oldest first. They show before
    /// `waiting`.
    pub failed: Vec<FailedMessageView>,
    /// The messages of this thread on their way or waiting for a connection, oldest first.
    pub waiting: Vec<WaitingMessageView>,
    /// Whether the thread has a Decisions control: a task lead or a workflow thread, on a desktop that has decisions.
    pub can_decide: bool,
    /// The open thread's place in the merge queue, when it is in it.
    pub merge_queue: Option<MergePlaceView>,
    /// Where the transcript view goes.
    pub scroll: TranscriptScrollView,
}

/// The full-screen viewer over the thread's images.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ViewerView {
    /// The images of the loaded transcript, in order.
    pub images: Vec<ViewerImageView>,
    /// The id of the image that shows.
    pub current: String,
    /// Whether older entries are loading for images before these.
    pub loading_older: bool,
}

/// One image of the viewer.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ViewerImageView {
    /// Its place in the transcript: one file can be named in two messages.
    pub id: String,
    /// The key to load the image with.
    pub key: String,
    /// The file name.
    pub name: String,
}

/// What a merge queue lane is doing.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum MergeActivityView {
    /// The lane has a head.
    Active,
    /// The lane has tasks and no head.
    Waiting,
    /// The lane is paused.
    Paused,
}

/// One task of a merge queue lane.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct MergeEntryView {
    /// The lead thread id; open it with `Event::OpenThread`.
    pub thread: String,
    /// The title.
    pub title: String,
    /// The 1-based place in the lane's order; none for a task that is fixing.
    pub position: Option<u32>,
    /// Whether the task is the lane's head.
    pub head: bool,
    /// What the task is doing.
    pub step_text: String,
    /// When the step started, as an ISO 8601 time.
    pub step_since: String,
    /// Whether Leave queue is offered now.
    pub can_leave: bool,
    /// How the task counts in the row's chips; never `Paused`.
    pub kind: MergeChipKindView,
}

/// One lane of the merge queue.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct MergeLaneView {
    /// The id.
    pub id: String,
    /// The label, "<repository> into <base>".
    pub label: String,
    /// What the lane is doing.
    pub activity: MergeActivityView,
    /// Why the lane is paused, when it is.
    pub paused_text: Option<String>,
    /// The tasks, in the lane's order and then the ones that are fixing.
    pub entries: Vec<MergeEntryView>,
    /// Whether Resume is offered now.
    pub can_resume: bool,
}

/// What a chip of the Merge queue row counts.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum MergeChipKindView {
    /// The paused lanes.
    Paused,
    /// The tasks that are merging: the heads of the lanes.
    Merging,
    /// The tasks that wait for their turn.
    Waiting,
    /// The tasks that are being fixed.
    Fixing,
}

/// One chip of the Merge queue row: a count that is not zero.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct MergeChipView {
    /// What it counts.
    pub kind: MergeChipKindView,
    /// The count, above zero.
    pub count: u32,
}

/// The Merge queue row of the thread list. It always shows.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct MergeQueueRowView {
    /// The summary as words: the accessible name of the chips, and "Empty" when there is no lane.
    pub summary_text: String,
    /// A lane is paused or a task is being fixed.
    pub attention: bool,
    /// The chips to draw, in order, as the shared client core gives them.
    pub chips: Vec<MergeChipView>,
    /// Whether the row shows its lanes. Not saved.
    pub open: bool,
}

/// The open thread's place in the merge queue.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct MergePlaceView {
    /// The lane's label.
    pub label: String,
    /// The "Approved for merge - ..." line.
    pub status_text: String,
    /// Whether the task is the lane's head.
    pub head: bool,
    /// When the step started, as an ISO 8601 time.
    pub step_since: String,
    /// Whether Leave queue is offered now.
    pub can_leave: bool,
}

/// How the open thread's intent was found.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum IntentKindView {
    /// The understanding the user confirmed.
    Understanding,
    /// The first message of a task whose understanding is not confirmed yet.
    Unconfirmed,
    /// The first message of a thread outside a task.
    Message,
    /// There is no message yet.
    Empty,
}

/// What the open thread is trying to achieve.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct IntentView {
    /// How it was found.
    pub kind: IntentKindView,
    /// The note to show above the blocks, when there is one.
    pub note: Option<String>,
    /// The text as finished markdown.
    pub blocks: Vec<BlockView>,
}

/// The note above an intent that is not confirmed yet.
pub const INTENT_NOT_CONFIRMED: &str = "Not confirmed yet.";
/// The line shown when a thread has no intent yet.
pub const INTENT_EMPTY: &str = "No intent yet. It shows the first message once there is one.";

/// The status of a row of the workflow board.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum BoardKindView {
    /// The subtask is merged.
    Done,
    /// The subtask failed.
    Failed,
    /// The subtask needs the user.
    NeedsYou,
    /// The subtask's lead runs.
    Running,
    /// The subtask is ready and waits for a slot.
    Queued,
    /// The subtask waits on other subtasks.
    Waiting,
}

/// A subtask of the attention list.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BoardAttentionView {
    /// The task id.
    pub task_id: String,
    /// The bold text, such as "TASK-1.3 failed".
    pub text: String,
    /// The subtask's title.
    pub title: String,
    /// `Failed` or `NeedsYou`.
    pub kind: BoardKindView,
    /// The lead's thread id; open it with `Event::OpenThread`.
    pub lead: Option<String>,
}

/// A subtask row.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BoardRowView {
    /// The task id.
    pub task_id: String,
    /// The title.
    pub title: String,
    /// The status kind.
    pub kind: BoardKindView,
    /// The status text.
    pub status: String,
    /// The error of a failed subtask.
    pub error: Option<String>,
    /// The lead's thread id; open it with `Event::OpenThread`.
    pub lead: Option<String>,
    /// Set for a done row of a step with a fold; the shell hides it until the fold opens.
    pub folded: bool,
}

/// A step of the board.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BoardStepView {
    /// The step's number, from 1.
    pub number: u32,
    /// The name.
    pub name: String,
    /// The shared blockers, such as "after TASK-1.1".
    pub after: Option<String>,
    /// The progress text, such as "1 of 3 done".
    pub progress: String,
    /// The number of done rows.
    pub done: u32,
    /// The number of rows.
    pub total: u32,
    /// Whether every row is done.
    pub complete: bool,
    /// The fold's text, such as "1 done", when some but not all rows are done.
    pub fold: Option<String>,
    /// The rows.
    pub rows: Vec<BoardRowView>,
}

/// A design that waits for approval.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BoardApprovalView {
    /// The task name.
    pub title: String,
    /// The message as finished markdown.
    pub blocks: Vec<BlockView>,
}

/// The designs block of the board.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BoardDesignsView {
    /// The heading.
    pub heading: String,
    /// The designs that wait.
    pub approvals: Vec<BoardApprovalView>,
    /// The approve button's text, when designs wait.
    pub button: Option<String>,
    /// Set while an approval waits for the desktop.
    pub approving: bool,
    /// The desktop's error for the last approval.
    pub error: Option<String>,
}

/// The board of the open workflow thread.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct WorkflowBoardView {
    /// The title, such as "Workflow: TASK-1".
    pub title: String,
    /// The done text, such as "1 of 6 done".
    pub done: String,
    /// The merged subtasks.
    pub merged: u32,
    /// All subtasks.
    pub total: u32,
    /// The count texts, such as "1 needs you"; zero counts are left out.
    pub counts: Vec<String>,
    /// The slots text, such as "1 of 1 slots in use".
    pub slots: String,
    /// The failed subtasks, then the ones that need the user.
    pub attention: Vec<BoardAttentionView>,
    /// The steps.
    pub steps: Vec<BoardStepView>,
    /// The designs block, when there is something to show.
    pub designs: Option<BoardDesignsView>,
}

/// The heading of the designs block.
pub const DESIGNS_HEADING: &str = "Designs ready for approval";

/// One pill of the open task thread.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct PillView {
    /// The thread id; open it with `Event::OpenThread`.
    pub id: String,
    /// The label to show.
    pub label: String,
    /// Whether this pill is the open thread.
    pub selected: bool,
    /// The status mark.
    pub indicator: ThreadIndicatorView,
    /// When the thread wakes, as an ISO 8601 time, when its quiet mark says.
    pub wakes_at: Option<String>,
    /// The model mark after the label; none for leads, the Workflow pill and unknown providers.
    pub model_mark: Option<ModelMarkView>,
}

/// The model logo a worker or helper pill shows after its label.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum ModelMarkView {
    /// The Claude logo.
    Claude,
    /// The `OpenAI` logo.
    Openai,
    /// The generic model glyph.
    Generic,
}

/// What a read-only workflow subtask, worker or helper shows in place of the composer.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ReadOnlyView {
    /// The notice to show.
    pub notice: String,
    /// The button under the notice, if its thread is on the phone.
    pub button: Option<ReadOnlyButton>,
}

/// The button of a read-only thread's notice.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ReadOnlyButton {
    /// "Chat with Workflow" or "Chat with Lead".
    pub label: String,
    /// The thread the button opens with `Event::OpenThread`.
    pub target: String,
}

/// Where loading an image stands.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum ImageStateView {
    /// The image is loading.
    Loading,
    /// The image is large and loads after a tap.
    Held {
        /// The size of the image in bytes.
        bytes: u32,
    },
    /// The shell holds the image.
    Ready,
    /// The image failed.
    Failed {
        /// Why it failed; empty when there is nothing to say.
        message: String,
    },
}

/// The state of one image.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ImageStatusView {
    /// The key of the image.
    pub key: String,
    /// Its state.
    pub state: ImageStateView,
}

/// An open card the user can answer.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct CardView {
    /// The card id.
    pub id: String,
    /// The subtask the card belongs to, when there is one.
    pub subtask: Option<String>,
    /// The label of the worker or helper thread that raised the card, when it is not the open thread.
    pub from: Option<String>,
    /// The heading.
    pub heading: String,
    /// The options.
    pub options: Vec<String>,
    /// The ticked option, when there is one.
    pub ticked: Option<u32>,
    /// The label of the close button.
    pub close_label: String,
    /// Whether an answer waits for the desktop.
    pub pending: bool,
    /// The index of the loaded entry of the card's waiting record, when that record has a section.
    pub context: Option<u32>,
}

/// One section of a question record.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct SectionView {
    /// The label; empty for the unnamed section.
    pub label: String,
    /// Whether the text is loading.
    pub loading: bool,
    /// The blocks, once the whole text is held.
    pub blocks: Option<Vec<BlockView>>,
}

/// Everything the shell draws.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ViewModel {
    /// The connection.
    pub connection: ConnectionView,
    /// The pairing error, when there is one.
    pub pairing_error: Option<PairingError>,
    /// Whether the shown data may be out of date.
    pub stale: bool,
    /// The screen.
    pub screen: ScreenView,
    /// The banner.
    pub banner: BannerView,
    /// The projects.
    pub projects: Vec<ProjectView>,
    /// The New thread part.
    pub new_thread: NewThreadView,
    /// The New project part.
    pub new_project: NewProjectView,
    /// The state of every project icon the shell asked for, sorted by key.
    pub icons: Vec<ImageStatusView>,
    /// The thread, when there is one.
    pub thread: Option<ThreadView>,
    /// The sorted ids of the threads that do not wait for the user, only while online with current data.
    pub settled_threads: Option<Vec<String>>,
    /// The confirmation of a header action, when one waits.
    pub confirm: Option<ConfirmView>,
    /// The Run menu, when it is open.
    pub run_menu: Option<RunMenuView>,
    /// The open run's output, when there is one.
    pub run: Option<RunScreenView>,
    /// Whether the thread list offers the backlog.
    pub backlog_available: bool,
    /// The backlog screen, when it is open.
    pub backlog: Option<BacklogView>,
    /// The protocol versions this phone supports.
    pub protocol_versions: VersionView,
    /// The protocol version of the current session, or none when there is no session.
    pub session_version: Option<u32>,
    /// The Merge queue row.
    pub merge_queue_row: MergeQueueRowView,
    /// The lanes of the merge queue.
    pub merge_queue: Vec<MergeLaneView>,
    /// Why the last merge queue command was refused, when it was.
    pub merge_queue_error: Option<String>,
    /// The Decisions sheet of the open thread or of a project, when it is open.
    pub decisions: Option<DecisionsView>,
    /// The Archive tab, when it is open.
    pub archive: Option<ArchiveView>,
    /// The draft the core holds for each thread, sorted by thread. The field does not read them yet.
    pub drafts: Vec<DraftView>,
}

/// The draft the core holds for a thread.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct DraftView {
    /// The thread.
    pub thread: String,
    /// The text of its composer.
    pub text: String,
}

/// The setting of a decision type.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum DecisionValueView {
    /// The user decides.
    Ask,
    /// The lead decides.
    Lead,
}

/// One decision type of a Decisions sheet.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct DecisionRowView {
    /// The id of the decision type, such as `question`.
    pub decision_type: String,
    /// The label.
    pub label: String,
    /// The setting.
    pub value: DecisionValueView,
    /// Whether the thread pinned the type; never set for a project.
    pub pinned: bool,
}

/// A Decisions sheet: a thread's or a project's.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct DecisionsView {
    /// Whether the sheet is a project's; a thread's sheet can also reset a pinned type.
    pub project: bool,
    /// The rows, once the desktop answered.
    pub rows: Vec<DecisionRowView>,
    /// Whether the desktop has not answered yet.
    pub loading: bool,
    /// Whether a pick waits for the desktop.
    pub pending: bool,
    /// Why the last pick failed.
    pub error: Option<String>,
}

/// One archived task or thread of the Archive tab.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ArchiveRowView {
    /// The thread id.
    pub id: String,
    /// The thread's title.
    pub title: String,
    /// The project's name, then the epic for a subtask of one.
    pub context: String,
    /// The task's length and disk space in a few words, when it has a report.
    pub summary: Option<String>,
    /// When the thread was archived, as an ISO 8601 time.
    pub archived_at: String,
    /// The lines of the task's closing report; empty for a thread without one.
    pub report: Vec<String>,
    /// The thread's own account of what it cleaned up, when it gave one.
    pub cleanup: Option<String>,
}

/// The Archive tab.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ArchiveView {
    /// The archived tasks and threads, newest first.
    pub rows: Vec<ArchiveRowView>,
    /// Whether the desktop has not answered yet.
    pub loading: bool,
    /// Why the list cannot be shown, when the desktop cannot send it.
    pub unavailable: Option<String>,
}

/// The screen the shell shows.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum ScreenView {
    /// The start screen.
    Starting,
    /// The pairing screen.
    Pairing {
        /// Whether pairing is in progress.
        busy: bool,
    },
    /// The thread list.
    Threads,
}

/// How a banner looks.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum BannerTone {
    /// No special tone.
    Neutral,
    /// Good news.
    Good,
    /// A warning.
    Warning,
    /// An error.
    Error,
}

/// The banner above the thread list.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BannerView {
    /// The title.
    pub title: String,
    /// The detail, when there is one.
    pub detail: Option<String>,
    /// The tone.
    pub tone: BannerTone,
}

/// The glyph of a tool call.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum ToolGlyphView {
    /// A file change.
    Diff,
    /// A command.
    Terminal,
    /// A file read or search.
    File,
    /// Anything else.
    Spark,
}

/// How a tool call ended.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum ToolStatusView {
    /// The call runs.
    Running,
    /// The call finished.
    Done,
    /// The call failed.
    Failed,
}

/// One tool call of a tool group.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ToolRowView {
    /// The index.
    pub index: u32,
    /// The label of the tool call.
    pub label: String,
    /// How the call stands.
    pub status: ToolStatusView,
    /// The glyph of the call.
    pub glyph: ToolGlyphView,
    /// The tool name, a middle dot and the status word.
    pub meta: String,
    /// The raw error of a failed step, when the desktop sent it.
    pub detail: Option<String>,
}

/// An image attachment of a user message.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct AttachmentView {
    /// The key to load the image with.
    pub key: String,
    /// The name of the attachment.
    pub name: String,
}

/// One item of the transcript: a message, a reply or a group of tool calls.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum ItemView {
    /// A user message, as markdown blocks.
    Message {
        /// The index.
        index: u32,
        /// The blocks.
        blocks: Vec<BlockView>,
        /// The image attachments.
        attachments: Vec<AttachmentView>,
    },
    /// The "Worked for" line above a reply.
    Worked {
        /// The index of the entry the line sits above.
        index: u32,
        /// The text of the line.
        label: String,
    },
    /// An assistant reply, as markdown blocks.
    Reply {
        /// The index.
        index: u32,
        /// Whether streaming.
        streaming: bool,
        /// The blocks.
        blocks: Vec<BlockView>,
    },
    /// A question record.
    Question {
        /// The index.
        index: u32,
        /// The id of the question.
        id: String,
        /// The heading.
        heading: String,
        /// The subtask, when there is one.
        subtask: Option<String>,
        /// The label of the worker or helper thread that raised the question, when there is one.
        from: Option<String>,
        /// The outcome; none while it waits.
        outcome: Option<String>,
        /// The sections.
        sections: Vec<SectionView>,
    },
    /// A decision a lead made itself.
    Decision {
        /// The index.
        index: u32,
        /// Who decided: "Decided by the lead" or "Decided by the workflow lead".
        decided_by: String,
        /// The label of the decision type.
        label: String,
        /// The subtask, in an epic.
        subtask: Option<String>,
        /// What was decided.
        what: String,
        /// Why.
        why: String,
        /// What it costs.
        cost: String,
        /// What it changes.
        impact: String,
    },
    /// A group of tool calls.
    Tools {
        /// A one-line summary of the group.
        summary: String,
        /// Whether running.
        running: bool,
        /// The tool calls of the group.
        tools: Vec<ToolRowView>,
    },
}

/// A piece of text with one style.
#[allow(
    clippy::struct_excessive_bools,
    reason = "the style flags are independent of each other"
)]
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct SpanView {
    /// The text.
    pub text: String,
    /// Whether bold.
    pub bold: bool,
    /// Whether italic.
    pub italic: bool,
    /// Whether struck through.
    pub strike: bool,
    /// Whether inline code.
    pub code: bool,
    /// The link target, only for http and https.
    pub link: Option<String>,
}

/// One cell of a table.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct CellView {
    /// The text of the cell.
    pub spans: Vec<SpanView>,
}

/// How a table column is aligned.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum AlignView {
    /// No alignment given.
    Auto,
    /// Left.
    Left,
    /// Centered.
    Center,
    /// Right.
    Right,
}

/// The class of a run of code.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum TokenView {
    /// No special class.
    Plain,
    /// A comment.
    Comment,
    /// A keyword.
    Keyword,
    /// A string.
    String,
    /// A number or constant.
    Number,
    /// A function name.
    Function,
    /// A type name.
    Type,
}

/// A run of code text with one token class.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct RunView {
    /// The text.
    pub text: String,
    /// The token class.
    pub token: TokenView,
}

/// One block of a reply.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum BlockView {
    /// A paragraph.
    Paragraph {
        /// The text.
        spans: Vec<SpanView>,
    },
    /// A heading.
    Heading {
        /// The level, 1 to 6.
        level: u8,
        /// The text.
        spans: Vec<SpanView>,
    },
    /// One list item.
    ListItem {
        /// The nesting depth, 1 for a top-level list.
        depth: u8,
        /// The marker: `-` or a number with a dot.
        marker: String,
        /// The checkbox of a task item.
        checked: Option<bool>,
        /// The text.
        spans: Vec<SpanView>,
    },
    /// A quoted paragraph.
    Quote {
        /// The text.
        spans: Vec<SpanView>,
    },
    /// A code block.
    Code {
        /// The language, or an empty string.
        language: String,
        /// The lines, each a list of runs.
        lines: Vec<Vec<RunView>>,
    },
    /// A table.
    Table {
        /// The alignment of each column.
        alignments: Vec<AlignView>,
        /// The header cells.
        head: Vec<CellView>,
        /// The rows.
        rows: Vec<Vec<CellView>>,
    },
    /// A footnote definition.
    Footnote {
        /// The footnote number.
        label: String,
        /// The text.
        spans: Vec<SpanView>,
    },
    /// A thematic break.
    Rule,
    /// A local image.
    Image {
        /// The key to load the image with.
        key: String,
        /// The alt text.
        alt: String,
        /// The source to show when the image fails.
        source: String,
        /// The text names the image by its path: it takes no room until it is there.
        named: bool,
    },
    /// A Mermaid diagram.
    Diagram {
        /// The key to load the diagram with.
        key: String,
        /// The Mermaid source.
        source: String,
    },
}

const LAST_VIEW: &str = "Showing the last view. Messages send when connected.";

fn banner_of(title: &str, detail: Option<&str>, tone: BannerTone) -> BannerView {
    BannerView {
        title: title.to_owned(),
        detail: detail.map(str::to_owned),
        tone,
    }
}

/// Adds to `banner` how many messages wait, for a phone that has had no snapshot since the app
/// started and so cannot show them in their threads.
#[must_use]
pub(crate) fn with_waiting(
    mut banner: BannerView,
    connection: &ConnectionView,
    waiting: usize,
) -> BannerView {
    use ConnectionView::{Connecting, DesktopOffline, InUseElsewhere, Incompatible, Online};
    let line = match (connection, waiting) {
        (_, 0) => return banner,
        (
            Connecting
            | DesktopOffline
            | Online
            | InUseElsewhere { .. }
            | Incompatible { .. }
            | ConnectionView::Reconnecting { .. },
            1,
        ) => "1 message sends when connected.".to_owned(),
        (
            Connecting
            | DesktopOffline
            | Online
            | InUseElsewhere { .. }
            | Incompatible { .. }
            | ConnectionView::Reconnecting { .. },
            n,
        ) => format!("{n} messages send when connected."),
        _ => return banner,
    };
    // "Showing the last view" is not true yet, so the line takes its place.
    banner.detail = Some(match banner.detail {
        Some(detail) if detail != LAST_VIEW => format!("{detail} {line}"),
        _ => line,
    });
    banner
}

/// Returns the banner for a connection state. While the phone is online and not stale, limit
/// lines take the place of the plain "Online" banner.
#[must_use]
pub fn banner(
    connection: &ConnectionView,
    stale: bool,
    limits: &[LimitLine],
    checking: bool,
) -> BannerView {
    use BannerTone::{Error, Good, Neutral, Warning};
    if let (ConnectionView::Online, false, Some(first)) = (connection, stale, limits.first()) {
        let detail = limits[1..]
            .iter()
            .fold(first.detail.clone(), |detail, other| {
                format!("{detail} Also: {}.", other.title)
            });
        let tone = match first.tone {
            LimitTone::Error => Error,
            LimitTone::Warning => Warning,
        };
        return banner_of(&first.title, Some(&detail), tone);
    }
    match connection {
        ConnectionView::Starting => banner_of("Starting", None, Neutral),
        ConnectionView::Unpaired => banner_of(
            "Not paired",
            Some("Pair with the code from the desktop app's Settings on your Mac."),
            Neutral,
        ),
        ConnectionView::Connecting => banner_of("Connecting", None, Neutral),
        ConnectionView::Online if stale => banner_of(
            "Waiting for the desktop",
            Some("If the desktop app asks, allow this phone."),
            Neutral,
        ),
        ConnectionView::Online if checking => banner_of("Checking", None, Good),
        ConnectionView::Online => banner_of("Online", None, Good),
        ConnectionView::DesktopOffline => banner_of("Desktop offline", Some(LAST_VIEW), Warning),
        ConnectionView::Reconnecting { attempt: 0 } => {
            banner_of("Reconnecting", Some(LAST_VIEW), Warning)
        }
        ConnectionView::Reconnecting { attempt } => banner_of(
            &format!("Reconnecting (attempt {attempt})"),
            Some(LAST_VIEW),
            Warning,
        ),
        ConnectionView::InUseElsewhere { retrying: true } => banner_of(
            "In use elsewhere",
            Some("Another phone is using this desktop. Retrying."),
            Warning,
        ),
        ConnectionView::InUseElsewhere { retrying: false } => banner_of(
            "In use elsewhere",
            Some("This phone is connected in another place. Open the app again to retry."),
            Warning,
        ),
        ConnectionView::Incompatible { phone, desktop } => {
            let advice = if desktop.min > phone.max {
                "Update this app. It speaks"
            } else {
                "Update the desktop app on your Mac. This app speaks"
            };
            banner_of(
                "Update needed",
                Some(&format!(
                    "{advice} protocol {} to {}, and the desktop speaks {} to {}.",
                    phone.min, phone.max, desktop.min, desktop.max
                )),
                Error,
            )
        }
        ConnectionView::Revoked => banner_of(
            "Access revoked",
            Some("The desktop removed this phone. Pair again."),
            Error,
        ),
    }
}
