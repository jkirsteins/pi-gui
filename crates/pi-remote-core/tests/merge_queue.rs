//! Tests for the merge queue lanes, the approved line, the thread's place and the two actions.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn entry(thread: &str, position: Option<u32>, head: bool, step_text: &str) -> MergeEntry {
    MergeEntry {
        thread: thread.into(),
        title: thread.into(),
        position,
        head,
        step_text: step_text.into(),
        step_since: "2026-12-26T10:00:00.000Z".into(),
    }
}

fn widgets(entries: Vec<MergeEntry>) -> MergeLane {
    MergeLane {
        id: "acme/widgets:jk".into(),
        label: "acme/widgets into jk".into(),
        activity: MergeActivity::Active,
        paused_text: None,
        entries,
    }
}

fn old_lane() -> MergeLane {
    MergeLane {
        id: "acme/old:jk".into(),
        label: "acme/old into jk".into(),
        activity: MergeActivity::Paused,
        paused_text: Some("Paused after 3 ejects in a row".into()),
        entries: vec![],
    }
}

fn queued(id: &str, line: Option<&str>) -> ThreadSummary {
    let mut summary = thread(id, "P", id, ThreadStatus::Idle);
    summary.merge_status = line.map(str::to_owned);
    summary
}

fn threads() -> Vec<ThreadSummary> {
    vec![
        queued("A", Some("Approved for merge - updating with base")),
        queued("B", Some("Approved for merge - 2 of 2 in queue")),
        queued("E", Some("Approved for merge - fixing CI")),
        queued("P", None),
    ]
}

fn lanes() -> Vec<MergeLane> {
    vec![
        widgets(vec![
            entry("A", Some(1), true, "Updating the branch"),
            entry("B", Some(2), false, "Waiting for its turn"),
            entry("E", None, false, "Fixing CI"),
        ]),
        old_lane(),
    ]
}

fn open_snapshot(threads: Vec<ThreadSummary>, lanes: Vec<MergeLane>) -> Message {
    let Message::StateSnapshot(mut shot) = snapshot(
        1,
        vec![project("P", "P")],
        threads,
        Some(page("B", 0, vec![])),
    ) else {
        unreachable!()
    };
    shot.merge_queue = lanes;
    Message::StateSnapshot(shot)
}

fn opened(desktop: &mut FakeDesktop) -> Shell {
    let mut shell = paired_online(desktop);
    shell.send(Event::OpenThread { thread: "B".into() });
    desktop.read(&shell);
    shell.deliver(desktop, &open_snapshot(threads(), lanes()));
    shell
}

fn flags(shell: &Shell) -> (Vec<bool>, Vec<bool>) {
    let view = shell.view();
    (
        view.merge_queue
            .iter()
            .flat_map(|lane| lane.entries.iter().map(|e| e.can_leave))
            .collect(),
        view.merge_queue
            .iter()
            .map(|lane| lane.can_resume)
            .collect(),
    )
}

fn row_line(shell: &Shell, id: &str) -> Option<String> {
    shell
        .view()
        .projects
        .iter()
        .flat_map(|project| project.threads.iter())
        .find(|row| row.id == id)
        .unwrap_or_else(|| panic!("row {id}"))
        .merge_status
        .clone()
}

fn command_id(message: &Message) -> String {
    let Message::Command { id, .. } = message else {
        panic!("not a command: {message:?}")
    };
    id.clone()
}

fn result(id: &str, error: Option<&str>) -> Message {
    Message::CommandResult {
        id: id.into(),
        ok: error.is_none(),
        error: error.map(str::to_owned),
        thread: None,
        run: None,
    }
}

fn leave(thread: &str) -> Event {
    Event::LeaveMergeQueue {
        thread: thread.into(),
    }
}

fn resume(lane: &str) -> Event {
    Event::ResumeMergeLane { lane: lane.into() }
}

