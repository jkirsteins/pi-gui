use crate::io::{BridgeConfig, BridgeInput, BridgeOutput, PhoneRecord, RelayStatus};
use data_encoding::BASE64URL_NOPAD;
use ed25519_dalek::{Signer, SigningKey};
use pi_remote_protocol::{
    DeviceRegistry, Message, Notice, NoticeQuickAnswer, PairingPayload, PairingSecret, PublicKey,
    SUPPORTED_VERSIONS, Session, StaticKeypair, respond, seal_notice,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;

const PING_MS: u32 = 5000;
const SILENT_TICKS: u32 = 3;
const RETRY_BASE_MS: u64 = 1000;
const RETRY_CAP_MS: u64 = 30000;
const PAIRING_TTL_MS: u32 = 300_000;
const NAME_MAX_CHARS: usize = 64;
const MAX_DONE_IDS: usize = 20;
const BADGE_DELAY_MS: u32 = 1000;

/// The registry and the phone records that the desktop saves between runs.
#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
pub struct SavedPhones {
    /// The devices the desktop knows.
    #[serde(default)]
    pub registry: DeviceRegistry,
    /// The paired phone, when there is one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub phone: Option<PhoneRecord>,
    /// The phone that waits for the user's confirmation, when there is one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub awaiting: Option<PhoneRecord>,
}

fn clean_name(raw: Option<String>) -> Option<String> {
    let text: String = raw?.chars().filter(|c| !c.is_control()).collect();
    let text: String = text.trim().chars().take(NAME_MAX_CHARS).collect();
    let text = text.trim_end();
    (!text.is_empty()).then(|| text.to_string())
}

/// The clock and the randomness of the bridge, supplied by the caller.
pub trait Env {
    /// Returns the current time in milliseconds since 1970.
    fn now_ms(&mut self) -> u64;
    /// Fills the buffer with random bytes.
    fn random(&mut self, out: &mut [u8]);
}

/// The bridge configuration is not valid. The text says why.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConfigError(pub String);

impl std::fmt::Display for ConfigError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for ConfigError {}

fn key32(name: &str, text: &str) -> Result<[u8; 32], ConfigError> {
    BASE64URL_NOPAD
        .decode(text.as_bytes())
        .ok()
        .and_then(|bytes| <[u8; 32]>::try_from(bytes).ok())
        .ok_or_else(|| ConfigError(format!("{name} is not 32 bytes of unpadded base64url")))
}

#[allow(
    clippy::struct_excessive_bools,
    reason = "the flags are independent facts of the relay connection: started, live, opened, authed, ever_connected"
)]
/// The desktop's end of the remote link: it talks to the relay and to the phone.
pub struct Bridge {
    relay_url: String,
    noise: StaticKeypair,
    signing: SigningKey,
    room_id: String,
    started: bool,
    conn: u32,
    live: bool,
    opened: bool,
    authed: bool,
    ever_connected: bool,
    failed_before_ready: u32,
    failures: u32,
    silent: u32,
    next_timer: u32,
    heartbeat_timer: Option<u32>,
    retry_timer: Option<u32>,
    status: Option<RelayStatus>,
    now: u64,
    pairing_ttl_ms: u32,
    saved: SavedPhones,
    reported_saved: String,
    session: Option<Session>,
    session_device: Option<PublicKey>,
    session_decrypted: bool,
    held: Option<Message>,
    phone_live: bool,
    /// The phone id the relay should admit, and the clock time (ms) when its secret expires.
    admit: Option<(String, u64)>,
    /// The latest badge count from the inputs `badge` and `push`.
    badge: Option<u32>,
    /// Thread ids that stopped waiting and are not yet sent to the relay.
    done: BTreeSet<String>,
    /// The token and badge of the last relay `push` or `badge` text.
    badge_sent: Option<(String, u32)>,
    /// The timer that sends the badge text shortly after the phone gets out of date.
    badge_timer: Option<u32>,
}

fn saved_json(saved: &SavedPhones) -> String {
    serde_json::to_string(saved).expect("saved phones always serialize")
}

fn received(message: &Message) -> BridgeOutput {
    BridgeOutput::Received {
        message: serde_json::to_string(message).expect("a message always serializes"),
    }
}

fn device_key(text: &str) -> Option<PublicKey> {
    let bytes = BASE64URL_NOPAD.decode(text.as_bytes()).ok()?;
    Some(PublicKey(bytes.try_into().ok()?))
}

