//! The desktop's remote bridge: the relay and phone link as a pure state machine, plus the napi addon.

mod bridge;
mod io;

pub use bridge::{Bridge, ConfigError, Env, SavedPhones};
pub use io::{BridgeConfig, BridgeInput, BridgeOutput, PhoneRecord, RelayStatus};

#[cfg(feature = "node")]
mod node;
