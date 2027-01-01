use crate::backlog::{BacklogPrefs, OpenBacklog};
use crate::backlog_view::Filters;
use crate::connection::{NOT_SENT, PendingPairing};
use crate::credentials::{Credentials, RelayKey};
use crate::effects::{
    Effect, Event, RandomOperation, SocketOperation, StoreOperation, StoreOutput, TimerOperation,
};
use crate::effects::{NotificationOutcome, ScrollPhaseView};
use crate::header::Header;
use crate::images::Images;
use crate::merge_queue::PendingMergeCommand;
use crate::mirror::SectionAsk;
use crate::mirror::{ChangeOutcome, Mirror, Row, status_view};
use crate::notification_answers::NotificationAnswer;
use crate::queue::QueuedEdit;
use crate::runs::{OpenRun, RunMenu};
use crate::uploads::{Draft, Uploads};
use crate::view::{
    BannerView, BaseFolderView, BoardApprovalView, BoardAttentionView, BoardDesignsView,
    BoardKindView, BoardRowView, BoardStepView, CardView, ComposerFillView, ComposerView,
    ConnectionView, DESIGNS_HEADING, DraftView, INTENT_EMPTY, INTENT_NOT_CONFIRMED, IntentKindView,
    IntentView, JumpButtonView, ModelOptionView, NewProjectView, NewThreadModelView,
    NewThreadProjectView, NewThreadView, PairingError, PillView, ReadOnlyButton, ReadOnlyView,
    ScreenView, ThreadIndicatorView, ThreadView, TranscriptScrollView, ViewModel,
    WorkflowBoardView, banner, with_waiting,
};
use crate::waiting::{Grace, WaitingSaved};
use crux_core::{App, Command, render::render};
use pi_client_core::composer::Composer;
use pi_client_core::drafts::Drafts;
use pi_client_core::merge_queue::MergeQueueRow;
use pi_client_core::message_id::message_id;
use pi_client_core::outgoing::Outgoing;
use pi_client_core::pending_values::PendingValues;
use pi_client_core::stops::Stops;
use pi_client_core::thread_actions::can_stop;
use pi_client_core::viewport::{Geometry, JumpButton, ScrollPhase, Viewport};
use pi_remote_protocol::{
    BaseFolder, BoardNodeKind, CardClose, FrameError, Initiator, IntentKind,
    MESSAGE_ID_SINCE_VERSION, Message, ModelChoice, ModelRef, NEW_PROJECT_SINCE_VERSION,
    NEW_THREAD_OPTIONS_SINCE_VERSION, NEW_THREAD_SINCE_VERSION, PairingPayload, Project, Session,
    StartEnvironment, StartKind, StateChange, THREAD_MODEL_SINCE_VERSION, ThreadAction,
    ThreadStatus,
};
use std::collections::HashMap;

/// How long the phone waits before it asks again for an open thread whose page the desktop left out.
const TRANSCRIPT_RETRY_MS: u32 = 2000;

const NEW_THREAD_ATTACH_UNSUPPORTED: &str = "This desktop cannot take attachments for a new thread. Update the desktop app, or remove the attachments to start.";

const READ_ONLY_NOTICE: &str =
    "Subagents are read-only. The Lead Agent coordinates with them as necessary.";

const WORKFLOW_READ_ONLY_NOTICE: &str =
    "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary.";

pub(crate) type Cmd = Command<Effect, Event>;

/// A command sent and not answered yet.
pub(crate) struct PendingStart {
    /// None until the shell returns the random bytes of the id.
    pub id: Option<String>,
    /// The `start_thread` to send. `finish_upload` fills in the upload ids; a resend sends it as it is.
    pub message: Message,
}

/// A send, steer or queue that waits for the random bytes of its message id.
pub(crate) struct WaitingSend {
    pub thread: String,
    pub action: ThreadAction,
    /// The attachments that go with it.
    pub drafts: Vec<Draft>,
}

/// Which setting of a thread a held pick is for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum PickKind {
    Model,
    Thinking,
}

/// How long an accepted pick stays on screen without the state change that confirms it.
const PICK_EXPIRY_MS: u32 = 2000;

pub(crate) struct PendingCommand {
    pub id: String,
    /// The open thread when the command was sent; the result shows there.
    pub open: String,
    /// The card an answer or dismiss is for.
    pub card: Option<String>,
    /// Set for an answer sent by `Event::ApproveDesigns`; its error shows in the designs block.
    pub approval: bool,
    /// Set for a stop, which leaves the composer usable.
    pub stop: bool,
    /// The MCP wait an action is for; its result shows on that card.
    pub mcp: Option<String>,
}

/// The state of the app. Only the core changes it.
#[allow(
    clippy::struct_excessive_bools,
    reason = "the flags are independent facts of the connection: live, fresh_start, waiting, one_try, opened, store_busy"
)]
#[derive(Default)]
pub struct Model {
    pub(crate) state: ConnectionView,
    pub(crate) pairing_error: Option<PairingError>,
    pub(crate) creds: Option<Credentials>,
    pub(crate) pending: Option<PendingPairing>,
    pub(crate) conn: u32,
    pub(crate) live: bool,
    /// The relay sent `presence` on the current socket, so it has accepted the phone's proof.
    pub(crate) relay_proven: bool,
    pub(crate) epoch: u32,
    pub(crate) failed: u32,
    pub(crate) fresh_start: bool,
    pub(crate) waiting: bool,
    pub(crate) timer_gen: u32,
    pub(crate) one_try: bool,
    pub(crate) hb_pings: u32,
    /// Whether the current socket opened or sent a frame.
    pub(crate) opened: bool,
    /// A foreground report that came while the attempt had not opened.
    pub(crate) foreground_kept: bool,
    /// The number of the running link check.
    pub(crate) check: Option<u32>,
    pub(crate) check_gen: u32,
    /// The number of the running hold after a connect caused by a network change.
    pub(crate) hold: Option<u32>,
    pub(crate) hold_gen: u32,
    /// A network change that came during the hold.
    pub(crate) change_noted: bool,
    /// A new key sent in an `attest` on this connection that the relay has not accepted yet.
    pub(crate) sent_key: Option<RelayKey>,
    pub(crate) handshake: Option<Initiator>,
    pub(crate) session: Option<Session>,
    pub(crate) mirror: Mirror,
    pub(crate) commands: Vec<PendingCommand>,
    /// The MCP card and its sign-in page.
    pub(crate) mcp: crate::mcp_waits::McpCard,
    /// Model and thinking picks shown before the desktop's state has them, per thread; the id is the command's.
    pub(crate) picks: PendingValues<(String, PickKind), String, String>,
    /// The stops held until their run ends, per thread; the id is the command's.
    pub(crate) stops: Stops<String, String>,
    pub(crate) waiting_send: Option<WaitingSend>,
    /// Merge queue commands sent and not answered yet.
    pub(crate) merge_pending: Vec<PendingMergeCommand>,
    /// Why the last merge queue command was refused.
    pub(crate) merge_error: Option<String>,
    /// Whether the Merge queue row is open, held by the shared client core.
    pub(crate) merge_row: MergeQueueRow,
    /// The ticked option of a card: the card id and the option.
    pub(crate) ticked: Option<(String, u32)>,
    pub(crate) command_counter: u32,
    /// The drafts of the open thread's composer, held by the shared client core.
    pub(crate) drafts: Drafts,
    /// The sends the desktop has not answered yet, held by the shared client core.
    pub(crate) outgoing: Outgoing,
    /// The attachments of messages the desktop has not taken, by message id.
    pub(crate) attached: HashMap<String, Vec<Draft>>,
    pub(crate) saved: WaitingSaved,
    /// Whether a snapshot came since the app started.
    pub(crate) had_snapshot: bool,
    pub(crate) grace: Grace,
    pub(crate) grace_gen: u32,
    /// The open thread's composer error and the text the shell puts into the field, held by the shared client core.
    pub(crate) composer: Composer,
    pub(crate) viewer: Option<crate::viewer::Viewer>,
    /// Where the open transcript's view goes, held by the shared client core.
    pub(crate) viewport: Viewport,
    /// Rises each time the card's context must be scrolled to.
    pub(crate) to_context: u32,
    /// The desktop's error for the last design approval; opening a thread clears it.
    pub(crate) approval_error: Option<String>,
    /// The phone's edit of a queued message, when one is open.
    pub(crate) queued_edit: Option<QueuedEdit>,
    pub(crate) store_busy: bool,
    pub(crate) store_next: Option<StoreOperation>,
    pub(crate) images: Images,
    pub(crate) uploads: Uploads,
    /// Whether the shell draws in the dark theme.
    pub(crate) dark: bool,
    /// The thread start in flight.
    pub(crate) starting: Option<PendingStart>,
    /// Why the last thread start failed.
    pub(crate) start_error: Option<String>,
    /// The suggested base folders of the New project form, once the desktop sent them.
    pub(crate) new_project_folders: Vec<BaseFolder>,
    /// Why the last create failed.
    pub(crate) new_project_error: Option<String>,
    /// The project the New thread sheet shows.
    pub(crate) new_thread_project: Option<String>,
    /// The New thread options of that project, once the desktop sent them.
    pub(crate) new_thread_options: Option<NewThreadOptions>,
    /// The project of the options request that waits for its answer.
    pub(crate) new_thread_options_asked: Option<String>,
    /// The model the user picked on the New thread sheet: provider and model id.
    pub(crate) new_thread_pick_choice: Option<(String, String)>,
    /// The thinking level the user picked on the New thread sheet.
    pub(crate) new_thread_picked_thinking: Option<String>,
    /// The model options of the open thread, once the desktop sent them.
    pub(crate) thread_model_options: Option<ThreadModelOptions>,
    /// The thread of the model options request that waits for its answer.
    pub(crate) thread_model_options_asked: Option<String>,
    /// The version of the last session; kept when the session ends.
    pub(crate) peer_version: Option<u16>,
    /// The latest APNs device token; sent on every new session.
    pub(crate) push_token: Option<String>,
    /// A tapped notification's thread that came while the core was starting.
    pub(crate) tapped: Option<String>,
    /// Raised whenever the open thread or the session changes; a retry timer that carries an older number is stale.
    pub(crate) transcript_retry: u32,
    /// Answers chosen on notifications that the desktop has not confirmed.
    pub(crate) notification_answers: Vec<NotificationAnswer>,
    /// Outcomes reached during an event; `update` turns them into effects.
    pub(crate) notification_outcomes: Vec<NotificationOutcome>,
    /// The connection made for the waiting notification answers.
    pub(crate) answer_conn: Option<u32>,
    pub(crate) header: Header,
    pub(crate) early: Vec<crate::archive::EarlyChange>,
    pub(crate) pauses: Vec<crate::pause::PauseCommand>,
    pub(crate) run_menu: Option<RunMenu>,
    pub(crate) run: Option<OpenRun>,
    pub(crate) backlog: Option<OpenBacklog>,
    pub(crate) backlog_prefs: BacklogPrefs,
    /// The Decisions sheet of the open thread or of a project, when it is open.
    pub(crate) decisions: Option<crate::decisions::Sheet>,
    pub(crate) archive_list: Option<crate::archive_list::OpenArchive>,
    /// The last project the backlog showed.
    pub(crate) backlog_last: Option<String>,
}

