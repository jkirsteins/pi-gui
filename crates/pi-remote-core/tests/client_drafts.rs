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
