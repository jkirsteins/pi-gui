//! The id of a message the user sends.

use std::fmt::Write as _;

/// `m-` and the 32 lowercase hex characters of 16 random bytes the surface gives.
#[must_use]
pub fn message_id(random: [u8; 16]) -> String {
    let mut id = String::from("m-");
    for byte in random {
        // Writing to a `String` cannot fail.
        let _ = write!(id, "{byte:02x}");
    }
    id
}