/// A project's New thread options as the desktop sent them.
#[derive(Default)]
pub(crate) struct NewThreadOptions {
    pub models: Vec<ModelChoice>,
    pub default_model: Option<ModelRef>,
    pub thinking_levels: Vec<String>,
    pub default_thinking_level: Option<String>,
}

/// A thread's model options as the desktop sent them.
pub(crate) struct ThreadModelOptions {
    pub thread: String,
    pub models: Vec<ModelChoice>,
    pub thinking_levels: Vec<String>,
}

/// The most projects the Recent group of the New thread sheet holds.
const RECENT_PROJECTS: usize = 3;

/// The Crux app of the phone.
#[derive(Default)]
pub struct RemoteCore;

impl Model {
    pub(crate) fn stale(&self) -> bool {
        match self.state {
            ConnectionView::Online => !self.mirror.fresh,
            _ => true,
        }
    }

    /// The sorted ids of the threads that do not wait for the user, only while online with current data.
    fn settled_threads(&self) -> Option<Vec<String>> {
        (self.state == ConnectionView::Online && !self.stale()).then(|| {
            let mut ids: Vec<String> = self
                .mirror
                .threads
                .iter()
                .filter(|t| !t.needs_you)
                .map(|t| t.id.clone())
                .collect();
            ids.sort();
            ids
        })
    }

    fn banner_view(&self) -> BannerView {
        let banner = banner(
            &self.state,
            self.stale(),
            &self.mirror.limits,
            self.check.is_some(),
        );
        if self.had_snapshot {
            return banner;
        }
        with_waiting(banner, &self.state, self.outgoing.waiting().len())
    }

    fn composer_view(&self, summary: &pi_remote_protocol::ThreadSummary) -> ComposerView {
        let (open, stale) = (&summary.id, self.stale());
        let [can_send, can_steer, can_queue, can_stop] = self.composer_allows();
        ComposerView {
            draft: self.drafts.text(open).unwrap_or_default().to_owned(),
            can_send,
            can_steer,
            can_queue,
            can_stop,
            stopping: self.stopping(summary),
            pending: self.command_pending(open)
                || self.uploads.sends_for(open)
                || self.files_on_the_way(open),
            error: self.composer.error(open).map(str::to_owned),
            model: self.picked_or(open, PickKind::Model, summary.model.as_ref()),
            thinking_level: self.picked_or(
                open,
                PickKind::Thinking,
                summary.thinking_level.as_ref(),
            ),
            running: self.shows_running(summary),
            stale,
            can_attach: self.can_attach(),
            attachments: self.uploads.view(),
            upload: self
                .uploads
                .sends_for(open)
                .then(|| self.uploads.upload_view())
                .flatten(),
            models: self
                .open_thread_model_options()
                .map(|options| {
                    options
                        .models
                        .iter()
                        .map(|m| ModelOptionView {
                            provider: m.provider.clone(),
                            model: m.model.clone(),
                            label: m.label.clone(),
                        })
                        .collect()
                })
                .unwrap_or_default(),
            thinking_levels: self
                .open_thread_model_options()
                .map_or_else(Vec::new, |options| options.thinking_levels.clone()),
            can_pick: self.can_pick(),
            editing: self.open_edit().is_some(),
            fill: self.composer.last_fill().map(|fill| ComposerFillView {
                id: fill.id,
                text: fill.text.clone(),
            }),
        }
    }

    fn screen(&self) -> ScreenView {
        if self.state == ConnectionView::Starting {
            ScreenView::Starting
        } else if self.creds.is_some() {
            ScreenView::Threads
        } else {
            let waiting = !matches!(
                self.state,
                ConnectionView::Unpaired | ConnectionView::Incompatible { .. }
            );
            ScreenView::Pairing {
                busy: self.pending.is_some() && waiting,
            }
        }
    }

    /// Whether a thread start is possible now.
    fn can_start(&self) -> bool {
        self.state == ConnectionView::Online
            && !self.stale()
            && self.peer_version >= Some(NEW_THREAD_SINCE_VERSION)
    }

    /// Whether New project is possible now.
    fn can_create_project(&self) -> bool {
        self.state == ConnectionView::Online
            && !self.stale()
            && self.peer_version >= Some(NEW_PROJECT_SINCE_VERSION)
    }

    fn new_project_view(&self) -> NewProjectView {
        NewProjectView {
            available: self.can_create_project(),
            folders: self
                .new_project_folders
                .iter()
                .enumerate()
                .map(|(at, folder)| BaseFolderView {
                    path: folder.path.clone(),
                    hint: folder_hint(folder),
                    is_default: at == 0,
                })
                .collect(),
            pending: self.starting.is_some(),
            error: self.new_project_error.clone(),
        }
    }

    fn open_new_project(&mut self) -> Cmd {
        if !self.can_create_project() {
            return Command::done();
        }
        self.new_project_folders.clear();
        self.transmit(&Message::NewProjectOptionsRequest)
            .unwrap_or_else(|_| Command::done())
    }

    fn create_project(&mut self, base_folder: String, name: String, text: String) -> Cmd {
        if !self.can_create_project() || self.starting.is_some() || name.trim().is_empty() {
            return Command::done();
        }
        self.new_project_error = None;
        self.starting = Some(PendingStart {
            id: None,
            message: Message::CreateProject {
                id: String::new(),
                base_folder,
                name,
                text,
            },
        });
        Command::request_from_shell(RandomOperation { len: 16 }).then_send(Event::StartId)
    }

    /// Ends the pending start with an error, shown in the part the start came from.
    pub(crate) fn fail_start(&mut self, error: String) {
        let creating = self.starting.take().is_some_and(|start| is_create(&start));
        self.show_start_error(creating, error);
    }

    fn show_start_error(&mut self, creating: bool, error: String) {
        if creating {
            self.new_project_error = Some(error);
        } else {
            self.start_error = Some(error);
        }
    }

    /// The image key of a project's icon.
    pub(crate) fn icon_key(&self, project: &Project) -> Option<String> {
        let icon = project.icon.as_ref()?;
        (self.peer_version >= Some(NEW_THREAD_SINCE_VERSION))
            .then(|| format!("icon:{}:{icon}", project.id))
    }

    /// Whether the session knows New thread options and start picks.
    fn offers_new_thread_options(&self) -> bool {
        self.can_start() && self.session_version() >= Some(NEW_THREAD_OPTIONS_SINCE_VERSION)
    }

    pub(crate) fn can_attach_to_new_thread(&self) -> bool {
        self.can_start() && self.session_version() >= Some(NEW_THREAD_OPTIONS_SINCE_VERSION)
    }

    fn choose_new_thread_project(&mut self, project: String) -> Cmd {
        self.new_thread_options = None;
        self.new_thread_pick_choice = None;
        self.new_thread_picked_thinking = None;
        self.new_thread_project = Some(project.clone());
        self.new_thread_options_asked = None;
        if !self.offers_new_thread_options() {
            return Command::done();
        }
        self.new_thread_options_asked = Some(project.clone());
        self.transmit(&Message::NewThreadOptionsRequest { project })
            .unwrap_or_else(|_| Command::done())
    }

    /// Asks for the chosen project's options when none were asked for yet, such as after a resync.
    fn ask_new_thread_options(&mut self) -> Cmd {
        let Some(project) = self.new_thread_project.clone() else {
            return Command::done();
        };
        if !self.offers_new_thread_options()
            || self.new_thread_options.is_some()
            || self.new_thread_options_asked.is_some()
        {
            return Command::done();
        }
        self.new_thread_options_asked = Some(project.clone());
        self.transmit(&Message::NewThreadOptionsRequest { project })
            .unwrap_or_else(|_| Command::done())
    }

    /// Keeps the project order and the chosen project of the New thread sheet as they are now.
    fn open_new_thread(&mut self, project: Option<String>) -> Cmd {
        let shown = self.shown_projects();
        let mut order: Vec<String> = Vec::new();
        for thread in &self.mirror.threads {
            let id = &thread.project_id;
            if order.len() < RECENT_PROJECTS
                && !order.contains(id)
                && shown.iter().any(|p| p.id == *id)
                && !self.is_archiving(&thread.id)
            {
                order.push(id.clone());
            }
        }
        self.header.new_thread_recent = order.len();
        self.header.new_thread_project = project
            .filter(|id| shown.iter().any(|p| p.id == *id))
            .or_else(|| order.first().cloned())
            .or_else(|| shown.first().map(|p| p.id.clone()));
        self.header.new_thread_order = Some(order);
        self.follow_new_thread_projects()
    }

