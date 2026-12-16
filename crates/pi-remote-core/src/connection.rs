use crate::app::{Cmd, Model};
use crate::credentials::Credentials;
use crate::effects::{
    Event, RandomOperation, SocketEvent, SocketOperation, StoreOperation, TimerOperation,
};
use crate::view::{ConnectionView, VersionView};
use crux_core::{Command, render::render};
use pi_remote_protocol::{
    Initiator, InitiatorError, Message, PairingSecret, PublicKey, SUPPORTED_VERSIONS,
    StaticKeypair, initiate_with_name,
};

pub const NOT_CONFIRMED: &str = "Not confirmed: the connection was lost.";
const HEARTBEAT_MS: u32 = 5000;
const MAX_UNANSWERED_PINGS: u32 = 3;

/// How the core treats a relay close code that has its own rule.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CloseRule {
    /// Another connection of this same phone holds the room: stop retrying.
    Replaced,
    /// Another phone holds the room: show it and keep the normal backoff.
    OtherPhone,
}

/// The relay close codes and how the phone reacts to each.
pub const RELAY_CLOSE_RULES: &[(u16, &str, CloseRule)] = &[
    (4409, "replaced", CloseRule::Replaced),
    (4403, "another phone connected", CloseRule::OtherPhone),
];

struct Target {
    url: String,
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
        self.waiting = false;
        self.hb_pings = 0;
        let conn = self.conn;
        Command::stream_from_shell(SocketOperation::Connect {
            conn,
            url: target.url,
        })
        .then_send(move |event| Event::Socket { conn, event })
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

    fn close_socket(&mut self) -> Cmd {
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

    fn ping(&mut self) -> Cmd {
        self.hb_pings += 1;
        Command::notify_shell(SocketOperation::SendText {
            conn: self.conn,
            text: "ping".into(),
        })
        .into()
    }

    pub(crate) fn session_end(&mut self) {
        self.session = None;
        self.handshake = None;
        self.mirror.end_session();
        if let Some(open) = self.mirror.open.clone()
            && self.commands.iter().any(|(_, thread)| *thread == open)
        {
            self.composer_error = Some(NOT_CONFIRMED.into());
        }
        self.commands.clear();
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
        if matches!(
            self.state,
            ConnectionView::InUseElsewhere { retrying: false }
        ) {
            self.one_try = true;
            self.state = ConnectionView::Reconnecting { attempt: 0 };
            return self.connect();
        }
        self.on_network_changed()
    }

    pub(crate) fn on_network_changed(&mut self) -> Cmd {
        if self.waiting {
            self.connect()
        } else {
            Command::done()
        }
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
        match event {
            SocketEvent::Opened => {
                self.hb_pings = 0;
                self.ping().and(self.heartbeat())
            }
            SocketEvent::Text { text } => {
                self.hb_pings = 0;
                match presence(&text) {
                    Some(true) => self.on_desktop_online(),
                    Some(false) => self.on_desktop_offline(),
                    None => Command::done(),
                }
            }
            SocketEvent::Binary { bytes } => {
                self.hb_pings = 0;
                self.on_binary(&bytes)
            }
            SocketEvent::Closed { code } => {
                self.live = false;
                match RELAY_CLOSE_RULES.iter().find(|rule| rule.0 == code) {
                    Some((_, _, CloseRule::Replaced)) => {
                        self.session_end();
                        self.fresh_start = false;
                        self.one_try = false;
                        self.state = ConnectionView::InUseElsewhere { retrying: false };
                        Command::done()
                    }
                    Some((_, _, CloseRule::OtherPhone)) => self.lost(true),
                    None => self.lost(false),
                }
            }
        }
    }

    fn on_desktop_offline(&mut self) -> Cmd {
        self.session_end();
        self.epoch += 1;
        self.fresh_start = false;
        self.state = ConnectionView::DesktopOffline;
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
                self.session = Some(session);
                self.state = ConnectionView::Online;
                self.failed = 0;
                self.fresh_start = false;
                self.one_try = false;
                self.mirror.begin_session();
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
                    );
                    cmds.push(self.write_store(StoreOperation::Save {
                        value: creds.encode(),
                    }));
                    self.creds = Some(creds);
                }
                let thread = self.mirror.open.clone();
                if let Ok(send) = self.transmit(Message::Subscribe { thread }) {
                    cmds.push(send);
                }
                Command::all(cmds)
            }
            Err(InitiatorError::Incompatible(i)) => {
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
                self.close_socket()
            }
            Err(InitiatorError::Refused) => {
                if self.creds.take().is_some() {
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
            Err(InitiatorError::Handshake) => self.drop_socket(),
        }
    }
}
