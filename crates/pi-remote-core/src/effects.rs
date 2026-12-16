use crux_core::{capability::Operation, macros::effect, render::RenderOperation};
use facet::Facet;
use serde::{Deserialize, Serialize};

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum SocketOperation {
    Connect { conn: u32, url: String },
    SendText { conn: u32, text: String },
    SendBinary { conn: u32, bytes: Vec<u8> },
    Close { conn: u32 },
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum SocketEvent {
    Opened,
    Text { text: String },
    Binary { bytes: Vec<u8> },
    Closed { code: u16 },
}

impl Operation for SocketOperation {
    type Output = SocketEvent;
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum StoreOperation {
    Load,
    Save { value: Vec<u8> },
    Delete,
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum StoreOutput {
    Loaded { value: Option<Vec<u8>> },
    Done,
}

impl Operation for StoreOperation {
    type Output = StoreOutput;
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct RandomOperation {
    pub len: u32,
}

impl Operation for RandomOperation {
    type Output = Vec<u8>;
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct TimerOperation {
    pub ms: u32,
}

impl Operation for TimerOperation {
    type Output = ();
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum AttestOperation {
    Attest {
        client_data_hash: Vec<u8>,
    },
    Assert {
        key: Vec<u8>,
        client_data_hash: Vec<u8>,
    },
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[repr(C)]
pub enum AttestOutput {
    Attested { key: Vec<u8>, attestation: Vec<u8> },
    Asserted { assertion: Vec<u8> },
    Unsupported,
    Failed,
}

impl Operation for AttestOperation {
    type Output = AttestOutput;
}

#[effect(facet_typegen)]
#[derive(Debug)]
pub enum Effect {
    Render(RenderOperation),
    Socket(SocketOperation),
    Store(StoreOperation),
    Random(RandomOperation),
    Timer(TimerOperation),
    Attest(AttestOperation),
}

#[derive(Facet, Serialize, Deserialize, Clone, Debug)]
#[repr(C)]
pub enum Event {
    Start,
    Pair {
        code: String,
        name: Option<String>,
    },
    StartDemo,
    Foreground,
    NetworkChanged,
    OpenThread {
        thread: String,
    },
    CloseThread,
    LoadOlder,
    Send {
        text: String,
    },
    Steer {
        text: String,
    },
    Queue {
        text: String,
    },
    Stop,
    #[serde(skip)]
    #[facet(skip)]
    Loaded(Option<Vec<u8>>),
    #[serde(skip)]
    #[facet(skip)]
    StoreDone,
    #[serde(skip)]
    #[facet(skip)]
    PhoneKey(Vec<u8>),
    #[serde(skip)]
    #[facet(skip)]
    Seed {
        epoch: u32,
        bytes: Vec<u8>,
    },
    #[serde(skip)]
    #[facet(skip)]
    Jitter {
        generation: u32,
        bytes: Vec<u8>,
    },
    #[serde(skip)]
    #[facet(skip)]
    Socket {
        conn: u32,
        event: SocketEvent,
    },
    #[serde(skip)]
    #[facet(skip)]
    Proof {
        conn: u32,
        output: AttestOutput,
    },
    #[serde(skip)]
    #[facet(skip)]
    RetryDue(u32),
    #[serde(skip)]
    #[facet(skip)]
    HeartbeatDue(u32),
    #[serde(skip)]
    #[facet(skip)]
    DemoTick(u32),
}