    /// Puts projects the New thread sheet does not list yet last, and asks for missing icons.
    fn follow_new_thread_projects(&mut self) -> Cmd {
        let shown = self.shown_projects();
        let Some(order) = self.header.new_thread_order.as_mut() else {
            return Command::done();
        };
        for project in &shown {
            if !order.contains(&project.id) {
                order.push(project.id.clone());
            }
        }
        let icons: Vec<String> = shown.iter().filter_map(|p| self.icon_key(p)).collect();
        self.load_images_first(&icons)
    }

    fn new_thread_view(&self) -> NewThreadView {
        let mut shown = self.shown_projects();
        let order = self.header.new_thread_order.as_deref().unwrap_or_default();
        let place = |project: &Project| {
            let at = order.iter().position(|id| *id == project.id);
            at.unwrap_or(order.len())
        };
        shown.sort_by_key(place);
        let recent = if shown.len() > RECENT_PROJECTS {
            let recent = |p: &&Project| place(p) < self.header.new_thread_recent;
            shown.iter().filter(recent).count()
        } else {
            0
        };
        let options = self
            .new_thread_options
            .as_ref()
            .filter(|_| self.offers_new_thread_options());
        let models: Vec<NewThreadModelView> = options
            .map(|options| {
                options
                    .models
                    .iter()
                    .map(|model| NewThreadModelView {
                        provider: model.provider.clone(),
                        model: model.model.clone(),
                        label: model.label.clone(),
                        is_default: options.default_model.as_ref().is_some_and(|default| {
                            default.provider == model.provider && default.model == model.model
                        }),
                    })
                    .collect()
            })
            .unwrap_or_default();
        let thinking_levels: Vec<String> = options
            .map(|options| options.thinking_levels.clone())
            .unwrap_or_default();
        NewThreadView {
            can_attach: self.can_attach_to_new_thread(),
            attachments: self.uploads.new_thread_view(),
            upload: self.uploads.start_upload_view(),
            picked_model: models
                .iter()
                .find(|model| {
                    self.new_thread_pick_choice
                        .as_ref()
                        .is_some_and(|(provider, id)| {
                            *provider == model.provider && *id == model.model
                        })
                })
                .cloned(),
            models,
            picked_thinking_level: self
                .new_thread_picked_thinking
                .clone()
                .filter(|level| thinking_levels.contains(level)),
            thinking_levels,
            default_thinking_level: options
                .and_then(|options| options.default_thinking_level.clone()),
            available: self.can_start(),
            projects: shown
                .iter()
                .map(|project| NewThreadProjectView {
                    id: project.id.clone(),
                    name: project.name.clone(),
                    worktree: project.offers_worktree,
                    process: project.offers_process,
                    icon: self.icon_key(project),
                })
                .collect(),
            recent: u32::try_from(recent).unwrap_or_default(),
            pending: self.starting.is_some(),
            error: self.start_error.clone(),
            project: self
                .header
                .new_thread_project
                .iter()
                .find(|id| shown.iter().any(|p| &p.id == *id))
                .cloned()
                .or_else(|| shown.first().map(|p| p.id.clone())),
        }
    }

