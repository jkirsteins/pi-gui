//! Tests for the `archive` thread action.

use pi_remote_protocol::{Message, ThreadAction};

#[test]
fn archive_command_has_the_documented_json() {
    let message = Message::Command {
        id: "c1".into(),
        thread: "t".into(),
        action: ThreadAction::Archive,
    };
    let json = serde_json::to_string(&message).unwrap();
    assert_eq!(
        json,
        r#"{"type":"command","content":{"id":"c1","thread":"t","action":{"type":"archive"}}}"#
    );
    assert_eq!(serde_json::from_str::<Message>(&json).unwrap(), message);
}
