use serde::{Deserialize, Serialize};
use typeshare::typeshare;

/// An inclusive range of protocol versions a peer supports.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
pub struct VersionRange {
    /// The lowest protocol version.
    pub min: u16,
    /// The highest protocol version.
    pub max: u16,
}

/// The payload of the first handshake message, sent by the phone.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct Hello {
    /// The protocol versions the phone supports.
    pub versions: VersionRange,
    /// The one-time secret from the pairing code, sent only when pairing.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pairing_secret: Option<String>,
    /// The phone's display name, sent only when pairing.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
}

/// The payload of the desktop's handshake reply.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum HelloReply {
    /// The desktop accepted the phone.
    Accepted {
        /// The protocol version both sides will use.
        version: u16,
    },
    /// The two sides share no protocol version.
    Incompatible {
        /// The versions the desktop supports.
        versions: VersionRange,
    },
    /// The desktop refused the phone.
    Refused,
}

/// A model, named by its provider and id.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct ModelRef {
    /// The provider id.
    pub provider: String,
    /// The model id.
    pub model: String,
}

/// A model the New thread picker offers.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct ModelChoice {
    /// The provider id.
    pub provider: String,
    /// The model id.
    pub model: String,
    /// The name shown in the picker.
    pub label: String,
}

/// A project that groups threads.
#[allow(
    clippy::struct_excessive_bools,
    reason = "each flag is its own optional wire field"
)]
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct Project {
    /// The project id.
    pub id: String,
    /// The project name.
    pub name: String,
    /// Whether the New thread screen offers a worktree for this project.
    #[serde(default, skip_serializing_if = "is_false")]
    pub offers_worktree: bool,
    /// Whether the New thread screen offers the Lifecycle / Freeform choice for this project.
    #[serde(default, skip_serializing_if = "is_false")]
    pub offers_process: bool,
    /// The id of the project's stored icon.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<String>,
    /// Whether the project header has a Run button.
    #[serde(default, skip_serializing_if = "is_false")]
    pub offers_run: bool,
    /// Whether the project header offers Remove worktree.
    #[serde(default, skip_serializing_if = "is_false")]
    pub offers_remove_worktree: bool,
}

/// Where a new thread runs.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum StartEnvironment {
    /// In the project folder.
    Local,
    /// In a new worktree.
    Worktree,
}

/// The process a new thread runs.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum StartKind {
    /// The task lifecycle where it can run. `spec` on the wire, as older phones and desktops send it.
    #[serde(rename = "spec")]
    Lifecycle,
    /// A normal thread.
    Freeform,
    /// A kind this version does not know.
    #[serde(other)]
    Unknown,
}

/// What a quiet mark says about a thread.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum QuietKind {
    /// The task waits on CI checks.
    Ci,
    /// The thread sleeps until a scheduled wake-up.
    Sleeping,
}

/// The mark of a thread that waits quietly: on CI checks or asleep until a scheduled run.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct QuietMark {
    /// Whether the thread waits on CI or sleeps.
    pub kind: QuietKind,
    /// Whether the mark comes from threads under this one, not from the thread itself.
    #[serde(default, skip_serializing_if = "is_false")]
    pub rolled_up: bool,
    /// When the thread wakes, as an ISO 8601 time. Left out when unknown.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wakes_at: Option<String>,
}

/// The run state of a thread.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ThreadStatus {
    /// The thread is not running.
    Idle,
    /// The thread is running.
    Running,
    /// The last run of the thread failed.
    Failed,
}

/// The pause of a thread. Left out for a thread that no pause holds.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ThreadPause {
    /// The running steps are finishing.
    Pausing,
    /// The tree is paused.
    Paused,
    /// A full disk paused the tree, and the disk is still full.
    PausedDisk,
}

/// The pause action a thread offers.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PauseAction {
    /// The `pause` thread action.
    Pause,
    /// The `resume` thread action.
    Resume,
    /// The `resume` thread action, although the disk is still full.
    ResumeAnyway,
}

/// One row of the thread list.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct ThreadSummary {
    /// The thread id.
    pub id: String,
    /// The id of the project the thread belongs to.
    pub project_id: String,
    /// The thread title.
    pub title: String,
    /// The run state of the thread.
    pub status: ThreadStatus,
    /// The lifecycle stage, when the thread has one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stage: Option<String>,
    /// The backlog task the thread works on, when it has one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub backlog_task: Option<String>,
    /// The session's model as `provider:model`, when it has one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    /// The session's thinking level, when it has one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thinking_level: Option<String>,
    /// Whether the thread waits for the user.
    pub needs_you: bool,
    /// Whether the row shows the grey running mark: threads under it run, the thread itself does not.
    #[serde(default, skip_serializing_if = "is_false")]
    pub rolled_up_running: bool,
    /// The CI or sleep mark of the row. Left out when the row shows none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quiet_mark: Option<QuietMark>,
    /// The id of the task's lead, when this thread is a worker or helper of a task.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub task_lead: Option<String>,
    /// The pills of the task, when this thread is a task's lead: the lead first, in the desktop's order.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub task_threads: Vec<TaskThread>,
    /// The id of the workflow thread, when this thread is a subtask lead of an epic workflow or a worker or helper of one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub workflow_thread: Option<String>,
    /// True when this thread is a subtask lead of an epic workflow, or a worker or helper of one,
    /// and the workflow thread is not on the phone because it is archived. Never set with `workflow_thread`.
    #[serde(default, skip_serializing_if = "is_false")]
    pub workflow_archived: bool,
    /// The pills of a workflow thread: its own pill first, then its subtask leads.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub workflow_threads: Vec<TaskThread>,
    /// The progress text of an epic workflow thread, as the desktop sidebar shows it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub workflow_progress: Option<String>,
    /// The merge status line of a task's lead, "Approved for merge - <what>", as the desktop sidebar shows it. Needs protocol version 14.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub merge_status: Option<String>,
    /// The disk space of the thread's task, as the desktop shows it, for example "38 GB". Set only
    /// for a task that takes a lot of space. Optional in every protocol version.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub disk_size: Option<String>,
    /// The thread's pause. Left out when there is none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pause: Option<ThreadPause>,
    /// The pause action the desktop's thread menu offers. Left out when there is none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pause_action: Option<PauseAction>,
}

