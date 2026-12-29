//! Tests for the screen and the banner.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn expect(shell: &Shell, title: &str, detail: Option<&str>, tone: BannerTone) {
    let banner = shell.view().banner;
    assert_eq!(
        banner,
        BannerView {
            title: title.into(),
            detail: detail.map(Into::into),
            tone
        }
    );
}

fn one_thread() -> Message {
    snapshot(
        0,
        vec![project("p", "P")],
        vec![thread("t", "p", "T", ThreadStatus::Idle)],
        None,
    )
}

fn online(desktop: &mut FakeDesktop) -> Shell {
    paired_online(desktop)
}

const LAST_VIEW: &str = "Showing the last view. Messages send when connected.";
#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn screen_and_banner_follow_the_connection() {
    // starting, unpaired, connecting, pairing busy
    let mut desktop = FakeDesktop::new();
    let mut shell = Shell::new();
    assert_eq!(shell.view().screen, ScreenView::Starting);
    expect(&shell, "Starting", None, BannerTone::Neutral);
    shell.send(Event::Start);
    assert_eq!(shell.view().screen, ScreenView::Pairing { busy: false });
    expect(
        &shell,
        "Not paired",
        Some("Pair with the code from the desktop app's Settings on your Mac."),
        BannerTone::Neutral,
    );
    let code = desktop.pairing_code(5, 61_000);
    shell.send(Event::Pair { code, name: None });
    assert_eq!(shell.view().screen, ScreenView::Pairing { busy: true });
    expect(&shell, "Connecting", None, BannerTone::Neutral);

    // online before the snapshot, then with it; the pairing is accepted
    shell.connect_and_handshake(&mut desktop).unwrap();
    assert_eq!(shell.view().screen, ScreenView::Threads);
    expect(
        &shell,
        "Waiting for the desktop",
        Some("If the desktop app asks, allow this phone."),
        BannerTone::Neutral,
    );
    shell.deliver(&mut desktop, &one_thread());
    expect(&shell, "Online", None, BannerTone::Good);
    shell.send(Event::Foreground);
    expect(&shell, "Checking", None, BannerTone::Good);
    shell.text("pong");
    expect(&shell, "Online", None, BannerTone::Good);

    // desktop offline, back, reconnecting
    shell.presence(false);
    expect(
        &shell,
        "Desktop offline",
        Some(LAST_VIEW),
        BannerTone::Warning,
    );
    assert_eq!(shell.view().screen, ScreenView::Threads);
    shell.presence(true);
    expect(&shell, "Reconnecting", Some(LAST_VIEW), BannerTone::Warning);

    let mut shell = online(&mut desktop);
    shell.closed(1006);
    for _ in 2..=5 {
        shell.advance(8_000);
        shell.closed(1006);
    }
    expect(
        &shell,
        "Reconnecting (attempt 5)",
        Some(LAST_VIEW),
        BannerTone::Warning,
    );

    // in use elsewhere: retrying (4403), not retrying (4409)
    let mut shell = online(&mut desktop);
    shell.closed(4403);
    expect(
        &shell,
        "In use elsewhere",
        Some("Another phone is using this desktop. Retrying."),
        BannerTone::Warning,
    );
    let mut shell = online(&mut desktop);
    shell.closed(4409);
    expect(
        &shell,
        "In use elsewhere",
        Some("This phone is connected in another place. Open the app again to retry."),
        BannerTone::Warning,
    );

    // incompatible, in both directions
    for (min, max, detail) in [
        (
            18,
            18,
            "Update this app. It speaks protocol 1 to 17, and the desktop speaks 18 to 18.",
        ),
        (
            0,
            0,
            "Update the desktop app on your Mac. This app speaks protocol 1 to 17, and the desktop speaks 0 to 0.",
        ),
    ] {
        let mut desktop = FakeDesktop::new();
        desktop.versions = VersionRange { min, max };
        let code = desktop.pairing_code(5, 61_000);
        let mut shell = Shell::new();
        shell.send(Event::Start);
        shell.send(Event::Pair { code, name: None });
        shell.connect_and_handshake(&mut desktop).unwrap_err();
        expect(&shell, "Update needed", Some(detail), BannerTone::Error);
        assert_eq!(shell.view().screen, ScreenView::Pairing { busy: false });
    }

    // revoked
    let mut desktop = FakeDesktop::new();
    let mut paired = online(&mut desktop);
    desktop.registry.revoke(&desktop.device.unwrap());
    let mut shell = Shell::with_store(paired.store.take());
    shell.send(Event::Start);
    shell.connect_and_handshake(&mut desktop).unwrap_err();
    expect(
        &shell,
        "Access revoked",
        Some("The desktop removed this phone. Pair again."),
        BannerTone::Error,
    );
    assert_eq!(shell.view().screen, ScreenView::Pairing { busy: false });

    saved_messages_are_counted_until_the_first_snapshot();
}

/// A new app process whose stores hold the pairing and `count` messages waiting in T.
fn relaunched_with_waiting(count: usize) -> (Shell, FakeDesktop) {
    let mut desktop = FakeDesktop::new();
    let mut old = online(&mut desktop);
    old.deliver(&mut desktop, &one_thread());
    old.send(Event::OpenThread { thread: "t".into() });
    old.closed(1006);
    for i in 0..count {
        old.send(Event::Send {
            text: format!("message {i}"),
        });
    }
    let mut shell = Shell::with_store(old.store.clone());
    shell.waiting_store.clone_from(&old.waiting_store);
    shell.send(Event::Start);
    (shell, desktop.restarted())
}

fn saved_messages_are_counted_until_the_first_snapshot() {
    const TWO: &str = "2 messages send when connected.";
    let (mut shell, mut desktop) = relaunched_with_waiting(2);
    expect(&shell, "Connecting", Some(TWO), BannerTone::Neutral);
    shell.socket(SocketEvent::Opened);
    shell.presence(false);
    expect(&shell, "Desktop offline", Some(TWO), BannerTone::Warning);
    shell.closed(1006);
    expect(
        &shell,
        "Reconnecting (attempt 1)",
        Some(TWO),
        BannerTone::Warning,
    );
    shell.advance(500);
    shell.connect_and_handshake(&mut desktop).unwrap();
    expect(
        &shell,
        "Waiting for the desktop",
        Some("If the desktop app asks, allow this phone. 2 messages send when connected."),
        BannerTone::Neutral,
    );
    shell.deliver(&mut desktop, &one_thread());
    expect(&shell, "Online", None, BannerTone::Good);
    shell.closed(1006);
    expect(
        &shell,
        "Reconnecting (attempt 1)",
        Some(LAST_VIEW),
        BannerTone::Warning,
    );

    let (mut shell, _) = relaunched_with_waiting(2);
    shell.closed(4403);
    expect(
        &shell,
        "In use elsewhere",
        Some("Another phone is using this desktop. Retrying. 2 messages send when connected."),
        BannerTone::Warning,
    );

    let (mut shell, mut desktop) = relaunched_with_waiting(2);
    desktop.versions = VersionRange { min: 0, max: 0 };
    shell.connect_and_handshake(&mut desktop).unwrap_err();
    expect(
        &shell,
        "Update needed",
        Some(
            "Update the desktop app on your Mac. This app speaks protocol 1 to 16, and the desktop speaks 0 to 0. 2 messages send when connected.",
        ),
        BannerTone::Error,
    );

    let (shell, _) = relaunched_with_waiting(1);
    expect(
        &shell,
        "Connecting",
        Some("1 message sends when connected."),
        BannerTone::Neutral,
    );
}
