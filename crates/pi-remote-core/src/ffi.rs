#![allow(
    clippy::used_underscore_items,
    reason = "the BoltFFI macros expand to items whose names start with an underscore"
)]

use crate::RemoteCore;
use crux_core::{
    Core,
    bridge::{Bridge, EffectId},
};

/// The object a shell holds: bincode events and outputs in, bincode requests and view out.
#[boltffi::export]
pub struct CoreFfi {
    core: Bridge<RemoteCore>,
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
            core: Bridge::new(Core::new()),
        }
    }

    /// Sends an event and returns the effect requests, or nothing when the bytes are not an event.
    #[must_use]
    pub fn update(&self, data: &[u8]) -> Vec<u8> {
        let mut effects = Vec::new();
        match self.core.update(data, &mut effects) {
            Ok(()) => effects,
            Err(_) => Vec::new(),
        }
    }

    /// Resolves an effect request and returns the effect requests that follow.
    #[must_use]
    pub fn resolve(&self, id: u32, data: &[u8]) -> Vec<u8> {
        let mut effects = Vec::new();
        match self.core.resolve(EffectId(id), data, &mut effects) {
            Ok(()) => effects,
            Err(_) => Vec::new(),
        }
    }

    /// The current view model.
    #[must_use]
    pub fn view(&self) -> Vec<u8> {
        let mut view = Vec::new();
        match self.core.view(&mut view) {
            Ok(()) => view,
            Err(_) => Vec::new(),
        }
    }
}
