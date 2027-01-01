use crate::app::{Cmd, Model};
use crate::credentials::{Credentials, RelayKey};
use crate::effects::{
    AttestOperation, AttestOutput, Event, RandomOperation, SocketEvent, SocketOperation,
    StoreOperation, TimerOperation,
};
use crate::view::{ConnectionView, VersionView};
use crux_core::{Command, render::render};
use data_encoding::BASE64URL_NOPAD;
use pi_remote_protocol::{
    Initiator, InitiatorError, Message, NEW_PROJECT_SINCE_VERSION, PairingSecret, PublicKey,
    START_RETRY_SINCE_VERSION, SUPPORTED_VERSIONS, StaticKeypair, initiate_with_name,
};
use sha2::{Digest, Sha256};

/// Shown when the connection ends before a send with attachments went out.
pub const NOT_SENT: &str = "Not sent: the connection was lost.";
pub const NOT_CONFIRMED: &str = "Not confirmed: the connection was lost.";
const HEARTBEAT_MS: u32 = 5000;
const MAX_UNANSWERED_PINGS: u32 = 3;
/// How long a live link may stay silent after a check before it is replaced.
const LINK_CHECK_MS: u32 = 2000;
/// How long a socket may take to open.
const ATTEMPT_MS: u32 = 10_000;
/// How long after a connect caused by a network change further changes are only noted.
const NETWORK_HOLD_MS: u32 = 2000;

/// How the core treats a relay close code that has its own rule.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CloseRule {
    /// Another connection of this same phone holds the room: stop retrying.
    Replaced,
    /// Another phone holds the room: show it and keep the normal backoff.
    OtherPhone,
    /// The relay will not take this phone: end the pairing, with no retry.
    Refused,
}

/// The relay close codes and how the phone reacts to each.
pub const RELAY_CLOSE_RULES: &[(u16, &str, CloseRule)] = &[
    (4409, "replaced", CloseRule::Replaced),
    (4403, "another phone connected", CloseRule::OtherPhone),
    (4445, "bypass refused", CloseRule::Refused),
    (4446, "not admitted", CloseRule::Refused),
    (4447, "not paired", CloseRule::Refused),
];

struct Target {
    url: String,
    room_id: String,
    phone_id: String,
    relay_key: Option<RelayKey>,
    keypair: StaticKeypair,
    desktop: PublicKey,
    secret: Option<PairingSecret>,
    name: Option<String>,
}

pub(crate) struct PendingPairing {
    pub payload: pi_remote_protocol::PairingPayload,
    pub key: Option<[u8; 32]>,
    pub phone_id: String,
    pub name: Option<String>,
    /// The key the relay accepted for this pairing.
    pub relay_key: Option<RelayKey>,
}

fn challenge(text: &str) -> Option<String> {
    let value: serde_json::Value = serde_json::from_str(text).ok()?;
    if value["type"] != "challenge" {
        return None;
    }
    value["nonce"].as_str().map(str::to_owned)
}

fn client_data_hash(room_id: &str, phone_id: &str, nonce: &str) -> Vec<u8> {
    Sha256::digest(format!("pi-relay-phone-v1\n{room_id}\n{phone_id}\n{nonce}")).to_vec()
}

fn presence(text: &str) -> Option<bool> {
    let value: serde_json::Value = serde_json::from_str(text).ok()?;
    if value["type"] != "presence" {
        return None;
    }
    match value["desktop"].as_str()? {
        "online" => Some(true),
        "offline" => Some(false),
        _ => None,
    }
}

impl Model {
    fn target(&self) -> Option<Target> {
        if let Some(creds) = &self.creds {
            return Some(Target {
                url: creds.url(),
                room_id: creds.room_id.clone(),
                phone_id: creds.phone_id.clone(),
                relay_key: creds.relay_key.clone(),
                keypair: creds.keypair(),
                desktop: creds.desktop_key,
                secret: None,
                name: None,
            });
        }
        let pending = self.pending.as_ref()?;
        let key = pending.key?;
        Some(Target {
            url: crate::credentials::socket_url(
                &pending.payload.relay_url,
                &pending.payload.room_id,
                &pending.phone_id,
            ),
            room_id: pending.payload.room_id.clone(),
            phone_id: pending.phone_id.clone(),
            relay_key: pending.relay_key.clone(),
            keypair: StaticKeypair::from_private(key),
            desktop: pending.payload.desktop_key,
            secret: Some(pending.payload.secret),
            name: pending.name.clone(),
        })
    }