#[allow(
    clippy::trivially_copy_pass_by_ref,
    reason = "serde passes a reference"
)]
fn is_false(value: &bool) -> bool {
    !*value
}

#[allow(
    clippy::trivially_copy_pass_by_ref,
    reason = "serde passes a reference"
)]
fn is_zero(value: &u32) -> bool {
    *value == 0
}

/// One message in the open thread's queue. Needs protocol version 12 to act on it.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct QueuedMessage {
    /// The desktop's id of the queued message.
    pub id: String,
    /// The text the queue shows.
    pub text: String,
    /// How many attachments the message has.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub attachments: u32,
    /// Whether the message can steer the running turn now.
    #[serde(default, skip_serializing_if = "is_false")]
    pub can_steer: bool,
    /// Whether the phone can edit the message's text.
    #[serde(default, skip_serializing_if = "is_false")]
    pub can_edit: bool,
}

/// A base folder the New project form suggests. Needs protocol version 11.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct BaseFolder {
    /// The absolute path of the folder.
    pub path: String,
    /// The names of up to three projects in the folder, in project list order.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub projects: Vec<String>,
    /// How many projects the folder holds.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub project_count: u32,
}

/// What a merge queue lane is doing. Needs protocol version 14.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum MergeActivity {
    /// The lane has a head.
    Active,
    /// The lane has tasks and no head.
    Waiting,
    /// The lane is paused until the user resumes it.
    Paused,
}

/// One task of a merge queue lane. Needs protocol version 14.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct MergeEntry {
    /// The task's lead thread id.
    pub thread: String,
    /// The thread title.
    pub title: String,
    /// The 1-based place in the lane's order; none for a task that is fixing.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub position: Option<u32>,
    /// Whether the task is the lane's head.
    pub head: bool,
    /// What the task is doing, as the desktop's Merge queue section shows it.
    pub step_text: String,
    /// When the step started, as an ISO time.
    pub step_since: String,
}

/// One lane of the merge queue: a repository and a base branch. Needs protocol version 14.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct MergeLane {
    /// The lane id, `<repository>:<base>`.
    pub id: String,
    /// The label, `<repository> into <base>`.
    pub label: String,
    /// What the lane is doing.
    pub activity: MergeActivity,
    /// Why the lane is paused, when it is.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub paused_text: Option<String>,
    /// The tasks in the lane's order, then the tasks that are fixing.
    pub entries: Vec<MergeEntry>,
}

/// One thread of a task, as the desktop's pill row shows it.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct TaskThread {
    /// The thread id.
    pub id: String,
    /// "Lead", the worker's role label, or the helper's thread title.
    pub label: String,
    /// The run state of the thread itself.
    pub status: ThreadStatus,
    /// Whether the pill shows the needs-you mark.
    pub needs_you: bool,
    /// Whether the pill shows the grey running mark: threads under it run, the thread itself does not.
    #[serde(default, skip_serializing_if = "is_false")]
    pub rolled_up_running: bool,
    /// The CI or sleep mark of the pill. Left out when the pill shows none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quiet_mark: Option<QuietMark>,
    /// The provider id of the thread, for example "claude-bridge". Left out when unknown.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub provider: Option<String>,
}

/// Who wrote a transcript entry.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum EntryKind {
    /// An entry the user wrote.
    User,
    /// An entry the assistant wrote.
    Assistant,
    /// An entry of a tool call.
    Tool,
    /// A question record: a card the user was asked, open or closed.
    Question,
    /// A decision a lead made itself. Needs protocol version 13.
    Decision,
}

/// The decision types a lead can decide on its own. Needs protocol version 13.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DecisionType {
    /// The lead's own questions.
    Question,
    /// Backlog and out-of-scope findings.
    Backlog,
    /// The understanding card.
    Understanding,
    /// Design and plan approval.
    Design,
    /// Contract changes.
    Amendment,
    /// Worker model switch.
    WorkerModel,
    /// Task kind switch.
    TaskKind,
    /// Skip local tests.
    WaiveChecks,
    /// Merge.
    Merge,
    /// Done.
    Done,
    /// A subtask lead's questions, in an epic.
    SubtaskQuestion,
    /// The cards of a task's workers and helpers. Needs protocol version 15. A desktop no longer
    /// sends it in a decision row: such a card now has the type of its own row. It stays for
    /// decision entries saved under it and for the rows of an older desktop.
    SubthreadCard,
}

