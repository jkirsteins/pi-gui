#![allow(
    clippy::used_underscore_items,
    reason = "the BoltFFI macros expand to items whose names start with an underscore"
)]

use crate::{EffectFfi, RemoteCore, SocketEvent, SocketOperation};
use crux_core::{
    Core, EffectFFI, Resolvable, ResolveError,
    bridge::{BincodeFfiFormat, EffectId, FfiFormat, Request, ResolveSerialized},
};
use std::collections::HashMap;
use std::sync::Mutex;

type Format = BincodeFfiFormat;

/// An effect request the shell can still resolve.
struct Open {
    resolve: ResolveSerialized<Format>,
    /// The connection of a socket connect stream; `None` for every other request.
    socket: Option<u32>,
}

#[derive(Default)]
struct Requests {
    open: HashMap<u32, Open>,
    next_id: u32,
}

impl Requests {
    fn issue_id(&mut self) -> u32 {
        loop {
            let id = self.next_id;
            self.next_id = self.next_id.wrapping_add(1);
            if !self.open.contains_key(&id) {
                return id;
            }
        }
    }
}

/// Resolves a stored request and keeps the closure's error instead of failing the core.
struct Output<'a> {
    resolve: &'a mut ResolveSerialized<Format>,
    failed: bool,
}

impl Resolvable<&[u8]> for Output<'_> {
    fn resolve(&mut self, output: &[u8]) -> Result<(), ResolveError> {
        let result = match self.resolve {
            ResolveSerialized::Never => Err(()),
            ResolveSerialized::Many(f) => f(output).map_err(|_| ()),
            ResolveSerialized::Once(_) => {
                let ResolveSerialized::Once(f) =
                    std::mem::replace(self.resolve, ResolveSerialized::Never)
                else {
                    unreachable!("matched Once above");
                };
                f(output).map_err(|_| ())
            }
        };
        self.failed = result.is_err();
        Ok(())
    }
}

/// The object a shell holds: bincode events and outputs in, bincode requests and view out.
///
/// It keeps its own table of open requests instead of crux's `Bridge`, whose table never
/// frees a stream, so a closed socket connection would hold its stream for the life of the app.
#[boltffi::export]
pub struct CoreFfi {
    core: Core<RemoteCore>,
    requests: Mutex<Requests>,
    /// The encoded bytes of the last view sent to the shell.
    sent: Mutex<Option<Vec<u8>>>,
}

impl Default for CoreFfi {
    fn default() -> Self {
        Self::new()
    }
}

#[boltffi::export]
impl CoreFfi {
    /// Makes a core with an empty model.
    #[must_use]
    pub fn new() -> Self {
        Self {
            core: Core::new(),
            requests: Mutex::new(Requests::default()),
            sent: Mutex::new(None),
        }
    }

    /// Sends an event and returns the effect requests, or nothing when the bytes are not an event.
    #[must_use]
    pub fn update(&self, data: &[u8]) -> Vec<u8> {
        let Ok(event) = Format::deserialize(data) else {
            return Vec::new();
        };
        let mut requests = self
            .requests
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let effects = self.gate_renders(self.core.process_event(event));
        Self::register(&mut requests, effects)
    }

    /// Resolves an effect request and returns the effect requests that follow.
    #[must_use]
    pub fn resolve(&self, id: u32, data: &[u8]) -> Vec<u8> {
        let mut requests = self
            .requests
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let Some(open) = requests.open.get_mut(&id) else {
            return Vec::new();
        };
        let mut output = Output {
            resolve: &mut open.resolve,
            failed: false,
        };
        let resolved = self.core.resolve(&mut output, data);
        let failed = output.failed;
        let closed = open.socket.is_some()
            && matches!(
                Format::deserialize::<SocketEvent>(data),
                Ok(SocketEvent::Closed { .. })
            );
        let finished = matches!(open.resolve, ResolveSerialized::Never);
        if failed || closed || finished {
            requests.open.remove(&id);
        }
        match resolved {
            Ok(effects) if !failed => {
                let effects = self.gate_renders(effects);
                Self::register(&mut requests, effects)
            }
            _ => Vec::new(),
        }
    }

    /// The current view model.
    #[must_use]
    pub fn view(&self) -> Vec<u8> {
        let mut sent = self
            .sent
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if sent.is_none() {
            *sent = Some(self.encode_view());
        }
        sent.clone().unwrap_or_default()
    }
}

impl CoreFfi {
    /// How many socket connect streams the object holds; for tests.
    #[must_use]
    pub fn socket_streams(&self) -> usize {
        let requests = self
            .requests
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        requests
            .open
            .values()
            .filter(|open| open.socket.is_some())
            .count()
    }

    fn encode_view(&self) -> Vec<u8> {
        let mut view = Vec::new();
        match Format::serialize(&mut view, &self.core.view()) {
            Ok(()) => view,
            Err(_) => Vec::new(),
        }
    }

    /// Keeps one render request when the view changed since the last one sent, and none otherwise.
    fn gate_renders(&self, effects: Vec<crate::Effect>) -> Vec<crate::Effect> {
        if !effects
            .iter()
            .any(|effect| matches!(effect, crate::Effect::Render(_)))
        {
            return effects;
        }
        let view = self.encode_view();
        let mut sent = self
            .sent
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let changed = sent.as_ref() != Some(&view);
        if changed {
            *sent = Some(view);
        }
        let mut keep = changed;
        effects
            .into_iter()
            .filter(|effect| {
                if matches!(effect, crate::Effect::Render(_)) {
                    std::mem::take(&mut keep)
                } else {
                    true
                }
            })
            .collect()
    }

    fn register(requests: &mut Requests, effects: Vec<crate::Effect>) -> Vec<u8> {
        let mut closed = Vec::new();
        let mut out = Vec::with_capacity(effects.len());
        for effect in effects {
            let (effect, resolve) = effect.serialize::<Format>();
            let mut socket = None;
            if let EffectFfi::Socket(operation) = &effect {
                match operation {
                    SocketOperation::Connect { conn, .. } => socket = Some(*conn),
                    SocketOperation::Close { conn } => closed.push(*conn),
                    _ => {}
                }
            }
            let id = requests.issue_id();
            if !matches!(resolve, ResolveSerialized::Never) {
                requests.open.insert(id, Open { resolve, socket });
            }
            out.push(Request {
                id: EffectId(id),
                effect,
            });
        }
        requests
            .open
            .retain(|_, open| open.socket.is_none_or(|conn| !closed.contains(&conn)));
        let mut bytes = Vec::new();
        match Format::serialize(&mut bytes, &out) {
            Ok(()) => bytes,
            Err(_) => Vec::new(),
        }
    }
}
