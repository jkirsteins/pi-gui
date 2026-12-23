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

#[test]
fn a_pick_sends_its_command_and_waits_for_the_desktops_answer() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &first_snapshot());
    open(&mut shell, "P1:t1");
    shell.deliver(&mut desktop, &options("P1:t1"));
    desktop.read(&shell);

    shell.send(Event::PickThreadModel {
        provider: "anthropic".into(),
        model: "claude-b".into(),
    });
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
    let composer = shell.view().thread.expect("open").composer;
    assert!(composer.pending && !composer.can_pick);

    shell.send(pick_thinking("high"));
    assert!(commands(&mut desktop, &shell).is_empty());

    shell.deliver(&mut desktop, &result("c1", None));
    assert!(listed(&shell).2);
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

    shell.deliver(&mut desktop, &result("c2", Some("Unknown thinking level.")));
    let composer = shell.view().thread.expect("open").composer;
    assert_eq!(composer.error.as_deref(), Some("Unknown thinking level."));
    assert!(composer.can_pick);

    let mut running = change(2, 1);
    running.threads = vec![thread("P1:t1", "P1", "One", ThreadStatus::Running)];
    shell.deliver(&mut desktop, &Message::StateChange(running));
    desktop.read(&shell);
    assert!(!listed(&shell).2);
    shell.send(pick_thinking("low"));
    assert!(commands(&mut desktop, &shell).is_empty());
}
