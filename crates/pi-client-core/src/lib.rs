//! The client state the desktop window and the phone share: the open transcript, drafts, outgoing
//! messages and composer state. It has no dependencies, so it builds for every target.

pub mod composer;
pub mod drafts;
pub mod outgoing;
pub mod thread_cache;
pub mod transcript;

#[cfg(feature = "testing")]
pub mod testing;
