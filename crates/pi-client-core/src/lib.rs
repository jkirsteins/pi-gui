//! The client state the desktop window and the phone share: the open transcript, drafts, outgoing
//! messages and composer state. It has no dependencies, so it builds for every target.

pub mod card_answers;
pub mod composer;
pub mod drafts;
pub mod events;
pub mod image_paths;
pub mod merge_queue;
pub mod message_id;
pub mod outgoing;
pub mod pending_values;
pub mod picker;
pub mod queue_changes;
pub mod stops;
pub mod thread_actions;
pub mod thread_cache;
pub mod thread_cards;
pub mod thread_list;
pub mod thread_marks;
pub mod thread_tree;
pub mod transcript;
pub mod usage;
pub mod viewport;
pub mod workflow_order;

#[cfg(feature = "testing")]
pub mod testing;