/// Who made a decision. Needs protocol version 13.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DecidedBy {
    /// The task lead.
    Lead,
    /// The lead of an epic workflow.
    WorkflowLead,
}

/// The setting of a decision type. Needs protocol version 13.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DecisionValue {
    /// The user decides.
    Ask,
    /// The lead decides.
    Lead,
}

/// What a pick sets a thread's decision type to. Needs protocol version 13.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DecisionPick {
    /// The user decides.
    Ask,
    /// The lead decides.
    Lead,
    /// Remove the thread's pin and follow the project default.
    Default,
}

/// A decision a lead made itself, for an entry of kind `decision`. Needs protocol version 13.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct DecisionEntry {
    /// The decision type.
    pub decision_type: DecisionType,
    /// The label of the decision type.
    pub label: String,
    /// Who decided.
    pub decided_by: DecidedBy,
    /// The subtask the decision is for, in an epic.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subtask: Option<String>,
    /// What was decided.
    pub what: String,
    /// Why.
    pub why: String,
    /// What it costs.
    pub cost: String,
    /// What it changes.
    pub impact: String,
}

/// One archived task or thread of the archive list. Needs protocol version 20.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct ArchivedTask {
    /// The thread id.
    pub thread: String,
    /// The thread's title.
    pub title: String,
    /// The name of the project the thread belongs to.
    pub project: String,
    /// The epic the task was a subtask of, when it was one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub epic: Option<String>,
    /// When the thread was archived, as an ISO 8601 time.
    pub archived_at: String,
    /// The task's length and disk space in a few words, for its row, when it has a report.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub summary: Option<String>,
    /// The lines of the task's closing report, its length first. Empty for a thread without one.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub report: Vec<String>,
    /// The thread's own account of what it cleaned up, word for word, when it gave one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cleanup: Option<String>,
}

/// One decision type of a thread or a project with its setting. Needs protocol version 13.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct DecisionRow {
    /// The decision type.
    pub decision_type: DecisionType,
    /// The label of the decision type.
    pub label: String,
    /// The setting.
    pub value: DecisionValue,
    /// Whether the thread pinned this type; never set for a project.
    #[serde(default, skip_serializing_if = "is_false")]
    pub pinned: bool,
}

/// What a question record holds besides its heading, which is the entry text.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct QuestionEntry {
    /// The request id of the question; it is the id of its card while open.
    pub id: String,
    /// The subtask the question belongs to, in a workflow thread.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subtask: Option<String>,
    /// The label of the worker or helper thread that raised the card, when it is not the thread itself.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from: Option<String>,
    /// How the question closed; none while it is open.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub outcome: Option<String>,
    /// The labels of the sections of the record; an empty label is the unnamed section.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub sections: Vec<String>,
}

/// How a card is closed without picking an option.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CardClose {
    /// Dismiss a choice.
    Dismiss,
    /// Cancel a confirmation.
    Cancel,
}

/// An open card the user can answer: only what is needed to answer it.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct Card {
    /// The request id of the question.
    pub id: String,
    /// The id of the thread that owns the card; answers go to it.
    pub thread: String,
    /// The subtask the card belongs to, in a workflow thread.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subtask: Option<String>,
    /// The label of the worker or helper thread that raised the card, when it is not the thread itself.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from: Option<String>,
    /// The heading of the question.
    pub heading: String,
    /// The options, in order; a confirmation has one, "Confirm".
    pub options: Vec<String>,
    /// How the card closes without an option.
    pub close: CardClose,
}

/// A page of one section of a question record.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct SectionPage {
    /// The thread of the record.
    pub thread: String,
    /// The request id of the record.
    pub question: String,
    /// The index of the section in the entry's `sections`.
    pub section: u32,
    /// The UTF-8 byte offset the text starts at.
    pub offset: u32,
    /// The UTF-8 byte length of the whole section.
    pub total: u32,
    /// The text of the page, whole characters.
    pub text: String,
}

/// One numbered entry of a thread transcript.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct TranscriptEntry {
    /// The position of the entry in the transcript.
    pub index: u32,
    /// Who wrote the entry.
    pub kind: EntryKind,
    /// The text of the entry.
    pub text: String,
    /// Whether the entry is still being written.
    pub streaming: bool,
    /// The question record, for an entry of kind `question`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub question: Option<QuestionEntry>,
    /// The names of the image attachments of a user entry.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub images: Vec<String>,
    /// The tool call, for an entry of kind `tool`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool: Option<ToolCall>,
    /// How long the turn that starts here worked, in milliseconds.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub worked_ms: Option<u32>,
    /// The decision, for an entry of kind `decision`. Needs protocol version 13.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub decision: Option<DecisionEntry>,
    /// The sender's id of a user entry. Needs protocol version 16.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub message_id: Option<String>,
}

/// The tool call of a transcript entry of kind `tool`.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct ToolCall {
    /// The name of the tool.
    pub name: String,
    /// Whether the call failed.
    pub failed: bool,
    /// The raw error of a failed setup step, when the desktop has it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// Where an image of a thread comes from.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum ImageSource {
    /// An image attachment of a user entry.
    Attachment {
        /// The index of the entry.
        entry: u32,
        /// The position among the image attachments of the entry.
        index: u32,
    },
    /// A local file the transcript refers to.
    File {
        /// The path of the file on the desktop.
        path: String,
    },
    /// A project's icon. Needs protocol version 4.
    ProjectIcon {
        /// The project id.
        project: String,
        /// The id of the icon.
        icon: String,
    },
}

