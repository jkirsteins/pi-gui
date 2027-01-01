//! The shared core of the pi companion app: a Crux app that turns events into effects and a view model.

#![allow(
    clippy::unsafe_derive_deserialize,
    reason = "the BoltFFI export macro adds unsafe code to types that derive Deserialize"
)]

boltffi::scaffolding!();

mod app;
mod archive;
mod archive_list;
mod backlog;
mod backlog_view;
mod connection;
mod credentials;
mod decisions;
/// Mermaid diagrams drawn to PNG.
pub mod diagram;
mod effect;
mod effects;
/// The `BoltFFI` entry points the iOS shell calls.
pub mod ffi;
mod header;
mod images;
mod items;
/// Markdown parsing and code highlighting for assistant replies.
pub mod markdown;
mod mcp_waits;
mod merge_queue;
mod mirror;
mod notification_answers;
mod pause;
mod queue;
mod runs;
mod uploads;
mod view;
mod viewer;
mod waiting;

pub use app::{Model, RemoteCore};
pub use connection::{CloseRule, RELAY_CLOSE_RULES};
pub use crux_core::Core;
pub use effects::*;
pub use view::*;
