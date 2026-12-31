//! Tests for push notifications: the device token and tapped notifications.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn registrations(messages: &[Message]) -> Vec<String> {
    messages
        .iter()
        .filter_map(|m| match m {
            Message::PushRegistration { token } => Some(token.clone()),
            _ => None,
        })
        .collect()
}

fn subscribes(messages: &[Message]) -> Vec<Option<String>> {
    messages
        .iter()
        .filter_map(|m| match m {
            Message::Subscribe { thread } => Some(thread.clone()),
            _ => None,
        })
        .collect()
}

/// Pairs once and returns the stored credentials and the desktop that knows the phone.
fn stored_pairing() -> (Vec<u8>, FakeDesktop) {
    let mut desktop = FakeDesktop::new();
    let shell = paired_online(&mut desktop);
    (
        shell.store.clone().expect("credentials are stored"),
        desktop,
    )
}

fn two_threads() -> Message {
    snapshot(
        1,
        vec![project("w1", "P")],
        vec![
            thread("w1:s1", "w1", "One", ThreadStatus::Idle),
            thread("w2:s2", "w1", "Two", ThreadStatus::Idle),
        ],
        None,
    )
}

#[test]
fn the_push_token_goes_to_the_desktop_on_every_session() {
    let t1 = "ab".repeat(32);
    let t2 = "cd".repeat(32);
    let (stored, mut desktop) = stored_pairing();

    let mut shell = Shell::with_store(Some(stored));
    shell.send(Event::Start);
    shell.send(Event::PushToken { token: t1.clone() });
    assert!(shell.log.binaries.is_empty(), "nothing before the session");
    assert_eq!(shell.connect_and_handshake(&mut desktop), Ok(false));
    let first = desktop.read(&shell);
    assert_eq!(registrations(&first), vec![t1.clone()]);

    shell.send(Event::PushToken { token: t2.clone() });
    assert_eq!(registrations(&desktop.read(&shell)), vec![t2.clone()]);

    shell.presence(false);
    let mut restarted = desktop.restarted();
    shell.presence(true);
    assert_eq!(shell.handshake(&mut restarted), Ok(false));
    assert_eq!(registrations(&restarted.read(&shell)), vec![t2.clone()]);
}

#[test]
fn a_tap_opens_its_thread_on_a_cold_launch_and_while_another_thread_is_open() {
    let (stored, mut desktop) = stored_pairing();

    let mut shell = Shell::with_store(Some(stored));
    shell.send(Event::NotificationOpened {
        thread: "w1:s1".into(),
    });
    shell.send(Event::Start);
    assert_eq!(shell.connect_and_handshake(&mut desktop), Ok(false));
    let first = subscribes(&desktop.read(&shell));
    assert_eq!(first.first(), Some(&Some("w1:s1".to_string())));
    shell.deliver(&mut desktop, &two_threads());
    assert_eq!(shell.view().thread.map(|t| t.id), Some("w1:s1".into()));

    shell.send(Event::NotificationOpened {
        thread: "w2:s2".into(),
    });
    assert_eq!(
        subscribes(&desktop.read(&shell)),
        vec![Some("w2:s2".to_string())]
    );
    assert_eq!(shell.view().thread.map(|t| t.id), Some("w2:s2".into()));

    let mut unpaired = Shell::new();
    unpaired.send(Event::NotificationOpened {
        thread: "w1:s1".into(),
    });
    unpaired.send(Event::Start);
    let view = unpaired.view();
    assert_eq!(view.screen, ScreenView::Pairing { busy: false });
    assert!(view.thread.is_none());
}