    #[allow(
        clippy::too_many_arguments,
        reason = "the event carries the whole choice of the New thread sheet"
    )]
    fn start_thread(
        &mut self,
        project: &str,
        worktree: bool,
        freeform: bool,
        text: String,
        provider: Option<String>,
        model: Option<String>,
        thinking_level: Option<String>,
    ) -> Cmd {
        let attaching = self.uploads.has_new_thread_drafts();
        if !self.can_start()
            || self.starting.is_some()
            || (text.trim().is_empty() && !attaching)
            || (attaching && self.uploads.running())
        {
            return Command::done();
        }
        if attaching && !self.can_attach_to_new_thread() {
            self.start_error = Some(NEW_THREAD_ATTACH_UNSUPPORTED.into());
            return Command::done();
        }
        let Some(project) = self.shown_projects().into_iter().find(|p| p.id == project) else {
            return Command::done();
        };
        let worktree = worktree && project.offers_worktree;
        let (project, offers_process) = (project.id.clone(), project.offers_process);
        self.start_error = None;
        let picks = self.offers_new_thread_options();
        let message = Message::StartThread {
            id: String::new(),
            project,
            environment: if worktree {
                StartEnvironment::Worktree
            } else {
                StartEnvironment::Local
            },
            kind: if freeform && worktree && offers_process {
                StartKind::Freeform
            } else {
                StartKind::Lifecycle
            },
            text,
            model: match (picks, provider, model) {
                (true, Some(provider), Some(model)) => Some(ModelRef { provider, model }),
                _ => None,
            },
            thinking_level: thinking_level.filter(|_| picks),
            attachments: Vec::new(),
        };
        self.starting = Some(PendingStart { id: None, message });
        Command::request_from_shell(RandomOperation { len: 16 }).then_send(Event::StartId)
    }

    fn on_start_id(&mut self, bytes: &[u8]) -> Cmd {
        let Some(PendingStart {
            id: id @ None,
            message,
        }) = self.starting.as_mut()
        else {
            return Command::done();
        };
        if bytes.len() != 16 {
            self.fail_start("The thread did not start.".into());
            return Command::done();
        }
        let start_id = format!("s-{}", data_encoding::BASE64URL_NOPAD.encode(bytes));
        *id = Some(start_id.clone());
        match message {
            Message::StartThread { id, .. } | Message::CreateProject { id, .. } => *id = start_id,
            _ => {}
        }
        let message = message.clone();
        if matches!(message, Message::StartThread { .. }) && self.uploads.has_new_thread_drafts() {
            if self.session.is_none() {
                self.fail_start(NOT_SENT.into());
                return Command::done();
            }
            return self.start_thread_upload(message);
        }
        self.send_start()
    }

    /// Sends the stored `start_thread`. A lost connection keeps it for the next session.
    pub(crate) fn send_start(&mut self) -> Cmd {
        let Some(PendingStart { message, .. }) = self.starting.as_ref() else {
            return Command::done();
        };
        match self.transmit(&message.clone()) {
            Ok(send) => send,
            Err(FrameError::TooLarge) => {
                self.fail_start("Too long to send.".into());
                Command::done()
            }
            Err(_) => Command::done(),
        }
    }

    fn on_push_token(&mut self, token: String) -> Cmd {
        self.push_token = Some(token.clone());
        if self.session.is_some() {
            self.transmit(&Message::PushRegistration { token })
                .unwrap_or_else(|_| Command::done())
        } else {
            Command::done()
        }
    }

    fn on_notification_opened(&mut self, thread: String) -> Cmd {
        if self.state == ConnectionView::Starting {
            self.tapped = Some(thread);
            Command::done()
        } else if self.creds.is_some() {
            self.open_thread(thread)
        } else {
            Command::done()
        }
    }

    /// Whether the session knows thread model options and picks.
    pub(crate) fn offers_thread_model(&self) -> bool {
        self.state == ConnectionView::Online
            && !self.stale()
            && self.session_version() >= Some(THREAD_MODEL_SINCE_VERSION)
    }

    /// Asks for the open thread's model options when none were asked for yet.
    fn ask_thread_model_options(&mut self) -> Cmd {
        let Some(thread) = self.mirror.open().map(str::to_owned) else {
            return Command::done();
        };
        if !self.offers_thread_model()
            || self
                .thread_model_options
                .as_ref()
                .is_some_and(|options| options.thread == thread)
            || self.thread_model_options_asked.is_some()
        {
            return Command::done();
        }
        self.thread_model_options_asked = Some(thread.clone());
        self.transmit(&Message::ThreadModelOptionsRequest { thread })
            .unwrap_or_else(|_| Command::done())
    }

    /// The thread model options of the open thread, when the composer lists them.
    pub(crate) fn open_thread_model_options(&self) -> Option<&ThreadModelOptions> {
        let open = self.mirror.open()?;
        self.thread_model_options
            .as_ref()
            .filter(|options| options.thread == open && self.offers_thread_model())
    }

    /// The drafts the core holds, sorted by thread.
    pub(crate) fn drafts_view(&self) -> Vec<DraftView> {
        let mut drafts: Vec<_> = self
            .drafts
            .all()
            .map(|(thread, text)| DraftView {
                thread: thread.to_owned(),
                text: text.to_owned(),
            })
            .collect();
        drafts.sort_by(|a, b| a.thread.cmp(&b.thread));
        drafts
    }

    /// Whether a command or a send for `open` waits for the desktop.
    pub(crate) fn command_pending(&self, open: &str) -> bool {
        // A command of the MCP card leaves the message box usable.
        self.commands
            .iter()
            .any(|c| c.open == open && c.mcp.is_none() && !c.stop)
            || self.outgoing.is_pending(open)
            || self.waiting_send.as_ref().is_some_and(|w| w.thread == open)
    }

    /// Whether the user can pick a model or thinking level in the open thread now.
    pub(crate) fn can_pick(&self) -> bool {
        let Some(open) = self.mirror.open() else {
            return false;
        };
        let Some(summary) = self.mirror.open_summary() else {
            return false;
        };
        self.open_thread_model_options().is_some()
            && summary.task_lead.is_none()
            && summary.workflow_thread.is_none()
            && !summary.workflow_archived
            && summary.status != ThreadStatus::Running
            && !self.stale()
            && !self.command_pending(open)
            && !self.uploads.sending_from(Some(open))
    }

    fn store_thread_model_options(
        &mut self,
        thread: String,
        models: Vec<ModelChoice>,
        thinking_levels: Vec<String>,
    ) {
        self.thread_model_options = Some(ThreadModelOptions {
            thread,
            models,
            thinking_levels,
        });
        self.thread_model_options_asked = None;
    }

    fn pick_thread(&mut self, action: ThreadAction) -> Cmd {
        if !self.can_pick() {
            return Command::done();
        }
        let Some(thread) = self.mirror.open().map(str::to_owned) else {
            return Command::done();
        };
        let (kind, value) = match &action {
            ThreadAction::SetModel { provider, model } => {
                (PickKind::Model, format!("{provider}:{model}"))
            }
            ThreadAction::SetThinkingLevel { level } => (PickKind::Thinking, level.clone()),
            _ => return Command::done(),
        };
        let id = format!("c{}", self.command_counter + 1);
        self.composer.clear_for(&thread);
        self.picks.start((thread.clone(), kind), id.clone(), value);
        if let Ok(send) = self.transmit(&Message::Command {
            id: id.clone(),
            thread,
            action,
        }) {
            self.command_counter += 1;
            return send;
        }
        self.picks.fail(&id);
        Command::done()
    }

    fn summary_value(&self, (thread, kind): &(String, PickKind)) -> Option<String> {
        let summary = self.mirror.summary(thread)?;
        match kind {
            PickKind::Model => summary.model.clone(),
            PickKind::Thinking => summary.thinking_level.clone(),
        }
    }

    /// The held pick of a thread's setting, else the value of its summary.
    fn picked_or(&self, thread: &str, kind: PickKind, live: Option<&String>) -> Option<String> {
        self.picks
            .shown(&(thread.to_owned(), kind))
            .or(live)
            .cloned()
    }

    /// Stops holding each accepted pick that the desktop's state now has.
    fn confirm_shown_picks(&mut self) {
        let keys: Vec<_> = self.picks.keys().cloned().collect();
        for key in keys {
            if self.summary_value(&key).as_ref() == self.picks.shown(&key) {
                self.picks.confirm(&key);
            }
        }
    }

    /// Whether the view shows the thread running.
    fn shows_running(&self, summary: &pi_remote_protocol::ThreadSummary) -> bool {
        summary.status == ThreadStatus::Running && !self.stale()
    }

    /// Whether the view shows that the thread is stopping.
    pub(crate) fn stopping(&self, summary: &pi_remote_protocol::ThreadSummary) -> bool {
        self.stops
            .is_stopping(&summary.id, self.shows_running(summary))
    }

    /// Ends the stop of each thread that no longer runs.
    fn follow_stops(&mut self) {
        let held: Vec<_> = self.stops.threads().cloned().collect();
        for thread in held {
            let summary = self.mirror.summary(&thread);
            let running = summary.is_some_and(|s| s.status == ThreadStatus::Running);
            self.stops.thread_status(&thread, running);
        }
    }

    /// Takes the answer of a held stop: an accepted one is held a short time more.
    fn settle_stop(&mut self, id: String, ok: bool) -> Cmd {
        match self.stops.settled(&id, ok) {
            Some(ms) => Command::request_from_shell(TimerOperation { ms })
                .then_send(move |()| Event::StopExpired(id)),
            None => Command::done(),
        }
    }

    /// Takes the answer of a held pick. None when the id is not one.
    fn on_pick_result(&mut self, id: &str, ok: bool, error: Option<String>) -> Option<Cmd> {
        let id = id.to_owned();
        let key = self.picks.key_of(&id)?.clone();
        if !ok {
            self.picks.fail(&id);
            if self.mirror.open() == Some(key.0.as_str()) {
                let reason = error.unwrap_or_else(|| "The desktop refused the command.".to_owned());
                self.composer.set_error(&key.0, &reason);
            }
            return Some(Command::done());
        }
        self.picks.accept(&id);
        if self.summary_value(&key).as_ref() == self.picks.shown(&key) {
            self.picks.confirm(&key);
            return Some(Command::done());
        }
        Some(
            Command::request_from_shell(TimerOperation { ms: PICK_EXPIRY_MS })
                .then_send(move |()| Event::PickExpired(id)),
        )
    }

    fn arm_transcript_retry(&self) -> Cmd {
        let number = self.transcript_retry;
        Command::request_from_shell(TimerOperation {
            ms: TRANSCRIPT_RETRY_MS,
        })
        .then_send(move |()| Event::TranscriptRetryDue(number))
    }

    fn on_transcript_retry(&mut self, number: u32) -> Cmd {
        let Some(thread) = self.mirror.open().map(str::to_owned) else {
            return Command::done();
        };
        if number != self.transcript_retry
            || self.state != ConnectionView::Online
            || self.mirror.transcript.confirmed()
        {
            return Command::done();
        }
        self.transmit(&Message::Subscribe {
            thread: Some(thread),
        })
        .unwrap_or_else(|_| Command::done())
    }

    pub(crate) fn load_older(&mut self) -> Cmd {
        let can_ask = !self.stale();
        let listed = self
            .mirror
            .open()
            .is_some_and(|t| self.mirror.has_thread(t));
        match self.mirror.transcript.older_request(can_ask, listed) {
            Some((thread, before)) => self
                .transmit(&Message::PageRequest { thread, before })
                .unwrap_or_else(|_| Command::done()),
            None => Command::done(),
        }
    }

    fn scroll_view(&self) -> TranscriptScrollView {
        TranscriptScrollView {
            button: match self.viewport.last_button() {
                JumpButton::Hidden => JumpButtonView::Hidden,
                JumpButton::Latest => JumpButtonView::Latest,
                JumpButton::NewActivity => JumpButtonView::NewActivity,
            },
            to_bottom: self.viewport.to_bottom(),
            to_context: self.to_context,
        }
    }

    /// Decides the jump button for the open thread's rows and view.
    fn refresh_jump_button(&mut self) {
        let Some(open) = self.mirror.open().map(str::to_owned) else {
            return;
        };
        let marker = self
            .mirror
            .entries()
            .last()
            .map(|e| format!("{}:{}:{}", e.index, e.text.len(), e.streaming))
            .unwrap_or_default();
        let remaining = self
            .viewport
            .last_geometry()
            .map_or(0.0, |g| (g.content - g.bottom).max(0.0));
        let following = self.viewport.following();
        self.viewport.button(&open, following, remaining, &marker);
    }

    fn open_thread(&mut self, thread: String) -> Cmd {
        if self.mirror.open() == Some(thread.as_str()) {
            return Command::done();
        }
        self.transcript_retry += 1;
        self.thread_model_options = None;
        self.thread_model_options_asked = None;
        self.mirror.open_thread(Some(thread.clone()));
        self.viewport.show(&thread);
        self.end_lost_edit();
        self.forget_images();
        self.uploads.clear_drafts();
        self.composer.clear();
        self.drafts.keep_recent(Some(&thread));
        self.approval_error = None;
        let subscribe = self
            .transmit(&Message::Subscribe {
                thread: Some(thread),
            })
            .unwrap_or_else(|_| Command::done());
        subscribe
            .and(self.pump_images())
            .and(self.ask_thread_model_options())
    }

    /// Which of send, steer, queue and stop the open thread allows now.
    pub(crate) fn allowed(&self) -> [bool; 4] {
        let [send, steer, queue, stop] = self.thread_allows();
        let busy = self.waiting_send.is_some()
            || self.uploads.sending_from(self.mirror.open())
            || (self.peer_version < Some(MESSAGE_ID_SINCE_VERSION)
                && self.uploads.blocks_other_thread());
        if busy {
            [false, false, false, stop]
        } else {
            [send, steer, queue, stop]
        }
    }

    fn thread_allows(&self) -> [bool; 4] {
        let Some(thread) = self.mirror.open_summary() else {
            return [false; 4];
        };
        // A thread another one leads is driven by its lead.
        let led = thread.task_lead.is_some()
            || thread.workflow_thread.is_some()
            || thread.workflow_archived;
        if led {
            return [false; 4];
        }
        if self.stale() {
            return [self.mirror.cards.is_empty(), false, false, false];
        }
        let running = thread.status == ThreadStatus::Running;
        let stop = can_stop(running, led);
        if running && self.mirror.cards.is_empty() {
            [false, true, true, stop]
        } else {
            [!self.shown_card_pending(), false, false, stop]
        }
    }

    pub(crate) fn transmit(&mut self, message: &Message) -> Result<Cmd, FrameError> {
        let conn = self.conn;
        let session = self.session.as_mut().ok_or(FrameError::Closed)?;
        let bytes = session.encrypt(message)?;
        Ok(Command::notify_shell(SocketOperation::SendBinary { conn, bytes }).into())
    }

    #[allow(clippy::too_many_lines, reason = "one arm per message of the protocol")]
    pub(crate) fn handle_message(&mut self, message: Message) -> Cmd {
        match message {
            Message::StateSnapshot(snapshot) => {
                self.had_snapshot = true;
                if !self.mirror.apply_snapshot(snapshot) {
                    return Command::done();
                }
                self.confirm_shown_picks();
                self.follow_stops();
                self.merge_error = None;
                self.forget_taken();
                self.end_lost_edit();
                let restart = self.restart_image();
                let retry = if std::mem::take(&mut self.mirror.page_missing) {
                    self.arm_transcript_retry()
                } else {
                    Command::done()
                };
                let older = if std::mem::take(&mut self.mirror.older_dropped) {
                    self.load_older()
                } else {
                    Command::done()
                };
                return restart
                    .and(older)
                    .and(retry)
                    .and(self.auto_sections())
                    .and(self.follow_new_thread_projects())
                    .and(self.ask_new_thread_options())
                    .and(self.ask_thread_model_options())
                    .and(self.send_held());
            }
            Message::StateChange(change) => {
                let resync = self.on_change(change);
                self.end_lost_edit();
                return resync.and(self.auto_sections());
            }
            Message::TranscriptPage(page) => {
                self.mirror.transcript.apply_older(
                    &page.thread,
                    page.start,
                    page.entries.into_iter().map(Row).collect(),
                );
                return self.auto_sections();
            }
            Message::SectionPage(page) => {
                let next = self.mirror.apply_section_page(page);
                return self.section_requests(next.into_iter().collect());
            }
            Message::ImagePage(page) => return self.on_image_page(&page),
            Message::ImageMissing {
                thread,
                image,
                offset,
                attempt,
            } => {
                return self.on_image_missing(&thread, &image, offset, attempt);
            }
            Message::NewThreadOptions {
                project,
                models,
                default_model,
                thinking_levels,
                default_thinking_level,
            } if self.new_thread_project.as_deref() == Some(project.as_str()) => {
                self.new_thread_options = Some(NewThreadOptions {
                    models,
                    default_model,
                    thinking_levels,
                    default_thinking_level,
                });
                self.new_thread_options_asked = None;
            }
            Message::NewProjectOptions { folders } => self.new_project_folders = folders,
            Message::ThreadModelOptions {
                thread,
                models,
                thinking_levels,
            } if self.mirror.open() == Some(thread.as_str()) => {
                self.store_thread_model_options(thread, models, thinking_levels);
            }
            Message::ThreadDecisions { thread, rows } => {
                self.on_thread_decisions(&thread, rows);
            }
            Message::ArchiveList { tasks } => self.on_archive_list(tasks),
            Message::ProjectDecisions { project, rows } => {
                self.on_project_decisions(&project, rows);
            }
            Message::UploadAck { upload, received } => {
                return self.on_upload_ack(&upload, received);
            }
            Message::UploadResult { upload, ok, error } => {
                return self.on_upload_result(&upload, ok, error);
            }
            Message::BacklogProjects { projects } => return self.on_backlog_projects(projects),
            Message::BacklogList(page) => return self.on_backlog_list(page),
            Message::BacklogTaskDetail(detail) => self.on_backlog_task_detail(detail),
            Message::Scripts(list) => self.on_scripts(list),
            Message::RunOutput(output) => self.on_run_output(output),
            Message::RunMissing { run } => self.on_run_missing(&run),
            Message::CommandResult {
                id,
                ok,
                error,
                thread,
                run,
            } => {
                if self.notification_result(&id, ok, error.clone()) {
                    return Command::done();
                }
                if self.on_merge_result(&id, ok, error.clone()) {
                    return Command::done();
                }
                if let Some(cmd) = self.on_project_result(&id, ok, error.clone(), run) {
                    return cmd;
                }
                if self.starting.as_ref().and_then(|s| s.id.as_deref()) == Some(id.as_str()) {
                    let creating = self.starting.take().is_some_and(|start| is_create(&start));
                    return match (ok, thread) {
                        (true, Some(thread)) => self.open_thread(thread),
                        (true, None) => Command::done(),
                        (false, _) => {
                            let refusal = if creating {
                                "The desktop refused to create the project."
                            } else {
                                "The desktop refused to start the thread."
                            };
                            self.show_start_error(
                                creating,
                                error.unwrap_or_else(|| refusal.to_owned()),
                            );
                            Command::done()
                        }
                    };
                }
                if let Some(cmd) = self.on_decision_result(&id, ok, error.clone()) {
                    return cmd;
                }
                if let Some(cmd) = self.on_pick_result(&id, ok, error.clone()) {
                    return cmd;
                }
                if self.on_waiting_result(&id, ok, error.as_deref()) {
                    return Command::done();
                }
                let reason = error
                    .clone()
                    .unwrap_or_else(|| "The desktop refused the command.".to_owned());
                if self.outgoing.settle(&id, ok, Some(&reason)).is_some() {
                    return Command::done();
                }
                let Some(at) = self.commands.iter().position(|c| c.id == id) else {
                    return Command::done();
                };
                let pending = self.commands.remove(at);
                let hold = self.settle_stop(id.clone(), ok);
                if self.mirror.open() != Some(pending.open.as_str()) {
                    return hold;
                }
                let error = (!ok).then(|| {
                    error.unwrap_or_else(|| "The desktop refused the command.".to_owned())
                });
                if let Some(wait) = pending.mcp {
                    self.on_mcp_result(&id, wait, error);
                } else if pending.approval {
                    if error.is_some() {
                        self.approval_error = error;
                    }
                } else if !(pending.stop && ok) {
                    self.composer.set_result(&pending.open, error);
                }
                return hold;
            }
            _ => {}
        }
        Command::done()
    }

    fn auto_sections(&mut self) -> Cmd {
        if self.stale() {
            return Command::done();
        }
        let asks = self.mirror.auto_requests();
        self.section_requests(asks)
    }

    fn section_requests(&mut self, asks: Vec<SectionAsk>) -> Cmd {
        let Some(thread) = self.mirror.open().map(str::to_owned) else {
            return Command::done();
        };
        let commands: Vec<_> = asks
            .into_iter()
            .map(|(question, section, offset)| {
                self.transmit(&Message::SectionRequest {
                    thread: thread.clone(),
                    question,
                    section,
                    offset,
                })
                .unwrap_or_else(|_| Command::done())
            })
            .collect();
        Command::all(commands)
    }

    fn card_view(&self) -> Option<CardView> {
        self.mirror.cards.first().map(|card| CardView {
            id: card.id.clone(),
            subtask: card.subtask.clone(),
            from: card.from.clone(),
            heading: card.heading.clone(),
            options: card.options.clone(),
            ticked: self
                .ticked
                .as_ref()
                .filter(|(id, _)| *id == card.id)
                .map(|(_, option)| *option),
            close_label: match card.close {
                CardClose::Dismiss => "Dismiss",
                CardClose::Cancel => "Cancel",
            }
            .into(),
            pending: self.card_pending(&card.id),
            context: self
                .mirror
                .entries()
                .find(|e| {
                    e.kind == pi_remote_protocol::EntryKind::Question
                        && e.question.as_ref().is_some_and(|q| {
                            q.id == card.id && q.outcome.is_none() && !q.sections.is_empty()
                        })
                })
                .map(|e| e.index),
        })
    }

    fn shown_card(&self) -> Option<&pi_remote_protocol::Card> {
        self.mirror.cards.first()
    }

    fn shown_card_pending(&self) -> bool {
        self.shown_card()
            .is_some_and(|card| self.card_pending(&card.id))
    }

    fn card_pending(&self, card: &str) -> bool {
        self.commands
            .iter()
            .any(|c| c.card.as_deref() == Some(card))
    }

    fn tick_option(&mut self, index: u32) -> Cmd {
        let Some(card) = self.shown_card() else {
            return Command::done();
        };
        if self.stale() || self.card_pending(&card.id) || index as usize >= card.options.len() {
            return Command::done();
        }
        let id = card.id.clone();
        let same = self.ticked.as_ref() == Some(&(id.clone(), index));
        self.ticked = (!same).then_some((id, index));
        Command::done()
    }

    fn answer(&mut self, text: &str) -> Cmd {
        let Some(card) = self.shown_card() else {
            return Command::done();
        };
        if self.stale() || self.card_pending(&card.id) {
            return Command::done();
        }
        let option = self
            .ticked
            .as_ref()
            .filter(|(id, _)| *id == card.id)
            .map(|(_, option)| *option);
        let text = (!text.trim().is_empty()).then(|| text.to_owned());
        if option.is_none() && text.is_none() {
            return Command::done();
        }
        let (id, thread) = (card.id.clone(), card.thread.clone());
        self.viewport.follow();
        self.send_command(
            thread,
            Some(id.clone()),
            ThreadAction::Answer {
                card: id,
                option,
                text,
            },
        )
    }

    fn approve_designs(&mut self) -> Cmd {
        let Some(open) = self.mirror.open().map(str::to_owned) else {
            return Command::done();
        };
        let Some(board) = self.mirror.workflow.as_ref() else {
            return Command::done();
        };
        if self.stale() || self.commands.iter().any(|c| c.approval) {
            return Command::done();
        }
        let approvals: Vec<_> = board
            .approvals
            .iter()
            .map(|a| (a.thread.clone(), a.card.clone()))
            .collect();
        self.approval_error = None;
        let mut sends = Vec::new();
        for (thread, card) in approvals {
            let id = format!("c{}", self.command_counter + 1);
            let action = ThreadAction::Answer {
                card: card.clone(),
                option: Some(0),
                text: None,
            };
            if let Ok(send) =
                self.dispatch_command(&id, open.clone(), thread, Some(card), action, true)
            {
                self.command_counter += 1;
                sends.push(send);
            }
        }
        Command::all(sends)
    }

    fn dismiss_card(&mut self) -> Cmd {
        let Some(card) = self.shown_card() else {
            return Command::done();
        };
        if self.stale() || self.card_pending(&card.id) {
            return Command::done();
        }
        let (id, thread) = (card.id.clone(), card.thread.clone());
        self.send_command(thread, Some(id.clone()), ThreadAction::Dismiss { card: id })
    }

    pub(crate) fn load_section(&mut self, question: &str, section: u32) -> Cmd {
        if self.stale() || !self.mirror.request_section(question, section) {
            return Command::done();
        }
        self.section_requests(vec![(question.to_owned(), section, 0)])
    }

    pub(crate) fn send_command(
        &mut self,
        thread: String,
        card: Option<String>,
        action: ThreadAction,
    ) -> Cmd {
        let id = format!("c{}", self.command_counter + 1);
        if self.mirror.open().is_none() {
            return Command::done();
        }
        let open = self.mirror.open().map(str::to_owned).unwrap_or_default();
        let (frame, accepted) = self.send_command_as(&id, &open, thread, card, action);
        // A message that failed here keeps its id.
        if accepted || self.outgoing.holds(&id) {
            self.command_counter += 1;
        }
        frame
    }

    pub(crate) fn send_command_as(
        &mut self,
        id: &str,
        open: &str,
        thread: String,
        card: Option<String>,
        action: ThreadAction,
    ) -> (Cmd, bool) {
        match self.dispatch_command(id, open.to_owned(), thread, card, action, false) {
            Ok(send) => (send, true),
            Err(error) => {
                if error == FrameError::TooLarge && !self.outgoing.holds(id) {
                    self.composer.set_error(open, "Too long to send.");
                }
                (Command::done(), false)
            }
        }
    }

    /// Sends a command under an id and waits for its result.
    pub(crate) fn dispatch_command(
        &mut self,
        id: &str,
        open: String,
        thread: String,
        card: Option<String>,
        action: ThreadAction,
        approval: bool,
    ) -> Result<Cmd, FrameError> {
        match &action {
            ThreadAction::Send { text, .. }
            | ThreadAction::Steer { text, .. }
            | ThreadAction::Queue { text, .. } => self.outgoing.begin(&open, id, id, text),
            _ => self.commands.push(PendingCommand {
                id: id.to_owned(),
                open,
                card,
                approval,
                stop: matches!(action, ThreadAction::Stop),
                mcp: match &action {
                    ThreadAction::Mcp { wait, .. } => Some(wait.clone()),
                    _ => None,
                },
            }),
        }
        self.transmit(&Message::Command {
            id: id.to_owned(),
            thread,
            action,
        })
        .inspect_err(|error| {
            self.commands.retain(|c| c.id != id);
            if *error == FrameError::TooLarge {
                // Nothing for a command that is no message.
                self.outgoing.settle(id, false, Some("Too long to send."));
            } else {
                self.outgoing.cancel(id);
            }
        })
    }

    fn on_change(&mut self, change: StateChange) -> Cmd {
        let merge_changed = change.merge_queue.is_some();
        let outcome = self.mirror.apply_change(change);
        self.confirm_shown_picks();
        self.follow_stops();
        self.forget_settled();
        if merge_changed && outcome == ChangeOutcome::Applied {
            self.merge_error = None;
        }
        if outcome != ChangeOutcome::NeedsResync {
            return self.follow_new_thread_projects();
        }
        let thread = self.mirror.open().map(str::to_owned);
        self.transmit(&Message::Subscribe { thread })
            .unwrap_or_else(|_| Command::done())
    }

    fn act(&mut self, action: ThreadAction) -> Cmd {
        let [send, steer, queue, stop] = self.allowed();
        let (allowed, text) = match &action {
            ThreadAction::Send { text, .. } => (send, Some(text)),
            ThreadAction::Steer { text, .. } => (steer, Some(text)),
            ThreadAction::Queue { text, .. } => (queue, Some(text)),
            ThreadAction::Stop => (stop, None),
            ThreadAction::Answer { .. }
            | ThreadAction::Dismiss { .. }
            | ThreadAction::SetModel { .. }
            | ThreadAction::SetThinkingLevel { .. }
            | ThreadAction::SteerQueued { .. }
            | ThreadAction::EditQueued { .. }
            | ThreadAction::RemoveQueued { .. }
            | ThreadAction::SetDecision { .. }
            | ThreadAction::Archive
            | ThreadAction::Pause
            | ThreadAction::Resume
            | ThreadAction::Mcp { .. }
            | ThreadAction::LeaveMergeQueue => (false, None),
        };
        let attaching = text.is_some() && !self.uploads.view().is_empty();
        let blank = text.is_some_and(|t| t.trim().is_empty()) && !attaching;
        let Some(thread) = self.mirror.open().map(str::to_owned) else {
            return Command::done();
        };
        if !allowed || blank || (attaching && !self.stale() && !self.can_attach()) {
            return Command::done();
        }
        // The user's next action clears the thread's error; a command's success does not.
        self.composer.clear_for(&thread);
        if text.is_some() {
            self.drafts.clear(&thread);
            self.viewport.follow();
        }
        let drafts = if attaching {
            std::mem::take(&mut self.uploads.drafts)
        } else {
            Vec::new()
        };
        if text.is_some()
            && (self.peer_version >= Some(MESSAGE_ID_SINCE_VERSION) || self.must_wait(&thread))
        {
            self.waiting_send = Some(WaitingSend {
                thread,
                action,
                drafts,
            });
            return Command::request_from_shell(RandomOperation { len: 16 })
                .then_send(Event::MessageId);
        }
        if attaching {
            return self.start_send_upload(thread, action, drafts, None);
        }
        if matches!(action, ThreadAction::Stop) {
            return self.send_stop(thread);
        }
        self.send_command(thread, None, action)
    }

    /// Sends a stop and holds it, unless one is held already.
    fn send_stop(&mut self, thread: String) -> Cmd {
        let id = format!("c{}", self.command_counter + 1);
        let running = self
            .mirror
            .open_summary()
            .is_some_and(|s| self.shows_running(s));
        if !self.stops.begin(thread.clone(), id.clone(), running, false) {
            return Command::done();
        }
        let open = thread.clone();
        let (frame, accepted) = self.send_command_as(&id, &open, thread, None, ThreadAction::Stop);
        if accepted {
            self.command_counter += 1;
        } else {
            self.stops.settled(&id, false);
        }
        frame
    }

    fn on_message_id(&mut self, bytes: &[u8]) -> Cmd {
        let Ok(random) = <[u8; 16]>::try_from(bytes) else {
            self.abort_waiting_send("Not sent.");
            return Command::done();
        };
        let Some(WaitingSend {
            thread,
            action,
            drafts,
        }) = self.waiting_send.take()
        else {
            return Command::done();
        };
        let id = message_id(random);
        // A message with files waits in the list while they upload, and the next one behind it.
        if self.must_wait(&thread)
            || (!drafts.is_empty() && self.peer_version >= Some(MESSAGE_ID_SINCE_VERSION))
        {
            self.add_waiting(&id, &thread, action, drafts);
            return Command::done();
        }
        if drafts.is_empty() {
            // The result shows in the thread the send was made in, whatever is open now.
            self.send_command_as(&id, &thread.clone(), thread, None, action)
                .0
        } else {
            self.start_send_upload(thread, action, drafts, Some(id))
        }
    }

    /// Gives up a send that has no id yet; its text and attachments return to the composer.
    pub(crate) fn abort_waiting_send(&mut self, message: &str) {
        let Some(WaitingSend {
            thread,
            action,
            mut drafts,
        }) = self.waiting_send.take()
        else {
            return;
        };
        if self.mirror.open() != Some(thread.as_str()) {
            return;
        }
        self.composer.set_error(&thread, message);
        if let ThreadAction::Send { text, .. }
        | ThreadAction::Steer { text, .. }
        | ThreadAction::Queue { text, .. } = action
        {
            self.drafts.edit(&thread, &text);
            self.composer.fill(text);
        }
        drafts.append(&mut self.uploads.drafts);
        self.uploads.drafts = drafts;
    }

    fn start_pairing(&mut self, code: &str, name: Option<String>) -> Cmd {
        if !matches!(
            self.state,
            ConnectionView::Unpaired | ConnectionView::Revoked
        ) {
            return Command::done();
        }
        let Ok(payload) = PairingPayload::decode(code) else {
            self.pairing_error = Some(PairingError::InvalidCode);
            return Command::done();
        };
        self.pairing_error = None;
        self.peer_version = None;
        self.mirror = Mirror::default();
        let phone_id = payload.secret.phone_id();
        self.pending = Some(PendingPairing {
            payload,
            key: None,
            phone_id,
            name,
            relay_key: None,
        });
        self.state = ConnectionView::Connecting;
        self.fresh_start = true;
        self.failed = 0;
        Command::request_from_shell(RandomOperation { len: 32 }).then_send(Event::PhoneKey)
    }

    fn pairing_failed(&mut self) -> Cmd {
        self.pending = None;
        self.state = ConnectionView::Unpaired;
        Command::done()
    }

    fn load_stores() -> Cmd {
        let load = Command::request_from_shell(StoreOperation::Load).then_send(|output| {
            Event::Loaded(match output {
                StoreOutput::Loaded { value } => value,
                StoreOutput::Done => None,
            })
        });
        load.and(Self::load_prefs())
    }

    #[allow(clippy::too_many_lines, reason = "one arm for each event of the shell")]
    fn handle(&mut self, event: Event) -> Cmd {
        match event {
            Event::Start if self.state == ConnectionView::Starting => Self::load_stores(),
            Event::Loaded(value) if self.state == ConnectionView::Starting => {
                if let Some(creds) = value.as_deref().and_then(Credentials::decode) {
                    self.creds = Some(creds);
                    if let Some(thread) = self.tapped.take() {
                        self.mirror.open_thread(Some(thread));
                    }
                    self.state = ConnectionView::Connecting;
                    self.fresh_start = true;
                    let load = self.load_waiting();
                    load.and(self.connect())
                } else {
                    self.tapped = None;
                    self.state = ConnectionView::Unpaired;
                    self.notification_answers_unpaired();
                    Command::done()
                }
            }
            Event::NotificationAnswer {
                id,
                thread,
                card,
                option,
            } => self.on_notification_answer(id, thread, card, option),
            Event::AnswerDue(id) => {
                self.on_answer_due(&id);
                Command::done()
            }
            Event::PushToken { token } => self.on_push_token(token),
            Event::NotificationOpened { thread } => self.on_notification_opened(thread),
            Event::Pair { code, name } => self.start_pairing(&code, name),
            Event::Unpair => self.unpair(),
            Event::PhoneKey(bytes) => match (self.pending.as_mut(), <[u8; 32]>::try_from(bytes)) {
                (Some(pending), Ok(key)) if pending.key.is_none() => {
                    pending.key = Some(key);
                    self.connect()
                }
                _ => self.pairing_failed(),
            },
            Event::Foreground => {
                let retry = self.retry_waiting_store();
                retry.and(self.on_foreground())
            }
            Event::WaitingStored(output) => self.on_waiting_stored(output),
            Event::NetworkChanged => self.on_network_changed(),
            Event::Socket { conn, event } => self.on_socket(conn, event),
            Event::StartId(bytes) => self.on_start_id(&bytes),
            Event::MessageId(bytes) => self.on_message_id(&bytes),
            Event::Seed { epoch, bytes } => self.on_seed(epoch, bytes),
            Event::Jitter { generation, bytes } => self.on_jitter(generation, bytes),
            Event::Proof { conn, output } => self.on_proof(conn, output),
            Event::RetryDue(generation) => self.on_retry_due(generation),
            Event::HeartbeatDue(conn) => self.on_heartbeat(conn),
            Event::AttemptDue(conn) => self.on_attempt_due(conn),
            Event::HoldDue(generation) => self.on_hold_due(generation),
            Event::CheckDue { conn, check } => self.on_check_due(conn, check),
            Event::OpenThread { thread } => self.open_thread(thread),
            Event::GraceDue(generation) => self.on_grace_due(generation),
            Event::CancelWaiting { id } => self.cancel_waiting(&id),
            Event::RetryFailed { id } => self.retry_failed(&id),
            Event::EditFailed { id } => {
                self.edit_failed(&id);
                Command::done()
            }
            Event::EditDraft { thread, text } => {
                self.drafts.edit(&thread, &text);
                Command::done()
            }
            Event::CloseThread => {
                self.thread_model_options = None;
                self.thread_model_options_asked = None;
                self.mirror.open_thread(None);
                self.transcript_retry += 1;
                self.viewport.leave();
                self.end_lost_edit();
                self.forget_images();
                self.uploads.clear_drafts();
                self.composer.clear();
                self.drafts.keep_recent(None);
                self.approval_error = None;
                let subscribe = self
                    .transmit(&Message::Subscribe { thread: None })
                    .unwrap_or_else(|_| Command::done());
                subscribe.and(self.pump_images())
            }
            Event::StartThread {
                project,
                worktree,
                freeform,
                text,
                provider,
                model,
                thinking_level,
            } => self.start_thread(
                &project,
                worktree,
                freeform,
                text,
                provider,
                model,
                thinking_level,
            ),
            Event::NewThreadProject { project } => self.choose_new_thread_project(project),
            Event::PickNewThreadModel { provider, model } => {
                self.new_thread_pick_choice = provider.zip(model);
                Command::done()
            }
            Event::PickNewThreadThinking { level } => {
                self.new_thread_picked_thinking = level;
                Command::done()
            }
            Event::AttachToNewThread { kind, name, bytes } => {
                self.attach_to_new_thread(kind, name, bytes)
            }
            Event::RemoveNewThreadAttachment { id } => self.remove_new_thread_attachment(id),
            Event::LoadOlder => self.load_older(),
            Event::TranscriptRetryDue(number) => self.on_transcript_retry(number),
            Event::PickExpired(id) => {
                self.picks.expire(&id);
                Command::done()
            }
            Event::StopExpired(id) => {
                self.stops.expired(&id);
                Command::done()
            }
            Event::Send { text } if self.shown_card().is_some() => self.answer(&text),
            Event::Send { text } => self.act(ThreadAction::Send {
                text,
                attachments: Vec::new(),
            }),
            Event::TickOption { index } => self.tick_option(index),
            Event::DismissCard => self.dismiss_card(),
            Event::ApproveDesigns => self.approve_designs(),
            Event::LoadSection { question, section } => self.load_section(&question, section),
            Event::LoadImage { key } => self.load_image(&key),
            Event::OpenImage { entry, key } => {
                self.open_image(entry, &key);
                Command::done()
            }
            Event::ShowImage { id } => {
                self.show_image(id);
                Command::done()
            }
            Event::CloseViewer => {
                self.viewer = None;
                Command::done()
            }
            Event::LoadLargeImage { key } => self.load_large_image(&key),
            Event::ImageBroken { key } => {
                self.image_broken(&key);
                render()
            }
            Event::Attach {
                thread,
                kind,
                name,
                bytes,
            } => self.attach(&thread, kind, name, bytes),
            Event::RemoveAttachment { id } => self.remove_attachment(id),
            Event::UploadTick(generation) => self.on_upload_tick(generation),
            Event::TranscriptGeometry {
                top,
                bottom,
                content,
            } => {
                self.viewport.geometry(Geometry {
                    top: f64::from(top),
                    bottom: f64::from(bottom),
                    content: f64::from(content),
                });
                Command::done()
            }
            Event::TranscriptPhase { phase } => {
                self.viewport.phase(match phase {
                    ScrollPhaseView::Idle => ScrollPhase::Idle,
                    ScrollPhaseView::Tracking => ScrollPhase::Tracking,
                    ScrollPhaseView::Interacting => ScrollPhase::Interacting,
                    ScrollPhaseView::Decelerating => ScrollPhase::Decelerating,
                    ScrollPhaseView::Animating => ScrollPhase::Animating,
                });
                Command::done()
            }
            Event::TranscriptSettle { request } => {
                self.viewport.settle(request);
                Command::done()
            }
            Event::JumpToLatest => {
                self.viewport.follow();
                Command::done()
            }
            Event::ShowCardContext => {
                if self.card_view().is_some_and(|card| card.context.is_some()) {
                    self.viewport.leave_bottom();
                    self.to_context += 1;
                }
                Command::done()
            }
            Event::Appearance { dark } => self.set_appearance(dark),
            Event::Steer { text } => self.act(ThreadAction::Steer {
                text,
                attachments: Vec::new(),
            }),
            Event::Queue { text } if self.open_edit().is_some() => self.finish_queued_edit(&text),
            Event::Queue { text } => self.act(ThreadAction::Queue {
                text,
                attachments: Vec::new(),
            }),
            Event::LeaveMergeQueue { thread } => self.leave_merge_queue(thread),
            Event::ResumeMergeLane { lane } => self.resume_merge_lane(lane),
            Event::ToggleMergeQueue => {
                self.merge_row.toggle();
                Command::done()
            }
            Event::SteerQueued { message } => self.steer_queued(message),
            Event::RemoveQueued { message } => self.remove_queued(message),
            Event::EditQueued { message, draft } => self.edit_queued(message, draft),
            Event::CancelQueuedEdit => self.cancel_queued_edit(),
            Event::Stop => self.act(ThreadAction::Stop),
            Event::PickThreadModel { provider, model } => {
                self.pick_thread(ThreadAction::SetModel { provider, model })
            }
            Event::PickThreadThinking { level } => {
                self.pick_thread(ThreadAction::SetThinkingLevel { level })
            }
            Event::StoreDone => self.on_store_done(),
            Event::OpenThreadDecisions => self.open_thread_decisions(),
            Event::OpenProjectDecisions { project } => self.open_project_decisions(project),
            Event::OpenArchive => self.open_archive(),
            Event::CloseArchive => {
                self.archive_list = None;
                Command::done()
            }
            Event::CloseDecisions => {
                self.decisions = None;
                Command::done()
            }
            Event::SetDecision {
                decision_type,
                value,
            } => self.set_decision(&decision_type, &value),
            Event::SetDecisionDefault {
                decision_type,
                value,
            } => self.set_decision_default(&decision_type, &value),
            Event::OpenBacklog => self.open_backlog(),
            Event::OpenBacklogTask { project, task } => self.open_backlog_task(project, task),
            Event::PickBacklogProject { project } => self.pick_backlog_project(project),
            Event::CloseBacklog => self.close_backlog(),
            Event::CloseBacklogTask => self.backlog_event(|m| {
                if let Some(open) = m.backlog.as_mut() {
                    open.task = None;
                }
            }),
            Event::SearchBacklog { query } => self.backlog_event(|m| {
                if let Some(open) = m.backlog.as_mut() {
                    open.query = query;
                }
            }),
            Event::SortBacklog { sort } => self.backlog_event(|m| m.backlog_prefs.sort = sort),
            Event::GroupBacklog { grouping } => {
                self.backlog_event(|m| m.backlog_prefs.grouping = grouping)
            }
            Event::ToggleBacklogDone => {
                self.backlog_event(|m| m.backlog_prefs.show_done = !m.backlog_prefs.show_done)
            }
            Event::ToggleBacklogFilter { key } => {
                self.backlog_event(|m| m.toggle_backlog_filter(&key))
            }
            Event::ClearBacklogFilters => {
                self.backlog_event(|m| m.backlog_prefs.filters = Filters::default())
            }
            other => self.handle_project(other),
        }
    }

    fn handle_project(&mut self, event: Event) -> Cmd {
        match event {
            Event::PrefsLoaded(value) => self.on_prefs_loaded(value),
            Event::OpenNewProject => self.open_new_project(),
            Event::CreateProject {
                base_folder,
                name,
                text,
            } => self.create_project(base_folder, name, text),
            Event::OpenNewThread { project } => self.open_new_thread(project),
            Event::ToggleProject { project } => self.toggle_project(project),
            Event::RenameProject { project, name } => self.rename_project(&project, &name),
            Event::ProjectAction { project, action } => self.header_action(&project, action),
            Event::ConfirmAction => self.confirm_action(),
            Event::ArchiveThread { thread } => self.archive_thread(&thread),
            Event::PauseThread { thread } => self.pause_thread(&thread, true),
            Event::ResumeThread { thread } => self.pause_thread(&thread, false),
            Event::CancelConfirm => {
                self.header.confirm = None;
                Command::done()
            }
            Event::OpenRunMenu { project } => self.open_run_menu(project),
            Event::CloseRunMenu => {
                self.run_menu = None;
                Command::done()
            }
            Event::RunScript { project, script } => self.run_script(&project, script),
            Event::ShowRun { project, run } => self.show_run(&project, run),
            Event::StopRun { project, run } => self.stop_run(&project, run),
            Event::StopOpenRun => self.stop_open_run(),
            Event::CloseRun => self.close_run(),
            Event::McpSignIn => self.mcp_sign_in(),
            Event::McpCheckAgain => self.mcp_check_again(),
            Event::McpSkip => self.mcp_skip(),
            Event::SignInPageDone { page, output } => self.on_sign_in_page(page, output),
            _ => Command::done(),
        }
    }
}

