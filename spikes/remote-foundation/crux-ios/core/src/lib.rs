#![allow(missing_docs, reason = "spike code that the app does not ship")]
#![allow(
    clippy::unsafe_derive_deserialize,
    reason = "the BoltFFI export macro adds unsafe code to types that derive Deserialize"
)]

boltffi::scaffolding!();

mod app;
pub mod ffi;

pub use app::*;
pub use crux_core::Core;