impl Bridge {
    /// Builds a bridge from its configuration.
    ///
    /// # Errors
    ///
    /// Returns a [`ConfigError`] when a key is not 32 bytes of unpadded base64url or the saved
    /// phones do not parse.
    pub fn new(config: &BridgeConfig) -> Result<Bridge, ConfigError> {
        let noise = StaticKeypair::from_private(key32("noise_key", &config.noise_key)?);
        let signing = SigningKey::from_bytes(&key32("relay_key", &config.relay_key)?);
        let mut saved: SavedPhones = match &config.saved {
            Some(json) => serde_json::from_str(json)
                .map_err(|e| ConfigError(format!("saved is not saved phones: {e}")))?,
            None => SavedPhones::default(),
        };
        let room_id = BASE64URL_NOPAD.encode(&Sha256::digest(signing.verifying_key().to_bytes()));
        let reported_saved = saved_json(&saved);
        saved.registry.clear_pairings();
        Ok(Bridge {
            relay_url: config.relay_url.trim_end_matches('/').to_string(),
            noise,
            signing,
            room_id,
            started: false,
            conn: 0,
            live: false,
            opened: false,
            authed: false,
            ever_connected: false,
            failed_before_ready: 0,
            failures: 0,
            silent: 0,
            next_timer: 0,
            heartbeat_timer: None,
            retry_timer: None,
            status: None,
            now: 0,
            pairing_ttl_ms: config.pairing_ttl_ms.unwrap_or(PAIRING_TTL_MS),
            reported_saved,
            saved,
            session: None,
            session_device: None,
            session_decrypted: false,
            held: None,
            phone_live: false,
            admit: None,
            badge: None,
            done: BTreeSet::new(),
            badge_sent: None,
            badge_timer: None,
        })
    }

