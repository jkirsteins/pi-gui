//! Tests for a paired phone that meets a desktop with another protocol version.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

#[test]
fn a_paired_phone_shows_update_needed_both_ways_and_recovers_by_itself() {
    let (low, high) = (SUPPORTED_VERSIONS.min, SUPPORTED_VERSIONS.max);
    for (min, max, advice) in [
        (high + 1, high + 1, "Update this app."),
        (0, low - 1, "Update the desktop app on your Mac."),
    ] {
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
        let saves = shell.saves();
        let (closes, connects, stores) = (
            shell.log.closes.len(),
            shell.log.connects.len(),
            shell.log.stores.len(),
        );

        shell.presence(false);
        let mut newer = desktop.restarted();
        newer.versions = VersionRange { min, max };
        shell.presence(true);
        assert!(matches!(
            shell.handshake(&mut newer),
            Err(Refusal::Incompatible(_))
        ));

        assert_eq!(
            shell.state(),
            ConnectionView::Incompatible {
                phone: VersionView {
                    min: low.into(),
                    max: high.into()
                },
                desktop: VersionView {
                    min: min.into(),
                    max: max.into()
                },
            }
        );
        let side = if advice.starts_with("Update this") {
            "Update this app."
        } else {
            "Update the desktop app on your Mac."
        };
        let view = shell.view();
        assert_eq!(view.banner.title, "Update needed");
        assert_eq!(view.banner.tone, BannerTone::Error);
        assert_eq!(
            view.banner.detail.as_deref(),
            Some(
                format!(
                    "{side} {} speaks protocol {low} to {high}, and the desktop speaks {min} to {max}.",
                    if side == "Update this app." { "It" } else { "This app" }
                )
                .as_str()
            )
        );
        assert_eq!(view.screen, ScreenView::Threads);
        assert!(view.stale);
        assert_eq!(view.projects.len(), 1);
        assert_eq!(view.projects[0].id, "p");
        assert_eq!(view.projects[0].threads.len(), 1);
        assert_eq!(view.projects[0].threads[0].id, "t");
        assert_eq!(view.projects[0].threads[0].title, "T");
        let thread = view.thread.unwrap();
        assert_eq!(drawn_rows(&thread).last().unwrap().1, "hello");
        let c = thread.composer;
        assert_eq!(
            [c.can_send, c.can_steer, c.can_queue, c.can_stop],
            [true, false, false, false]
        );

        shell.send(Event::Foreground);
        assert_eq!(shell.log.closes.len(), closes);
        assert_eq!(shell.log.connects.len(), connects);
        assert_eq!(shell.log.stores.len(), stores);

        shell.presence(false);
        let mut fixed = desktop.restarted();
        shell.presence(true);
        assert_eq!(shell.handshake(&mut fixed), Ok(false));
        assert_eq!(shell.state(), ConnectionView::Online);
        assert_eq!(
            fixed.read(&shell),
            vec![Message::Subscribe {
                thread: Some("t".into())
            }]
        );
        assert_eq!(shell.log.stores.len(), stores);
        assert_eq!(shell.saves(), saves);
    }
}