#[test]
#[allow(
    clippy::too_many_lines,
    reason = "one scenario: the lanes, the rows, the place and every gate"
)]
fn the_merge_queue_follows_the_desktop_and_its_actions_are_gated() {
    let mut desktop = FakeDesktop::new();
    let mut shell = opened(&mut desktop);
    assert_eq!(desktop.session.as_ref().map(Session::version), Some(13));

    let view = shell.view();
    assert_eq!(
        view.merge_queue
            .iter()
            .map(|lane| lane.id.as_str())
            .collect::<Vec<_>>(),
        ["acme/widgets:jk", "acme/old:jk"]
    );
    assert_eq!(
        view.merge_queue[0]
            .entries
            .iter()
            .map(|e| (e.thread.as_str(), e.position, e.head, e.step_text.as_str()))
            .collect::<Vec<_>>(),
        [
            ("A", Some(1), true, "Updating the branch"),
            ("B", Some(2), false, "Waiting for its turn"),
            ("E", None, false, "Fixing CI"),
        ]
    );
    assert_eq!(
        view.merge_queue[1].paused_text.as_deref(),
        Some("Paused after 3 ejects in a row")
    );
    assert_eq!(flags(&shell), (vec![true, true, true], vec![false, true]));
    assert_eq!(
        row_line(&shell, "A").as_deref(),
        Some("Approved for merge - updating with base")
    );
    assert_eq!(
        row_line(&shell, "B").as_deref(),
        Some("Approved for merge - 2 of 2 in queue")
    );
    assert_eq!(
        row_line(&shell, "E").as_deref(),
        Some("Approved for merge - fixing CI")
    );
    assert_eq!(row_line(&shell, "P"), None);
    let place = view
        .thread
        .expect("open thread")
        .merge_queue
        .expect("a place");
    assert_eq!(place.label, "acme/widgets into jk");
    assert_eq!(place.status_text, "Approved for merge - 2 of 2 in queue");
    assert!(!place.head);

    shell.send(leave("B"));
    let sent = desktop.read(&shell);
    assert_eq!(sent.len(), 1);
    assert!(matches!(
        &sent[0],
        Message::Command { thread, action: ThreadAction::LeaveMergeQueue, .. } if thread == "B"
    ));
    assert_eq!(
        flags(&shell),
        (vec![false, false, false], vec![false, false])
    );
    shell.send(resume("acme/old:jk"));
    shell.send(leave("A"));
    assert!(desktop.read(&shell).is_empty());
    shell.deliver(
        &mut desktop,
        &result(
            &command_id(&sent[0]),
            Some("This task is not in the merge queue."),
        ),
    );
    assert_eq!(
        shell.view().merge_queue_error.as_deref(),
        Some("This task is not in the merge queue.")
    );
    assert_eq!(flags(&shell), (vec![true, true, true], vec![false, true]));

    shell.send(resume("acme/old:jk"));
    let sent = desktop.read(&shell);
    assert_eq!(sent.len(), 1);
    assert!(matches!(
        &sent[0],
        Message::ResumeMergeLane { lane, .. } if lane == "acme/old:jk"
    ));
    shell.deliver(&mut desktop, &result(&command_id_of_resume(&sent[0]), None));
    assert_eq!(shell.view().merge_queue_error, None);

    let mut shorter = change(2, 1);
    shorter.merge_queue = Some(vec![widgets(vec![
        entry("A", Some(1), true, "Updating the branch"),
        entry("E", None, false, "Fixing CI"),
    ])]);
    shorter.threads = vec![
        queued("A", Some("Approved for merge - updating with base")),
        queued("B", None),
        queued("E", Some("Approved for merge - fixing CI")),
    ];
    shell.deliver(&mut desktop, &Message::StateChange(shorter));
    let view = shell.view();
    assert_eq!(view.merge_queue.len(), 1);
    assert_eq!(view.merge_queue[0].entries.len(), 2);
    assert_eq!(row_line(&shell, "B"), None);
    assert!(view.thread.expect("open thread").merge_queue.is_none());

    older_and_stale_views_show_the_lanes_but_offer_nothing();
}