impl App for RemoteCore {
    type Event = Event;
    type Model = Model;
    type ViewModel = ViewModel;
    type Effect = Effect;

    fn update(&self, event: Event, model: &mut Model) -> Command<Effect, Event> {
        let quiet = matches!(
            event,
            Event::HeartbeatDue(_)
                | Event::StoreDone
                | Event::PrefsDone
                | Event::UploadTick(_)
                | Event::TranscriptRetryDue(_)
                | Event::EditDraft { .. }
        );
        let scrolled = matches!(
            event,
            Event::TranscriptGeometry { .. }
                | Event::TranscriptPhase { .. }
                | Event::TranscriptSettle { .. }
        );
        let before = (model.viewport.to_bottom(), model.viewport.last_button());
        let command = model.handle(event);
        let command = command.and(model.sync_mcp()).and(model.pump_waiting());
        model.drop_ended_attachments();
        // Saved first, so a message is stored as sent before its frame goes out.
        let command = model.save_waiting().and(command);
        let command = command.and(model.drain_notification_outcomes());
        model.refresh_jump_button();
        let quiet = quiet
            || (scrolled && before == (model.viewport.to_bottom(), model.viewport.last_button()));
        model.mirror.refresh_blocks();
        model.mirror.refresh_intent_blocks();
        model.mirror.refresh_workflow_blocks();
        let command = command.and(model.refresh_viewer());
        if quiet {
            command
        } else {
            command.and(render())
        }
    }

