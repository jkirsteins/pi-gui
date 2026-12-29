//! Tests for the open thread's model options and picks of protocol version 7.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn first_snapshot() -> Message {
    snapshot(
        1,
        vec![project("P1", "P1")],
        vec![
            thread("P1:t1", "P1", "One", ThreadStatus::Idle),
            thread("P1:t2", "P1", "Two", ThreadStatus::Idle),
        ],
        None,
    )
}

fn choice(model: &str, label: &str) -> ModelChoice {
    ModelChoice {
        provider: "anthropic".into(),
        model: model.into(),
        label: label.into(),
    }
}

fn options(thread: &str) -> Message {
    Message::ThreadModelOptions {
        thread: thread.into(),
        models: vec![
            choice("claude-x", "Claude X"),
            choice("claude-b", "Claude B"),
        ],
        thinking_levels: vec!["low".into(), "high".into()],
    }
}

fn requests(desktop: &mut FakeDesktop, shell: &Shell) -> Vec<String> {
    desktop
        .read_all(shell)
        .into_iter()
        .filter_map(|m| match m {
            Message::ThreadModelOptionsRequest { thread } => Some(thread),
            _ => None,
        })
        .collect()
}

fn open(shell: &mut Shell, thread: &str) {
    shell.send(Event::OpenThread {
        thread: thread.into(),
    });
}

fn listed(shell: &Shell) -> (Vec<String>, Vec<String>, bool) {
    let composer = shell.view().thread.expect("an open thread").composer;
    (
        composer.models.iter().map(|m| m.model.clone()).collect(),
        composer.thinking_levels,
        composer.can_pick,
    )
}

fn strings(items: &[&str]) -> Vec<String> {
    items.iter().map(|s| (*s).to_owned()).collect()
}

#[test]
fn thread_model_options_follow_the_open_thread() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &first_snapshot());
    desktop.read(&shell);

    open(&mut shell, "P1:t1");
    assert_eq!(requests(&mut desktop, &shell), vec!["P1:t1".to_owned()]);
    assert_eq!(listed(&shell), (vec![], vec![], false));
    shell.deliver(&mut desktop, &options("P1:t1"));
    assert_eq!(
        listed(&shell),
        (
            strings(&["claude-x", "claude-b"]),
            strings(&["low", "high"]),
            true
        )
    );
    let view = shell.view().thread.expect("open").composer;
    assert_eq!(view.models[0].provider, "anthropic");
    assert_eq!(view.models[0].label, "Claude X");

    open(&mut shell, "P1:t2");
    shell.deliver(&mut desktop, &options("P1:t1"));
    assert_eq!(requests(&mut desktop, &shell), vec!["P1:t2".to_owned()]);
    assert_eq!(listed(&shell), (vec![], vec![], false));

    shell.closed(1006);
    shell.advance(500);
    let mut older = desktop.restarted();
    older.versions = VersionRange { min: 1, max: 6 };
    assert_eq!(shell.connect_and_handshake(&mut older), Ok(false));
    older.read(&shell);
    shell.deliver(&mut older, &first_snapshot());
    assert!(requests(&mut older, &shell).is_empty());
    assert_eq!(listed(&shell), (vec![], vec![], false));
    shell.deliver(&mut older, &options("P1:t2"));
    assert_eq!(listed(&shell), (vec![], vec![], false));
}

fn commands(desktop: &mut FakeDesktop, shell: &Shell) -> Vec<(String, String, ThreadAction)> {
    desktop
        .read(shell)
        .into_iter()
        .filter_map(|m| match m {
            Message::Command { id, thread, action } => Some((id, thread, action)),
            _ => None,
        })
        .collect()
}

fn result(id: &str, error: Option<&str>) -> Message {
    Message::CommandResult {
        id: id.into(),
        ok: error.is_none(),
        error: error.map(str::to_owned),
        thread: None,
        run: None,
    }
}

fn pick_thinking(level: &str) -> Event {
    Event::PickThreadThinking {
        level: level.into(),
    }
}

fn pick_model(model: &str) -> Event {
    Event::PickThreadModel {
        provider: "anthropic".into(),
        model: model.into(),
    }
}

/// T1 open and idle with the model "anthropic:claude-x" and the level "low", options listed.
fn picking() -> (FakeDesktop, Shell) {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    let mut snapshot = first_snapshot();
    if let Message::StateSnapshot(state) = &mut snapshot {
        state.threads[0] = summary("One", "claude-x", "low");
    }
    shell.deliver(&mut desktop, &snapshot);
    open(&mut shell, "P1:t1");
    shell.deliver(&mut desktop, &options("P1:t1"));
    desktop.read(&shell);
    (desktop, shell)
}

