//! Tests for how the phone comes back after a desktop sleep, a relay redeploy, a network switch and a long time in the background.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

const NONCE: &str = "CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC";

fn attested() -> AttestOutput {
    AttestOutput::Attested {
        key: vec![7; 32],
        attestation: vec![1, 2, 3],
    }
}

fn t_snapshot(seq: u32, title: &str) -> Message {
    snapshot(
        seq,
        vec![project("p", "P")],
        vec![thread("t", "p", "T", ThreadStatus::Idle)],
        Some(page("t", 0, vec![entry(0, EntryKind::User, title, false)])),
    )
}

/// A paired core, online, with thread T open and a first snapshot. With `attested` it pairs with an App Attest key.
fn online_with_t(attested_key: bool) -> (Shell, FakeDesktop) {
    let mut desktop = FakeDesktop::new();
    let mut shell = if attested_key {
        let mut shell = Shell::new();
        shell.send(Event::Start);
        let code = desktop.pairing_code(5, 61_000);
        shell.send(Event::Pair { code, name: None });
        shell.socket(SocketEvent::Opened);
        shell.challenge(NONCE);
        shell.attested(attested());
        shell.presence(true);
        assert_eq!(shell.handshake(&mut desktop), Ok(true));
        desktop.read(&shell);
        shell
    } else {
        paired_online(&mut desktop)
    };
    shell.send(Event::OpenThread { thread: "t".into() });
    desktop.read(&shell);
    shell.deliver(&mut desktop, &t_snapshot(1, "first"));
    (shell, desktop)
}

/// Advances fake time in 100 ms steps until `done` holds; panics when it does not hold after `limit_ms`.
fn advance_until(shell: &mut Shell, limit_ms: u64, done: impl Fn(&Shell) -> bool) {
    let mut spent = 0;
    while !done(shell) {
        assert!(spent < limit_ms, "not done after {limit_ms} ms");
        shell.advance(100);
        spent += 100;
    }
}

fn closed_current(shell: &Shell) -> bool {
    let conn = shell.log.connects.last().expect("a connect").0;
    shell.log.closes.contains(&conn)
}

/// Runs the handshake after `online` presence and checks the scenario's "back online".
fn back_online(shell: &mut Shell, desktop: &mut FakeDesktop, saves: usize, title: &str) {
    assert_eq!(shell.handshake(desktop), Ok(false));
    assert_eq!(shell.state(), ConnectionView::Online);
    assert_eq!(
        desktop.read(shell),
        vec![Message::Subscribe {
            thread: Some("t".into())
        }]
    );
    shell.deliver(desktop, &t_snapshot(1, title));
    let view = shell.view();
    assert!(!view.stale);
    assert_eq!(view.thread.unwrap().entries.last().unwrap().text, title);
    assert_eq!(shell.saves(), saves);
}

#[test]
fn after_mac_sleep_and_wake_the_phone_handshakes_again() {
    let (mut shell, desktop) = online_with_t(false);
    let saves = shell.saves();
    let closes = shell.log.closes.len();
    shell.presence(false);
    let view = shell.view();
    assert_eq!(view.connection, ConnectionView::DesktopOffline);
    assert!(view.stale);
    assert_eq!(view.thread.unwrap().entries.len(), 1);
    assert_eq!(shell.log.closes.len(), closes);
    shell.presence(true);
    back_online(&mut shell, &mut desktop.restarted(), saves, "after wake");

    let (mut shell, desktop) = online_with_t(false);
    let saves = shell.saves();
    shell.presence(true);
    back_online(&mut shell, &mut desktop.restarted(), saves, "after wake");
}

#[test]
fn after_a_relay_redeploy_the_phone_reconnects_and_asserts() {
    let (mut shell, desktop) = online_with_t(true);
    let saves = shell.saves();
    let connects = shell.log.connects.len();
    let url = shell.log.connects[0].1.clone();
    shell.closed(1001);
    let view = shell.view();
    assert_eq!(view.connection, ConnectionView::Reconnecting { attempt: 1 });
    assert!(view.stale);
    assert_eq!(view.thread.unwrap().entries.len(), 1);
    shell.advance(499);
    assert_eq!(
        shell.log.connects.len(),
        connects,
        "no connect before 500 ms"
    );
    shell.advance(1);
    assert_eq!(shell.log.connects.len(), connects + 1);
    assert_eq!(shell.log.connects.last().unwrap().1, url);
    shell.socket(SocketEvent::Opened);
    shell.challenge(NONCE);
    assert_eq!(shell.log.attests.len(), 2);
    assert!(matches!(
        shell.log.attests[0],
        AttestOperation::Attest { .. }
    ));
    let AttestOperation::Assert { key, .. } = &shell.log.attests[1] else {
        panic!("the core asked for no assertion");
    };
    assert_eq!(key, &vec![7u8; 32], "the assertion uses the saved key");
    shell.attested(AttestOutput::Asserted { assertion: vec![1] });
    shell.presence(false);
    assert_eq!(shell.state(), ConnectionView::DesktopOffline);
    shell.presence(true);
    back_online(&mut shell, &mut desktop.restarted(), saves, "after deploy");
}

#[test]
fn after_a_network_switch_the_phone_reconnects() {
    let (mut shell, desktop) = online_with_t(false);
    let saves = shell.saves();
    let connects = shell.log.connects.len();
    shell.closed(1006);
    shell.send(Event::NetworkChanged);
    assert_eq!(shell.log.connects.len(), connects + 1);
    shell.socket(SocketEvent::Opened);
    shell.advance(1000);
    assert_eq!(shell.log.connects.len(), connects + 1);
    shell.presence(true);
    back_online(&mut shell, &mut desktop.restarted(), saves, "after switch");

    let (mut shell, desktop) = online_with_t(false);
    let saves = shell.saves();
    let connects = shell.log.connects.len();
    shell.send(Event::NetworkChanged);
    assert_eq!(shell.log.connects.len(), connects);
    advance_until(&mut shell, 20_000, closed_current);
    advance_until(&mut shell, 1000, |s| s.log.connects.len() == connects + 1);
    shell.socket(SocketEvent::Opened);
    shell.presence(true);
    back_online(&mut shell, &mut desktop.restarted(), saves, "after switch");
}

#[test]
fn after_a_long_time_in_the_background_the_phone_reconnects() {
    let (mut shell, desktop) = online_with_t(false);
    let saves = shell.saves();
    let connects = shell.log.connects.len();
    shell.suspend(3_600_000);
    assert_eq!(shell.log.connects.len(), connects);
    shell.closed(4408);
    shell.send(Event::Foreground);
    assert_eq!(shell.log.connects.len(), connects + 1);
    shell.socket(SocketEvent::Opened);
    shell.presence(true);
    back_online(&mut shell, &mut desktop.restarted(), saves, "after a while");

    let (mut shell, desktop) = online_with_t(false);
    let saves = shell.saves();
    let connects = shell.log.connects.len();
    shell.suspend(3_600_000);
    assert_eq!(shell.log.connects.len(), connects);
    advance_until(&mut shell, 20_000, closed_current);
    advance_until(&mut shell, 1000, |s| s.log.connects.len() == connects + 1);
    shell.socket(SocketEvent::Opened);
    shell.presence(true);
    back_online(&mut shell, &mut desktop.restarted(), saves, "after a while");
}