/// A page of the bytes of an image.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct ImagePage {
    /// The thread of the image.
    pub thread: String,
    /// The image the page belongs to.
    pub image: ImageSource,
    /// The byte offset of this page.
    pub offset: u32,
    /// The size of the whole image in bytes.
    pub total: u32,
    /// The bytes of this page, as standard base64 with padding.
    pub data: String,
    /// The attempt of the request; the answer echoes it.
    pub attempt: u32,
}

/// A run of transcript entries; `entries[i].index == start + i`.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct TranscriptPage {
    /// The id of the thread the page belongs to.
    pub thread: String,
    /// The index of the first entry of the page.
    pub start: u32,
    /// The entries of the page.
    pub entries: Vec<TranscriptEntry>,
}

/// The tone of a limit line.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LimitTone {
    /// Requests are refused.
    Error,
    /// Work goes on but costs money.
    Warning,
}

/// One limit status, as the desktop words it.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct LimitLine {
    /// The tone of the line.
    pub tone: LimitTone,
    /// The short title.
    pub title: String,
    /// The detail text.
    pub detail: String,
}

/// How a thread's intent was found.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum IntentKind {
    /// The understanding the user confirmed.
    Understanding,
    /// The first message of a task whose understanding is not confirmed yet.
    Unconfirmed,
    /// The first message of a thread outside a task.
    Message,
    /// There is no message yet.
    Empty,
}

/// What a thread is trying to achieve.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct ThreadIntent {
    /// How the intent was found.
    pub kind: IntentKind,
    /// The markdown text; empty for `empty`.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub text: String,
}

/// The status of a row of the workflow board.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum BoardNodeKind {
    /// The subtask is merged.
    Done,
    /// The subtask failed.
    Failed,
    /// The subtask's lead waits for the user.
    NeedsYou,
    /// The subtask's lead runs.
    Running,
    /// The subtask is ready and waits for a free slot.
    Queued,
    /// The subtask waits on other subtasks.
    Waiting,
}

/// A subtask row of the workflow board.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct BoardRow {
    /// The subtask's task id.
    pub task_id: String,
    /// The subtask's title.
    pub title: String,
    /// The status kind.
    pub kind: BoardNodeKind,
    /// The status text, worded by the desktop.
    pub label: String,
    /// The error of a failed subtask.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    /// The lead's thread id, when the phone lists it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lead: Option<String>,
}

/// A step of the workflow board.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct BoardStep {
    /// The step's name.
    pub name: String,
    /// Blockers that every blocked row of the step shares.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub after: Vec<String>,
    /// The rows of the step.
    pub rows: Vec<BoardRow>,
}

/// A subtask that needs the user's attention.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct BoardAttention {
    /// The subtask's task id.
    pub task_id: String,
    /// The subtask's title.
    pub title: String,
    /// `failed` or `needs_you`.
    pub kind: BoardNodeKind,
    /// The lead's thread id, when the phone lists it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lead: Option<String>,
}

/// A design that waits for the user's approval.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct BoardApproval {
    /// The lead's thread; the answer goes to it.
    pub thread: String,
    /// The request id of the confirm card.
    pub card: String,
    /// The task name, without the "Approve design: " prefix.
    pub title: String,
    /// Markdown.
    pub message: String,
}

/// The board of a workflow thread.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct WorkflowBoard {
    /// The parent task's id.
    pub parent_task: String,
    /// The number of subtasks.
    pub total: u32,
    /// The number of merged subtasks.
    pub merged: u32,
    /// The number of subtasks that need the user.
    pub needs_you: u32,
    /// The number of running subtasks that do not need the user.
    pub running: u32,
    /// The number of failed subtasks.
    pub failed: u32,
    /// Subtasks with a running lead, whether they need the user or not.
    pub slots: u32,
    /// The most leads that run at once.
    pub concurrency: u32,
    /// Failed subtasks, then subtasks that need the user.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub attention: Vec<BoardAttention>,
    /// The steps, in order.
    pub steps: Vec<BoardStep>,
    /// The designs that wait for approval.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub approvals: Vec<BoardApproval>,
}

/// The full projection, sent for every `subscribe`.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct StateSnapshot {
    /// The sequence number of this snapshot.
    pub seq: u32,
    /// All projects.
    pub projects: Vec<Project>,
    /// All threads.
    pub threads: Vec<ThreadSummary>,
    /// The transcript page of the subscribed thread, when there is one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub transcript: Option<TranscriptPage>,
    /// The open card of the subscribed thread, if any.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub cards: Vec<Card>,
    /// The MCP servers the subscribed thread's run waits for. Needs protocol version 17.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub mcp_waits: Vec<McpWait>,
    /// The queued messages of the subscribed thread, in queue order.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub queue: Vec<QueuedMessage>,
    /// The lanes of the merge queue. Needs protocol version 14.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub merge_queue: Vec<MergeLane>,
    /// The provider limit lines to show, if any.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub limits: Vec<LimitLine>,
    /// The intent of the subscribed thread, when there is one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub intent: Option<ThreadIntent>,
    /// The board of the subscribed workflow thread, when it is one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub workflow: Option<WorkflowBoard>,
}