fn summary(title: &str, model: &str, level: &str) -> ThreadSummary {
    let mut summary = thread("P1:t1", "P1", title, ThreadStatus::Idle);
    summary.model = Some(format!("anthropic:{model}"));
    summary.thinking_level = Some(level.into());
    summary
}

fn publish(desktop: &mut FakeDesktop, shell: &mut Shell, seq: u32, summary: ThreadSummary) {
    let mut update = change(seq, seq - 1);
    update.threads = vec![summary];
    shell.deliver(desktop, &Message::StateChange(update));
}

fn composer(shell: &Shell) -> ComposerView {
    shell.view().thread.expect("an open thread").composer
}

fn shown(shell: &Shell) -> (String, String) {
    let composer = composer(shell);
    (
        composer.model.unwrap_or_default(),
        composer.thinking_level.unwrap_or_default(),
    )
}

fn values(model: &str, level: &str) -> (String, String) {
    (format!("anthropic:{model}"), level.into())
}

#[test]
fn a_pick_shows_at_once_and_a_refused_pick_shows_the_old_value() {
    let (mut desktop, mut shell) = picking();

    shell.send(pick_model("claude-b"));
    assert_eq!(
        commands(&mut desktop, &shell),
        vec![(
            "c1".to_owned(),
            "P1:t1".to_owned(),
            ThreadAction::SetModel {
                provider: "anthropic".into(),
                model: "claude-b".into()
            }
        )]
    );
    assert_eq!(shown(&shell), values("claude-b", "low"));
    assert!(!composer(&shell).pending && composer(&shell).can_pick);

    shell.send(pick_thinking("high"));
    assert_eq!(
        commands(&mut desktop, &shell),
        vec![(
            "c2".to_owned(),
            "P1:t1".to_owned(),
            ThreadAction::SetThinkingLevel {
                level: "high".into()
            }
        )]
    );
    assert_eq!(shown(&shell), values("claude-b", "high"));

    shell.deliver(&mut desktop, &result("c2", Some("Unknown thinking level.")));
    assert_eq!(shown(&shell), values("claude-b", "low"));
    assert_eq!(
        composer(&shell).error.as_deref(),
        Some("Unknown thinking level.")
    );

    shell.closed(1006);
    assert_eq!(shown(&shell), values("claude-x", "low"));
    assert_eq!(
        composer(&shell).error.as_deref(),
        Some("Not confirmed: the connection was lost.")
    );

    shell.advance(500);
    let mut desktop = desktop.restarted();
    shell.connect_and_handshake(&mut desktop).expect("connects");
    let mut snapshot = first_snapshot();
    if let Message::StateSnapshot(state) = &mut snapshot {
        state.threads[0] = summary("One", "claude-x", "low");
    }
    shell.deliver(&mut desktop, &snapshot);
    shell.deliver(&mut desktop, &options("P1:t1"));
    let mut running = summary("One", "claude-x", "low");
    running.status = ThreadStatus::Running;
    publish(&mut desktop, &mut shell, 2, running);
    desktop.read(&shell);
    assert!(!composer(&shell).can_pick);
    shell.send(pick_thinking("high"));
    assert!(commands(&mut desktop, &shell).is_empty());
}

#[test]
fn an_accepted_pick_never_flips_back_before_the_state_change() {
    let (mut desktop, mut shell) = picking();

    shell.send(pick_model("claude-b"));
    shell.deliver(&mut desktop, &result("c1", None));
    assert_eq!(shown(&shell), values("claude-b", "low"));
    publish(
        &mut desktop,
        &mut shell,
        2,
        summary("New title", "claude-x", "low"),
    );
    assert_eq!(shown(&shell), values("claude-b", "low"));
    publish(
        &mut desktop,
        &mut shell,
        3,
        summary("New title", "claude-b", "low"),
    );
    assert_eq!(shown(&shell), values("claude-b", "low"));
    publish(
        &mut desktop,
        &mut shell,
        4,
        summary("New title", "claude-x", "low"),
    );
    assert_eq!(shown(&shell), values("claude-x", "low"));

    shell.send(pick_thinking("high"));
    shell.deliver(&mut desktop, &result("c2", None));
    shell.advance(1999);
    assert_eq!(shown(&shell), values("claude-x", "high"));
    shell.advance(1);
    assert_eq!(shown(&shell), values("claude-x", "low"));
    shell.send(pick_thinking("medium"));
    shell.send(pick_thinking("high"));
    shell.deliver(&mut desktop, &result("c3", None));
    shell.deliver(&mut desktop, &result("c4", None));
    for (seq, level, expected) in [
        (5, "medium", "high"),
        (6, "high", "high"),
        (7, "low", "low"),
    ] {
        publish(
            &mut desktop,
            &mut shell,
            seq,
            summary("New title", "claude-x", level),
        );
        assert_eq!(shown(&shell), values("claude-x", expected));
    }
}
