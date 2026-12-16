use crate::connection::PendingPairing;
use crate::credentials::{Credentials, RelayKey};
use crate::demo::DemoHost;
use crate::effects::{
    Effect, Event, RandomOperation, SocketOperation, StoreOperation, StoreOutput, TimerOperation,
};
use crate::mirror::{ChangeOutcome, Mirror, status_view};
use crate::view::{
    ComposerView, ConnectionView, PairingError, ScreenView, ThreadView, ViewModel, banner,
};
use crux_core::{App, Command, render::render};
use pi_remote_protocol::{
    FrameError, Initiator, Message, PairingPayload, Session, StateChange, ThreadAction,
    ThreadStatus,
};

pub(crate) type Cmd = Command<Effect, Event>;

/// The state of the app. Only the core changes it.
#[allow(
    clippy::struct_excessive_bools,
    reason = "the flags are independent facts of the connection: live, fresh_start, waiting, one_try, store_busy"
)]
#[derive(Default)]
pub struct Model {
    pub(crate) state: ConnectionView,
    pub(crate) pairing_error: Option<PairingError>,
    pub(crate) creds: Option<Credentials>,
    pub(crate) pending: Option<PendingPairing>,
    pub(crate) conn: u32,
    pub(crate) live: bool,
    pub(crate) epoch: u32,
    pub(crate) failed: u32,
    pub(crate) fresh_start: bool,
    pub(crate) waiting: bool,
    pub(crate) timer_gen: u32,
    pub(crate) one_try: bool,
    pub(crate) hb_pings: u32,
    /// A new key sent in an `attest` on this connection that the relay has not accepted yet.
    pub(crate) sent_key: Option<RelayKey>,
    pub(crate) handshake: Option<Initiator>,
    pub(crate) session: Option<Session>,
    pub(crate) mirror: Mirror,
    pub(crate) commands: Vec<(String, String)>,
    pub(crate) command_counter: u32,
    /// The open thread's composer error; opening or closing a thread clears it.
    pub(crate) composer_error: Option<String>,
    pub(crate) store_busy: bool,
    pub(crate) store_next: Option<StoreOperation>,
    pub(crate) demo: Option<DemoHost>,
    pub(crate) demo_gen: u32,
}

/// The Crux app of the phone.
#[derive(Default)]
pub struct RemoteCore;

impl Model {
    fn stale(&self) -> bool {
        match self.state {
            ConnectionView::Demo => false,
            ConnectionView::Online => !self.mirror.fresh,
            _ => true,
        }
    }

