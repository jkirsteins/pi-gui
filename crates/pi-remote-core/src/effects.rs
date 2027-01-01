use crate::view::{BacklogGrouping, BacklogSort};
use crux_core::capability::Operation;
use facet::Facet;
use serde::{Deserialize, Serialize};

pub use crate::effect::{Effect, EffectFfi};

/// A WebSocket request the shell performs.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum SocketOperation {
    /// Open a connection to a URL.
    Connect {
        /// The conn.
        conn: u32,
        /// The url.
        url: String,
    },
    /// Send a text frame.
    SendText {
        /// The conn.
        conn: u32,
        /// The text.
        text: String,
    },
    /// Send a binary frame.
    SendBinary {
        /// The conn.
        conn: u32,
        /// The bytes.
        bytes: Vec<u8>,
    },
    /// Close the connection.
    Close {
        /// The conn.
        conn: u32,
    },
}

/// What happened on a WebSocket.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum SocketEvent {
    /// The socket opened.
    Opened,
    /// A text frame arrived.
    Text {
        /// The text.
        text: String,
    },
    /// A binary frame arrived.
    Binary {
        /// The bytes.
        bytes: Vec<u8>,
    },
    /// The socket closed with a close code.
    Closed {
        /// The code.
        code: u16,
    },
}

impl Operation for SocketOperation {
    type Output = SocketEvent;
}

/// A request to the secure store.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum StoreOperation {
    /// Read the stored value.
    Load,
    /// Store a value.
    Save {
        /// The value.
        value: Vec<u8>,
    },
    /// Delete the stored value.
    Delete,
}

/// The secure store's answer.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum StoreOutput {
    /// The stored value, if any.
    Loaded {
        /// The value, when there is one.
        value: Option<Vec<u8>>,
    },
    /// The save or delete finished.
    Done,
}

impl Operation for StoreOperation {
    type Output = StoreOutput;
}

/// A request to the secure store of the waiting messages, apart from the credentials.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum WaitingStoreOperation {
    /// Read the saved messages.
    Load,
    /// Replace the saved messages in one step.
    Save {
        /// The value.
        value: Vec<u8>,
    },
    /// Delete the saved messages.
    Delete,
}

/// The waiting message store's answer.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum WaitingStoreOutput {
    /// The saved messages; no value only when none were saved.
    Loaded {
        /// The value, when there is one.
        value: Option<Vec<u8>>,
    },
    /// The save or delete finished.
    Done,
    /// The read or write did not work.
    Failed,
}

impl Operation for WaitingStoreOperation {
    type Output = WaitingStoreOutput;
}

/// A request to the phone's local preference store, which is not the secure store.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum PrefsOperation {
    /// Read the stored preferences.
    Load,
    /// Store the preferences.
    Save {
        /// The value.
        value: Vec<u8>,
    },
}

/// The preference store's answer.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum PrefsOutput {
    /// The stored preferences, if any.
    Loaded {
        /// The value, when there is one.
        value: Option<Vec<u8>>,
    },
    /// The save finished.
    Done,
}

impl Operation for PrefsOperation {
    type Output = PrefsOutput;
}

/// A request for random bytes.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct RandomOperation {
    /// The len.
    pub len: u32,
}

impl Operation for RandomOperation {
    type Output = Vec<u8>;
}

/// A request for a timer.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct TimerOperation {
    /// The ms.
    pub ms: u32,
}

impl Operation for TimerOperation {
    type Output = ();
}

/// A request to the shell to attest a new key or assert with an existing one.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum AttestOperation {
    /// Make a new key and attest it.
    Attest {
        /// The SHA-256 of the client data.
        client_data_hash: Vec<u8>,
    },
    /// Sign the client data with an attested key.
    Assert {
        /// The key id bytes.
        key: Vec<u8>,
        /// The SHA-256 of the client data.
        client_data_hash: Vec<u8>,
    },
}

/// The shell's answer to an attest request.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum AttestOutput {
    /// A new key and its attestation.
    Attested {
        /// The key id bytes.
        key: Vec<u8>,
        /// The attestation object.
        attestation: Vec<u8>,
    },
    /// An assertion by an attested key.
    Asserted {
        /// The assertion object.
        assertion: Vec<u8>,
    },
    /// The device has no App Attest.
    Unsupported,
    /// App Attest failed.
    Failed,
}

impl Operation for AttestOperation {
    type Output = AttestOutput;
}

