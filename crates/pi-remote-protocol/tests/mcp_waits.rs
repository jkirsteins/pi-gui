//! Tests for the MCP waits of protocol version 17.

use pi_remote_protocol::{
    MCP_WAITS_SINCE_VERSION, McpSignInLink, McpWait, McpWaitAction, McpWaitState, Message,
    RedirectUrl, SUPPORTED_VERSIONS, StateChange, StateSnapshot, ThreadAction,
};
use serde::{Serialize, de::DeserializeOwned};

const REDIRECTED: &str = "http://127.0.0.1:5000/callback?code=c0de&state=s1";

/// The exact JSON of a value, which must parse back equal.
fn json<T: Serialize + DeserializeOwned + PartialEq + std::fmt::Debug>(value: &T) -> String {
    let text = serde_json::to_string(value).unwrap();
    assert_eq!(&serde_json::from_str::<T>(&text).unwrap(), value, "{text}");
    text
}

fn finish_sign_in() -> ThreadAction {
    ThreadAction::Mcp {
        wait: "m1".into(),
        action: McpWaitAction::FinishSignIn {
            redirect: RedirectUrl(REDIRECTED.into()),
        },
    }
}

fn snapshot(mcp_waits: Vec<McpWait>) -> StateSnapshot {
    StateSnapshot {
        seq: 1,
        projects: Vec::new(),
        threads: Vec::new(),
        transcript: None,
        cards: Vec::new(),
        mcp_waits,
        queue: Vec::new(),
        merge_queue: Vec::new(),
        limits: Vec::new(),
        intent: None,
        workflow: None,
    }
}

#[test]
fn mcp_waits_and_their_actions_have_the_documented_json() {
    let waiting = McpWait {
        id: "m1".into(),
        server: "github".into(),
        state: McpWaitState::SignInOpen,
        error: None,
        sign_in: Some(McpSignInLink {
            url: "https://a.test/authorize?state=s1".into(),
            redirect: "http://127.0.0.1:5000/callback".into(),
        }),
    };
    assert_eq!(
        json(&waiting),
        r#"{"id":"m1","server":"github","state":"sign_in_open","sign_in":{"url":"https://a.test/authorize?state=s1","redirect":"http://127.0.0.1:5000/callback"}}"#
    );
    assert_eq!(
        json(&McpWait {
            id: "m2".into(),
            server: "down".into(),
            state: McpWaitState::Failed,
            error: Some("refused".into()),
            sign_in: None,
        }),
        r#"{"id":"m2","server":"down","state":"failed","error":"refused"}"#
    );
    assert_eq!(
        json(&ThreadAction::Mcp {
            wait: "m1".into(),
            action: McpWaitAction::SignIn,
        }),
        r#"{"type":"mcp","content":{"wait":"m1","action":{"type":"sign_in"}}}"#
    );
    assert_eq!(
        json(&finish_sign_in()),
        r#"{"type":"mcp","content":{"wait":"m1","action":{"type":"finish_sign_in","content":{"redirect":"http://127.0.0.1:5000/callback?code=c0de&state=s1"}}}}"#
    );

    assert!(!json(&snapshot(Vec::new())).contains("mcp_waits"));
    assert!(json(&snapshot(vec![waiting])).contains(r#""mcp_waits":[{"id":"m1""#));
    let change = StateChange {
        seq: 2,
        base: 1,
        projects: None,
        threads: Vec::new(),
        removed_threads: Vec::new(),
        thread_order: None,
        transcript: None,
        cards: None,
        mcp_waits: Some(Vec::new()),
        queue: None,
        merge_queue: None,
        limits: None,
        intent: None,
        workflow: None,
    };
    assert!(json(&change).contains(r#""mcp_waits":[]"#));

    const { assert!(SUPPORTED_VERSIONS.min <= 17 && SUPPORTED_VERSIONS.max >= 17) };
    assert_eq!(MCP_WAITS_SINCE_VERSION, 17);
}

#[test]
fn the_debug_text_of_a_message_hides_the_redirect() {
    let message = Message::Command {
        id: "c1".into(),
        thread: "w:t".into(),
        action: finish_sign_in(),
    };
    for text in [format!("{message:?}"), format!("{message:#?}")] {
        assert!(!text.contains("c0de"), "{text}");
        assert!(!text.contains("callback"), "{text}");
        assert!(text.contains("RedirectUrl"), "{text}");
    }
}
