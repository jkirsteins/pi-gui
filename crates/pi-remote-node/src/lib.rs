mod bridge;
mod io;

pub use bridge::{Bridge, ConfigError, Env, SavedPhones};
pub use io::{BridgeConfig, BridgeInput, BridgeOutput, PhoneRecord, RelayStatus};

#[cfg(feature = "node")]
mod node;