/// A numbered change that applies to the push numbered `base`.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct StateChange {
    /// The sequence number of this change.
    pub seq: u32,
    /// The sequence number of the state this change applies to.
    pub base: u32,
    /// The new project list, when it changed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub projects: Option<Vec<Project>>,
    /// The threads that were added or changed.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub threads: Vec<ThreadSummary>,
    /// The ids of the threads that were removed.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub removed_threads: Vec<String>,
    /// The new thread order, when it changed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thread_order: Option<Vec<String>>,
    /// A new transcript page, when one is needed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub transcript: Option<TranscriptPage>,
    /// The new card list of the subscribed thread, when it changed; empty once the card closed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cards: Option<Vec<Card>>,
    /// The new MCP waits of the subscribed thread, when they changed; empty once none is left.
    /// Needs protocol version 17.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mcp_waits: Option<Vec<McpWait>>,
    /// The new queue of the subscribed thread, when it changed; empty once it is empty.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub queue: Option<Vec<QueuedMessage>>,
    /// The new lanes of the merge queue, when they changed; empty once there are none. Needs protocol version 14.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub merge_queue: Option<Vec<MergeLane>>,
    /// The new limit lines, when they changed; empty once none shows.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limits: Option<Vec<LimitLine>>,
    /// The new intent of the subscribed thread, when it changed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub intent: Option<ThreadIntent>,
    /// The new board of the subscribed workflow thread, when it changed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub workflow: Option<WorkflowBoard>,
}

/// The kind of an uploaded attachment.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum UploadKind {
    /// An image the desktop checks like its composer's images.
    Image,
    /// Any other file.
    File,
}

/// An MCP server that a thread's run waits for.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct McpWait {
    /// The id an action names the wait by.
    pub id: String,
    /// The name of the server.
    pub server: String,
    /// Where the wait stands.
    pub state: McpWaitState,
    /// The last thing that went wrong.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    /// The sign-in page, while a sign-in started on the phone is open.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sign_in: Option<McpSignInLink>,
}

/// The sign-in page of an MCP server and the loopback address it redirects to.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct McpSignInLink {
    /// The page to open.
    pub url: String,
    /// The address whose request the phone catches.
    pub redirect: String,
}

/// Where a wait for an MCP server stands.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum McpWaitState {
    /// The server needs a sign-in.
    NeedsSignIn,
    /// A sign-in is starting.
    Starting,
    /// A sign-in started on the phone waits for the redirect.
    SignInOpen,
    /// A sign-in is open on the desktop.
    OnMac,
    /// The server failed to connect.
    Failed,
    /// The desktop is connecting to the server.
    Checking,
}

/// What the phone does about a wait for an MCP server.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum McpWaitAction {
    /// Start a sign-in for the phone.
    SignIn,
    /// Stop the running sign-in.
    CancelSignIn,
    /// Give the desktop the address the sign-in page redirected to.
    FinishSignIn {
        /// The address, with the authorization code.
        redirect: RedirectUrl,
    },
    /// Connect to the server again.
    CheckAgain,
    /// Let the run continue without the server.
    Skip,
}

/// The address a sign-in page redirected to. It holds an authorization code, so its debug text
/// does not show it.
#[typeshare]
#[derive(Serialize, Deserialize, Clone, PartialEq, Eq)]
pub struct RedirectUrl(pub String);

impl std::fmt::Debug for RedirectUrl {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("RedirectUrl(..)")
    }
}

/// What the phone asks a thread to do.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum ThreadAction {
    /// Send text to the thread.
    Send {
        /// The text to send.
        text: String,
        /// The upload ids of the attachments, in order. Needs protocol version 3.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        attachments: Vec<String>,
    },
    /// Steer the running thread.
    Steer {
        /// The text to steer the running thread with.
        text: String,
        /// The upload ids of the attachments, in order. Needs protocol version 3.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        attachments: Vec<String>,
    },
    /// Queue text for the next turn.
    Queue {
        /// The text to queue for the next turn.
        text: String,
        /// The upload ids of the attachments, in order. Needs protocol version 3.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        attachments: Vec<String>,
    },
    /// Stop the running thread.
    Stop,
    /// Answer an open card with an option, a text, or both.
    Answer {
        /// The request id of the card.
        card: String,
        /// The index of the chosen option.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        option: Option<u32>,
        /// Text typed with the answer.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        text: Option<String>,
    },
    /// Dismiss a choice or cancel a confirmation.
    Dismiss {
        /// The request id of the card.
        card: String,
    },
    /// Archive the thread and the threads it started, like the sidebar's Archive. Needs protocol version 9.
    Archive,
    /// Pause the thread's tree, like the desktop's Pause. Needs protocol version 19.
    Pause,
    /// Resume the thread's tree, like the desktop's Resume. Needs protocol version 19.
    Resume,
    /// Act on an MCP server the thread's run waits for. Needs protocol version 17.
    Mcp {
        /// The id of the wait.
        wait: String,
        /// What to do.
        action: McpWaitAction,
    },
    /// Change the thread's model. Needs protocol version 7.
    SetModel {
        /// The provider id.
        provider: String,
        /// The model id.
        model: String,
    },
    /// Change the thread's thinking level. Needs protocol version 7.
    SetThinkingLevel {
        /// The thinking level.
        level: String,
    },
    /// Steer the running turn with a queued message now. Needs protocol version 12.
    SteerQueued {
        /// The queued message id.
        message: String,
    },
    /// Replace the text of a queued message. Needs protocol version 12.
    EditQueued {
        /// The queued message id.
        message: String,
        /// The new text.
        text: String,
    },
    /// Delete a queued message. Needs protocol version 12.
    RemoveQueued {
        /// The queued message id.
        message: String,
    },
    /// Take the task out of the merge queue, like the desktop's Leave queue. Needs protocol version 14.
    LeaveMergeQueue,
    /// Set or reset one decision type of the thread. Needs protocol version 13.
    SetDecision {
        /// The decision type.
        decision_type: DecisionType,
        /// The new setting, or `default` to remove the pin.
        value: DecisionPick,
    },
}

