//! Tests for the connection: connecting, retries and the heartbeat.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn one_thread() -> Message {
    snapshot(
        0,
        vec![project("p", "P")],
        vec![thread("t", "p", "Old title", ThreadStatus::Idle)],
        None,
    )
}

fn online() -> (Shell, FakeDesktop) {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &one_thread());
    (shell, desktop)
}

#[test]
fn desktop_offline_and_back_resyncs_without_pairing() {
    let (mut shell, desktop) = online();
    let saves = shell.saves();
    let closes = shell.log.closes.len();
    shell.presence(false);
    let view = shell.view();
    assert_eq!(view.connection, ConnectionView::DesktopOffline);
    assert!(view.stale);
    assert_eq!(view.projects[0].threads[0].title, "Old title");
    assert_eq!(shell.log.closes.len(), closes, "the socket stays open");

    let mut restarted = desktop.restarted();
    shell.presence(true);
    assert_eq!(shell.state(), ConnectionView::Reconnecting { attempt: 0 });
    assert_eq!(
        shell.handshake(&mut restarted),
        Ok(false),
        "no pairing secret"
    );
    assert_eq!(shell.state(), ConnectionView::Online);
    assert_eq!(
        restarted.read(&shell),
        vec![Message::Subscribe { thread: None }]
    );
    shell.deliver(
        &mut restarted,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![thread("t", "p", "New title", ThreadStatus::Idle)],
            None,
        ),
    );
    let view = shell.view();
    assert!(!view.stale);
    assert_eq!(view.projects[0].threads[0].title, "New title");
    assert_eq!(shell.saves(), saves);
}

/// The ms of the one timer requested since `before`.
fn new_wait(shell: &Shell, before: usize) -> u32 {
    let new = &shell.log.timers[before..];
    assert_eq!(new.len(), 1, "one new timer: {new:?}");
    new[0]
}

