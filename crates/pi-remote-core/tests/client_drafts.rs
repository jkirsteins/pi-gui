//! Tests for the drafts the core holds for the phone's composer.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn online(desktop: &mut FakeDesktop) -> Shell {
    let mut shell = paired_online(desktop);
    shell.deliver(
        desktop,
        &snapshot(
            1,
            vec![project("P", "P")],
            vec![
                thread("t1", "P", "One", ThreadStatus::Idle),
                thread("t2", "P", "Two", ThreadStatus::Idle),
            ],
            None,
        ),
    );
    shell.send(Event::OpenThread {
        thread: "t1".into(),
    });
    desktop.read(&shell);
    shell
}

fn held(shell: &Shell, thread: &str) -> Option<String> {
    shell
        .view()
        .drafts
        .into_iter()
        .find(|d| d.thread == thread)
        .map(|d| d.text)
}

fn edit(shell: &mut Shell, thread: &str, text: &str) {
    shell.send(Event::EditDraft {
        thread: thread.into(),
        text: text.into(),
    });
}

#[test]
fn an_edit_is_held_by_the_core_and_draws_nothing() {
    let mut desktop = FakeDesktop::new();
    let mut shell = online(&mut desktop);
    let renders = shell.log.renders;
    edit(&mut shell, "t1", "hel");
    edit(&mut shell, "t1", "hello");
    assert_eq!(held(&shell, "t1").as_deref(), Some("hello"));
    assert_eq!(shell.log.renders, renders);
}

#[test]
fn a_send_clears_the_draft_of_its_thread() {
    let mut desktop = FakeDesktop::new();
    let mut shell = online(&mut desktop);
    edit(&mut shell, "t1", "hello");
    shell.send(Event::Send {
        text: "hello".into(),
    });
    assert_eq!(held(&shell, "t1").as_deref(), Some(""));
}

#[test]
fn opening_or_closing_a_thread_keeps_the_drafts_of_recent_threads() {
    let mut desktop = FakeDesktop::new();
    let mut shell = online(&mut desktop);
    edit(&mut shell, "t1", "kept");
    shell.send(Event::OpenThread {
        thread: "t2".into(),
    });
    assert_eq!(held(&shell, "t1").as_deref(), Some("kept"));
    edit(&mut shell, "t2", "x");
    assert_eq!(held(&shell, "t2").as_deref(), Some("x"));
    shell.send(Event::CloseThread);
    assert_eq!(held(&shell, "t1").as_deref(), Some("kept"));
    assert_eq!(held(&shell, "t2").as_deref(), Some("x"));
    shell.send(Event::OpenThread {
        thread: "t1".into(),
    });
    let draft = shell.view().thread.map(|t| t.composer.draft);
    assert_eq!(draft.as_deref(), Some("kept"));
}

fn send(shell: &mut Shell, desktop: &mut FakeDesktop, text: &str) -> String {
    shell.send(Event::Send { text: text.into() });
    desktop
        .read(shell)
        .into_iter()
        .find_map(|message| match message {
            Message::Command { id, .. } => Some(id),
            _ => None,
        })
        .expect("a command")
}

fn answer(shell: &mut Shell, desktop: &mut FakeDesktop, id: &str, error: Option<&str>) {
    shell.deliver(
        desktop,
        &Message::CommandResult {
            id: id.into(),
            ok: error.is_none(),
            error: error.map(str::to_owned),
            thread: None,
            run: None,
        },
    );
}

/// The open thread's draft, composer error and composer fill.
fn shown(shell: &Shell) -> (String, Option<String>, Option<(u32, String)>) {
    let composer = shell.view().thread.expect("open thread").composer;
    (
        composer.draft,
        composer.error,
        composer.fill.map(|f| (f.id, f.text)),
    )
}

fn open(shell: &mut Shell, desktop: &mut FakeDesktop, thread: &str) {
    shell.send(Event::OpenThread {
        thread: thread.into(),
    });
    desktop.read(shell);
}

#[test]
fn a_failed_messages_text_comes_back_and_newer_text_is_never_replaced() {
    let mut desktop = FakeDesktop::new();
    let mut shell = online(&mut desktop);

    let one = send(&mut shell, &mut desktop, "one");
    answer(&mut shell, &mut desktop, &one, Some("No API key"));
    let (draft, error, fill) = shown(&shell);
    assert_eq!(
        (draft.as_str(), error.as_deref()),
        ("one", Some("No API key"))
    );
    assert_eq!(fill.as_ref().map(|f| f.1.as_str()), Some("one"));

    let two = send(&mut shell, &mut desktop, "two");
    edit(&mut shell, "t1", "newer");
    answer(&mut shell, &mut desktop, &two, Some("Disk full"));
    let (draft, error, unchanged) = shown(&shell);
    assert_eq!(
        (draft.as_str(), error.as_deref()),
        ("newer", Some("Disk full"))
    );
    assert_eq!(unchanged, fill);

    let newer = send(&mut shell, &mut desktop, "newer");
    answer(&mut shell, &mut desktop, &newer, None);
    let (draft, error, fill) = shown(&shell);
    assert_eq!(
        (draft.as_str(), error.as_deref()),
        ("two", Some("Disk full"))
    );
    assert_eq!(fill.as_ref().map(|f| f.1.as_str()), Some("two"));

    let again = send(&mut shell, &mut desktop, "two");
    open(&mut shell, &mut desktop, "t2");
    let before = shown(&shell).2;
    answer(&mut shell, &mut desktop, &again, Some("No model"));
    assert_eq!(shown(&shell), (String::new(), None, before));

    open(&mut shell, &mut desktop, "t1");
    let (draft, error, _) = shown(&shell);
    assert_eq!(
        (draft.as_str(), error.as_deref()),
        ("two", Some("No model"))
    );

    failed_messages_end_with_the_pairing();
}

fn failed_messages_end_with_the_pairing() {
    let mut desktop = FakeDesktop::new();
    let mut shell = online(&mut desktop);
    let one = send(&mut shell, &mut desktop, "one");
    open(&mut shell, &mut desktop, "t2");
    answer(&mut shell, &mut desktop, &one, Some("No API key"));

    shell.send(Event::Unpair);
    let code = desktop.pairing_code(6, 61_000);
    shell.send(Event::Pair { code, name: None });
    assert_eq!(shell.connect_and_handshake(&mut desktop), Ok(true));
    desktop.read(&shell);
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("P", "P")],
            vec![thread("t1", "P", "One", ThreadStatus::Idle)],
            None,
        ),
    );
    open(&mut shell, &mut desktop, "t1");
    let (draft, error, _) = shown(&shell);
    assert_eq!((draft.as_str(), error), ("", None));
}
