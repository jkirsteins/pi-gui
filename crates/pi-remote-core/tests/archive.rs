//! Tests for archiving a thread from the phone's list.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn staged(id: &str, title: &str, stage: Option<&str>) -> ThreadSummary {
    let mut summary = thread(id, "P1", title, ThreadStatus::Idle);
    summary.stage = stage.map(str::to_owned);
    summary
}

fn archive_snapshot() -> Message {
    snapshot(
        1,
        vec![project("P1", "P1")],
        vec![
            staged("D", "Ship it", Some("done")),
            staged("M", "Merged one", Some("merged")),
            staged("X", "Closed one", Some("closed")),
            staged("B", "Build it", Some("build")),
            staged("N", "Plain chat", None),
        ],
        None,
    )
}

fn online(desktop: &mut FakeDesktop) -> Shell {
    let mut shell = paired_online(desktop);
    shell.deliver(desktop, &archive_snapshot());
    desktop.read(&shell);
    shell
}

fn archive(shell: &mut Shell, thread: &str) {
    shell.send(Event::ArchiveThread {
        thread: thread.into(),
    });
}

fn rows(shell: &Shell) -> Vec<ThreadRow> {
    shell
        .view()
        .projects
        .into_iter()
        .flat_map(|p| p.threads)
        .collect()
}

fn row(shell: &Shell, id: &str) -> Option<ThreadRow> {
    rows(shell).into_iter().find(|t| t.id == id)
}

fn archive_targets(messages: &[Message]) -> Vec<String> {
    messages
        .iter()
        .map(|m| match m {
            Message::Command {
                thread,
                action: ThreadAction::Archive,
                ..
            } => thread.clone(),
            other => panic!("not an archive command: {other:?}"),
        })
        .collect()
}

fn project_error(shell: &Shell) -> Option<String> {
    shell.view().projects[0].error.clone()
}

#[test]
fn a_finished_thread_archives_at_once_and_one_not_done_asks_first() {
    let mut desktop = FakeDesktop::new();
    let mut shell = online(&mut desktop);

    for id in ["D", "M", "X"] {
        archive(&mut shell, id);
    }
    assert_eq!(archive_targets(&desktop.read(&shell)), ["D", "M", "X"]);
    assert!(shell.view().confirm.is_none());

    archive(&mut shell, "B");
    assert!(desktop.read(&shell).is_empty());
    assert_eq!(
        shell.view().confirm,
        Some(ConfirmView {
            title: "Archive \"Build it\"? It is not done.".into(),
            button: "Archive".into()
        })
    );
    shell.send(Event::CancelConfirm);
    assert!(shell.view().confirm.is_none());
    assert!(desktop.read(&shell).is_empty());

    archive(&mut shell, "N");
    assert!(
        desktop.read(&shell).is_empty(),
        "nothing goes out before the user confirms"
    );
    assert_eq!(
        shell.view().confirm,
        Some(ConfirmView {
            title: "Archive \"Plain chat\"? It is not done.".into(),
            button: "Archive".into()
        })
    );
    shell.send(Event::ConfirmAction);
    assert!(shell.view().confirm.is_none());
    let sent = desktop.read(&shell);
    assert_eq!(archive_targets(&sent), ["N"]);
    let Message::Command { id, .. } = &sent[0] else {
        unreachable!()
    };

    shell.deliver(
        &mut desktop,
        &Message::CommandResult {
            id: id.clone(),
            ok: false,
            error: Some("Disk full".into()),
            thread: None,
            run: None,
        },
    );
    assert_eq!(project_error(&shell).as_deref(), Some("Disk full"));
    assert!(row(&shell, "N").is_some_and(|r| r.can_archive));

    let mut removal = change(2, 1);
    removal.removed_threads = vec!["D".into()];
    shell.deliver(&mut desktop, &Message::StateChange(removal));
    assert!(row(&shell, "D").is_none());
}

fn all_rows(shell: &Shell, can: bool) {
    let rows = rows(shell);
    assert!(!rows.is_empty());
    assert!(rows.iter().all(|r| r.can_archive == can));
}