/// A piece of an image the shell holds from now on.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ImageOperation {
    /// The key of the image.
    pub key: String,
    /// Where the piece belongs; a piece at 0 starts the image again.
    pub offset: u32,
    /// The size of the whole image in bytes.
    pub total: u32,
    /// The bytes of the piece.
    pub bytes: Vec<u8>,
}

impl ImageOperation {
    /// An image that comes in one piece.
    pub(crate) fn whole(key: String, bytes: Vec<u8>) -> Self {
        Self {
            key,
            offset: 0,
            total: u32::try_from(bytes.len()).unwrap_or(u32::MAX),
            bytes,
        }
    }
}

impl Operation for ImageOperation {
    type Output = ();
}

/// What kind of attachment the shell adds.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum AttachKind {
    /// A PNG, JPEG, GIF or WebP image.
    Image,
    /// Any other file.
    File,
}

/// Whether an answer chosen on a notification landed: `error` is set when it did not.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct NotificationOutcome {
    /// The id the shell gave the answer.
    pub id: String,
    /// Why the answer did not land.
    pub error: Option<String>,
}

impl Operation for NotificationOutcome {
    type Output = ();
}

/// A request to the shell about the sign-in page of an MCP server.
#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum SignInPageOperation {
    /// Open the page and catch the request it redirects to.
    Open {
        /// The page.
        url: String,
        /// The loopback address whose request the shell catches.
        redirect: String,
    },
    /// Close the open page.
    Close,
}

/// How the sign-in page ended.
#[derive(Facet, Serialize, Deserialize, Clone, PartialEq, Eq)]
#[repr(C)]
pub enum SignInPageOutput {
    /// The page redirected.
    Caught {
        /// The address, with the authorization code.
        redirect: String,
    },
    /// The user closed the page.
    Closed,
    /// The page could not open.
    Failed,
}

/// The redirect holds an authorization code, so the debug text does not show it.
impl std::fmt::Debug for SignInPageOutput {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(match self {
            Self::Caught { .. } => "Caught(..)",
            Self::Closed => "Closed",
            Self::Failed => "Failed",
        })
    }
}

impl Operation for SignInPageOperation {
    type Output = SignInPageOutput;
}

/// An action of a project header's menu that needs no further input.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum HeaderAction {
    /// Hide the project's icon.
    HideIcon,
    /// Detect the project's icon again.
    DetectIcon,
    /// Remove the project's worktree; asks first.
    RemoveWorktree,
    /// Remove the project; asks first.
    Remove,
}

/// What the user is doing to the transcript's scroll view.
#[derive(Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum ScrollPhaseView {
    /// Not scrolling.
    Idle,
    /// A finger is down and may start a drag.
    Tracking,
    /// The user is dragging.
    Interacting,
    /// The drag ended and the view coasts.
    Decelerating,
    /// A scroll the app made.
    Animating,
}

