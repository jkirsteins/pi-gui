//! Tests for large images of protocol version 18.

use pi_remote_protocol::*;

fn round_trip(message: &Message, json: &str) {
    assert_eq!(serde_json::to_string(message).unwrap(), json);
    assert_eq!(&serde_json::from_str::<Message>(json).unwrap(), message);
}

#[test]
fn the_large_flag_has_the_documented_json() {
    let request = |large| Message::ImageRequest {
        thread: "t".into(),
        image: ImageSource::File {
            path: "/tmp/a.gif".into(),
        },
        offset: 0,
        attempt: 1,
        large,
    };
    round_trip(
        &request(false),
        r#"{"type":"image_request","content":{"thread":"t","image":{"type":"file","content":{"path":"/tmp/a.gif"}},"offset":0,"attempt":1}}"#,
    );
    round_trip(
        &request(true),
        r#"{"type":"image_request","content":{"thread":"t","image":{"type":"file","content":{"path":"/tmp/a.gif"}},"offset":0,"attempt":1,"large":true}}"#,
    );
    assert!((SUPPORTED_VERSIONS.min..=SUPPORTED_VERSIONS.max).contains(&18));
    assert_eq!(LARGE_IMAGES_SINCE_VERSION, 18);
}