/// What the phone asks a project header to do. Needs protocol version 5.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum ProjectAction {
    /// Rename the project.
    Rename {
        /// The new name.
        name: String,
    },
    /// Hide the project's icon.
    HideIcon,
    /// Detect the project's icon again.
    DetectIcon,
    /// Remove the project's worktree.
    RemoveWorktree,
    /// Remove the project.
    Remove,
    /// Start a script of the project.
    RunScript {
        /// The id of the script.
        script: String,
    },
    /// Stop a run of the project.
    StopRun {
        /// The id of the run.
        run: String,
    },
    /// Set the project's default for one decision type. Needs protocol version 13.
    SetDecisionDefault {
        /// The decision type.
        decision_type: DecisionType,
        /// The new default.
        value: DecisionValue,
    },
}

/// One script of a project.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct Script {
    /// The script id.
    pub id: String,
    /// The script name.
    pub name: String,
    /// The command the script runs.
    pub command: String,
    /// The id of the script's active run, when it runs.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub run: Option<String>,
}

/// The scripts of one source: `package.json`, a package name, or `Makefile`.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct ScriptGroup {
    /// The source of the scripts.
    pub label: String,
    /// The scripts of the source.
    pub scripts: Vec<Script>,
}

/// A project that has a Backlog.md backlog. Needs protocol version 10.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct BacklogProject {
    /// The project id: the backlog repository id.
    pub id: String,
    /// The project's name.
    pub name: String,
}

/// Why the desktop cannot read a backlog or a task. Needs protocol version 10.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum BacklogProblemKind {
    /// The Backlog.md command is not installed.
    CliMissing,
    /// The command failed.
    CliError,
    /// The command's output has an unknown shape.
    Schema,
    /// The project has no backlog, or the task does not exist.
    NotFound,
}

/// A backlog problem. Needs protocol version 10.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct BacklogProblem {
    /// What went wrong.
    pub kind: BacklogProblemKind,
    /// A message for the user.
    pub message: String,
}

/// One task of a backlog list. Needs protocol version 10.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct BacklogTask {
    /// The task id, for example TASK-12.
    pub id: String,
    /// The title.
    pub title: String,
    /// The status.
    pub status: String,
    /// The priority in lower case.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub priority: Option<String>,
    /// The task type.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub task_type: Option<String>,
    /// The labels.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub labels: Vec<String>,
    /// The milestone.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub milestone: Option<String>,
    /// The ids of the tasks this one depends on.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub dependencies: Vec<String>,
    /// The parent task id.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent: Option<String>,
    /// Whether Backlog.md says the task is ready.
    #[serde(default, skip_serializing_if = "is_false")]
    pub ready: bool,
    /// The index of the task in the desktop's manual order.
    pub rank: u32,
    /// The creation time in Unix seconds.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub created: Option<u32>,
    /// The update time in Unix seconds, else the creation time.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub updated: Option<u32>,
}

/// One page of a project's task list. Needs protocol version 10.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct BacklogList {
    /// The project id.
    pub project: String,
    /// Counts up per read of the list for this phone.
    pub revision: u32,
    /// The index of the page's first task.
    pub start: u32,
    /// The number of tasks in the list.
    pub total: u32,
    /// The statuses of the backlog, in order.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub statuses: Vec<String>,
    /// The tasks of this page.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tasks: Vec<BacklogTask>,
    /// Why the list cannot be read; then there are no tasks.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub problem: Option<BacklogProblem>,
}

/// An acceptance criterion. Needs protocol version 10.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct BacklogCriterion {
    /// The criterion's text.
    pub text: String,
    /// Whether it is checked.
    #[serde(default, skip_serializing_if = "is_false")]
    pub checked: bool,
}

/// A comment on a task. Needs protocol version 10.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct BacklogComment {
    /// The comment's markdown.
    pub body: String,
    /// The author.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub author: Option<String>,
    /// The date as the CLI prints it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub created: Option<String>,
}

