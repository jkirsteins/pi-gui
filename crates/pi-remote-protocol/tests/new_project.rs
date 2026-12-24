//! Tests for the New project messages of protocol version 11.
use pi_remote_protocol::*;

fn round_trip(value: &Message, json: &str) {
    assert_eq!(serde_json::to_string(value).unwrap(), json);
    assert_eq!(&serde_json::from_str::<Message>(json).unwrap(), value);
}

#[test]
fn new_project_messages_have_the_documented_json() {
    round_trip(
        &Message::NewProjectOptionsRequest,
        r#"{"type":"new_project_options_request"}"#,
    );
    round_trip(
        &Message::NewProjectOptions {
            folders: vec![
                BaseFolder {
                    path: "/Users/a/Projects".into(),
                    projects: vec!["pi-gui".into(), "site".into()],
                    project_count: 2,
                },
                BaseFolder {
                    path: "/Users/a/work".into(),
                    projects: vec![],
                    project_count: 0,
                },
            ],
        },
        r#"{"type":"new_project_options","content":{"folders":[{"path":"/Users/a/Projects","projects":["pi-gui","site"],"project_count":2},{"path":"/Users/a/work"}]}}"#,
    );
    round_trip(
        &Message::NewProjectOptions { folders: vec![] },
        r#"{"type":"new_project_options","content":{}}"#,
    );
    round_trip(
        &Message::CreateProject {
            id: "s-x".into(),
            base_folder: "/Users/a/Projects".into(),
            name: "my-app".into(),
            text: "A todo app".into(),
        },
        r#"{"type":"create_project","content":{"id":"s-x","base_folder":"/Users/a/Projects","name":"my-app","text":"A todo app"}}"#,
    );
    for bad in [
        r#"{"type":"create_project","content":{"id":"s-x","base_folder":"/a","text":"t"}}"#,
        r#"{"type":"create_project","content":{"id":"s-x","base_folder":"/a","name":"n","text":7}}"#,
    ] {
        assert!(serde_json::from_str::<Message>(bad).is_err());
    }
}