#[test]
fn a_sealed_quick_notice_matches_the_phone_fixture() {
    use data_encoding::BASE64;

    let mut desktop = FakeDesktop::new();
    let shell = paired_online(&mut desktop);
    let stored = shell.store.clone().expect("credentials are stored");
    let phone_public = desktop.device.expect("the desktop knows the phone");
    let options: Vec<String> = ["Merge and archive", "Merge, keep open", "Not yet"]
        .map(String::from)
        .into();
    let notice = Notice {
        title: "Fix login".into(),
        body: "PR #21 is ready. Merge it?".into(),
        quick: Some(NoticeQuickAnswer {
            thread: "w1:l".into(),
            card: "r1".into(),
            options: options.clone(),
        }),
    };
    let sealed = seal_notice(&desktop.keypair, &phone_public, "w1:f", &notice, [1; 12]);
    let expected = serde_json::json!({
        "pairing": BASE64.encode(&stored),
        "thread": "w1:f",
        "sealed": sealed,
        "title": "Fix login",
        "body": "PR #21 is ready. Merge it?",
        "quick": { "thread": "w1:l", "card": "r1", "options": options },
    });
    let path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../apps/ios/PiUITests/Fixtures/sealed-quick-notice.json"
    );
    let fixture: serde_json::Value = std::fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or(serde_json::Value::Null);
    assert_eq!(
        fixture,
        expected,
        "write this to the fixture:\n{}",
        serde_json::to_string_pretty(&expected).unwrap()
    );
}

#[test]
fn a_sealed_notice_matches_the_phone_fixture() {
    use data_encoding::{BASE64, BASE64URL_NOPAD};

    let mut desktop = FakeDesktop::new();
    let shell = paired_online(&mut desktop);
    let stored = shell.store.clone().expect("credentials are stored");
    let phone_public = desktop.device.expect("the desktop knows the phone");
    let notice = Notice {
        title: "Fix login".into(),
        body: "Approve the design?".into(),
        quick: None,
    };
    let sealed = seal_notice(&desktop.keypair, &phone_public, "w1:s1", &notice, [1; 12]);
    let expected = serde_json::json!({
        "pairing": BASE64.encode(&stored),
        "thread": "w1:s1",
        "sealed": sealed,
        "title": "Fix login",
        "body": "Approve the design?",
    });
    let path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../apps/ios/PiUITests/Fixtures/sealed-notice.json"
    );
    let fixture: serde_json::Value = std::fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or(serde_json::Value::Null);
    assert_eq!(
        fixture,
        expected,
        "write this to the fixture:\n{}",
        serde_json::to_string_pretty(&expected).unwrap()
    );

    let credentials: serde_json::Value = serde_json::from_slice(&stored).unwrap();
    let private: [u8; 32] = BASE64URL_NOPAD
        .decode(credentials["phone_key"].as_str().unwrap().as_bytes())
        .unwrap()
        .try_into()
        .unwrap();
    let phone = StaticKeypair::from_private(private);
    assert_eq!(phone.public, phone_public);
    assert_eq!(
        open_notice(&phone, &desktop.keypair.public, "w1:s1", &sealed),
        Some(notice)
    );
    assert_eq!(
        open_notice(&phone, &desktop.keypair.public, "w2:s2", &sealed),
        None
    );
    let other = StaticKeypair::from_private([3; 32]);
    assert_eq!(
        open_notice(&other, &desktop.keypair.public, "w1:s1", &sealed),
        None
    );

    let long = Notice {
        title: "é".repeat(100),
        body: "a".repeat(300),
        quick: None,
    };
    let cut = open_notice(
        &phone,
        &desktop.keypair.public,
        "w1:s1",
        &seal_notice(&desktop.keypair, &phone_public, "w1:s1", &long, [2; 12]),
    )
    .expect("a cut notice opens");
    assert_eq!(cut.title, format!("{}...", "é".repeat(77)));
    assert_eq!(cut.body, format!("{}...", "a".repeat(237)));
}

#[test]
fn a_tap_on_a_limit_push_opens_the_thread_list() {
    let (stored, mut desktop) = stored_pairing();
    let mut shell = Shell::with_store(Some(stored));
    let tap = || Event::NotificationOpened {
        thread: "limits".into(),
    };
    shell.send(tap());
    shell.send(Event::Start);
    assert_eq!(shell.connect_and_handshake(&mut desktop), Ok(false));
    shell.deliver(&mut desktop, &two_threads());
    assert_eq!(shell.view().screen, ScreenView::Threads);
    assert!(shell.view().thread.is_none());

    shell.send(Event::OpenThread {
        thread: "w1:s1".into(),
    });
    assert_eq!(shell.view().thread.map(|t| t.id), Some("w1:s1".into()));
    shell.send(tap());
    assert_eq!(shell.view().screen, ScreenView::Threads);
    assert!(shell.view().thread.is_none());
}