/// The text of one task. Needs protocol version 10.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct BacklogTaskDetail {
    /// The project id.
    pub project: String,
    /// The task id.
    pub task: String,
    /// The creation date as the CLI prints it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub created: Option<String>,
    /// The update date as the CLI prints it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub updated: Option<String>,
    /// The description, markdown.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// The acceptance criteria.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub criteria: Vec<BacklogCriterion>,
    /// The implementation plan, markdown.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plan: Option<String>,
    /// The implementation notes, markdown.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub notes: Option<String>,
    /// The final summary, markdown.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub summary: Option<String>,
    /// The comments.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub comments: Vec<BacklogComment>,
    /// The references.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub references: Vec<String>,
    /// Why the desktop cannot read the task.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub problem: Option<BacklogProblem>,
}

/// A project's scripts, or why they cannot be listed.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct ScriptList {
    /// The project id.
    pub project: String,
    /// The project folder's name; empty with an error.
    pub folder: String,
    /// The branch of the folder, when it has one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub branch: Option<String>,
    /// The script groups, in order.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub groups: Vec<ScriptGroup>,
    /// Why the scripts cannot be listed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// The state of a script run.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RunState {
    /// The run is going.
    Running,
    /// The run ended with exit code 0.
    Succeeded,
    /// The run ended with an error.
    Failed,
    /// The run was stopped.
    Stopped,
}

/// The header of a watched run and its new output.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct RunOutput {
    /// The run id.
    pub run: String,
    /// The script name.
    pub name: String,
    /// The command line of the run.
    pub command: String,
    /// The state of the run.
    pub state: RunState,
    /// The desktop's end label, for example "Exit code 3" or "Stopped (app quit)".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ended: Option<String>,
    /// Output text, with its ANSI escape codes.
    pub text: String,
    /// True when `text` replaces all output the phone holds; false when it follows it.
    pub replace: bool,
}