/// Closes the current attempt with code 1006 (no heartbeat started) and returns the wait that follows.
fn fail_attempt(shell: &mut Shell) -> u32 {
    let before = shell.log.timers.len();
    shell.closed(1006);
    new_wait(shell, before)
}
#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn lost_silent_or_refused_socket_retries_with_backoff_and_jitter() {
    // waits 1 to 7, state names the attempt, retries reconnect
    let (mut shell, desktop) = online();
    let mut waits = Vec::new();
    let before = shell.log.timers.len();
    shell.closed(1006);
    waits.push(new_wait(&shell, before));
    assert_eq!(shell.state(), ConnectionView::Reconnecting { attempt: 1 });
    for attempt in 2..=7 {
        let connects = shell.log.connects.len();
        shell.advance(u64::from(*waits.last().unwrap()));
        assert_eq!(shell.log.connects.len(), connects + 1);
        waits.push(fail_attempt(&mut shell));
        assert_eq!(shell.state(), ConnectionView::Reconnecting { attempt });
    }
    assert_eq!(waits, vec![500, 1000, 2000, 4000, 8000, 15000, 15000]);

    // after an accepted handshake a new loss waits 500 ms again
    shell.advance(15000);
    shell.socket(SocketEvent::Opened);
    shell.presence(true);
    assert_eq!(shell.handshake(&mut desktop.restarted()), Ok(false));
    assert_eq!(shell.state(), ConnectionView::Online);
    assert_eq!(fail_attempt(&mut shell), 500);

    // jitter 250 gives 750 ms
    let (mut shell, _) = online();
    shell.jitter.push_back(250);
    assert_eq!(fail_attempt(&mut shell), 750);

    // foreground and a network change connect at once, and the old timer does nothing
    for event in [Event::Foreground, Event::NetworkChanged] {
        let (mut shell, _) = online();
        let wait = fail_attempt(&mut shell);
        let connects = shell.log.connects.len();
        shell.send(event);
        assert_eq!(shell.log.connects.len(), connects + 1, "connects at once");
        shell.socket(SocketEvent::Opened);
        shell.advance(u64::from(wait));
        assert_eq!(
            shell.log.connects.len(),
            connects + 1,
            "the old timer starts nothing"
        );
    }

    // heartbeat: ping on open, at 5 and 10 s, and the socket is dropped at 15 s
    let (mut shell, _) = online();
    let pings = shell.log.texts.len();
    shell.closed(1006);
    shell.advance(500);
    shell.socket(SocketEvent::Opened);
    let conn = shell.log.connects.last().unwrap().0;
    let ping_count = |shell: &Shell| {
        shell.log.texts[pings..]
            .iter()
            .filter(|t| *t == "ping")
            .count()
    };
    assert_eq!(ping_count(&shell), 1, "ping at once");
    let closes = shell.log.closes.len();
    shell.advance(4999);
    assert_eq!(ping_count(&shell), 1);
    shell.advance(1);
    assert_eq!(ping_count(&shell), 2, "ping at 5 s");
    shell.advance(5000);
    assert_eq!(ping_count(&shell), 3, "ping at 10 s");
    shell.advance(4999);
    assert_eq!(shell.log.closes.len(), closes);
    let timers = shell.log.timers.len();
    shell.advance(1);
    assert_eq!(shell.log.closes[closes..], [conn], "closed at 15 s");
    assert_eq!(ping_count(&shell), 3);
    assert_eq!(
        new_wait(&shell, timers),
        1000,
        "waits as after a lost socket"
    );
    assert!(matches!(shell.state(), ConnectionView::Reconnecting { .. }));

    // another phone holds the room (4403): in use elsewhere, keep retrying with backoff
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.send(Event::OpenThread { thread: "t".into() });
    desktop.read(&shell);
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![thread("t", "p", "T", ThreadStatus::Idle)],
            Some(page(
                "t",
                0,
                vec![entry(0, EntryKind::User, "hello", false)],
            )),
        ),
    );
    assert_eq!(fail_attempt(&mut shell), 500);
    shell.advance(500);
    shell.socket(SocketEvent::Opened);
    let before = shell.log.timers.len();
    shell.closed(4403);
    let in_use = ConnectionView::InUseElsewhere { retrying: true };
    let view = shell.view();
    assert_eq!(view.connection, in_use);
    assert!(view.stale);
    assert_eq!(view.projects[0].threads.len(), 1);
    let thread_view = view.thread.expect("the thread stays visible");
    assert_eq!(thread_view.items.len(), 1);
    let c = thread_view.composer;
    assert!(c.can_send && !(c.can_steer || c.can_queue || c.can_stop));
    assert_eq!(new_wait(&shell, before), 1000);
    let connects = shell.log.connects.len();
    shell.advance(1000);
    assert_eq!(shell.log.connects.len(), connects + 1);
    assert_eq!(shell.state(), in_use, "stays while the attempt connects");
    shell.socket(SocketEvent::Opened);
    let before = shell.log.timers.len();
    shell.closed(4403);
    assert_eq!(shell.state(), in_use);
    assert_eq!(new_wait(&shell, before), 2000);
    shell.send(Event::NetworkChanged);
    assert_eq!(shell.log.connects.len(), connects + 2, "connects at once");
    let mut desktop = desktop.restarted();
    let saves = shell.saves();
    assert_eq!(shell.connect_and_handshake(&mut desktop), Ok(false));
    assert_eq!(shell.state(), ConnectionView::Online);
    assert_eq!(shell.saves(), saves);
}

const NONCE: &str = "CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC";

fn attested() -> AttestOutput {
    AttestOutput::Attested {
        key: vec![7; 32],
        attestation: vec![1, 2, 3],
    }
}

fn pairing_shell(desktop: &mut FakeDesktop) -> Shell {
    let mut shell = Shell::new();
    shell.send(Event::Start);
    let code = desktop.pairing_code(5, 61_000);
    shell.send(Event::Pair { code, name: None });
    shell.socket(SocketEvent::Opened);
    shell.challenge(NONCE);
    shell
}

/// A core paired with an attested key.
fn paired_with_key(desktop: &mut FakeDesktop) -> Shell {
    let mut shell = pairing_shell(desktop);
    shell.attested(attested());
    shell.presence(true);
    assert_eq!(shell.handshake(desktop), Ok(true));
    desktop.read(&shell);
    shell
}