    #[allow(clippy::too_many_lines, reason = "one field per part of the view")]
    fn view(&self, model: &Model) -> ViewModel {
        let stale = model.stale();
        let thread = model.mirror.open_summary().map(|summary| {
            let (open, transcript) = (&summary.id, &model.mirror.transcript);
            let pills = model.mirror.pills_view();
            let index = |position: Option<usize>| position.and_then(|i| u32::try_from(i).ok());
            let waiting = |p: &PillView| p.indicator == ThreadIndicatorView::Waiting;
            let (failed, on_their_way) = model.message_rows(open);
            ThreadView {
                selected_pill: index(pills.iter().position(|p| p.selected)),
                first_waiting_pill: index(pills.iter().position(waiting)),
                last_waiting_pill: index(pills.iter().rposition(waiting)),
                pills,
                id: open.clone(),
                title: summary.title.clone(),
                status: status_view(summary.status),
                items: crate::items::items(&model.mirror),
                loading: !transcript.known(),
                refreshing: transcript.known() && !transcript.confirmed(),
                first_index: model.mirror.entries().next().map(|e| e.index),
                has_older: transcript.start() > 0,
                loading_older: transcript.older_in_flight().is_some(),
                composer: model.composer_view(summary),
                queue: model.queue_view(),
                failed,
                waiting: on_their_way,
                can_decide: model.thread_can_decide(),
                merge_queue: model.merge_place_view(),
                scroll: model.scroll_view(),
                read_only: read_only_of(summary),
                images: model.images.view(),
                viewer: model.viewer_view(),
                intent: intent_view(&model.mirror),
                workflow: workflow_view(model),
                card: model.card_view(),
                mcp_card: model.mcp_card_view(),
            }
        });
        ViewModel {
            connection: model.state.clone(),
            pairing_error: model.pairing_error,
            stale,
            screen: model.screen(),
            banner: model.banner_view(),
            projects: model.project_views(),
            new_thread: model.new_thread_view(),
            new_project: model.new_project_view(),
            icons: model.images.icons(),
            thread,
            settled_threads: model.settled_threads(),
            confirm: model.confirm_view(),
            run_menu: model.run_menu_view(),
            run: model.run_view(),
            backlog_available: model.offers_backlog(),
            backlog: model.backlog_view(),
            protocol_versions: Model::protocol_versions(),
            session_version: model.current_session_version(),
            merge_queue_row: model.merge_queue_row_view(),
            merge_queue: model.merge_queue_view(),
            merge_queue_error: model.merge_error.clone(),
            decisions: model.decisions_view(),
            archive: model.archive_view(),
            drafts: model.drafts_view(),
        }
    }
}