#[test]
fn archive_is_offered_only_on_a_fresh_online_version_9_desktop() {
    let mut old = FakeDesktop::new();
    old.versions = VersionRange { min: 1, max: 8 };
    let mut v8 = online(&mut old);
    assert_eq!(old.session.as_ref().map(Session::version), Some(8));
    all_rows(&v8, false);
    archive(&mut v8, "D");
    assert!(old.read(&v8).is_empty());

    let mut desktop = FakeDesktop::new();
    let mut stale = online(&mut desktop);
    stale.closed(1006);
    stale.advance(500);
    assert_eq!(stale.connect_and_handshake(&mut desktop), Ok(false));
    assert!(stale.view().stale);
    desktop.read(&stale);
    all_rows(&stale, false);
    archive(&mut stale, "D");
    assert!(desktop.read(&stale).is_empty());

    let mut desktop = FakeDesktop::new();
    let mut offline = online(&mut desktop);
    offline.presence(false);
    all_rows(&offline, false);
    archive(&mut offline, "D");
    assert!(desktop.read(&offline).is_empty());

    let mut desktop = FakeDesktop::new();
    let mut shell = online(&mut desktop);
    assert_eq!(desktop.session.as_ref().map(Session::version), Some(20));
    all_rows(&shell, true);
    archive(&mut shell, "D");
    assert_eq!(archive_targets(&desktop.read(&shell)), ["D"]);
    assert!(row(&shell, "D").is_none());
    archive(&mut shell, "D");
    assert!(desktop.read(&shell).is_empty());

    shell.closed(1006);
    assert!(row(&shell, "D").is_some());
    assert_eq!(project_error(&shell), None);
    shell.advance(500);
    shell.connect_and_handshake(&mut desktop).unwrap();
    shell.deliver(&mut desktop, &archive_snapshot());
    assert_eq!(project_error(&shell), None);
}

fn answer(shell: &mut Shell, desktop: &mut FakeDesktop, sent: &[Message], error: Option<&str>) {
    let Message::Command { id, .. } = &sent[0] else {
        unreachable!()
    };
    shell.deliver(
        desktop,
        &Message::CommandResult {
            id: id.clone(),
            ok: error.is_none(),
            error: error.map(str::to_owned),
            thread: None,
            run: None,
        },
    );
}

#[test]
fn an_archived_row_leaves_the_list_at_once_and_returns_when_the_desktop_refuses() {
    let mut desktop = FakeDesktop::new();
    let mut shell = online(&mut desktop);
    let asks = |shell: &Shell, id: &str| row(shell, id).map(|r| r.archive_asks);
    assert_eq!(asks(&shell, "D"), Some(false));
    assert_eq!(asks(&shell, "M"), Some(false));
    assert_eq!(asks(&shell, "X"), Some(false));
    assert_eq!(asks(&shell, "B"), Some(true));
    assert_eq!(asks(&shell, "N"), Some(true));

    archive(&mut shell, "D");
    assert!(
        row(&shell, "D").is_none(),
        "gone before the desktop answers"
    );
    let sent = desktop.read(&shell);
    answer(&mut shell, &mut desktop, &sent, None);
    assert!(
        row(&shell, "D").is_none(),
        "still gone between the answer and the change that removes it"
    );
    let mut removal = change(2, 1);
    removal.removed_threads = vec!["D".into()];
    shell.deliver(&mut desktop, &Message::StateChange(removal));
    assert!(row(&shell, "D").is_none());

    archive(&mut shell, "M");
    assert!(row(&shell, "M").is_none());
    let sent = desktop.read(&shell);
    answer(&mut shell, &mut desktop, &sent, Some("Disk full"));
    assert!(row(&shell, "M").is_some_and(|r| r.can_archive));
    assert_eq!(project_error(&shell).as_deref(), Some("Disk full"));

    archive(&mut shell, "B");
    assert!(
        row(&shell, "B").is_some(),
        "listed while the question is open"
    );
    shell.send(Event::ConfirmAction);
    assert!(row(&shell, "B").is_none(), "gone when the user confirms");
}

#[test]
fn a_snapshot_that_still_has_a_taken_archive_lists_the_row_again() {
    let mut desktop = FakeDesktop::new();
    let mut shell = online(&mut desktop);
    archive(&mut shell, "D");
    let sent = desktop.read(&shell);
    answer(&mut shell, &mut desktop, &sent, None);
    assert!(row(&shell, "D").is_none());
    let Message::StateSnapshot(mut again) = archive_snapshot() else {
        unreachable!()
    };
    again.seq = 2;
    shell.deliver(&mut desktop, &Message::StateSnapshot(again));
    assert!(row(&shell, "D").is_some());
}

#[test]
fn a_refusal_after_the_desktop_took_the_thread_out_still_shows_its_error() {
    let mut desktop = FakeDesktop::new();
    let mut shell = online(&mut desktop);
    archive(&mut shell, "D");
    let sent = desktop.read(&shell);

    let mut removal = change(2, 1);
    removal.removed_threads = vec!["D".into()];
    shell.deliver(&mut desktop, &Message::StateChange(removal));
    let mut again = change(3, 2);
    again.threads = vec![staged("D", "Ship it", Some("done"))];
    shell.deliver(&mut desktop, &Message::StateChange(again));
    assert!(row(&shell, "D").is_none(), "no row before the answer");

    answer(&mut shell, &mut desktop, &sent, Some("Disk full"));
    assert!(row(&shell, "D").is_some_and(|r| r.can_archive));
    assert_eq!(project_error(&shell).as_deref(), Some("Disk full"));
}