fn is_assert(operation: &AttestOperation) -> bool {
    matches!(operation, AttestOperation::Assert { .. })
}

fn quiet(shell: &mut Shell) {
    let before = (shell.log.connects.len(), shell.log.timers.len());
    shell.send(Event::Foreground);
    shell.advance(600_000);
    assert_eq!(
        (shell.log.connects.len(), shell.log.timers.len()),
        before,
        "no retry timer and no new socket"
    );
}

#[test]
fn relay_refusals_end_the_pairing_and_proof_errors_retry() {
    // (a) a paired core is refused with 4447
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_with_key(&mut desktop);
    shell.closed(4447);
    assert_eq!(shell.state(), ConnectionView::Revoked);
    assert_eq!(shell.store, None);
    quiet(&mut shell);

    // (b) and (c) a pairing core is refused with 4446 or 4445
    for code in [4446, 4445] {
        let mut desktop = FakeDesktop::new();
        let mut shell = pairing_shell(&mut desktop);
        shell.attested(attested());
        shell.closed(code);
        let view = shell.view();
        assert_eq!(view.connection, ConnectionView::Unpaired);
        assert_eq!(view.pairing_error, Some(PairingError::Refused));
        assert_eq!(shell.saves(), 0);
        assert_eq!(shell.store, None);
        quiet(&mut shell);
    }

    // (d) a paired core whose assertion is invalid retries and asserts again
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_with_key(&mut desktop);
    shell.closed(1006);
    shell.advance(500);
    shell.socket(SocketEvent::Opened);
    shell.challenge(NONCE);
    assert!(is_assert(shell.log.attests.last().unwrap()));
    shell.attested(AttestOutput::Asserted { assertion: vec![1] });
    let before = shell.log.timers.len();
    shell.closed(4443);
    assert_eq!(shell.state(), ConnectionView::Reconnecting { attempt: 2 });
    assert!(shell.log.timers.len() > before, "waits with backoff");
    shell.advance(1000);
    shell.socket(SocketEvent::Opened);
    shell.challenge(NONCE);
    assert!(is_assert(shell.log.attests.last().unwrap()));
    assert_eq!(shell.log.attests.len(), 3, "one attest, then two asserts");

    // (e) a refused attestation retries and attests again
    let mut desktop = FakeDesktop::new();
    let mut shell = pairing_shell(&mut desktop);
    shell.attested(attested());
    shell.closed(4442);
    assert_eq!(shell.state(), ConnectionView::Reconnecting { attempt: 1 });
    shell.advance(500);
    shell.socket(SocketEvent::Opened);
    shell.challenge(NONCE);
    assert_eq!(shell.log.attests.len(), 2);
    assert!(
        shell
            .log
            .attests
            .iter()
            .all(|a| matches!(a, AttestOperation::Attest { .. }))
    );

    // (f) the shell fails to attest: close, retry with backoff
    let mut desktop = FakeDesktop::new();
    let mut shell = pairing_shell(&mut desktop);
    let closes = shell.log.closes.len();
    shell.attested(AttestOutput::Failed);
    assert_eq!(shell.log.closes.len(), closes + 1);
    assert_eq!(shell.state(), ConnectionView::Reconnecting { attempt: 1 });
    let connects = shell.log.connects.len();
    shell.advance(500);
    assert_eq!(shell.log.connects.len(), connects + 1);
}

#[test]
fn the_connect_command_ends_when_its_stream_is_dropped() {
    use crux_core::App;
    let creds = paired_online(&mut FakeDesktop::new())
        .store
        .expect("stored credentials");
    let app = RemoteCore;
    let mut model = Model::default();
    let _ = app.update(Event::Start, &mut model);
    let mut cmd = app.update(Event::Loaded(Some(creds)), &mut model);
    let mut socket = None;
    for effect in cmd.effects() {
        if let Effect::Socket(request) = effect {
            socket = Some(request);
        }
    }
    let mut request = socket.expect("a connect request");
    request
        .resolve(SocketEvent::Closed { code: 1006 })
        .expect("the stream takes the event");
    let _ = cmd.events().count();
    assert!(!cmd.is_done());
    drop(request);
    assert!(cmd.is_done());
}