fn is_create(start: &PendingStart) -> bool {
    matches!(start.message, Message::CreateProject { .. })
}

/// Which projects a base folder holds, for example "Has one, two and 3 more".
fn folder_hint(folder: &BaseFolder) -> Option<String> {
    let names = &folder.projects;
    if names.is_empty() {
        return None;
    }
    let more = (folder.project_count as usize).saturating_sub(names.len());
    let list = match (names.as_slice(), more) {
        ([only], 0) => only.clone(),
        ([first, second], 0) => format!("{first} and {second}"),
        ([first, second, third], 0) => format!("{first}, {second} and {third}"),
        (names, more) => format!("{} and {more} more", names.join(", ")),
    };
    Some(format!("Has {list}"))
}

fn intent_view(mirror: &Mirror) -> IntentView {
    let (kind, note) = match mirror.intent.as_ref().map(|intent| intent.kind) {
        Some(IntentKind::Understanding) => (IntentKindView::Understanding, None),
        Some(IntentKind::Unconfirmed) => (IntentKindView::Unconfirmed, Some(INTENT_NOT_CONFIRMED)),
        Some(IntentKind::Message) => (IntentKindView::Message, None),
        Some(IntentKind::Empty) | None => (IntentKindView::Empty, Some(INTENT_EMPTY)),
    };
    IntentView {
        kind,
        note: note.map(str::to_owned),
        blocks: mirror
            .intent_blocks
            .as_ref()
            .map(|(_, blocks)| blocks.clone())
            .unwrap_or_default(),
    }
}

