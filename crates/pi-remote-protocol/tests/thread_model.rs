//! Tests for the thread model messages of protocol version 7.

use pi_remote_protocol::*;

fn round_trip<T>(value: &T, json: &str)
where
    T: serde::Serialize + serde::de::DeserializeOwned + PartialEq + std::fmt::Debug,
{
    assert_eq!(serde_json::to_string(value).unwrap(), json);
    assert_eq!(&serde_json::from_str::<T>(json).unwrap(), value);
}

#[test]
fn thread_model_options_and_picks_have_the_documented_json() {
    round_trip(
        &Message::ThreadModelOptionsRequest {
            thread: "t1".into(),
        },
        r#"{"type":"thread_model_options_request","content":{"thread":"t1"}}"#,
    );
    round_trip(
        &Message::ThreadModelOptions {
            thread: "t1".into(),
            models: vec![ModelChoice {
                provider: "anthropic".into(),
                model: "claude-x".into(),
                label: "Claude X".into(),
            }],
            thinking_levels: vec!["low".into(), "high".into()],
        },
        r#"{"type":"thread_model_options","content":{"thread":"t1","models":[{"provider":"anthropic","model":"claude-x","label":"Claude X"}],"thinking_levels":["low","high"]}}"#,
    );
    round_trip(
        &Message::ThreadModelOptions {
            thread: "t1".into(),
            models: vec![],
            thinking_levels: vec![],
        },
        r#"{"type":"thread_model_options","content":{"thread":"t1"}}"#,
    );
    round_trip(
        &Message::Command {
            id: "c1".into(),
            thread: "t1".into(),
            action: ThreadAction::SetModel {
                provider: "anthropic".into(),
                model: "claude-x".into(),
            },
        },
        r#"{"type":"command","content":{"id":"c1","thread":"t1","action":{"type":"set_model","content":{"provider":"anthropic","model":"claude-x"}}}}"#,
    );
    round_trip(
        &Message::Command {
            id: "c2".into(),
            thread: "t1".into(),
            action: ThreadAction::SetThinkingLevel {
                level: "high".into(),
            },
        },
        r#"{"type":"command","content":{"id":"c2","thread":"t1","action":{"type":"set_thinking_level","content":{"level":"high"}}}}"#,
    );
}