    #[allow(
        clippy::too_many_lines,
        reason = "one match over every bridge input, read top to bottom"
    )]
    /// Handles one input and returns what the shell must do.
    pub fn handle(&mut self, input: BridgeInput, env: &mut dyn Env) -> Vec<BridgeOutput> {
        let mut out = Vec::new();
        self.now = env.now_ms();
        match input {
            BridgeInput::Start => {
                if !self.started {
                    self.started = true;
                    self.connect(&mut out);
                }
            }
            BridgeInput::Opened { conn } => {
                if self.is_current(conn) {
                    self.opened = true;
                    self.silent = 0;
                    out.push(BridgeOutput::SendText {
                        conn,
                        text: "ping".into(),
                    });
                }
            }
            BridgeInput::Text { conn, text } => {
                if self.is_current(conn) {
                    self.silent = 0;
                    self.on_text(&text, &mut out);
                }
            }
            BridgeInput::Binary { conn, bytes } => {
                if self.is_current(conn) {
                    self.silent = 0;
                    if self.authed
                        && let Ok(bytes) = BASE64URL_NOPAD.decode(bytes.as_bytes())
                    {
                        self.on_binary(&bytes, env, &mut out);
                    }
                }
            }
            BridgeInput::Closed { conn, .. } => {
                if self.is_current(conn) {
                    self.lost(env, &mut out);
                }
            }
            BridgeInput::Timer { id } => {
                if self.retry_timer == Some(id) {
                    self.connect(&mut out);
                } else if self.badge_timer == Some(id) {
                    self.badge_timer = None;
                    self.send_badge(&mut out);
                } else if self.heartbeat_timer == Some(id) && self.live {
                    self.silent += 1;
                    if self.silent >= SILENT_TICKS {
                        out.push(BridgeOutput::Close { conn: self.conn });
                        self.lost(env, &mut out);
                    } else {
                        if self.opened {
                            out.push(BridgeOutput::SendText {
                                conn: self.conn,
                                text: "ping".into(),
                            });
                        }
                        self.start_heartbeat(&mut out);
                    }
                }
            }
            BridgeInput::Resume => {
                if self.started {
                    self.failures = 0;
                    self.reconnect(&mut out);
                }
            }
            BridgeInput::Send { message } => {
                if self.phone_live
                    && let Ok(message) = serde_json::from_str::<Message>(&message)
                    && let Some(session) = self.session.as_mut()
                    && let Ok(frame) = session.encrypt(&message)
                {
                    out.push(BridgeOutput::SendBinary {
                        conn: self.conn,
                        bytes: BASE64URL_NOPAD.encode(&frame),
                    });
                }
            }
            BridgeInput::CreatePairing => {
                let mut secret = [0u8; 16];
                env.random(&mut secret);
                let secret = PairingSecret(secret);
                self.saved
                    .registry
                    .add_pairing(secret, env.now_ms() + u64::from(self.pairing_ttl_ms));
                let payload = PairingPayload {
                    relay_url: self.relay_url.clone(),
                    room_id: self.room_id.clone(),
                    desktop_key: self.noise.public,
                    secret,
                };
                let id = secret.phone_id();
                let ttl = u64::from(self.pairing_ttl_ms);
                self.admit = Some((id.clone(), env.now_ms() + ttl));
                if self.authed {
                    self.send_admit(&id, ttl, &mut out);
                }
                if let Ok(payload) = payload.encode() {
                    out.push(BridgeOutput::Pairing {
                        payload,
                        expires_in_ms: self.pairing_ttl_ms,
                        phone_id: id,
                    });
                }
            }
            BridgeInput::CancelPairing { phone } => {
                self.saved.registry.cancel_pairing(&phone);
                if self
                    .admit
                    .as_ref()
                    .is_some_and(|(admit, _)| *admit == phone)
                {
                    self.admit = None;
                    if self.authed && self.live {
                        self.send_admit(&phone, 0, &mut out);
                    }
                }
            }
            BridgeInput::Confirm { device } => {
                if let Some(key) = device_key(&device) {
                    self.confirm(key, env, &mut out);
                }
            }
            BridgeInput::Revoke { device } => {
                if let Some(key) = device_key(&device) {
                    self.revoke(key, &mut out);
                }
            }
            BridgeInput::Push {
                thread,
                title,
                body,
                quick,
            } => {
                self.done.remove(&thread);
                if self.authed
                    && self.live
                    && let Some(record) = self.saved.phone.as_ref()
                    && let Some(token) = record.push_token.as_ref()
                    && let Some(phone) = device_key(&record.key)
                {
                    let mut nonce = [0_u8; 12];
                    env.random(&mut nonce);
                    let notice = Notice {
                        title,
                        body,
                        quick: quick.map(|q| NoticeQuickAnswer {
                            thread: q.thread,
                            card: q.card,
                            options: q.options,
                        }),
                    };
                    let sealed = seal_notice(&self.noise, &phone, &thread, &notice, nonce);
                    let mut message = serde_json::json!({
                        "type": "push",
                        "token": token,
                        "thread": thread,
                        "sealed": sealed,
                    });
                    let token = token.clone();
                    if let Some(badge) = self.badge {
                        message["badge"] = badge.into();
                        self.badge_sent = Some((token, badge));
                    }
                    self.send_control(&message, &mut out);
                }
            }
            BridgeInput::Badge { count, done } => {
                self.badge = Some(count);
                self.done.extend(done);
            }
        }
        self.arm_badge(&mut out);
        let json = saved_json(&self.saved);
        if json != self.reported_saved {
            self.reported_saved.clone_from(&json);
            out.push(BridgeOutput::Saved { saved: json });
        }
        out
    }

    /// The token and count to send when the phone is out of date: the count differs from the last
    /// one sent for its token, or thread ids that stopped waiting are not yet sent.
    fn badge_due(&self) -> Option<(String, u32)> {
        if !self.authed || !self.live {
            return None;
        }
        let token = self.saved.phone.as_ref()?.push_token.clone()?;
        let count = self.badge?;
        if self.badge_sent == Some((token.clone(), count)) && self.done.is_empty() {
            return None;
        }
        Some((token, count))
    }

    /// Starts the badge timer when the phone is out of date and none runs.
    fn arm_badge(&mut self, out: &mut Vec<BridgeOutput>) {
        if self.badge_timer.is_none() && self.badge_due().is_some() {
            self.next_timer += 1;
            self.badge_timer = Some(self.next_timer);
            out.push(BridgeOutput::Timer {
                id: self.next_timer,
                ms: BADGE_DELAY_MS,
            });
        }
    }

    /// Sends one `badge` text when the phone is still out of date.
    fn send_badge(&mut self, out: &mut Vec<BridgeOutput>) {
        let Some((token, count)) = self.badge_due() else {
            return;
        };
        let mut message = serde_json::json!({"type": "badge", "token": token, "badge": count});
        let ids: Vec<String> = self.done.iter().take(MAX_DONE_IDS).cloned().collect();
        if !ids.is_empty() {
            for id in &ids {
                self.done.remove(id);
            }
            message["done"] = serde_json::json!(ids);
        }
        self.send_control(&message, out);
        self.badge_sent = Some((token, count));
    }

    fn send_control(&self, value: &serde_json::Value, out: &mut Vec<BridgeOutput>) {
        out.push(BridgeOutput::SendText {
            conn: self.conn,
            text: value.to_string(),
        });
    }

    fn send_admit(&self, phone: &str, ms: u64, out: &mut Vec<BridgeOutput>) {
        self.send_control(
            &serde_json::json!({"type": "admit", "phone": phone, "ms": ms}),
            out,
        );
    }

    fn reconnect(&mut self, out: &mut Vec<BridgeOutput>) {
        if self.live {
            out.push(BridgeOutput::Close { conn: self.conn });
            self.drop_session(out);
        }
        self.connect(out);
    }

    fn is_awaiting(&self, key: &PublicKey) -> bool {
        self.saved
            .awaiting
            .as_ref()
            .is_some_and(|a| device_key(&a.key) == Some(*key))
    }

    /// Revoking the awaiting phone while another phone is paired revokes the paired phone too:
    /// the relay already holds the awaiting phone's key instead of the paired phone's.
    fn revoke(&mut self, key: PublicKey, out: &mut Vec<BridgeOutput>) {
        let text = BASE64URL_NOPAD.encode(&key.0);
        let paired = match (&self.saved.awaiting, &self.saved.phone) {
            (Some(awaiting), Some(phone)) if awaiting.key == text => {
                BASE64URL_NOPAD.decode(phone.key.as_bytes()).ok()
            }
            _ => None,
        }
        .and_then(|bytes| <[u8; 32]>::try_from(bytes).ok())
        .map(PublicKey);
        self.done.clear();
        self.revoke_one(key, out);
        if let Some(paired) = paired {
            self.revoke_one(paired, out);
        }
        if self.session_device == Some(key) || paired.is_some() && self.session_device == paired {
            self.failures = 0;
            self.reconnect(out);
        }
    }

    /// The relay reports the phone it knows. Phones with a relay id that it does not know are forgotten.
    fn forget_unknown(&mut self, known: Option<&str>, out: &mut Vec<BridgeOutput>) {
        if let Some(id) = known
            && [&self.saved.awaiting, &self.saved.phone]
                .into_iter()
                .flatten()
                .any(|r| r.relay_id.as_deref() == Some(id))
        {
            return;
        }
        // The relay already deleted its row: no `drop`, and no reconnect, which would end a pairing phone's admit.
        let mut forgotten: Vec<PublicKey> = Vec::new();
        for slot in [&mut self.saved.awaiting, &mut self.saved.phone] {
            if slot.as_ref().is_some_and(|r| r.relay_id.is_some())
                && let Some(record) = slot.take()
                && let Some(key) = device_key(&record.key)
            {
                forgotten.push(key);
            }
        }
        if forgotten.is_empty() {
            return;
        }
        for key in &forgotten {
            self.saved.registry.revoke(key);
        }
        self.done.clear();
        if self.session_device.is_some_and(|d| forgotten.contains(&d)) {
            self.drop_session(out);
        }
    }

    fn revoke_one(&mut self, key: PublicKey, out: &mut Vec<BridgeOutput>) {
        let text = BASE64URL_NOPAD.encode(&key.0);
        let relay_id = [&self.saved.phone, &self.saved.awaiting]
            .into_iter()
            .flatten()
            .find(|p| p.key == text)
            .and_then(|p| p.relay_id.clone());
        if let Some(id) = relay_id
            && self.authed
        {
            self.send_control(&serde_json::json!({"type": "drop", "phone": id}), out);
        }
        self.saved.registry.revoke(&key);
        if self.saved.phone.as_ref().is_some_and(|p| p.key == text) {
            self.saved.phone = None;
        }
        if self.saved.awaiting.as_ref().is_some_and(|p| p.key == text) {
            self.saved.awaiting = None;
        }
    }

    fn confirm(&mut self, key: PublicKey, env: &mut dyn Env, out: &mut Vec<BridgeOutput>) {
        if !self.is_awaiting(&key) {
            return;
        }
        let now = env.now_ms();
        let mut reconnect = false;
        for other in self.saved.registry.known_devices() {
            if other != key {
                self.saved.registry.revoke(&other);
                reconnect |= self.session_device == Some(other);
            }
        }
        if let Some(mut record) = self.saved.awaiting.take() {
            record.last_seen_ms = now;
            self.saved.phone = Some(record);
        }
        if reconnect {
            self.failures = 0;
            self.reconnect(out);
        } else if self.session_device == Some(key)
            && self.session_decrypted
            && self.session.is_some()
        {
            self.phone_live = true;
            out.push(self.phone_output());
            if let Some(message) = self.held.take() {
                out.push(received(&message));
            }
        }
    }

    fn is_current(&self, conn: u32) -> bool {
        self.live && conn == self.conn
    }

    fn report(&mut self, status: RelayStatus, out: &mut Vec<BridgeOutput>) {
        if self.status != Some(status) {
            self.status = Some(status);
            out.push(BridgeOutput::Status { status });
        }
    }

    fn waiting_status(&self) -> RelayStatus {
        if self.ever_connected {
            RelayStatus::Reconnecting
        } else if self.failed_before_ready >= 2 {
            RelayStatus::Unreachable
        } else {
            RelayStatus::Connecting
        }
    }

    fn start_heartbeat(&mut self, out: &mut Vec<BridgeOutput>) {
        self.next_timer += 1;
        self.heartbeat_timer = Some(self.next_timer);
        out.push(BridgeOutput::Timer {
            id: self.next_timer,
            ms: PING_MS,
        });
    }

    fn connect(&mut self, out: &mut Vec<BridgeOutput>) {
        self.conn += 1;
        self.live = true;
        self.opened = false;
        self.authed = false;
        self.silent = 0;
        self.retry_timer = None;
        out.push(BridgeOutput::Connect {
            conn: self.conn,
            url: format!("{}/v1/rooms/{}/desktop", self.relay_url, self.room_id),
        });
        self.start_heartbeat(out);
        let status = self.waiting_status();
        self.report(status, out);
    }

    fn lost(&mut self, env: &mut dyn Env, out: &mut Vec<BridgeOutput>) {
        self.live = false;
        self.heartbeat_timer = None;
        self.drop_session(out);
        if !self.ever_connected {
            self.failed_before_ready += 1;
        }
        self.failures += 1;
        let status = self.waiting_status();
        self.report(status, out);
        let cap = (RETRY_BASE_MS << (self.failures - 1).min(10)).min(RETRY_CAP_MS);
        let half = cap / 2;
        let mut bytes = [0u8; 4];
        env.random(&mut bytes);
        let ms = half + u64::from(u32::from_le_bytes(bytes)) % (half + 1);
        #[allow(
            clippy::cast_possible_truncation,
            reason = "ms is at most RETRY_CAP_MS, which fits in u32"
        )]
        let ms = ms as u32;
        self.next_timer += 1;
        self.retry_timer = Some(self.next_timer);
        out.push(BridgeOutput::Timer {
            id: self.next_timer,
            ms,
        });
    }

    fn drop_session(&mut self, out: &mut Vec<BridgeOutput>) {
        self.session = None;
        if self.phone_live {
            self.phone_live = false;
            self.touch_phone(self.session_device);
            out.push(BridgeOutput::Phone {
                connected: false,
                version: None,
            });
        }
        self.session_device = None;
        self.session_decrypted = false;
        self.held = None;
    }

    fn phone_output(&self) -> BridgeOutput {
        BridgeOutput::Phone {
            connected: true,
            version: self.session.as_ref().map(Session::version),
        }
    }

    fn touch_phone(&mut self, device: Option<PublicKey>) {
        let now = self.now;
        if let (Some(device), Some(phone)) = (device, self.saved.phone.as_mut())
            && phone.key == BASE64URL_NOPAD.encode(&device.0)
        {
            phone.last_seen_ms = now;
        }
    }

    fn on_text(&mut self, text: &str, out: &mut Vec<BridgeOutput>) {
        let Ok(value) = serde_json::from_str::<serde_json::Value>(text) else {
            return;
        };
        match value["type"].as_str() {
            Some("challenge") => {
                let Some(nonce) = value["nonce"].as_str() else {
                    return;
                };
                let signed = format!("pi-relay-auth-v1\n{}\n{nonce}", self.room_id);
                let signature = self.signing.sign(signed.as_bytes());
                let auth = serde_json::json!({
                    "type": "auth",
                    "key": BASE64URL_NOPAD.encode(&self.signing.verifying_key().to_bytes()),
                    "signature": BASE64URL_NOPAD.encode(&signature.to_bytes()),
                });
                out.push(BridgeOutput::SendText {
                    conn: self.conn,
                    text: auth.to_string(),
                });
            }
            Some("ready") => {
                self.authed = true;
                self.badge_sent = None;
                self.ever_connected = true;
                self.failures = 0;
                let status = if value["version"].is_number() {
                    RelayStatus::Connected
                } else {
                    RelayStatus::Outdated
                };
                self.report(status, out);
                if let Some((id, expiry)) = self.admit.clone() {
                    if expiry > self.now {
                        self.send_admit(&id, expiry - self.now, out);
                    } else {
                        self.admit = None;
                    }
                }
                self.drop_session(out);
                if let Some(known) = value.get("known") {
                    self.forget_unknown(known.as_str(), out);
                }
            }
            Some("known") => {
                if let Some(known) = value.get("known") {
                    self.forget_unknown(known.as_str(), out);
                }
            }
            Some("phone-joined" | "phone-left") => self.drop_session(out),
            _ => {}
        }
    }

    fn on_binary(&mut self, bytes: &[u8], env: &mut dyn Env, out: &mut Vec<BridgeOutput>) {
        match self.session.as_mut() {
            None => {
                let mut seed = [0u8; 32];
                env.random(&mut seed);
                let response = respond(
                    &self.noise,
                    SUPPORTED_VERSIONS,
                    &mut self.saved.registry,
                    env.now_ms(),
                    seed,
                    bytes,
                );
                if let Some(reply) = response.reply {
                    out.push(BridgeOutput::SendBinary {
                        conn: self.conn,
                        bytes: BASE64URL_NOPAD.encode(&reply),
                    });
                }
                if let Ok(accepted) = response.outcome {
                    if accepted.paired {
                        if let Some(id) = &accepted.phone_id
                            && self.admit.as_ref().is_some_and(|(admit, _)| admit == id)
                        {
                            self.send_admit(id, 0, out);
                            self.admit = None;
                        }
                        self.await_confirmation(
                            &accepted.device,
                            accepted.name,
                            accepted.phone_id,
                            env,
                        );
                    }
                    self.session = Some(accepted.session);
                    self.session_device = Some(accepted.device);
                    self.session_decrypted = false;
                    self.held = None;
                    self.phone_live = false;
                }
            }
            Some(session) => match session.decrypt(bytes) {
                Ok(message) => {
                    self.session_decrypted = true;
                    if let Message::PushRegistration { token } = &message {
                        self.keep_push_token(token);
                        return;
                    }
                    if self.session_device.is_some_and(|d| self.is_awaiting(&d)) {
                        if matches!(message, Message::Subscribe { .. }) {
                            self.held = Some(message);
                        }
                        return;
                    }
                    if !self.phone_live {
                        self.phone_live = true;
                        self.touch_phone(self.session_device);
                        out.push(self.phone_output());
                    }
                    out.push(received(&message));
                }
                Err(_) => self.drop_session(out),
            },
        }
    }

    fn await_confirmation(
        &mut self,
        device: &PublicKey,
        name: Option<String>,
        relay_id: Option<String>,
        env: &mut dyn Env,
    ) {
        let text = BASE64URL_NOPAD.encode(&device.0);
        if let Some(older) = self.saved.awaiting.take()
            && older.key != text
            && let Some(key) = device_key(&older.key)
        {
            self.saved.registry.revoke(&key);
        }
        let now = env.now_ms();
        self.saved.awaiting = Some(PhoneRecord {
            key: text,
            name: clean_name(name),
            paired_at_ms: now,
            last_seen_ms: now,
            relay_id,
            push_token: None,
        });
    }

    /// Saves a valid token in the record of the session's phone, awaiting or confirmed.
    fn keep_push_token(&mut self, token: &str) {
        if !valid_push_token(token) {
            return;
        }
        let Some(device) = self.session_device else {
            return;
        };
        let text = BASE64URL_NOPAD.encode(&device.0);
        for record in [&mut self.saved.awaiting, &mut self.saved.phone]
            .into_iter()
            .flatten()
        {
            if record.key == text {
                record.push_token = Some(token.to_string());
            }
        }
    }
}

/// An APNs device token: 64 to 200 lowercase hex digits, an even count.
fn valid_push_token(token: &str) -> bool {
    (64..=200).contains(&token.len())
        && token.len().is_multiple_of(2)
        && token
            .bytes()
            .all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}