/// The events the shell sends to the core.
#[derive(Facet, Serialize, Deserialize, Clone, Debug)]
#[repr(C)]
pub enum Event {
    /// The app started.
    Start,
    /// The user entered a pairing code.
    Pair {
        /// The text of the pairing code.
        code: String,
        /// The phone's display name.
        name: Option<String>,
    },
    /// The user unpaired the phone.
    Unpair,
    /// The app came to the foreground.
    Foreground,
    /// The network changed.
    NetworkChanged,
    /// The user opened a thread.
    OpenThread {
        /// The thread.
        thread: String,
    },
    /// The user left the open thread.
    CloseThread,
    /// The user changed the text of a thread's composer. The core keeps it; nothing is drawn.
    EditDraft {
        /// The thread.
        thread: String,
        /// The whole text of the field.
        text: String,
    },
    /// The user started a new thread.
    StartThread {
        /// The project id.
        project: String,
        /// Whether the user chose a worktree.
        worktree: bool,
        /// Whether the user chose Plan.
        freeform: bool,
        /// The first message.
        text: String,
        /// The provider of the picked model.
        provider: Option<String>,
        /// The id of the picked model.
        model: Option<String>,
        /// The picked thinking level.
        thinking_level: Option<String>,
    },
    /// The user chose the project of the New thread sheet.
    NewThreadProject {
        /// The project id.
        project: String,
    },
    /// The user picked a model for the New thread sheet; both none means Default.
    PickNewThreadModel {
        /// The provider id.
        provider: Option<String>,
        /// The model id.
        model: Option<String>,
    },
    /// The user picked a thinking level for the New thread sheet; none means Default.
    PickNewThreadThinking {
        /// The level.
        level: Option<String>,
    },
    /// The user picked a file or image for the New thread sheet.
    AttachToNewThread {
        /// Whether it is an image or a file.
        kind: AttachKind,
        /// The name.
        name: String,
        /// The bytes.
        bytes: Vec<u8>,
    },
    /// The user removed an attachment of the New thread sheet.
    RemoveNewThreadAttachment {
        /// The id of the attachment.
        id: u32,
    },
    /// The user opened the New thread sheet, from a project's "+" or the toolbar.
    OpenNewThread {
        /// The project the sheet starts on, or none for the first.
        project: Option<String>,
    },
    /// The user opened the New project form.
    OpenNewProject,
    /// The user pressed Create on the New project form.
    CreateProject {
        /// The base folder.
        base_folder: String,
        /// The folder name.
        name: String,
        /// What the user wants to build.
        text: String,
    },
    /// The user folded or unfolded a project.
    ToggleProject {
        /// The project id.
        project: String,
    },
    /// The user renamed a project.
    RenameProject {
        /// The project id.
        project: String,
        /// The new name.
        name: String,
    },
    /// The user chose an action of a project header's menu.
    ProjectAction {
        /// The project id.
        project: String,
        /// The action.
        action: HeaderAction,
    },
    /// The user confirmed the open confirmation.
    ConfirmAction,
    /// The user cancelled the open confirmation.
    CancelConfirm,
    /// The user asked to archive a thread from the list.
    ArchiveThread {
        /// The thread id.
        thread: String,
    },
    /// The user asked to pause a thread from the list.
    PauseThread {
        /// The thread id.
        thread: String,
    },
    /// The user asked to resume a thread from the list.
    ResumeThread {
        /// The thread id.
        thread: String,
    },
    /// The user opened a project's Run menu.
    OpenRunMenu {
        /// The project id.
        project: String,
    },
    /// The user closed the Run menu.
    CloseRunMenu,
    /// The user started a script from the Run menu.
    RunScript {
        /// The project id.
        project: String,
        /// The script id.
        script: String,
    },
    /// The user opened a running script's output.
    ShowRun {
        /// The project id.
        project: String,
        /// The run id.
        run: String,
    },
    /// The user stopped a run from the Run menu.
    StopRun {
        /// The project id.
        project: String,
        /// The run id.
        run: String,
    },
    /// The user stopped the run whose output is open.
    StopOpenRun,
    /// The user closed the run output.
    CloseRun,
    /// The user asked for older entries.
    LoadOlder,
    /// The user sent text to the thread.
    Send {
        /// The text.
        text: String,
    },
    /// The user steered the running thread.
    Steer {
        /// The text.
        text: String,
    },
    /// The user queued text for the next turn.
    Queue {
        /// The text.
        text: String,
    },
    /// The user tapped Steer on a queued message.
    SteerQueued {
        /// The queued message id.
        message: String,
    },
    /// The user tapped Delete on a queued message.
    RemoveQueued {
        /// The queued message id.
        message: String,
    },
    /// The user tapped Edit on a queued message.
    EditQueued {
        /// The queued message id.
        message: String,
        /// The text in the composer now.
        draft: String,
    },
    /// The user cancelled the edit of a queued message.
    CancelQueuedEdit,
    /// The user tapped Leave queue on a task of the merge queue.
    LeaveMergeQueue {
        /// The task's lead thread id.
        thread: String,
    },
    /// The user tapped Resume on a paused merge queue lane.
    ResumeMergeLane {
        /// The lane id.
        lane: String,
    },
    /// The user tapped the Merge queue row: it opens when closed and closes when open.
    ToggleMergeQueue,
    /// The user stopped the running thread.
    Stop,
    /// The user picked a model in the open thread's composer.
    PickThreadModel {
        /// The provider id.
        provider: String,
        /// The model id.
        model: String,
    },
    /// The user picked a thinking level in the open thread's composer.
    PickThreadThinking {
        /// The thinking level.
        level: String,
    },
    /// The user opened the Decisions sheet of the open thread.
    OpenThreadDecisions,
    /// The user opened the Lead decisions sheet of a project.
    OpenProjectDecisions {
        /// The project id.
        project: String,
    },
    /// The user closed the Decisions sheet.
    CloseDecisions,
    /// The user picked a setting in the open thread's Decisions sheet.
    SetDecision {
        /// The id of the decision type.
        decision_type: String,
        /// `ask`, `lead` or `default`.
        value: String,
    },
    /// The user picked a setting in a project's Lead decisions sheet.
    SetDecisionDefault {
        /// The id of the decision type.
        decision_type: String,
        /// `ask` or `lead`.
        value: String,
    },
    /// The user opened the backlog.
    OpenBacklog,
    /// The user opened a task of a project's backlog.
    OpenBacklogTask {
        /// The project id.
        project: String,
        /// The task id.
        task: String,
    },
    /// The user picked the project the backlog shows.
    PickBacklogProject {
        /// The project id.
        project: String,
    },
    /// The user closed the backlog.
    CloseBacklog,
    /// The user closed the open task.
    CloseBacklogTask,
    /// The user typed in the backlog search.
    SearchBacklog {
        /// The text.
        query: String,
    },
    /// The user chose a sort.
    SortBacklog {
        /// The sort.
        sort: BacklogSort,
    },
    /// The user chose a grouping.
    GroupBacklog {
        /// The grouping.
        grouping: BacklogGrouping,
    },
    /// The user switched done tasks on or off.
    ToggleBacklogDone,
    /// The user tapped a filter choice.
    ToggleBacklogFilter {
        /// The choice's key.
        key: String,
    },
    /// The user cleared the filters.
    ClearBacklogFilters,
    /// The user ticked or unticked an option of the card.
    TickOption {
        /// The option.
        index: u32,
    },
    /// The user dismissed or cancelled the card.
    DismissCard,
    /// The user approved every design the open workflow board lists.
    ApproveDesigns,
    /// The user asked for a section of a question record.
    LoadSection {
        /// The id of the question.
        question: String,
        /// The section.
        section: u32,
    },
    /// The shell shows an image or diagram and needs its bytes.
    LoadImage {
        /// The key of the image.
        key: String,
    },
    /// The user taps a held image to load it.
    LoadLargeImage {
        /// The key of the image.
        key: String,
    },
    /// The shell cannot show the bytes it got for an image.
    ImageBroken {
        /// The key of the image.
        key: String,
    },
    /// The user taps an image of the transcript.
    OpenImage {
        /// The index of the entry that shows it.
        entry: u32,
        /// The key of the image.
        key: String,
    },
    /// The viewer's user swiped to an image.
    ShowImage {
        /// The id of the image.
        id: String,
    },
    /// The viewer was closed.
    CloseViewer,
    /// The user added an attachment to the composer.
    Attach {
        /// The thread the pick was made in.
        thread: String,
        /// Whether it is an image or a file.
        kind: AttachKind,
        /// The name.
        name: String,
        /// The bytes.
        bytes: Vec<u8>,
    },
    /// The user removed an attachment from the composer.
    RemoveAttachment {
        /// The id of the attachment.
        id: u32,
    },
    /// The shell got an APNs device token, as lowercase hex.
    PushToken {
        /// The token.
        token: String,
    },
    /// The user tapped a notification for a thread.
    NotificationOpened {
        /// The thread.
        thread: String,
    },
    /// The user chose an option on a notification.
    NotificationAnswer {
        /// The id the shell reads the outcome by.
        id: String,
        /// The thread that owns the card.
        thread: String,
        /// The request id of the card.
        card: String,
        /// The index of the chosen option.
        option: u32,
    },
    /// The transcript's scroll view measured itself, in whole points.
    TranscriptGeometry {
        /// The top edge of the visible part.
        top: u32,
        /// The bottom edge of the visible part.
        bottom: u32,
        /// The height of the content.
        content: u32,
    },
    /// The scroll phase of the transcript changed.
    TranscriptPhase {
        /// The new phase.
        phase: ScrollPhaseView,
    },
    /// The user tapped the jump-to-latest button.
    JumpToLatest,
    /// The user tapped "Show context" on the card.
    ShowCardContext,
    /// A short while after the transcript scrolled to the bottom on the core's request.
    TranscriptSettle {
        /// The `scroll.to_bottom` value the shell scrolled for.
        request: u32,
    },
    /// The shell's appearance changed.
    Appearance {
        /// Whether the dark theme is on.
        dark: bool,
    },
    /// The user tapped the sign-in button of the MCP card.
    McpSignIn,
    /// The user tapped "Check again" on the MCP card.
    McpCheckAgain,
    /// The user tapped "Continue without it" on the MCP card.
    McpSkip,
    /// The sign-in page ended.
    #[serde(skip)]
    #[facet(skip)]
    SignInPageDone {
        /// Which of the pages the core opened.
        page: u32,
        /// How it ended.
        output: SignInPageOutput,
    },
    /// The secure store returned its value.
    #[serde(skip)]
    #[facet(skip)]
    Loaded(Option<Vec<u8>>),
    /// The secure store finished a save or delete.
    #[serde(skip)]
    #[facet(skip)]
    StoreDone,
    /// Internal: the store of the waiting messages answered.
    #[serde(skip)]
    #[facet(skip)]
    WaitingStored(WaitingStoreOutput),
    /// The preference store returned its value.
    #[serde(skip)]
    #[facet(skip)]
    PrefsLoaded(Option<Vec<u8>>),
    /// The preference store finished a save.
    #[serde(skip)]
    #[facet(skip)]
    PrefsDone,
    /// The shell returned random bytes for a new phone key.
    #[serde(skip)]
    #[facet(skip)]
    PhoneKey(Vec<u8>),
    /// The shell returned random bytes for a thread start id.
    #[serde(skip)]
    #[facet(skip)]
    StartId(Vec<u8>),
    /// The shell returned random bytes for a message id.
    #[serde(skip)]
    #[facet(skip)]
    MessageId(Vec<u8>),
    /// The shell returned random bytes for the id of the card answer held under `answer`.
    #[serde(skip)]
    #[facet(skip)]
    AnswerId {
        /// The id the answer has until now.
        answer: String,
        /// The bytes.
        bytes: Vec<u8>,
    },
    /// The shell returned random bytes for a handshake.
    #[serde(skip)]
    #[facet(skip)]
    Seed {
        /// The connection attempt the bytes are for.
        epoch: u32,
        /// The bytes.
        bytes: Vec<u8>,
    },
    /// The shell returned random bytes for a retry delay.
    #[serde(skip)]
    #[facet(skip)]
    Jitter {
        /// The retry generation the bytes are for.
        generation: u32,
        /// The bytes.
        bytes: Vec<u8>,
    },
    /// A WebSocket event.
    #[serde(skip)]
    #[facet(skip)]
    Socket {
        /// The conn.
        conn: u32,
        /// The event.
        event: SocketEvent,
    },
    /// The shell answered an App Attest request.
    #[serde(skip)]
    #[facet(skip)]
    Proof {
        /// The connection the proof is for.
        conn: u32,
        /// The shell's answer.
        output: AttestOutput,
    },
    /// A retry timer fired.
    #[serde(skip)]
    #[facet(skip)]
    RetryDue(u32),
    /// A heartbeat timer fired.
    #[serde(skip)]
    #[facet(skip)]
    HeartbeatDue(u32),
    /// Internal: the time for a socket to open passed, with its connection number.
    #[serde(skip)]
    #[facet(skip)]
    AttemptDue(u32),
    /// Internal: the hold after a network change ended, with its number.
    #[serde(skip)]
    #[facet(skip)]
    HoldDue(u32),
    /// Sends a failed message again.
    RetryFailed {
        /// The message id.
        id: String,
    },
    /// Moves a failed message into the composer.
    EditFailed {
        /// The message id.
        id: String,
    },
    /// Drops a waiting message that never left the phone.
    CancelWaiting {
        /// The message id.
        id: String,
    },
    /// Internal: the time for unlisted threads to arrive passed.
    #[serde(skip)]
    #[facet(skip)]
    GraceDue(u32),
    /// Internal: the time for an answer to a link check passed.
    #[serde(skip)]
    #[facet(skip)]
    CheckDue {
        /// The connection number.
        conn: u32,
        /// The check number.
        check: u32,
    },
    /// An upload timer fired; its value is the generation the tick is for.
    #[serde(skip)]
    #[facet(skip)]
    UploadTick(u32),
    /// The 2 second wait after a snapshot without the open thread's page ended; carries the retry number.
    #[serde(skip)]
    #[facet(skip)]
    TranscriptRetryDue(u32),
    /// The wait for the state change after an accepted pick ended; carries the command id.
    #[serde(skip)]
    #[facet(skip)]
    PickExpired(String),
    /// The hold of an answered stop ran out; carries the command id.
    #[serde(skip)]
    #[facet(skip)]
    StopExpired(String),
    /// A notification answer's time ran out.
    #[serde(skip)]
    #[facet(skip)]
    AnswerDue(String),
}