fn board_kind(kind: BoardNodeKind) -> BoardKindView {
    match kind {
        BoardNodeKind::Done => BoardKindView::Done,
        BoardNodeKind::Failed => BoardKindView::Failed,
        BoardNodeKind::NeedsYou => BoardKindView::NeedsYou,
        BoardNodeKind::Running => BoardKindView::Running,
        BoardNodeKind::Queued => BoardKindView::Queued,
        BoardNodeKind::Waiting => BoardKindView::Waiting,
    }
}

fn step_view(step: &pi_remote_protocol::BoardStep, number: u32) -> BoardStepView {
    let total = u32::try_from(step.rows.len()).unwrap_or(u32::MAX);
    let done = u32::try_from(
        step.rows
            .iter()
            .filter(|row| row.kind == BoardNodeKind::Done)
            .count(),
    )
    .unwrap_or(u32::MAX);
    let fold = done > 0 && done < total;
    BoardStepView {
        number,
        name: step.name.clone(),
        after: (!step.after.is_empty()).then(|| format!("after {}", step.after.join(", "))),
        progress: format!("{done} of {total} done"),
        done,
        total,
        complete: done == total,
        fold: fold.then(|| format!("{done} done")),
        rows: step
            .rows
            .iter()
            .map(|row| BoardRowView {
                task_id: row.task_id.clone(),
                title: row.title.clone(),
                kind: board_kind(row.kind),
                status: row.label.clone(),
                error: row.error.clone(),
                lead: row.lead.clone(),
                folded: fold && row.kind == BoardNodeKind::Done,
            })
            .collect(),
    }
}

fn designs_view(
    model: &Model,
    board: &pi_remote_protocol::WorkflowBoard,
) -> Option<BoardDesignsView> {
    let approving = model.commands.iter().any(|c| c.approval);
    let waiting = u32::try_from(board.approvals.len()).unwrap_or(u32::MAX);
    (waiting > 0 || approving || model.approval_error.is_some()).then(|| BoardDesignsView {
        heading: DESIGNS_HEADING.into(),
        approvals: board
            .approvals
            .iter()
            .map(|approval| BoardApprovalView {
                title: approval.title.clone(),
                blocks: model
                    .mirror
                    .approval_blocks
                    .iter()
                    .find(|(card, _, _)| *card == approval.card)
                    .map(|(_, _, blocks)| blocks.clone())
                    .unwrap_or_default(),
            })
            .collect(),
        button: (waiting > 0).then(|| {
            format!(
                "Approve {waiting} {}",
                if waiting == 1 { "design" } else { "designs" }
            )
        }),
        approving,
        error: model.approval_error.clone(),
    })
}

fn workflow_view(model: &Model) -> Option<WorkflowBoardView> {
    let board = model.mirror.workflow.as_ref()?;
    let attention = board
        .attention
        .iter()
        .map(|item| BoardAttentionView {
            task_id: item.task_id.clone(),
            text: format!(
                "{} {}",
                item.task_id,
                if item.kind == BoardNodeKind::Failed {
                    "failed"
                } else {
                    "needs you"
                }
            ),
            title: item.title.clone(),
            kind: board_kind(item.kind),
            lead: item.lead.clone(),
        })
        .collect();
    let steps = board
        .steps
        .iter()
        .zip(1u32..)
        .map(|(step, number)| step_view(step, number))
        .collect();
    let designs = designs_view(model, board);
    let mut counts = Vec::new();
    for (count, text) in [
        (board.needs_you, "needs you"),
        (board.running, "running"),
        (board.failed, "failed"),
    ] {
        if count > 0 {
            counts.push(format!("{count} {text}"));
        }
    }
    Some(WorkflowBoardView {
        title: format!("Workflow: {}", board.parent_task),
        done: format!("{} of {} done", board.merged, board.total),
        merged: board.merged,
        total: board.total,
        counts,
        slots: format!("{} of {} slots in use", board.slots, board.concurrency),
        attention,
        steps,
        designs,
    })
}

fn read_only_of(summary: &pi_remote_protocol::ThreadSummary) -> Option<ReadOnlyView> {
    let button = |label: &str, target: &String| {
        Some(ReadOnlyButton {
            label: label.into(),
            target: target.clone(),
        })
    };
    match (
        &summary.workflow_thread,
        summary.workflow_archived,
        &summary.task_lead,
    ) {
        (Some(flow), _, _) => Some(ReadOnlyView {
            notice: WORKFLOW_READ_ONLY_NOTICE.into(),
            button: button("Chat with Workflow", flow),
        }),
        (None, true, _) => Some(ReadOnlyView {
            notice: WORKFLOW_READ_ONLY_NOTICE.into(),
            button: None,
        }),
        (None, false, Some(lead)) => Some(ReadOnlyView {
            notice: READ_ONLY_NOTICE.into(),
            button: button("Chat with Lead", lead),
        }),
        (None, false, None) => None,
    }
}
