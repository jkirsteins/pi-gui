//! Tests for answers chosen on a phone notification.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn answer(shell: &mut Shell, id: &str, thread: &str, card: &str, option: u32) {
    shell.send(Event::NotificationAnswer {
        id: id.into(),
        thread: thread.into(),
        card: card.into(),
        option,
    });
}

/// The commands the desktop reads, as (id, thread, action).
fn commands(desktop: &mut FakeDesktop, shell: &Shell) -> Vec<(String, String, ThreadAction)> {
    desktop
        .read(shell)
        .into_iter()
        .filter_map(|message| match message {
            Message::Command { id, thread, action } => Some((id, thread, action)),
            _ => None,
        })
        .collect()
}

fn answer_action(card: &str, option: u32) -> ThreadAction {
    ThreadAction::Answer {
        card: card.into(),
        option: Some(option),
        text: None,
    }
}

fn result(shell: &mut Shell, desktop: &mut FakeDesktop, id: &str, ok: bool, error: Option<&str>) {
    shell.deliver(
        desktop,
        &Message::CommandResult {
            id: id.into(),
            ok,
            error: error.map(str::to_owned),
            thread: None,
            run: None,
        },
    );
}

fn outcome(id: &str, error: Option<&str>) -> NotificationOutcome {
    NotificationOutcome {
        id: id.into(),
        error: error.map(str::to_owned),
    }
}

#[test]
fn a_notification_answer_goes_over_a_fresh_session_on_a_cold_launch_and_while_online() {
    let mut desktop = FakeDesktop::new();
    let stored = paired_online(&mut desktop)
        .store
        .clone()
        .expect("credentials are stored");
    let mut desktop = desktop.restarted();

    let mut shell = Shell::with_store(Some(stored));
    answer(&mut shell, "n1", "w1:l", "r1", 1);
    shell.send(Event::Start);
    assert_eq!(shell.connect_and_handshake(&mut desktop), Ok(false));
    let sent = commands(&mut desktop, &shell);
    assert_eq!(sent.len(), 1);
    assert_eq!(sent[0].1, "w1:l");
    assert_eq!(sent[0].2, answer_action("r1", 1));
    assert!(shell.log.outcomes.is_empty());
    result(&mut shell, &mut desktop, &sent[0].0, true, None);
    assert_eq!(shell.log.outcomes, vec![outcome("n1", None)]);

    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    let connects = shell.log.connects.len();
    let old_conn = shell.log.connects.last().expect("a connect").0;
    answer(&mut shell, "n2", "w1:a", "r2", 0);
    assert!(shell.log.closes.contains(&old_conn));
    assert_eq!(shell.log.connects.len(), connects + 1);
    assert!(commands(&mut desktop, &shell).is_empty());
    assert_eq!(shell.connect_and_handshake(&mut desktop), Ok(false));
    let second = commands(&mut desktop, &shell);
    assert_eq!(second.len(), 1);
    assert_eq!(second[0].1, "w1:a");
    assert_eq!(second[0].2, answer_action("r2", 0));

    answer(&mut shell, "n3", "w1:a", "r3", 2);
    assert_eq!(shell.log.connects.len(), connects + 1);
    let third = commands(&mut desktop, &shell);
    assert_eq!(third.len(), 1);
    assert_eq!(third[0].2, answer_action("r3", 2));
    result(&mut shell, &mut desktop, &second[0].0, true, None);
    result(&mut shell, &mut desktop, &third[0].0, true, None);
    assert_eq!(
        shell.log.outcomes,
        vec![outcome("n2", None), outcome("n3", None)]
    );

    answer(&mut shell, "n4", "w1:a", "r4", 1);
    assert_eq!(shell.log.connects.len(), connects + 2);
    assert!(commands(&mut desktop, &shell).is_empty());
}

#[test]
fn a_notification_answer_that_does_not_land_reports_why() {
    let reconnect = |id: &str| {
        let mut desktop = FakeDesktop::new();
        let mut shell = paired_online(&mut desktop);
        answer(&mut shell, id, "w1:a", "r1", 1);
        (shell, desktop)
    };

    let (mut shell, mut desktop) = reconnect("n1");
    assert_eq!(shell.connect_and_handshake(&mut desktop), Ok(false));
    let sent = commands(&mut desktop, &shell);
    assert_eq!(sent.len(), 1);
    result(
        &mut shell,
        &mut desktop,
        &sent[0].0,
        false,
        Some("Answered on the desktop: Not yet"),
    );
    assert_eq!(
        shell.log.outcomes,
        vec![outcome("n1", Some("Answered on the desktop: Not yet"))]
    );

    let (mut shell, mut desktop) = reconnect("n2");
    shell.socket(SocketEvent::Opened);
    shell.presence(false);
    assert_eq!(
        shell.log.outcomes,
        vec![outcome("n2", Some("The desktop is offline."))]
    );
    assert!(commands(&mut desktop, &shell).is_empty());
    shell.advance(60_000);
    assert_eq!(shell.log.outcomes.len(), 1);

    let (mut shell, _desktop) = reconnect("n3");
    shell.socket(SocketEvent::Opened);
    shell.advance(19_999);
    assert!(shell.log.outcomes.is_empty());
    shell.advance(1);
    assert_eq!(
        shell.log.outcomes,
        vec![outcome("n3", Some("The desktop did not answer in time."))]
    );
    shell.advance(60_000);
    assert_eq!(shell.log.outcomes.len(), 1);

    let (mut shell, mut desktop) = reconnect("n4");
    assert_eq!(shell.connect_and_handshake(&mut desktop), Ok(false));
    assert_eq!(commands(&mut desktop, &shell).len(), 1);
    shell.closed(1006);
    assert_eq!(
        shell.log.outcomes,
        vec![outcome(
            "n4",
            Some("The connection closed before the desktop confirmed the answer.")
        )]
    );
    shell.advance(60_000);
    assert_eq!(shell.log.outcomes.len(), 1);

    let mut shell = Shell::new();
    answer(&mut shell, "n5", "w1:a", "r1", 1);
    shell.send(Event::Start);
    assert_eq!(
        shell.log.outcomes,
        vec![outcome("n5", Some("This phone is not paired."))]
    );
    assert!(shell.log.connects.is_empty() && shell.log.closes.is_empty());
    assert!(shell.log.texts.is_empty() && shell.log.binaries.is_empty());
    shell.advance(60_000);
    assert_eq!(shell.log.outcomes.len(), 1);
}
