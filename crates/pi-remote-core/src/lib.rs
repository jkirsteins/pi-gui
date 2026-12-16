#![allow(clippy::unsafe_derive_deserialize)]

boltffi::scaffolding!();

mod app;
mod connection;
mod credentials;
mod demo;
mod effects;
pub mod ffi;
mod items;
mod mirror;
mod view;

pub use app::{Model, RemoteCore};
pub use connection::{CloseRule, RELAY_CLOSE_RULES};
pub use crux_core::Core;
pub use effects::*;
pub use view::*;