    pub(crate) fn connect(&mut self) -> Cmd {
        let Some(target) = self.target() else {
            return Command::done();
        };
        self.conn += 1;
        self.epoch += 1;
        self.timer_gen += 1;
        self.live = true;
        self.relay_proven = false;
        self.waiting = false;
        self.hb_pings = 0;
        self.sent_key = None;
        self.answer_conn = (!self.notification_answers.is_empty()).then_some(self.conn);
        self.opened = false;
        self.foreground_kept = false;
        self.check = None;
        let conn = self.conn;
        Command::stream_from_shell(SocketOperation::Connect {
            conn,
            url: target.url,
        })
        .then_send(move |event| Event::Socket { conn, event })
        .and(
            Command::request_from_shell(TimerOperation { ms: ATTEMPT_MS })
                .then_send(move |()| Event::AttemptDue(conn)),
        )
    }

    /// Ends an attempt that has not opened, then handles a foreground report that came during it.
    pub(crate) fn on_attempt_due(&mut self, conn: u32) -> Cmd {
        if conn != self.conn || !self.live || self.opened {
            return Command::done();
        }
        let kept = self.foreground_kept;
        let ended = self.drop_socket();
        if kept {
            ended.and(self.on_foreground())
        } else {
            ended
        }
    }

    fn mark_opened(&mut self) {
        self.opened = true;
        self.foreground_kept = false;
        self.change_noted = false;
    }

    pub(crate) fn write_store(&mut self, operation: StoreOperation) -> Cmd {
        if self.store_busy {
            self.store_next = Some(operation);
            return Command::done();
        }
        self.store_busy = true;
        Command::request_from_shell(operation).then_send(|_| Event::StoreDone)
    }

    pub(crate) fn on_store_done(&mut self) -> Cmd {
        self.store_busy = false;
        match self.store_next.take() {
            Some(operation) => self.write_store(operation),
            None => Command::done(),
        }
    }

    pub(crate) fn close_socket(&mut self) -> Cmd {
        self.live = false;
        Command::notify_shell(SocketOperation::Close { conn: self.conn }).into()
    }

    fn send_binary(&self, bytes: Vec<u8>) -> Cmd {
        Command::notify_shell(SocketOperation::SendBinary {
            conn: self.conn,
            bytes,
        })
        .into()
    }

    fn send_text(&self, text: String) -> Cmd {
        Command::notify_shell(SocketOperation::SendText {
            conn: self.conn,
            text,
        })
        .into()
    }

    fn on_challenge(&mut self, nonce: &str) -> Cmd {
        let Some(target) = self.target() else {
            return Command::done();
        };
        let hash = client_data_hash(&target.room_id, &target.phone_id, nonce);
        let conn = self.conn;
        let operation = match target.relay_key {
            Some(RelayKey::Dev) => {
                return self.send_text(format!(
                    r#"{{"type":"assert","key":"{}","dev":true}}"#,
                    target.phone_id
                ));
            }
            Some(RelayKey::Apple(key)) => match BASE64URL_NOPAD.decode(key.as_bytes()) {
                Ok(key) => AttestOperation::Assert {
                    key,
                    client_data_hash: hash,
                },
                Err(_) => return self.drop_socket(),
            },
            None => AttestOperation::Attest {
                client_data_hash: hash,
            },
        };
        Command::request_from_shell(operation)
            .then_send(move |output| Event::Proof { conn, output })
    }