/// A message sent through an open session.
#[typeshare]
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum Message {
    /// Tells whether the sender is online.
    Presence {
        /// Whether the sender is online.
        online: bool,
    },
    /// Chooses the thread whose transcript the phone follows.
    Subscribe {
        /// The thread to follow, or none to follow no thread.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        thread: Option<String>,
    },
    /// The full state of the desktop.
    StateSnapshot(StateSnapshot),
    /// A change to the state of the desktop.
    StateChange(StateChange),
    /// Asks for an earlier page of a transcript.
    PageRequest {
        /// The thread whose transcript is requested.
        thread: String,
        /// The index the requested page must end before.
        before: u32,
    },
    /// A page of a transcript.
    TranscriptPage(TranscriptPage),
    /// Asks for a page of one section of a question record.
    SectionRequest {
        /// The thread of the record.
        thread: String,
        /// The request id of the record.
        question: String,
        /// The index of the section.
        section: u32,
        /// The UTF-8 byte offset to start at.
        offset: u32,
    },
    /// A page of a section of a question record.
    SectionPage(SectionPage),
    /// A command the phone sends for a thread.
    Command {
        /// The id that ties the result to the command.
        id: String,
        /// The thread the command is for.
        thread: String,
        /// What to do with the thread.
        action: ThreadAction,
    },
    /// The desktop's answer to a command.
    CommandResult {
        /// The id of the command.
        id: String,
        /// Whether the command worked.
        ok: bool,
        /// Why the command failed.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<String>,
        /// The thread a start created.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        thread: Option<String>,
        /// The run a `run_script` started.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        run: Option<String>,
    },
    /// Starts a new thread. Needs protocol version 4.
    StartThread {
        /// The id that ties the result to the start.
        id: String,
        /// The project id.
        project: String,
        /// Where the thread runs.
        environment: StartEnvironment,
        /// The process the thread runs.
        kind: StartKind,
        /// The first message.
        text: String,
        /// The picked model. Needs protocol version 6.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        model: Option<ModelRef>,
        /// The picked thinking level. Needs protocol version 6.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        thinking_level: Option<String>,
        /// The ids of the uploads to attach. Needs protocol version 6.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        attachments: Vec<String>,
    },
    /// Asks for a project's New thread options. Needs protocol version 6.
    NewThreadOptionsRequest {
        /// The project id.
        project: String,
    },
    /// A project's New thread options. Needs protocol version 6.
    NewThreadOptions {
        /// The project id.
        project: String,
        /// The models the New thread picker offers.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        models: Vec<ModelChoice>,
        /// The model a start without a pick uses.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        default_model: Option<ModelRef>,
        /// The thinking levels the picker offers.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        thinking_levels: Vec<String>,
        /// The thinking level a start without a pick uses.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        default_thinking_level: Option<String>,
    },
    /// Asks for the model options of a thread. Needs protocol version 7.
    ThreadModelOptionsRequest {
        /// The thread id.
        thread: String,
    },
    /// The models and thinking levels the desktop composer picker offers for a thread. Needs protocol version 7.
    ThreadModelOptions {
        /// The thread id.
        thread: String,
        /// The models the picker offers, in order.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        models: Vec<ModelChoice>,
        /// The thinking levels the picker offers, in order.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        thinking_levels: Vec<String>,
    },
    /// Asks for the projects that have a backlog. Needs protocol version 10.
    BacklogProjectsRequest,
    /// The projects that have a backlog, in the desktop Backlog picker's order. Needs protocol version 10.
    BacklogProjects {
        /// The projects, in order.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        projects: Vec<BacklogProject>,
    },
    /// Watches one project's backlog; no project stops the watch. Needs protocol version 10.
    BacklogWatch {
        /// The project id, or none to stop.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        project: Option<String>,
    },
    /// One page of the watched project's task list. Needs protocol version 10.
    BacklogList(BacklogList),
    /// Asks for the text of one task. Needs protocol version 10.
    BacklogTaskRequest {
        /// The project id.
        project: String,
        /// The task id.
        task: String,
    },
    /// The text of one task, or why the desktop cannot read it. Needs protocol version 10.
    BacklogTaskDetail(BacklogTaskDetail),
    /// Asks for the New project form's suggested base folders. Needs protocol version 11.
    NewProjectOptionsRequest,
    /// The suggested base folders; the first is the default. Needs protocol version 11.
    NewProjectOptions {
        /// The folders, default first.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        folders: Vec<BaseFolder>,
    },
    /// Creates a project like the desktop New project form; answered by `command_result`. Needs protocol version 11.
    CreateProject {
        /// The id that ties the result to the command.
        id: String,
        /// The base folder.
        base_folder: String,
        /// The folder name.
        name: String,
        /// What the user wants to build: the first message of the bootstrap thread.
        text: String,
    },
    /// Resumes a paused merge queue lane, like the desktop's Resume; answered by `command_result`. Needs protocol version 14.
    ResumeMergeLane {
        /// The id that ties the result to the command.
        id: String,
        /// The lane id, `<repository>:<base>`.
        lane: String,
    },
    /// Asks for the archived tasks and threads. Needs protocol version 20.
    ArchiveRequest,
    /// The archived tasks and threads the user started, newest first. Needs protocol version 20.
    ArchiveList {
        /// The tasks; the desktop sends the newest 100 at most.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        tasks: Vec<ArchivedTask>,
    },
    /// Asks for a thread's decision settings. Needs protocol version 13.
    ThreadDecisionsRequest {
        /// The thread id.
        thread: String,
    },
    /// A thread's decision settings, one row per decision type. Needs protocol version 13.
    ThreadDecisions {
        /// The thread id.
        thread: String,
        /// The rows, in the order of the decision types.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        rows: Vec<DecisionRow>,
    },
    /// Asks for a project's decision defaults. Needs protocol version 13.
    ProjectDecisionsRequest {
        /// The project id.
        project: String,
    },
    /// A project's decision defaults, one row per decision type. Needs protocol version 13.
    ProjectDecisions {
        /// The project id.
        project: String,
        /// The rows, in the order of the decision types.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        rows: Vec<DecisionRow>,
    },
    /// A header action for a project. Needs protocol version 5.
    ProjectCommand {
        /// The id that ties the result to the command.
        id: String,
        /// The project the command is for.
        project: String,
        /// What to do.
        action: ProjectAction,
    },
    /// Asks for a project's scripts. Needs protocol version 5.
    ScriptsRequest {
        /// The project id.
        project: String,
    },
    /// A project's scripts.
    Scripts(ScriptList),
    /// Chooses the one run whose output the phone follows, or none.
    WatchRun {
        /// The run to follow, or none to follow no run.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        run: Option<String>,
    },
    /// The header of a watched run and its new output.
    RunOutput(RunOutput),
    /// Says that a watched run does not exist.
    RunMissing {
        /// The run id.
        run: String,
    },
    /// Registers the phone for push notifications.
    PushRegistration {
        /// The push token of the phone.
        token: String,
    },
    /// Asks for a page of an image. Needs protocol version 2.
    ImageRequest {
        /// The thread of the image.
        thread: String,
        /// The image to read.
        image: ImageSource,
        /// The byte offset to start at.
        offset: u32,
        /// The attempt of the request; the answer echoes it.
        attempt: u32,
        /// Asks for the pages of an image over `MAX_IMAGE_BYTES`. Needs protocol version 18.
        #[serde(default, skip_serializing_if = "is_false")]
        large: bool,
    },
    /// A page of an image.
    ImagePage(ImagePage),
    /// Says that an image cannot be read.
    ImageMissing {
        /// The thread of the image.
        thread: String,
        /// The image that cannot be read.
        image: ImageSource,
        /// The offset of the request this answers.
        offset: u32,
        /// The attempt of the request; the answer echoes it.
        attempt: u32,
    },
    /// Starts the upload of one attachment. Needs protocol version 3.
    UploadStart {
        /// The id of the upload.
        upload: String,
        /// The id of the command the attachment belongs to.
        command: String,
        /// The thread the attachment is for; none for the attachments of a `start_thread`, whose id is the command.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        thread: Option<String>,
        /// The kind of the attachment.
        kind: UploadKind,
        /// The name of the attachment.
        name: String,
        /// The size of the attachment in bytes.
        size: u32,
    },
    /// A chunk of an upload.
    UploadChunk {
        /// The id of the upload.
        upload: String,
        /// The byte offset of the chunk.
        offset: u32,
        /// The bytes of the chunk, as standard base64 with padding.
        data: String,
    },
    /// Tells the phone how many bytes of an upload the desktop has.
    UploadAck {
        /// The id of the upload.
        upload: String,
        /// The bytes received so far.
        received: u32,
    },
    /// The desktop's answer to a finished or refused upload.
    UploadResult {
        /// The id of the upload.
        upload: String,
        /// Whether the upload was accepted.
        ok: bool,
        /// Why the upload was refused.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },
}