/// A paired core, online, with the idle or running thread T open.
fn online_with_t(status: ThreadStatus) -> (Shell, FakeDesktop) {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.send(Event::OpenThread { thread: "t".into() });
    desktop.read(&shell);
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![thread("t", "p", "T", status)],
            Some(page("t", 0, vec![entry(0, EntryKind::User, "hi", false)])),
        ),
    );
    (shell, desktop)
}

/// The commands among the frames read, as (text, action name).
fn said(shell: &Shell, desktop: &mut FakeDesktop) -> Vec<(String, &'static str)> {
    desktop
        .read(shell)
        .into_iter()
        .filter_map(|m| match m {
            Message::Command { action, .. } => Some(match action {
                ThreadAction::Send { text, .. } => (text, "send"),
                ThreadAction::Steer { text, .. } => (text, "steer"),
                ThreadAction::Queue { text, .. } => (text, "queue"),
                other => panic!("unexpected {other:?}"),
            }),
            _ => None,
        })
        .collect()
}

fn steer(shell: &mut Shell) {
    shell.send(Event::Steer {
        text: "Use X".into(),
    });
}

fn running_t() -> Message {
    snapshot(
        1,
        vec![project("p", "P")],
        vec![thread("t", "p", "T", ThreadStatus::Running)],
        None,
    )
}

fn pings(shell: &Shell) -> usize {
    shell.log.texts.iter().filter(|t| *t == "ping").count()
}

#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn a_dead_link_is_found_in_two_seconds_and_a_live_one_stays() {
    // dead: one ping, "Checking", and after 2000 ms a new socket with no timer between
    let (mut shell, mut desktop) = online_with_t(ThreadStatus::Running);
    let before = pings(&shell);
    let conn = shell.log.connects.last().unwrap().0;
    let connects = shell.log.connects.len();
    let closes = shell.log.closes.len();
    shell.send(Event::Foreground);
    shell.advance(1000);
    shell.send(Event::NetworkChanged);
    assert_eq!(pings(&shell), before + 1);
    assert_eq!(shell.view().banner.title, "Checking");
    assert!(!shell.view().stale);
    steer(&mut shell);
    assert!(said(&shell, &mut desktop).is_empty());
    shell.advance(999);
    assert_eq!(shell.log.closes.len(), closes);
    shell.advance(1);
    assert_eq!(shell.log.closes[closes..], [conn]);
    assert_eq!(shell.log.connects.len(), connects + 1);
    assert_eq!(shell.state(), ConnectionView::Reconnecting { attempt: 1 });
    shell.socket(SocketEvent::Opened);
    shell.presence(true);
    assert_eq!(shell.handshake(&mut desktop), Ok(false));
    assert!(said(&shell, &mut desktop).is_empty());
    shell.deliver(&mut desktop, &running_t());
    assert_eq!(said(&shell, &mut desktop), [("Use X".into(), "send")]);

    // live: a pong after 500 ms ends the check
    let (mut shell, mut desktop) = online_with_t(ThreadStatus::Running);
    let closes = shell.log.closes.len();
    shell.send(Event::Foreground);
    shell.advance(1);
    steer(&mut shell);
    assert!(said(&shell, &mut desktop).is_empty());
    shell.send(Event::Steer {
        text: "Use Y".into(),
    });
    shell.advance(499);
    shell.text("pong");
    assert_eq!(shell.view().banner.title, "Online");
    let first = desktop.read(&shell);
    let [Message::Command { id, action, .. }] = first.as_slice() else {
        panic!("expected one command, got {first:?}");
    };
    assert!(
        matches!(action, ThreadAction::Steer { text, .. } if text == "Use X"),
        "{action:?}"
    );
    shell.deliver(
        &mut desktop,
        &Message::CommandResult {
            id: id.clone(),
            ok: true,
            error: None,
            thread: None,
            run: None,
        },
    );
    assert_eq!(said(&shell, &mut desktop), [("Use Y".into(), "steer")]);
    shell.advance(5000);
    assert_eq!(shell.log.closes.len(), closes);

    // only a network change: an encrypted frame ends the check, and the action is kept
    for (status, event, expected) in [
        (
            ThreadStatus::Idle,
            Event::Send { text: "A".into() },
            ("A", "send"),
        ),
        (
            ThreadStatus::Running,
            Event::Queue { text: "B".into() },
            ("B", "queue"),
        ),
    ] {
        let (mut shell, mut desktop) = online_with_t(status);
        let before = pings(&shell);
        shell.send(Event::NetworkChanged);
        assert_eq!(pings(&shell), before + 1);
        shell.send(event);
        assert!(said(&shell, &mut desktop).is_empty());
        shell.advance(500);
        shell.deliver(&mut desktop, &Message::StateChange(change(2, 1)));
        assert_eq!(shell.view().banner.title, "Online");
        assert_eq!(
            said(&shell, &mut desktop),
            [(expected.0.into(), expected.1)]
        );
    }

    // the desktop is offline: the banner stays, and the silent socket is replaced
    let (mut shell, _) = online_with_t(ThreadStatus::Idle);
    shell.presence(false);
    let connects = shell.log.connects.len();
    let closes = shell.log.closes.len();
    shell.send(Event::Foreground);
    assert_eq!(shell.view().banner.title, "Desktop offline");
    shell.advance(2000);
    assert_eq!(shell.log.closes.len(), closes + 1);
    assert_eq!(shell.log.connects.len(), connects + 1);

    // open without presence: no ping and no close
    let (mut shell, _) = online_with_t(ThreadStatus::Idle);
    shell.closed(1006);
    shell.advance(500);
    shell.socket(SocketEvent::Opened);
    let before = pings(&shell);
    let closes = shell.log.closes.len();
    shell.send(Event::NetworkChanged);
    assert_eq!(pings(&shell), before);
    shell.advance(2000);
    assert_eq!(shell.log.closes.len(), closes);
}