    pub(crate) fn on_proof(&mut self, conn: u32, output: AttestOutput) -> Cmd {
        if conn != self.conn || !self.live {
            return Command::done();
        }
        let Some(target) = self.target() else {
            return Command::done();
        };
        match (output, target.relay_key) {
            (AttestOutput::Attested { key, attestation }, None) => {
                let key = BASE64URL_NOPAD.encode(&key);
                let text = format!(
                    r#"{{"type":"attest","key":"{key}","attestation":"{}"}}"#,
                    BASE64URL_NOPAD.encode(&attestation)
                );
                self.sent_key = Some(RelayKey::Apple(key));
                self.send_text(text)
            }
            (AttestOutput::Asserted { assertion }, Some(RelayKey::Apple(key))) => {
                self.send_text(format!(
                    r#"{{"type":"assert","key":"{key}","assertion":"{}"}}"#,
                    BASE64URL_NOPAD.encode(&assertion)
                ))
            }
            (AttestOutput::Unsupported, None) => {
                self.sent_key = Some(RelayKey::Dev);
                self.send_text(format!(
                    r#"{{"type":"attest","key":"{}","dev":true}}"#,
                    target.phone_id
                ))
            }
            _ => self.drop_socket(),
        }
    }

    fn ping(&mut self) -> Cmd {
        self.hb_pings += 1;
        Command::notify_shell(SocketOperation::SendText {
            conn: self.conn,
            text: "ping".into(),
        })
        .into()
    }

    /// Stops waiting for the answer of a thread start.
    fn give_up_start(&mut self) {
        if self.starting.is_some() {
            self.fail_start(NOT_CONFIRMED.into());
        }
    }

    pub(crate) fn session_end(&mut self) {
        self.session = None;
        // The unanswered sends wait first: they are older than the upload's message.
        self.end_waiting_session();
        self.end_upload_session();
        if self.peer_version < Some(START_RETRY_SINCE_VERSION) {
            self.give_up_start();
        }
        self.handshake = None;
        self.mirror.end_session();
        self.stops.end_session();
        let dropped = self.picks.drop_unanswered();
        if let Some(open) = self.mirror.open().map(str::to_owned)
            && (self.commands.iter().any(|c| c.open == open)
                || dropped.iter().any(|(thread, _)| *thread == open))
        {
            self.composer.set_error(&open, NOT_CONFIRMED);
        }
        self.mcp.on_session_end(&self.commands);
        self.commands.clear();
        if let Some(sheet) = self.decisions.as_mut() {
            sheet.pending = None;
        }
        self.end_project_commands();
        self.end_merge_commands();
        self.end_notification_answers();
        self.end_early();
    }

    /// The socket is gone or given up: wait, then try again (or stop after a one-try).
    fn lost(&mut self, other_phone: bool) -> Cmd {
        self.session_end();
        self.live = false;
        self.fresh_start = false;
        if self.one_try {
            self.one_try = false;
            self.state = ConnectionView::InUseElsewhere { retrying: false };
            return Command::done();
        }
        self.failed += 1;
        self.waiting = true;
        self.timer_gen += 1;
        self.state = if other_phone {
            ConnectionView::InUseElsewhere { retrying: true }
        } else {
            ConnectionView::Reconnecting {
                attempt: self.failed,
            }
        };
        let generation = self.timer_gen;
        Command::request_from_shell(RandomOperation { len: 4 })
            .then_send(move |bytes| Event::Jitter { generation, bytes })
    }

    fn drop_socket(&mut self) -> Cmd {
        self.close_socket().and(self.lost(false))
    }

