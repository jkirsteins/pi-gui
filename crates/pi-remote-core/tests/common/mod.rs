#![allow(
    dead_code,
    reason = "each test crate uses a different part of these helpers"
)]
use crux_core::{Core, Request};
use pi_remote_core::*;
use pi_remote_protocol::*;
use std::collections::VecDeque;

pub const RELAY: &str = "wss://relay.test/";
pub const ROOM: &str = "room-1";

#[derive(Default)]
pub struct Log {
    pub connects: Vec<(u32, String)>,
    pub texts: Vec<String>,
    pub binaries: Vec<Vec<u8>>,
    pub closes: Vec<u32>,
    pub stores: Vec<StoreOperation>,
    pub prefs: Vec<PrefsOperation>,
    pub timers: Vec<u32>,
    pub randoms: Vec<(u32, Vec<u8>)>,
    pub attests: Vec<AttestOperation>,
    pub renders: usize,
    pub outcomes: Vec<NotificationOutcome>,
    /// Every socket operation, in the order the shell got it.
    pub socket_ops: Vec<SocketOperation>,
    /// Every sign-in page operation, in the order the shell got it.
    pub pages: Vec<SignInPageOperation>,
}

struct Timer {
    deadline: u64,
    order: usize,
    request: Request<TimerOperation>,
}

#[allow(clippy::struct_excessive_bools, reason = "independent test switches")]
pub struct Shell {
    pub core: Core<RemoteCore>,
    socket: Option<Request<SocketOperation>>,
    /// The requests of replaced sockets, by connection number.
    replaced: Vec<(u32, Request<SocketOperation>)>,
    attest: Option<Request<AttestOperation>>,
    page: Option<Request<SignInPageOperation>>,
    timers: Vec<Timer>,
    timer_count: usize,
    pub now: u64,
    fill: u8,
    pub empty_random: bool,
    /// Holds 16-byte random requests until `release_random`.
    pub defer_random: bool,
    held_random: Vec<Request<RandomOperation>>,
    pub jitter: VecDeque<u32>,
    pub store: Option<Vec<u8>>,
    /// The preference bytes the phone keeps.
    pub prefs: Option<Vec<u8>>,
    pub log: Log,
    pub defer_writes: bool,
    pub writes: Vec<Request<StoreOperation>>,
    /// The images and diagrams the core handed to the shell.
    pub images: Vec<ImageOperation>,
    /// The store of the waiting messages, apart from the credentials.
    pub waiting_store: Option<Vec<u8>>,
    pub waiting_log: Vec<WaitingStoreOperation>,
    pub fail_waiting_writes: bool,
    pub fail_waiting_reads: bool,
    pub defer_waiting: bool,
    pub waiting_held: Vec<Request<WaitingStoreOperation>>,
}

impl Shell {
    pub fn new() -> Self {
        Self::with_store(None)
    }

    pub fn with_store(store: Option<Vec<u8>>) -> Self {
        Self {
            core: Core::new(),
            socket: None,
            replaced: Vec::new(),
            attest: None,
            page: None,
            timers: Vec::new(),
            timer_count: 0,
            now: 0,
            fill: 0,
            empty_random: false,
            defer_random: false,
            held_random: Vec::new(),
            jitter: VecDeque::new(),
            store,
            prefs: None,
            log: Log::default(),
            defer_writes: false,
            writes: Vec::new(),
            images: Vec::new(),
            waiting_store: None,
            waiting_log: Vec::new(),
            fail_waiting_writes: false,
            fail_waiting_reads: false,
            defer_waiting: false,
            waiting_held: Vec::new(),
        }
    }

    pub fn view(&self) -> ViewModel {
        self.core.view()
    }

    pub fn state(&self) -> ConnectionView {
        self.view().connection
    }

    pub fn send(&mut self, event: Event) {
        let effects = self.core.process_event(event);
        self.run(effects);
    }

    pub fn socket(&mut self, event: SocketEvent) {
        let mut request = self.socket.take().expect("a socket request is open");
        let effects = self.core.resolve(&mut request, event).expect("resolves");
        self.socket = Some(request);
        self.run(effects);
    }

    pub fn text(&mut self, text: &str) {
        self.socket(SocketEvent::Text { text: text.into() });
    }