fn command_id_of_resume(message: &Message) -> String {
    let Message::ResumeMergeLane { id, .. } = message else {
        panic!("not a resume: {message:?}")
    };
    id.clone()
}

fn older_and_stale_views_show_the_lanes_but_offer_nothing() {
    let all_off = |shell: &mut Shell, desktop: &mut FakeDesktop| {
        assert_eq!(shell.view().merge_queue.len(), 2);
        assert_eq!(
            flags(shell),
            (vec![false, false, false], vec![false, false])
        );
        shell.send(leave("B"));
        shell.send(resume("acme/old:jk"));
        assert!(desktop.read(shell).is_empty());
    };

    let mut old = FakeDesktop::new();
    old.versions = VersionRange { min: 1, max: 12 };
    let mut v12 = opened(&mut old);
    assert_eq!(old.session.as_ref().map(Session::version), Some(12));
    all_off(&mut v12, &mut old);

    let mut desktop = FakeDesktop::new();
    let mut stale = opened(&mut desktop);
    stale.closed(1006);
    stale.advance(500);
    assert_eq!(stale.connect_and_handshake(&mut desktop), Ok(false));
    assert!(stale.view().stale);
    desktop.read(&stale);
    all_off(&mut stale, &mut desktop);
}

#[test]
fn the_demo_has_a_merge_queue_that_leaves_and_resumes_like_the_desktop() {
    let mut shell = Shell::new();
    shell.send(Event::Start);
    shell.send(Event::StartDemo);
    let view = shell.view();
    assert_eq!(
        view.merge_queue
            .iter()
            .map(|lane| (lane.id.as_str(), lane.label.as_str()))
            .collect::<Vec<_>>(),
        [
            ("demo/pi-gui:jk", "demo/pi-gui into jk"),
            ("demo/website:main", "demo/website into main")
        ]
    );
    assert_eq!(
        view.merge_queue[0]
            .entries
            .iter()
            .map(|e| (e.thread.as_str(), e.position, e.step_text.as_str()))
            .collect::<Vec<_>>(),
        [
            ("demo-9", Some(1), "Waiting for CI"),
            ("demo-5", Some(2), "Waiting for its turn"),
            ("demo-1", None, "Fixing CI")
        ]
    );
    assert_eq!(
        view.merge_queue[1].paused_text.as_deref(),
        Some("Paused after 3 ejects in a row")
    );
    assert!(view.merge_queue[1].can_resume);
    assert_eq!(
        row_line(&shell, "demo-9").as_deref(),
        Some("Approved for merge - waiting for CI")
    );
    assert_eq!(
        row_line(&shell, "demo-5").as_deref(),
        Some("Approved for merge - 2 of 2 in queue")
    );
    assert_eq!(
        row_line(&shell, "demo-1").as_deref(),
        Some("Approved for merge - fixing CI")
    );
    assert_eq!(row_line(&shell, "demo-2"), None);

    shell.send(Event::OpenThread {
        thread: "demo-9".into(),
    });
    let place = shell
        .view()
        .thread
        .and_then(|t| t.merge_queue)
        .expect("a place");
    assert!(place.head);
    assert_eq!(place.status_text, "Approved for merge - waiting for CI");
    shell.send(Event::CloseThread);

    shell.send(leave("demo-5"));
    assert!(
        shell
            .view()
            .projects
            .iter()
            .flat_map(|project| project.threads.iter())
            .all(|row| row.id != "demo-5"),
        "a workflow lead that left the queue has no row again"
    );
    let lane = &shell.view().merge_queue[0];
    assert_eq!(
        lane.entries
            .iter()
            .map(|e| e.thread.as_str())
            .collect::<Vec<_>>(),
        ["demo-9", "demo-1"]
    );
    shell.send(resume("demo/website:main"));
    assert_eq!(
        shell
            .view()
            .merge_queue
            .iter()
            .map(|lane| lane.id.as_str())
            .collect::<Vec<_>>(),
        ["demo/pi-gui:jk"]
    );
}
