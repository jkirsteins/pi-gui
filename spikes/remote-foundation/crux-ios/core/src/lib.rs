#![allow(clippy::unsafe_derive_deserialize)]

boltffi::scaffolding!();

mod app;
pub mod ffi;

pub use app::*;
pub use crux_core::Core;