fn runner(pause: Option<ThreadPause>, action: PauseAction) -> ThreadSummary {
    let status = match pause {
        Some(ThreadPause::Paused) => ThreadStatus::Idle,
        _ => ThreadStatus::Running,
    };
    ThreadSummary {
        pause,
        pause_action: Some(action),
        ..thread("R", "P1", "Runner", status)
    }
}

fn runner_snapshot(seq: u32) -> Message {
    snapshot(
        seq,
        vec![project("P1", "P1")],
        vec![runner(None, PauseAction::Pause)],
        None,
    )
}

fn runner_changes(shell: &mut Shell, desktop: &mut FakeDesktop, seq: u32, row: ThreadSummary) {
    let mut next = change(seq, seq - 1);
    next.threads = vec![row];
    shell.deliver(desktop, &Message::StateChange(next));
}

fn with_runner(desktop: &mut FakeDesktop) -> Shell {
    let mut shell = paired_online(desktop);
    shell.deliver(desktop, &runner_snapshot(1));
    desktop.read(&shell);
    shell
}

fn pause(shell: &mut Shell) {
    shell.send(Event::PauseThread { thread: "R".into() });
}

fn resume(shell: &mut Shell) {
    shell.send(Event::ResumeThread { thread: "R".into() });
}

fn shown(shell: &Shell) -> (ThreadIndicatorView, Option<PauseActionView>) {
    let row = row(shell, "R").expect("the row");
    (row.indicator, row.pause_action)
}

fn actions(messages: &[Message]) -> Vec<ThreadAction> {
    messages
        .iter()
        .map(|m| match m {
            Message::Command { thread, action, .. } if thread == "R" => action.clone(),
            other => panic!("not a command of R: {other:?}"),
        })
        .collect()
}

#[test]
fn a_tapped_pause_shows_pausing_until_the_desktop_answers_with_its_state() {
    use ThreadIndicatorView as I;
    let mut desktop = FakeDesktop::new();
    let mut shell = with_runner(&mut desktop);

    pause(&mut shell);
    pause(&mut shell);
    let sent = desktop.read(&shell);
    assert_eq!(actions(&sent), [ThreadAction::Pause]);
    assert!(shell.view().confirm.is_none());
    assert_eq!(shown(&shell), (I::Pausing, None));

    answer(&mut shell, &mut desktop, &sent, None);
    assert_eq!(shown(&shell), (I::Pausing, None));
    let paused = runner(Some(ThreadPause::Paused), PauseAction::Resume);
    runner_changes(&mut shell, &mut desktop, 2, paused);
    assert_eq!(shown(&shell), (I::Paused, Some(PauseActionView::Resume)));

    pause(&mut shell);
    assert!(desktop.read(&shell).is_empty());

    resume(&mut shell);
    let sent = desktop.read(&shell);
    assert_eq!(actions(&sent), [ThreadAction::Resume]);
    assert_eq!(shown(&shell), (I::Resuming, None));
    answer(&mut shell, &mut desktop, &sent, None);
    assert_eq!(shown(&shell), (I::Resuming, None));
    runner_changes(
        &mut shell,
        &mut desktop,
        3,
        runner(None, PauseAction::Pause),
    );
    assert_eq!(shown(&shell), (I::Running, Some(PauseActionView::Pause)));
}

#[test]
fn a_refused_pause_shows_why_and_a_lost_connection_ends_the_early_mark() {
    use ThreadIndicatorView as I;
    let mut desktop = FakeDesktop::new();
    let mut shell = with_runner(&mut desktop);
    let offers_pause = (I::Running, Some(PauseActionView::Pause));
    let why = "This thread cannot be paused now.";

    pause(&mut shell);
    let sent = desktop.read(&shell);
    answer(&mut shell, &mut desktop, &sent, Some(why));
    assert_eq!(shown(&shell), offers_pause);
    assert_eq!(project_error(&shell).as_deref(), Some(why));

    pause(&mut shell);
    assert_eq!(project_error(&shell), None);
    assert_eq!(shown(&shell), (I::Pausing, None));
    desktop.read(&shell);

    shell.closed(1006);
    shell.advance(500);
    shell.connect_and_handshake(&mut desktop).unwrap();
    shell.deliver(&mut desktop, &runner_snapshot(2));
    assert_eq!(shown(&shell), offers_pause);
    assert_eq!(project_error(&shell), None);
    assert!(
        desktop
            .read(&shell)
            .iter()
            .all(|m| !matches!(m, Message::Command { .. }))
    );
}
