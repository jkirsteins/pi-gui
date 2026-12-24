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

const READ_ONLY: &str = "Showing the last view. It is read-only.";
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
        Some("Pair with the code from pi-gui Settings on your Mac."),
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
        Some("If pi-gui asks, allow this phone."),
        BannerTone::Neutral,
    );
    shell.deliver(&mut desktop, &one_thread());
    expect(&shell, "Online", None, BannerTone::Good);

    // desktop offline, back, reconnecting
    shell.presence(false);
    expect(
        &shell,
        "Desktop offline",
        Some(READ_ONLY),
        BannerTone::Warning,
    );
    assert_eq!(shell.view().screen, ScreenView::Threads);
    shell.presence(true);
    expect(&shell, "Reconnecting", Some(READ_ONLY), BannerTone::Warning);

    let mut shell = online(&mut desktop);
    shell.closed(1006);
    for _ in 2..=5 {
        shell.advance(15_000);
        shell.closed(1006);
    }
    expect(
        &shell,
        "Reconnecting (attempt 5)",
        Some(READ_ONLY),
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
            13,
            13,
            "Update this app. It speaks protocol 1 to 12, and the desktop speaks 13 to 13.",
        ),
        (
            0,
            0,
            "Update pi-gui on your Mac. This app speaks protocol 1 to 12, and the desktop speaks 0 to 0.",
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

    // demo
    let mut shell = Shell::new();
    shell.send(Event::Start);
    shell.send(Event::StartDemo);
    expect(
        &shell,
        "Demo",
        Some("No desktop is connected."),
        BannerTone::Neutral,
    );
    assert_eq!(shell.view().screen, ScreenView::Threads);
}
