//! Tests for the provider limit lines in the banner.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn line(tone: LimitTone, title: &str, detail: &str) -> LimitLine {
    LimitLine {
        tone,
        title: title.into(),
        detail: detail.into(),
    }
}

fn with_limits(seq: u32, limits: Vec<LimitLine>) -> Message {
    Message::StateSnapshot(StateSnapshot {
        seq,
        projects: vec![project("p", "P")],
        threads: vec![thread("t", "p", "T", ThreadStatus::Idle)],
        transcript: None,
        cards: Vec::new(),
        mcp_waits: Vec::new(),
        queue: Vec::new(),
        merge_queue: Vec::new(),
        limits,
        intent: None,
        workflow: None,
    })
}

fn limit_change(seq: u32, base: u32, limits: Vec<LimitLine>) -> Message {
    Message::StateChange(StateChange {
        limits: Some(limits),
        intent: None,
        workflow: None,
        ..change(seq, base)
    })
}

fn lines() -> Vec<LimitLine> {
    vec![
        line(
            LimitTone::Error,
            "Claude limit reached",
            "Back at 17:00 (in 2 hr 15 min).",
        ),
        line(
            LimitTone::Warning,
            "ChatGPT extra usage is billed",
            "Responses cost money beyond your plan.",
        ),
    ]
}

#[test]
fn limit_lines_show_in_the_banner_while_online() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &with_limits(1, lines()));

    let banner = shell.view().banner;
    assert_eq!(banner.title, "Claude limit reached");
    assert_eq!(banner.tone, BannerTone::Error);
    assert_eq!(
        banner.detail.as_deref(),
        Some("Back at 17:00 (in 2 hr 15 min). Also: ChatGPT extra usage is billed.")
    );

    shell.presence(false);
    assert_eq!(shell.view().banner.title, "Desktop offline");

    let mut restarted = desktop.restarted();
    shell.presence(true);
    assert_eq!(shell.handshake(&mut restarted), Ok(false));
    restarted.read(&shell);
    shell.deliver(&mut restarted, &with_limits(1, lines()));
    assert_eq!(shell.view().banner.title, "Claude limit reached");

    shell.deliver(&mut restarted, &limit_change(2, 1, Vec::new()));
    assert_eq!(shell.view().banner.title, "Online");
    assert_eq!(shell.view().banner.tone, BannerTone::Good);

    let json = r#"{"seq":3,"projects":[],"threads":[]}"#;
    let decoded: StateSnapshot = serde_json::from_str(json).expect("decodes");
    assert!(decoded.limits.is_empty());
}