    pub fn presence(&mut self, online: bool) {
        let state = if online { "online" } else { "offline" };
        self.text(&format!(r#"{{"type":"presence","desktop":"{state}"}}"#));
    }

    /// The relay's challenge, the first message on a phone socket.
    pub fn challenge(&mut self, nonce: &str) {
        self.text(&format!(r#"{{"type":"challenge","nonce":"{nonce}"}}"#));
    }

    /// The shell's answer to the open App Attest request.
    pub fn attested(&mut self, output: AttestOutput) {
        let mut request = self.attest.take().expect("an App Attest request is open");
        let effects = self.core.resolve(&mut request, output).expect("resolves");
        self.run(effects);
    }

    /// The shell's answer to the open sign-in page.
    pub fn page_ended(&mut self, output: SignInPageOutput) {
        let mut request = self.page.take().expect("a sign-in page is open");
        let effects = self.core.resolve(&mut request, output).expect("resolves");
        self.run(effects);
    }

    /// An event of a socket that was replaced.
    pub fn late(&mut self, conn: u32, event: SocketEvent) {
        let at = self
            .replaced
            .iter()
            .position(|(c, _)| *c == conn)
            .expect("a replaced socket");
        let (conn, mut request) = self.replaced.remove(at);
        let effects = self.core.resolve(&mut request, event).expect("resolves");
        self.replaced.push((conn, request));
        self.run(effects);
    }

    pub fn closed(&mut self, code: u16) {
        self.socket(SocketEvent::Closed { code });
    }

    pub fn advance(&mut self, ms: u64) {
        let target = self.now + ms;
        loop {
            let next = self
                .timers
                .iter()
                .enumerate()
                .filter(|(_, t)| t.deadline <= target)
                .min_by_key(|(_, t)| (t.deadline, t.order))
                .map(|(i, _)| i);
            let Some(i) = next else { break };
            let mut timer = self.timers.remove(i);
            self.now = timer.deadline;
            let effects = self.core.resolve(&mut timer.request, ()).expect("resolves");
            self.run(effects);
        }
        self.now = target;
    }

    /// The app is suspended for `ms`: no timer fires and no event arrives. On resume every overdue timer fires at once, in deadline order.
    pub fn suspend(&mut self, ms: u64) {
        self.sleep(ms);
        self.advance(0);
    }

    /// Like `suspend`, but the event arrives on resume before the overdue timers fire.
    pub fn suspend_then(&mut self, ms: u64, event: Event) {
        self.sleep(ms);
        self.send(event);
        self.advance(0);
    }

    fn sleep(&mut self, ms: u64) {
        self.now += ms;
        for timer in &mut self.timers {
            timer.deadline = timer.deadline.max(self.now);
        }
    }

    /// Delivers the desktop's answer to the phone's last frame and returns what the desktop decided.
    pub fn handshake(&mut self, desktop: &mut FakeDesktop) -> Result<bool, Refusal> {
        let first = self.log.binaries.last().expect("a handshake frame").clone();
        let response = desktop.answer(&first);
        desktop.read_upto = self.log.binaries.len();
        if let Some(reply) = response.reply {
            self.socket(SocketEvent::Binary { bytes: reply });
        }
        response.outcome
    }

    pub fn deliver(&mut self, desktop: &mut FakeDesktop, message: &Message) {
        let bytes = desktop
            .session
            .as_mut()
            .expect("the desktop has a session")
            .encrypt(message)
            .expect("encrypts");
        self.socket(SocketEvent::Binary { bytes });
    }

    /// Opens the socket, reports the desktop online and runs the handshake.
    pub fn connect_and_handshake(&mut self, desktop: &mut FakeDesktop) -> Result<bool, Refusal> {
        self.socket(SocketEvent::Opened);
        self.presence(true);
        self.handshake(desktop)
    }

    pub fn held_random_count(&self) -> usize {
        self.held_random.len()
    }

    /// Answers the held random requests.
    pub fn release_random(&mut self) {
        self.defer_random = false;
        for mut request in std::mem::take(&mut self.held_random) {
            let len = request.operation.len;
            let bytes = self.fill(len);
            self.log.randoms.push((len, bytes.clone()));
            let effects = self.core.resolve(&mut request, bytes).expect("resolves");
            self.run(effects);
        }
    }

    fn fill(&mut self, len: u32) -> Vec<u8> {
        if self.empty_random {
            return Vec::new();
        }
        if len == 4 {
            return self.jitter.pop_front().unwrap_or(0).to_le_bytes().to_vec();
        }
        self.fill += 1;
        vec![self.fill; len as usize]
    }

    fn run(&mut self, effects: Vec<Effect>) {
        let mut queue: VecDeque<Effect> = effects.into();
        while let Some(effect) = queue.pop_front() {
            match effect {
                Effect::Render(_) => self.log.renders += 1,
                Effect::Socket(request) => {
                    self.log.socket_ops.push(request.operation.clone());
                    match request.operation.clone() {
                        SocketOperation::Connect { conn, url } => {
                            self.log.connects.push((conn, url));
                            if let Some(old) = self.socket.replace(request)
                                && let SocketOperation::Connect { conn, .. } = old.operation
                            {
                                self.replaced.push((conn, old));
                            }
                        }
                        SocketOperation::SendText { text, .. } => self.log.texts.push(text),
                        SocketOperation::SendBinary { bytes, .. } => self.log.binaries.push(bytes),
                        SocketOperation::Close { conn } => self.log.closes.push(conn),
                    }
                }
                Effect::Store(mut request) => {
                    let operation = request.operation.clone();
                    if self.defer_writes && !matches!(operation, StoreOperation::Load) {
                        self.writes.push(request);
                        continue;
                    }
                    let output = match &operation {
                        StoreOperation::Load => StoreOutput::Loaded {
                            value: self.store.clone(),
                        },
                        StoreOperation::Save { value } => {
                            self.store = Some(value.clone());
                            StoreOutput::Done
                        }
                        StoreOperation::Delete => {
                            self.store = None;
                            StoreOutput::Done
                        }
                    };
                    self.log.stores.push(operation);
                    queue.extend(self.core.resolve(&mut request, output).expect("resolves"));
                }
                Effect::WaitingStore(request) if self.defer_waiting => {
                    self.waiting_held.push(request);
                }
                Effect::WaitingStore(mut request) => {
                    let output = self.answer_waiting(&request.operation);
                    queue.extend(self.core.resolve(&mut request, output).expect("resolves"));
                }
                Effect::Prefs(mut request) => {
                    let operation = request.operation.clone();
                    let output = match &operation {
                        PrefsOperation::Load => PrefsOutput::Loaded {
                            value: self.prefs.clone(),
                        },
                        PrefsOperation::Save { value } => {
                            self.prefs = Some(value.clone());
                            PrefsOutput::Done
                        }
                    };
                    self.log.prefs.push(operation);
                    queue.extend(self.core.resolve(&mut request, output).expect("resolves"));
                }
                Effect::Random(request) if self.defer_random && request.operation.len == 16 => {
                    self.held_random.push(request);
                }
                Effect::Random(mut request) => {
                    let len = request.operation.len;
                    let bytes = self.fill(len);
                    self.log.randoms.push((len, bytes.clone()));
                    queue.extend(self.core.resolve(&mut request, bytes).expect("resolves"));
                }
                Effect::Image(request) => self.images.push(request.operation.clone()),
                Effect::NotificationOutcome(request) => {
                    self.log.outcomes.push(request.operation.clone());
                }
                Effect::SignInPage(request) => {
                    self.log.pages.push(request.operation.clone());
                    if matches!(request.operation, SignInPageOperation::Open { .. }) {
                        self.page = Some(request);
                    }
                }
                Effect::Attest(request) => {
                    self.log.attests.push(request.operation.clone());
                    self.attest = Some(request);
                }
                Effect::Timer(request) => {
                    self.log.timers.push(request.operation.ms);
                    self.timer_count += 1;
                    self.timers.push(Timer {
                        deadline: self.now + u64::from(request.operation.ms),
                        order: self.timer_count,
                        request,
                    });
                }
            }
        }
    }

    pub fn socket_connect_check(&self, url: &str) {
        assert_eq!(self.log.connects.last().expect("a connect").1, url);
    }

    pub fn finish_write(&mut self, i: usize) {
        let mut request = self.writes.remove(i);
        let operation = request.operation.clone();
        match &operation {
            StoreOperation::Save { value } => self.store = Some(value.clone()),
            StoreOperation::Delete => self.store = None,
            StoreOperation::Load => panic!("a write was expected"),
        }
        self.log.stores.push(operation);
        let effects = self
            .core
            .resolve(&mut request, StoreOutput::Done)
            .expect("resolves");
        self.run(effects);
    }

    fn answer_waiting(&mut self, operation: &WaitingStoreOperation) -> WaitingStoreOutput {
        self.waiting_log.push(operation.clone());
        match operation {
            WaitingStoreOperation::Load if self.fail_waiting_reads => WaitingStoreOutput::Failed,
            WaitingStoreOperation::Load => WaitingStoreOutput::Loaded {
                value: self.waiting_store.clone(),
            },
            _ if self.fail_waiting_writes => WaitingStoreOutput::Failed,
            WaitingStoreOperation::Save { value } => {
                self.waiting_store = Some(value.clone());
                WaitingStoreOutput::Done
            }
            WaitingStoreOperation::Delete => {
                self.waiting_store = None;
                WaitingStoreOutput::Done
            }
        }
    }

    /// Answers the oldest held operation on the waiting messages.
    pub fn finish_waiting(&mut self) {
        let mut request = self.waiting_held.remove(0);
        let output = self.answer_waiting(&request.operation);
        let effects = self.core.resolve(&mut request, output).expect("resolves");
        self.run(effects);
    }

    pub fn saves(&self) -> usize {
        self.log
            .stores
            .iter()
            .filter(|s| matches!(s, StoreOperation::Save { .. }))
            .count()
    }
}

pub struct Answer {
    pub reply: Option<Vec<u8>>,
    pub outcome: Result<bool, Refusal>,
}

pub struct FakeDesktop {
    pub keypair: StaticKeypair,
    pub registry: DeviceRegistry,
    pub versions: VersionRange,
    pub session: Option<Session>,
    pub device: Option<PublicKey>,
    pub read_upto: usize,
    pub name: Option<String>,
    seed: u8,
}

impl FakeDesktop {
    pub fn new() -> Self {
        Self {
            keypair: StaticKeypair::from_private([9; 32]),
            registry: DeviceRegistry::new(),
            versions: SUPPORTED_VERSIONS,
            session: None,
            device: None,
            read_upto: 0,
            name: None,
            seed: 200,
        }
    }

    /// A new desktop process: same keys and a copy of the registry, no session.
    pub fn restarted(&self) -> Self {
        Self {
            keypair: self.keypair.clone(),
            registry: self.registry.clone(),
            versions: self.versions,
            session: None,
            device: self.device,
            read_upto: 0,
            name: None,
            seed: self.seed,
        }
    }

    pub fn pairing_code(&mut self, secret: u8, expires_at_ms: u64) -> String {
        let secret = PairingSecret([secret; 16]);
        self.registry.add_pairing(secret, expires_at_ms);
        PairingPayload {
            relay_url: RELAY.into(),
            room_id: ROOM.into(),
            desktop_key: self.keypair.public,
            secret,
        }
        .encode()
        .expect("payload encodes")
    }

    pub fn answer(&mut self, first: &[u8]) -> Answer {
        self.seed = self.seed.wrapping_add(1);
        let response = respond(
            &self.keypair,
            self.versions,
            &mut self.registry,
            1_000,
            [self.seed; 32],
            first,
        );
        self.session = None;
        let outcome = response.outcome.map(|accepted| {
            self.device = Some(accepted.device);
            self.name = accepted.name;
            self.session = Some(accepted.session);
            accepted.paired
        });
        Answer {
            reply: response.reply,
            outcome,
        }
    }

    /// Decrypts every frame the phone sent since the last read, except thread model options requests.
    pub fn read(&mut self, shell: &Shell) -> Vec<Message> {
        let mut messages = self.read_all(shell);
        messages.retain(|m| !matches!(m, Message::ThreadModelOptionsRequest { .. }));
        messages
    }

    /// Decrypts every frame the phone sent since the last read.
    pub fn read_all(&mut self, shell: &Shell) -> Vec<Message> {
        let session = self.session.as_mut().expect("the desktop has a session");
        let frames = &shell.log.binaries[self.read_upto..];
        self.read_upto = shell.log.binaries.len();
        frames
            .iter()
            .map(|f| session.decrypt(f).expect("a frame the phone sent decrypts"))
            .collect()
    }
}

pub fn project(id: &str, name: &str) -> Project {
    Project {
        id: id.into(),
        name: name.into(),
        offers_worktree: false,
        offers_process: false,
        icon: None,
        offers_run: false,
        offers_remove_worktree: false,
    }
}

pub fn thread(id: &str, project: &str, title: &str, status: ThreadStatus) -> ThreadSummary {
    ThreadSummary {
        id: id.into(),
        project_id: project.into(),
        title: title.into(),
        status,
        stage: None,
        backlog_task: None,
        model: None,
        thinking_level: None,
        needs_you: false,
        task_lead: None,
        task_threads: Vec::new(),
        rolled_up_running: false,
        quiet_mark: None,
        workflow_thread: None,
        workflow_archived: false,
        workflow_threads: Vec::new(),
        workflow_progress: None,
        merge_status: None,
        disk_size: None,
        pause: None,
        pause_action: None,
    }
}

pub fn entry(index: u32, kind: EntryKind, text: &str, streaming: bool) -> TranscriptEntry {
    TranscriptEntry {
        index,
        kind,
        text: text.into(),
        streaming,
        question: None,
        images: Vec::new(),
        tool: None,
        worked_ms: None,
        decision: None,
        message_id: None,
    }
}

pub fn page(thread: &str, start: u32, entries: Vec<TranscriptEntry>) -> TranscriptPage {
    TranscriptPage {
        thread: thread.into(),
        start,
        entries,
    }
}

pub fn snapshot(
    seq: u32,
    projects: Vec<Project>,
    threads: Vec<ThreadSummary>,
    transcript: Option<TranscriptPage>,
) -> Message {
    Message::StateSnapshot(StateSnapshot {
        seq,
        projects,
        threads,
        transcript,
        cards: Vec::new(),
        mcp_waits: Vec::new(),
        queue: Vec::new(),
        merge_queue: Vec::new(),
        limits: Vec::new(),
        intent: None,
        workflow: None,
    })
}

pub fn change(seq: u32, base: u32) -> StateChange {
    StateChange {
        seq,
        base,
        projects: None,
        threads: vec![],
        removed_threads: vec![],
        thread_order: None,
        transcript: None,
        cards: None,
        mcp_waits: None,
        queue: None,
        merge_queue: None,
        limits: None,
        intent: None,
        workflow: None,
    }
}

/// Pairs a fresh shell with `desktop` and delivers the first snapshot. The shell ends online.
pub fn paired_online(desktop: &mut FakeDesktop) -> Shell {
    let mut shell = Shell::new();
    shell.send(Event::Start);
    let code = desktop.pairing_code(5, 61_000);
    shell.send(Event::Pair { code, name: None });
    assert_eq!(shell.connect_and_handshake(desktop), Ok(true));
    desktop.read(&shell);
    shell
}

pub fn phone_id(url: &str) -> &str {
    url.rsplit_once("/phone/").expect("a phone URL").1
}

pub fn is_phone_id(id: &str) -> bool {
    id.len() == 22
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// The drawn transcript of a thread as (entry index, plain text, streaming) rows.
pub fn drawn_rows(thread: &ThreadView) -> Vec<(u32, String, bool)> {
    fn text(blocks: &[BlockView]) -> String {
        blocks
            .iter()
            .filter_map(|block| match block {
                BlockView::Paragraph { spans } | BlockView::Heading { spans, .. } => {
                    Some(spans.iter().map(|s| s.text.as_str()).collect::<String>())
                }
                _ => None,
            })
            .collect::<Vec<_>>()
            .join("\n")
    }
    let mut out = Vec::new();
    for item in &thread.items {
        match item {
            ItemView::Message { index, blocks, .. } => out.push((*index, text(blocks), false)),
            ItemView::Reply {
                index,
                streaming,
                blocks,
            } => out.push((*index, text(blocks), *streaming)),
            ItemView::Tools { tools, .. } => {
                for tool in tools {
                    out.push((
                        tool.index,
                        tool.label.clone(),
                        tool.status == ToolStatusView::Running,
                    ));
                }
            }
            _ => {}
        }
    }
    out
}

/// The message id made from the last 16 random bytes the core asked for.
pub fn message_id_sent(shell: &Shell) -> String {
    let (_, bytes) = shell
        .log
        .randoms
        .iter()
        .rfind(|(len, _)| *len == 16)
        .expect("random bytes for a message id");
    format!("m-{}", data_encoding::HEXLOWER.encode(bytes))
}
