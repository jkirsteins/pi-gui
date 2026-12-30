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
    assert_eq!(desktop.session.as_ref().map(Session::version), Some(19));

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

fn row(shell: &Shell) -> (String, bool, bool) {
    let row = shell.view().merge_queue_row;
    (row.summary_text, row.attention, row.open)
}

/// The chips of the row: what each counts and its count.
fn chips(shell: &Shell) -> Vec<(MergeChipKindView, u32)> {
    let row = shell.view().merge_queue_row;
    row.chips.iter().map(|c| (c.kind, c.count)).collect()
}

#[test]
fn the_merge_queue_row_is_always_there_with_the_desktop_summary_and_opens_on_a_toggle() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    assert!(shell.view().merge_queue.is_empty());
    assert_eq!(row(&shell), ("Empty".into(), false, false));
    assert!(chips(&shell).is_empty());
    let saves = shell.saves();
    shell.send(Event::ToggleMergeQueue);
    assert_eq!(row(&shell), ("Empty".into(), false, true));
    shell.send(Event::ToggleMergeQueue);
    assert_eq!(row(&shell), ("Empty".into(), false, false));
    assert_eq!(shell.saves(), saves);
    assert!(desktop.read(&shell).is_empty());

    let mut shell = opened(&mut FakeDesktop::new());
    assert_eq!(
        row(&shell),
        (
            "Lane paused, 1 merging, 1 waiting, 1 fixing".into(),
            true,
            false
        )
    );
    assert_eq!(
        chips(&shell),
        [
            (MergeChipKindView::Paused, 1),
            (MergeChipKindView::Merging, 1),
            (MergeChipKindView::Waiting, 1),
            (MergeChipKindView::Fixing, 1),
        ]
    );
    shell.send(Event::ToggleMergeQueue);
    assert!(shell.view().merge_queue_row.open);
    assert_eq!(shell.view().merge_queue.len(), 2);

    let mut desktop = FakeDesktop::new();
    let mut shell = opened(&mut desktop);
    let mut calm = change(2, 1);
    calm.merge_queue = Some(vec![widgets(vec![
        entry("A", Some(1), true, "Merging"),
        entry("B", Some(2), false, "Waiting for its turn"),
    ])]);
    shell.deliver(&mut desktop, &Message::StateChange(calm));
    assert_eq!(row(&shell), ("1 merging, 1 waiting".into(), false, false));
    assert_eq!(
        chips(&shell),
        [
            (MergeChipKindView::Merging, 1),
            (MergeChipKindView::Waiting, 1)
        ]
    );

    let mut second = old_lane();
    second.id = "acme/older:jk".into();
    let mut paused = change(3, 2);
    paused.merge_queue = Some(vec![old_lane(), second]);
    shell.deliver(&mut desktop, &Message::StateChange(paused));
    assert_eq!(row(&shell), ("2 lanes paused".into(), true, false));
    assert_eq!(chips(&shell), [(MergeChipKindView::Paused, 2)]);
}

#[test]
fn each_task_has_the_kind_its_chip_counts() {
    let shell = opened(&mut FakeDesktop::new());
    let view = shell.view();
    let kinds: Vec<(&str, MergeChipKindView)> = view
        .merge_queue
        .iter()
        .flat_map(|lane| lane.entries.iter())
        .map(|entry| (entry.thread.as_str(), entry.kind))
        .collect();
    assert_eq!(
        kinds,
        [
            ("A", MergeChipKindView::Merging),
            ("B", MergeChipKindView::Waiting),
            ("E", MergeChipKindView::Fixing),
        ]
    );
    for kind in [
        MergeChipKindView::Merging,
        MergeChipKindView::Waiting,
        MergeChipKindView::Fixing,
    ] {
        let tasks = kinds.iter().filter(|(_, of)| *of == kind).count();
        let chip = chips(&shell)
            .iter()
            .find(|(of, _)| *of == kind)
            .map_or(0, |(_, count)| *count);
        assert_eq!(u32::try_from(tasks), Ok(chip), "{kind:?}");
    }
}

#[test]
fn a_queued_thread_row_carries_the_desktop_queue_mark() {
    let shell = opened(&mut FakeDesktop::new());
    let mark = |id: &str| {
        shell
            .view()
            .projects
            .iter()
            .flat_map(|project| project.threads.iter())
            .find(|row| row.id == id)
            .unwrap_or_else(|| panic!("row {id}"))
            .queue_mark
            .clone()
            .map(|mark| (mark.text, mark.attention))
    };
    assert_eq!(mark("A"), Some(("Head".into(), false)));
    assert_eq!(mark("B"), Some(("2".into(), false)));
    assert_eq!(mark("E"), Some(("Fixing".into(), true)));
    assert_eq!(mark("P"), None);
}