    fn screen(&self) -> ScreenView {
        if self.state == ConnectionView::Starting {
            ScreenView::Starting
        } else if self.creds.is_some() || self.state == ConnectionView::Demo {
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

    /// Which of send, steer, queue and stop the open thread allows now.
    fn allowed(&self) -> [bool; 4] {
        match self.mirror.open_summary() {
            Some(thread) if !self.stale() => match thread.status {
                ThreadStatus::Running => [false, true, true, true],
                _ => [true, false, false, false],
            },
            _ => [false; 4],
        }
    }

    pub(crate) fn transmit(&mut self, message: Message) -> Result<Cmd, FrameError> {
        if let Some(demo) = self.demo.as_mut() {
            let replies = demo.handle(message);
            let commands = replies.into_iter().map(|m| self.handle_message(m));
            return Ok(Command::all(commands.collect::<Vec<_>>()));
        }
        let conn = self.conn;
        let session = self.session.as_mut().ok_or(FrameError::Closed)?;
        let bytes = session.encrypt(&message)?;
        Ok(Command::notify_shell(SocketOperation::SendBinary { conn, bytes }).into())
    }

    pub(crate) fn handle_message(&mut self, message: Message) -> Cmd {
        match message {
            Message::StateSnapshot(snapshot) => self.mirror.apply_snapshot(snapshot),
            Message::StateChange(change) => return self.on_change(change),
            Message::TranscriptPage(page) => self.mirror.apply_page(page),
            Message::CommandResult { id, ok, error } => {
                let Some(at) = self.commands.iter().position(|(pending, _)| *pending == id) else {
                    return Command::done();
                };
                let (_, thread) = self.commands.remove(at);
                if self.mirror.open.as_ref() != Some(&thread) {
                    return Command::done();
                }
                self.composer_error = (!ok).then(|| {
                    error.unwrap_or_else(|| "The desktop refused the command.".to_owned())
                });
            }
            _ => {}
        }
        Command::done()
    }

    fn on_change(&mut self, change: StateChange) -> Cmd {
        if self.mirror.apply_change(change) != ChangeOutcome::NeedsResync {
            return Command::done();
        }
        let thread = self.mirror.open.clone();
        self.transmit(Message::Subscribe { thread })
            .unwrap_or_else(|_| Command::done())
    }

    fn act(&mut self, action: ThreadAction) -> Cmd {
        let [send, steer, queue, stop] = self.allowed();
        let (allowed, text) = match &action {
            ThreadAction::Send { text } => (send, Some(text)),
            ThreadAction::Steer { text } => (steer, Some(text)),
            ThreadAction::Queue { text } => (queue, Some(text)),
            ThreadAction::Stop => (stop, None),
            ThreadAction::Answer { .. } | ThreadAction::Dismiss { .. } => (false, None),
        };
        let blank = text.is_some_and(|t| t.trim().is_empty());
        let Some(thread) = self.mirror.open.clone() else {
            return Command::done();
        };
        if !allowed || blank {
            return Command::done();
        }
        let id = format!("c{}", self.command_counter + 1);
        self.commands.push((id.clone(), thread.clone()));
        match self.transmit(Message::Command {
            id: id.clone(),
            thread: thread.clone(),
            action,
        }) {
            Ok(send) => {
                self.command_counter += 1;
                send
            }
            Err(error) => {
                self.commands.retain(|(pending, _)| *pending != id);
                if error == FrameError::TooLarge {
                    self.composer_error = Some("Too long to send.".into());
                }
                Command::done()
            }
        }
    }

    fn start_pairing(&mut self, code: &str, name: Option<String>) -> Cmd {
        if !matches!(
            self.state,
            ConnectionView::Unpaired | ConnectionView::Revoked | ConnectionView::Demo
        ) {
            return Command::done();
        }
        let Ok(payload) = PairingPayload::decode(code) else {
            self.pairing_error = Some(PairingError::InvalidCode);
            return Command::done();
        };
        self.pairing_error = None;
        self.demo = None;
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

    fn start_demo(&mut self) -> Cmd {
        if !matches!(
            self.state,
            ConnectionView::Unpaired | ConnectionView::Revoked
        ) {
            return Command::done();
        }
        self.state = ConnectionView::Demo;
        self.pairing_error = None;
        self.mirror = Mirror::default();
        self.demo = Some(DemoHost::new());
        self.demo_gen += 1;
        let subscribe = self
            .transmit(Message::Subscribe { thread: None })
            .unwrap_or_else(|_| Command::done());
        subscribe.and(self.demo_timer())
    }

    fn demo_timer(&self) -> Cmd {
        let generation = self.demo_gen;
        Command::request_from_shell(TimerOperation { ms: 400 })
            .then_send(move |()| Event::DemoTick(generation))
    }

    fn on_demo_tick(&mut self, generation: u32) -> Cmd {
        let Some(demo) = self.demo.as_mut().filter(|_| generation == self.demo_gen) else {
            return Command::done();
        };
        let messages = demo.tick();
        let mut commands: Vec<_> = messages
            .into_iter()
            .map(|m| self.handle_message(m))
            .collect();
        commands.push(self.demo_timer());
        Command::all(commands)
    }

    fn pairing_failed(&mut self) -> Cmd {
        self.pending = None;
        self.state = ConnectionView::Unpaired;
        Command::done()
    }

    fn handle(&mut self, event: Event) -> Cmd {
        match event {
            Event::Start if self.state == ConnectionView::Starting => {
                Command::request_from_shell(StoreOperation::Load).then_send(|output| {
                    Event::Loaded(match output {
                        StoreOutput::Loaded { value } => value,
                        StoreOutput::Done => None,
                    })
                })
            }
            Event::Loaded(value) if self.state == ConnectionView::Starting => {
                if let Some(creds) = value.as_deref().and_then(Credentials::decode) {
                    self.creds = Some(creds);
                    self.state = ConnectionView::Connecting;
                    self.fresh_start = true;
                    self.connect()
                } else {
                    self.state = ConnectionView::Unpaired;
                    Command::done()
                }
            }
            Event::Pair { code, name } => self.start_pairing(&code, name),
            Event::StartDemo => self.start_demo(),
            Event::DemoTick(generation) => self.on_demo_tick(generation),
            Event::PhoneKey(bytes) => match (self.pending.as_mut(), <[u8; 32]>::try_from(bytes)) {
                (Some(pending), Ok(key)) if pending.key.is_none() => {
                    pending.key = Some(key);
                    self.connect()
                }
                _ => self.pairing_failed(),
            },
            Event::Foreground => self.on_foreground(),
            Event::NetworkChanged => self.on_network_changed(),
            Event::Socket { conn, event } => self.on_socket(conn, event),
            Event::Seed { epoch, bytes } => self.on_seed(epoch, bytes),
            Event::Jitter { generation, bytes } => self.on_jitter(generation, bytes),
            Event::Proof { conn, output } => self.on_proof(conn, output),
            Event::RetryDue(generation) => self.on_retry_due(generation),
            Event::HeartbeatDue(conn) => self.on_heartbeat(conn),
            Event::OpenThread { thread } => {
                self.mirror.open_thread(Some(thread.clone()));
                self.composer_error = None;
                self.transmit(Message::Subscribe {
                    thread: Some(thread),
                })
                .unwrap_or_else(|_| Command::done())
            }
            Event::CloseThread => {
                self.mirror.open_thread(None);
                self.composer_error = None;
                self.transmit(Message::Subscribe { thread: None })
                    .unwrap_or_else(|_| Command::done())
            }
            Event::LoadOlder => {
                let can_ask = !self.stale();
                match self.mirror.older_request(can_ask) {
                    Some((thread, before)) => self
                        .transmit(Message::PageRequest { thread, before })
                        .unwrap_or_else(|_| Command::done()),
                    None => Command::done(),
                }
            }
            Event::Send { text } => self.act(ThreadAction::Send { text }),
            Event::Steer { text } => self.act(ThreadAction::Steer { text }),
            Event::Queue { text } => self.act(ThreadAction::Queue { text }),
            Event::Stop => self.act(ThreadAction::Stop),
            Event::StoreDone => self.on_store_done(),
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
        let quiet = matches!(event, Event::HeartbeatDue(_) | Event::StoreDone);
        let command = model.handle(event);
        model.mirror.refresh_replies();
        if quiet {
            command
        } else {
            command.and(render())
        }
    }

    fn view(&self, model: &Model) -> ViewModel {
        let stale = model.stale();
        let [can_send, can_steer, can_queue, can_stop] = model.allowed();
        let thread = model.mirror.open_summary().map(|summary| {
            let open = &summary.id;
            ThreadView {
                id: open.clone(),
                title: summary.title.clone(),
                status: status_view(summary.status),
                entries: model.mirror.entries_view(),
                items: crate::items::items(&model.mirror),
                has_older: model.mirror.start > 0,
                loading_older: model.mirror.older_in_flight.is_some(),
                composer: ComposerView {
                    can_send,
                    can_steer,
                    can_queue,
                    can_stop,
                    pending: model.commands.iter().any(|(_, t)| t == open),
                    error: model.composer_error.clone(),
                },
            }
        });
        ViewModel {
            connection: model.state.clone(),
            pairing_error: model.pairing_error,
            stale,
            screen: model.screen(),
            banner: banner(&model.state, stale),
            projects: model.mirror.projects_view(),
            thread,
        }
    }
}
