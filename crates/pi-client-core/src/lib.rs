//! The client state the desktop window and the phone share: the open transcript, drafts, outgoing
//! messages and composer state. It has no dependencies, so it builds for every target.

pub mod composer;
pub mod drafts;
pub mod merge_queue;
pub mod message_id;
pub mod outgoing;
pub mod pending_values;
pub mod thread_cache;
pub mod transcript;
pub mod usage;
pub mod viewport;

#[cfg(feature = "testing")]
pub mod testing;
