use crate::io::{BridgeConfig, BridgeInput, BridgeOutput, RelayStatus};
use data_encoding::BASE64URL_NOPAD;
use ed25519_dalek::{Signer, SigningKey};
use pi_remote_protocol::{
    DeviceRegistry, Message, PairingPayload, PairingSecret, SUPPORTED_VERSIONS, Session,
    StaticKeypair, respond,
};
use sha2::{Digest, Sha256};

const PING_MS: u32 = 5000;
const SILENT_TICKS: u32 = 3;
const RETRY_BASE_MS: u64 = 1000;
const RETRY_CAP_MS: u64 = 30000;
const PAIRING_TTL_MS: u64 = 300_000;

/// The clock and the randomness of the bridge, supplied by the caller.
pub trait Env {
    fn now_ms(&mut self) -> u64;
    fn random(&mut self, out: &mut [u8]);
}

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
    failures: u32,
    silent: u32,
    next_timer: u32,
    heartbeat_timer: Option<u32>,
    retry_timer: Option<u32>,
    status: Option<RelayStatus>,
    registry: DeviceRegistry,
    reported_registry: String,
    session: Option<Session>,
    phone_live: bool,
}

fn registry_json(registry: &DeviceRegistry) -> String {
    serde_json::to_string(registry).expect("a registry always serializes")
}

impl Bridge {
    pub fn new(config: BridgeConfig) -> Result<Bridge, ConfigError> {
        let noise = StaticKeypair::from_private(key32("noise_key", &config.noise_key)?);
        let signing = SigningKey::from_bytes(&key32("relay_key", &config.relay_key)?);
        let registry = match &config.registry {
            Some(json) => serde_json::from_str(json)
                .map_err(|e| ConfigError(format!("registry is not a device registry: {e}")))?,
            None => DeviceRegistry::new(),
        };
        let room_id = BASE64URL_NOPAD.encode(&Sha256::digest(signing.verifying_key().to_bytes()));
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
            failures: 0,
            silent: 0,
            next_timer: 0,
            heartbeat_timer: None,
            retry_timer: None,
            status: None,
            reported_registry: registry_json(&registry),
            registry,
            session: None,
            phone_live: false,
        })
    }

    pub fn handle(&mut self, input: BridgeInput, env: &mut dyn Env) -> Vec<BridgeOutput> {
        let mut out = Vec::new();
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
                    if self.live {
                        out.push(BridgeOutput::Close { conn: self.conn });
                        self.drop_session(&mut out);
                    }
                    self.connect(&mut out);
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
                self.registry
                    .add_pairing(secret, env.now_ms() + PAIRING_TTL_MS);
                let payload = PairingPayload {
                    relay_url: self.relay_url.clone(),
                    room_id: self.room_id.clone(),
                    desktop_key: self.noise.public,
                    secret,
                };
                if let Ok(payload) = payload.encode() {
                    out.push(BridgeOutput::Pairing { payload });
                }
            }
        }
        let json = registry_json(&self.registry);
        if json != self.reported_registry {
            self.reported_registry = json.clone();
            out.push(BridgeOutput::Registry { registry: json });
        }
        out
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
        self.failures += 1;
        let status = self.waiting_status();
        self.report(status, out);
        let cap = (RETRY_BASE_MS << (self.failures - 1).min(10)).min(RETRY_CAP_MS);
        let half = cap / 2;
        let mut bytes = [0u8; 4];
        env.random(&mut bytes);
        let ms = half + u64::from(u32::from_le_bytes(bytes)) % (half + 1);
        self.next_timer += 1;
        self.retry_timer = Some(self.next_timer);
        out.push(BridgeOutput::Timer {
            id: self.next_timer,
            ms: ms as u32,
        });
    }

    fn drop_session(&mut self, out: &mut Vec<BridgeOutput>) {
        self.session = None;
        if self.phone_live {
            self.phone_live = false;
            out.push(BridgeOutput::Phone { connected: false });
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
                self.ever_connected = true;
                self.failures = 0;
                self.report(RelayStatus::Connected, out);
                self.drop_session(out);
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
                    &mut self.registry,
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
                    self.session = Some(accepted.session);
                    self.phone_live = false;
                }
            }
            Some(session) => match session.decrypt(bytes) {
                Ok(message) => {
                    if !self.phone_live {
                        self.phone_live = true;
                        out.push(BridgeOutput::Phone { connected: true });
                    }
                    out.push(BridgeOutput::Received {
                        message: serde_json::to_string(&message)
                            .expect("a message always serializes"),
                    });
                }
                Err(_) => self.drop_session(out),
            },
        }
    }
}