/// A paired core with jitter 0 whose socket was lost and is connecting again as attempt 1.
fn attempt_one() -> (Shell, FakeDesktop) {
    let (mut shell, desktop) = online_with_t(ThreadStatus::Idle);
    shell.closed(1006);
    shell.advance(500);
    assert_eq!(shell.state(), ConnectionView::Reconnecting { attempt: 1 });
    (shell, desktop)
}

fn conn_of(shell: &Shell) -> u32 {
    shell.log.connects.last().expect("a connect").0
}

fn connects_and_closes(shell: &Shell) -> (usize, usize) {
    (shell.log.connects.len(), shell.log.closes.len())
}

#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn a_stuck_attempt_ends_after_ten_seconds_or_at_a_network_change() {
    // a silent attempt is closed at 10000 ms and retried with the normal wait
    let (mut shell, _) = attempt_one();
    let conn = conn_of(&shell);
    let (connects, closes) = connects_and_closes(&shell);
    shell.advance(9999);
    assert_eq!(shell.log.closes.len(), closes);
    shell.advance(1);
    assert_eq!(shell.log.closes[closes..], [conn], "closed at 10000 ms");
    assert_eq!(shell.state(), ConnectionView::Reconnecting { attempt: 2 });
    shell.advance(999);
    assert_eq!(shell.log.connects.len(), connects);
    shell.advance(1);
    assert_eq!(shell.log.connects.len(), connects + 1);

    // opened in time: the attempt is not closed
    let (mut shell, desktop) = attempt_one();
    let closes = shell.log.closes.len();
    shell.advance(9999);
    shell.socket(SocketEvent::Opened);
    shell.presence(true);
    shell.advance(1);
    assert_eq!(shell.log.closes.len(), closes);
    assert_eq!(shell.handshake(&mut desktop.restarted()), Ok(false));
    assert_eq!(shell.state(), ConnectionView::Online);

    // suspended during the attempt: the report and the overdue timer in both orders
    for foreground_first in [true, false] {
        let (mut shell, _) = attempt_one();
        let conn = conn_of(&shell);
        let (connects, closes) = connects_and_closes(&shell);
        if foreground_first {
            shell.suspend_then(3_600_000, Event::Foreground);
        } else {
            shell.suspend(3_600_000);
            shell.send(Event::Foreground);
        }
        assert_eq!(shell.log.closes[closes..], [conn]);
        assert_eq!(shell.log.connects.len(), connects + 1);
        assert_eq!(shell.state(), ConnectionView::Reconnecting { attempt: 2 });
        shell.advance(1000);
        assert_eq!(
            shell.log.connects.len(),
            connects + 1,
            "no old timer connects"
        );
    }

    // a foreground report during the attempt does not close it
    let (mut shell, _) = attempt_one();
    let (connects, closes) = connects_and_closes(&shell);
    shell.advance(5000);
    shell.send(Event::Foreground);
    shell.advance(4999);
    assert_eq!(connects_and_closes(&shell), (connects, closes));
    shell.advance(1);
    assert_eq!(connects_and_closes(&shell), (connects + 1, closes + 1));
    assert_eq!(shell.state(), ConnectionView::Reconnecting { attempt: 2 });
    let before = shell.log.timers.len();
    shell.advance(10_000);
    assert_eq!(shell.log.timers.last(), Some(&2000));
    assert!(shell.log.timers.len() > before);

    // the same report, then the socket closes by itself
    let (mut shell, _) = attempt_one();
    let connects = shell.log.connects.len();
    shell.advance(5000);
    shell.send(Event::Foreground);
    shell.advance(1000);
    shell.closed(1006);
    assert_eq!(shell.log.connects.len(), connects + 1);
    assert_eq!(shell.state(), ConnectionView::Reconnecting { attempt: 2 });

    // a network change restarts the attempt, and the old socket is ignored
    let (mut shell, _) = attempt_one();
    let old = conn_of(&shell);
    let (connects, closes) = connects_and_closes(&shell);
    shell.advance(5000);
    shell.send(Event::NetworkChanged);
    assert_eq!(shell.log.closes[closes..], [old]);
    assert_eq!(shell.log.connects.len(), connects + 1);
    assert_eq!(shell.state(), ConnectionView::Reconnecting { attempt: 1 });
    let texts = shell.log.texts.len();
    let timers = shell.log.timers.len();
    shell.late(old, SocketEvent::Opened);
    shell.late(
        old,
        SocketEvent::Text {
            text: "pong".into(),
        },
    );
    shell.late(old, SocketEvent::Closed { code: 1006 });
    shell.advance(5000);
    assert_eq!(shell.log.texts.len(), texts);
    assert_eq!(shell.log.timers.len(), timers);
    assert_eq!(connects_and_closes(&shell), (connects + 1, closes + 1));
    assert_eq!(shell.state(), ConnectionView::Reconnecting { attempt: 1 });
    shell.advance(4999);
    assert_eq!(shell.log.closes.len(), closes + 1);
    shell.advance(1);
    assert_eq!(shell.log.closes.len(), closes + 2);

    // a burst of network changes restarts once at once and once after 2 seconds
    let (mut shell, _) = attempt_one();
    let connects = shell.log.connects.len();
    for _ in 0..4 {
        shell.send(Event::NetworkChanged);
        shell.advance(300);
    }
    assert_eq!(shell.log.connects.len(), connects + 1);
    shell.advance(799);
    assert_eq!(shell.log.connects.len(), connects + 1);
    shell.advance(1);
    assert_eq!(shell.log.connects.len(), connects + 2);
    shell.advance(7999);
    assert_eq!(shell.log.connects.len(), connects + 2);

    // the socket opens during the hold: the noted change is dropped
    let (mut shell, _) = attempt_one();
    let connects = shell.log.connects.len();
    for _ in 0..4 {
        shell.send(Event::NetworkChanged);
        shell.advance(300);
    }
    shell.advance(300);
    shell.socket(SocketEvent::Opened);
    shell.advance(500);
    assert_eq!(shell.log.connects.len(), connects + 1);
}