    pub(crate) fn on_jitter(&mut self, generation: u32, bytes: Vec<u8>) -> Cmd {
        if generation != self.timer_gen || !self.waiting {
            return Command::done();
        }
        let r = <[u8; 4]>::try_from(bytes).map_or(0, u32::from_le_bytes);
        let attempt = self.failed.max(1);
        let cap = (1000u64 << (attempt - 1).min(10)).min(30_000);
        let half = cap / 2;
        #[allow(
            clippy::cast_possible_truncation,
            reason = "the value is at most half of the 30_000 ms cap, which fits in u32"
        )]
        let ms = (half + u64::from(r) % (half + 1)) as u32;
        Command::request_from_shell(TimerOperation { ms })
            .then_send(move |()| Event::RetryDue(generation))
    }

    pub(crate) fn on_retry_due(&mut self, generation: u32) -> Cmd {
        if generation != self.timer_gen || !self.waiting {
            return Command::done();
        }
        self.connect()
    }

    pub(crate) fn on_foreground(&mut self) -> Cmd {
        if self.live && !self.opened {
            self.foreground_kept = true;
            return Command::done();
        }
        if matches!(
            self.state,
            ConnectionView::InUseElsewhere { retrying: false }
        ) {
            self.one_try = true;
            self.state = ConnectionView::Reconnecting { attempt: 0 };
            return self.connect();
        }
        if self.waiting {
            self.connect()
        } else {
            self.check_link()
        }
    }

    pub(crate) fn on_network_changed(&mut self) -> Cmd {
        if self.waiting {
            self.connect_for_change()
        } else if self.live && !self.opened {
            if self.hold.is_some() {
                self.change_noted = true;
                Command::done()
            } else {
                self.restart_attempt()
            }
        } else {
            self.check_link()
        }
    }

    /// Gives up the current socket without counting a failed attempt, and connects again.
    fn restart_attempt(&mut self) -> Cmd {
        self.close_socket().and(self.connect_for_change())
    }

    fn connect_for_change(&mut self) -> Cmd {
        self.hold_gen += 1;
        let generation = self.hold_gen;
        self.hold = Some(generation);
        self.change_noted = false;
        self.connect().and(
            Command::request_from_shell(TimerOperation {
                ms: NETWORK_HOLD_MS,
            })
            .then_send(move |()| Event::HoldDue(generation)),
        )
    }

    pub(crate) fn on_hold_due(&mut self, generation: u32) -> Cmd {
        if self.hold != Some(generation) {
            return Command::done();
        }
        self.hold = None;
        if !std::mem::take(&mut self.change_noted) {
            Command::done()
        } else if self.waiting {
            self.connect_for_change()
        } else if self.live && !self.opened {
            self.restart_attempt()
        } else {
            Command::done()
        }
    }

    /// Pings a socket the relay has accepted; a frame within the time ends the check.
    fn check_link(&mut self) -> Cmd {
        if !(self.live && self.relay_proven) || self.check.is_some() {
            return Command::done();
        }
        self.check_gen += 1;
        let check = self.check_gen;
        self.check = Some(check);
        let conn = self.conn;
        self.send_text("ping".into()).and(
            Command::request_from_shell(TimerOperation { ms: LINK_CHECK_MS })
                .then_send(move |()| Event::CheckDue { conn, check }),
        )
    }

    pub(crate) fn on_check_due(&mut self, conn: u32, check: u32) -> Cmd {
        if conn != self.conn || !self.live || self.check != Some(check) {
            return Command::done();
        }
        self.session_end();
        self.fresh_start = false;
        self.failed += 1;
        self.state = ConnectionView::Reconnecting {
            attempt: self.failed,
        };
        self.close_socket().and(self.connect())
    }

    fn heartbeat(&self) -> Cmd {
        let conn = self.conn;
        Command::request_from_shell(TimerOperation { ms: HEARTBEAT_MS })
            .then_send(move |()| Event::HeartbeatDue(conn))
    }

    pub(crate) fn on_heartbeat(&mut self, conn: u32) -> Cmd {
        if conn != self.conn || !self.live {
            return Command::done();
        }
        if self.hb_pings >= MAX_UNANSWERED_PINGS {
            return self.drop_socket().and(render());
        }
        self.ping().and(self.heartbeat())
    }

    pub(crate) fn on_socket(&mut self, conn: u32, event: SocketEvent) -> Cmd {
        if conn != self.conn || !self.live {
            return Command::done();
        }
        if !matches!(event, SocketEvent::Closed { .. }) {
            self.mark_opened();
        }
        if matches!(event, SocketEvent::Text { .. } | SocketEvent::Binary { .. }) {
            self.check = None;
        }
        match event {
            SocketEvent::Opened => {
                self.hb_pings = 0;
                self.ping().and(self.heartbeat())
            }
            SocketEvent::Text { text } => {
                self.hb_pings = 0;
                if let Some(nonce) = challenge(&text) {
                    return self.on_challenge(&nonce);
                }
                let Some(online) = presence(&text) else {
                    return Command::done();
                };
                self.relay_proven = true;
                if let Some(pending) = self.pending.as_mut()
                    && let Some(key) = self.sent_key.take()
                {
                    pending.relay_key = Some(key);
                }
                if online {
                    self.on_desktop_online()
                } else {
                    self.on_desktop_offline()
                }
            }
            SocketEvent::Binary { bytes } => {
                self.hb_pings = 0;
                self.on_binary(&bytes)
            }
            SocketEvent::Closed { code } => {
                self.live = false;
                self.relay_proven = false;
                self.check = None;
                let kept = !self.opened && std::mem::take(&mut self.foreground_kept);
                let ended = match RELAY_CLOSE_RULES.iter().find(|rule| rule.0 == code) {
                    Some((_, _, CloseRule::Replaced)) => {
                        self.session_end();
                        self.give_up_start();
                        self.fresh_start = false;
                        self.one_try = false;
                        self.state = ConnectionView::InUseElsewhere { retrying: false };
                        Command::done()
                    }
                    Some((_, _, CloseRule::OtherPhone)) => self.lost(true),
                    Some((_, _, CloseRule::Refused)) => self.refused(),
                    None => self.lost(false),
                };
                if kept {
                    ended.and(self.on_foreground())
                } else {
                    ended
                }
            }
        }
    }

    fn on_desktop_offline(&mut self) -> Cmd {
        self.session_end();
        self.epoch += 1;
        self.fresh_start = false;
        self.state = ConnectionView::DesktopOffline;
        self.notification_answers_offline();
        Command::done()
    }

    fn on_desktop_online(&mut self) -> Cmd {
        self.session_end();
        self.epoch += 1;
        self.state = if self.fresh_start {
            ConnectionView::Connecting
        } else {
            ConnectionView::Reconnecting {
                attempt: self.failed,
            }
        };
        let epoch = self.epoch;
        Command::request_from_shell(RandomOperation { len: 32 })
            .then_send(move |bytes| Event::Seed { epoch, bytes })
    }

    pub(crate) fn on_seed(&mut self, epoch: u32, bytes: Vec<u8>) -> Cmd {
        if epoch != self.epoch || !self.live {
            return Command::done();
        }
        let Some(target) = self.target() else {
            return Command::done();
        };
        let Ok(seed) = <[u8; 32]>::try_from(bytes) else {
            return self.drop_socket();
        };
        match initiate_with_name(
            &target.keypair,
            &target.desktop,
            SUPPORTED_VERSIONS,
            target.secret.as_ref(),
            target.name.as_deref(),
            seed,
        ) {
            Ok((initiator, first)) => {
                self.handshake = Some(initiator);
                self.send_binary(first)
            }
            Err(_) => self.drop_socket(),
        }
    }

    fn on_binary(&mut self, bytes: &[u8]) -> Cmd {
        if let Some(initiator) = self.handshake.take() {
            return self.on_reply(initiator, bytes);
        }
        let Some(session) = self.session.as_mut() else {
            return Command::done();
        };
        match session.decrypt(bytes) {
            Ok(message) => self.handle_message(message),
            Err(_) => self.drop_socket(),
        }
    }

    fn on_reply(&mut self, initiator: Initiator, bytes: &[u8]) -> Cmd {
        match initiator.finish(bytes) {
            Ok(session) => {
                let session_version = session.version();
                self.peer_version = Some(session_version);
                if session.version() < pi_remote_protocol::NEW_THREAD_OPTIONS_SINCE_VERSION {
                    self.new_thread_pick_choice = None;
                    self.new_thread_picked_thinking = None;
                }
                self.new_thread_options_asked = None;
                self.thread_model_options = None;
                self.thread_model_options_asked = None;
                self.session = Some(session);
                self.state = ConnectionView::Online;
                self.failed = 0;
                self.fresh_start = false;
                self.one_try = false;
                self.mirror.begin_session();
                self.transcript_retry += 1;
                let mut cmds = Vec::new();
                if self.creds.is_none()
                    && let Some(pending) = self.pending.take()
                {
                    let creds = Credentials::new(
                        &pending.payload.relay_url,
                        &pending.payload.room_id,
                        &pending.phone_id,
                        pending.payload.desktop_key,
                        pending.key.unwrap_or_default(),
                        pending.relay_key,
                    );
                    cmds.push(self.write_store(StoreOperation::Save {
                        value: creds.encode(),
                    }));
                    self.creds = Some(creds);
                    // Messages left over from before a first pairing belong to another desktop.
                    self.clear_waiting();
                }
                if let Some(token) = self.push_token.clone()
                    && let Ok(send) = self.transmit(&Message::PushRegistration { token })
                {
                    cmds.push(send);
                }
                cmds.push(self.send_notification_answers());
                let thread = self.mirror.open().map(str::to_owned);
                if let Ok(send) = self.transmit(&Message::Subscribe { thread }) {
                    cmds.push(send);
                }
                cmds.extend(self.rewatch_run());
                cmds.extend(self.rewatch_backlog());
                cmds.extend(self.reask_archive());
                if self.starting.is_some() {
                    let creating = matches!(
                        self.starting.as_ref().map(|s| &s.message),
                        Some(Message::CreateProject { .. })
                    );
                    let needed = if creating {
                        NEW_PROJECT_SINCE_VERSION
                    } else {
                        START_RETRY_SINCE_VERSION
                    };
                    if session_version >= needed {
                        if self.starting.as_ref().is_some_and(|s| s.id.is_some())
                            && !self.uploads.running()
                        {
                            cmds.push(self.send_start());
                        }
                    } else {
                        self.give_up_start();
                    }
                }
                Command::all(cmds)
            }
            Err(InitiatorError::Incompatible(i)) => {
                self.give_up_start();
                self.state = ConnectionView::Incompatible {
                    phone: VersionView {
                        min: u32::from(i.local.min),
                        max: u32::from(i.local.max),
                    },
                    desktop: VersionView {
                        min: u32::from(i.remote.min),
                        max: u32::from(i.remote.max),
                    },
                };
                if self.creds.is_some() {
                    Command::done()
                } else {
                    self.close_socket()
                }
            }
            Err(InitiatorError::Refused) => self.refused(),
            Err(InitiatorError::Handshake) => self.drop_socket(),
        }
    }

    /// The protocol versions this phone supports.
    pub(crate) fn protocol_versions() -> crate::view::VersionView {
        crate::view::VersionView {
            min: SUPPORTED_VERSIONS.min.into(),
            max: SUPPORTED_VERSIONS.max.into(),
        }
    }

    /// The protocol version of the current session, or none when there is no session.
    pub(crate) fn current_session_version(&self) -> Option<u32> {
        self.session.as_ref().and(self.peer_version).map(u32::from)
    }

    /// The user unpaired the phone.
    pub(crate) fn unpair(&mut self) -> Cmd {
        if self.creds.is_none() {
            return Command::done();
        }
        // Tell the relay first, so the desktop forgets this phone too. Only a proven socket can.
        let tell_relay =
            (self.live && self.relay_proven).then(|| self.send_text(r#"{"type":"unpair"}"#.into()));
        self.session_end();
        self.outgoing.clear_failed();
        self.mcp.forget();
        self.clear_waiting();
        self.give_up_start();
        self.fresh_start = false;
        self.one_try = false;
        self.timer_gen += 1;
        self.waiting = false;
        self.notification_answers_unpaired();
        self.creds = None;
        self.pending = None;
        self.peer_version = None;
        self.pairing_error = None;
        self.mirror = crate::mirror::Mirror::default();
        self.state = ConnectionView::Unpaired;
        let delete = self.write_store(StoreOperation::Delete);
        let close = self.close_socket();
        match tell_relay {
            Some(send) => send.then(close).and(delete),
            None => close.and(delete),
        }
    }

    /// The desktop or the relay will not have this phone: revoke saved credentials, or fail the pairing.
    fn refused(&mut self) -> Cmd {
        self.session_end();
        self.outgoing.clear_failed();
        self.mcp.forget();
        self.give_up_start();
        self.fresh_start = false;
        self.one_try = false;
        self.notification_answers_unpaired();
        if self.creds.take().is_some() {
            self.clear_waiting();
            self.state = ConnectionView::Revoked;
            let delete = self.write_store(StoreOperation::Delete);
            self.close_socket().and(delete)
        } else {
            self.pending = None;
            self.state = ConnectionView::Unpaired;
            self.pairing_error = Some(crate::view::PairingError::Refused);
            self.close_socket()
        }
    }
}
