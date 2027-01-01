//! Tests for the mirror of the desktop's state.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn rows(shell: &Shell) -> Vec<(String, Vec<String>)> {
    shell
        .view()
        .projects
        .iter()
        .map(|p| {
            (
                p.id.clone(),
                p.threads.iter().map(|t| t.id.clone()).collect(),
            )
        })
        .collect()
}

fn ids(list: &[&str]) -> Vec<String> {
    list.iter().map(|s| (*s).to_owned()).collect()
}

fn full_thread(
    id: &str,
    project: &str,
    title: &str,
    status: ThreadStatus,
    stage: Option<&str>,
    backlog: Option<&str>,
    needs_you: bool,
) -> ThreadSummary {
    ThreadSummary {
        stage: stage.map(str::to_owned),
        backlog_task: backlog.map(str::to_owned),
        needs_you,
        ..thread(id, project, title, status)
    }
}

fn row<'a>(view: &'a ViewModel, id: &str) -> &'a ThreadRow {
    view.projects
        .iter()
        .flat_map(|p| &p.threads)
        .find(|t| t.id == id)
        .unwrap()
}
#[test]
fn thread_rows_carry_the_sidebar_mark_and_stage_badge() {
    use StageToneView::{Closed, Done, Merged, Neutral};
    use ThreadIndicatorView as I;
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    let t = |id: &str, status, stage, needs_you| {
        full_thread(id, "p1", id, status, stage, None, needs_you)
    };
    let threads = vec![
        t("A", ThreadStatus::Running, None, true),
        t("B", ThreadStatus::Running, Some("ready"), false),
        t("C", ThreadStatus::Idle, Some("ready"), false),
        t("D", ThreadStatus::Failed, Some("build"), false),
        t("E", ThreadStatus::Failed, Some("done"), true),
        t("F", ThreadStatus::Idle, Some("pr"), false),
        t("G", ThreadStatus::Idle, Some("Merged"), false),
        t("H", ThreadStatus::Idle, Some("closed"), false),
        t("I", ThreadStatus::Idle, Some("custom"), false),
        t("J", ThreadStatus::Idle, None, false),
    ];
    shell.deliver(
        &mut desktop,
        &snapshot(1, vec![project("p1", "One")], threads, None),
    );
    let view = shell.view();
    let mark = |id: &str| row(&view, id).indicator;
    let badge = |id: &str| row(&view, id).stage.clone();
    let b = |label: &str, tone| {
        Some(StageBadgeView {
            label: label.into(),
            tone,
        })
    };
    assert_eq!(mark("A"), I::Waiting);
    assert_eq!(mark("B"), I::Running);
    assert_eq!(mark("C"), I::Ready);
    assert_eq!(mark("D"), I::Failed);
    assert_eq!(mark("E"), I::Waiting);
    for id in ["F", "G", "H", "I", "J"] {
        assert_eq!(mark(id), I::None, "{id}");
    }
    assert_eq!(badge("A"), None);
    assert_eq!(badge("B"), b("Ready", Neutral));
    assert_eq!(badge("C"), b("Ready", Neutral));
    assert_eq!(badge("D"), b("Build", Neutral));
    assert_eq!(badge("E"), b("Done", Done));
    assert_eq!(badge("F"), b("PR", Neutral));
    assert_eq!(badge("G"), b("Merged", Merged));
    assert_eq!(badge("H"), b("Closed", Closed));
    assert_eq!(badge("I"), b("Custom", Neutral));
    assert_eq!(badge("J"), None);
}

const WAKE: &str = "2026-12-24T14:30:00.000Z";

fn quiet(kind: QuietKind, rolled_up: bool, wakes_at: Option<&str>) -> QuietMark {
    QuietMark {
        kind,
        rolled_up,
        wakes_at: wakes_at.map(str::to_owned),
    }
}

#[test]
fn quiet_mark_rows_get_their_mark_and_higher_marks_win() {
    use QuietKind::{Ci, Sleeping};
    use StageToneView::Neutral;
    use ThreadIndicatorView as I;
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    let t = |id: &str, status, stage, needs_you, mark| ThreadSummary {
        quiet_mark: mark,
        ..full_thread(id, "p1", id, status, stage, None, needs_you)
    };
    let idle = ThreadStatus::Idle;
    let threads = vec![
        t(
            "A",
            idle,
            Some("merge"),
            false,
            Some(quiet(Ci, false, None)),
        ),
        t("B", idle, None, false, Some(quiet(Ci, true, None))),
        t("C", idle, Some("merge"), true, Some(quiet(Ci, false, None))),
        t(
            "D",
            ThreadStatus::Running,
            Some("merge"),
            false,
            Some(quiet(Ci, false, None)),
        ),
        ThreadSummary {
            rolled_up_running: true,
            ..t("E", idle, Some("merge"), false, Some(quiet(Ci, true, None)))
        },
        t("F", idle, Some("merge"), false, None),
        t(
            "G",
            idle,
            None,
            false,
            Some(quiet(Sleeping, false, Some(WAKE))),
        ),
        t(
            "H",
            ThreadStatus::Failed,
            None,
            false,
            Some(quiet(Sleeping, true, Some(WAKE))),
        ),
        t(
            "J",
            idle,
            Some("ready"),
            false,
            Some(quiet(Sleeping, false, None)),
        ),
        ThreadSummary {
            rolled_up_running: true,
            ..t("K", idle, None, false, Some(quiet(Sleeping, false, None)))
        },
    ];
    shell.deliver(
        &mut desktop,
        &snapshot(1, vec![project("p1", "One")], threads, None),
    );
    let view = shell.view();
    let mark = |id: &str| row(&view, id).indicator;
    assert_eq!(mark("A"), I::CiWaiting);
    assert_eq!(mark("B"), I::CiWaitingRolledUp);
    assert_eq!(mark("C"), I::Waiting);
    assert_eq!(mark("D"), I::Running);
    assert_eq!(mark("E"), I::RunningRolledUp);
    assert_eq!(mark("F"), I::None);
    assert_eq!(mark("G"), I::Sleeping);
    assert_eq!(mark("H"), I::SleepingRolledUp);
    assert_eq!(mark("J"), I::Ready);
    assert_eq!(mark("K"), I::RunningRolledUp);
    assert_eq!(row(&view, "G").wakes_at.as_deref(), Some(WAKE));
    assert_eq!(row(&view, "H").wakes_at.as_deref(), Some(WAKE));
    assert_eq!(row(&view, "A").wakes_at, None);
    assert_eq!(
        row(&view, "A").stage,
        Some(StageBadgeView {
            label: "Merge".into(),
            tone: Neutral,
        })
    );
}

#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn thread_list_follows_snapshot_and_changes_and_recovers_from_a_gap() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    let projects = vec![project("p1", "One"), project("p2", "Two")];
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            projects.clone(),
            vec![
                full_thread(
                    "a",
                    "p1",
                    "Alpha",
                    ThreadStatus::Idle,
                    Some("build"),
                    Some("TASK-1"),
                    true,
                ),
                thread("b", "p1", "Beta", ThreadStatus::Running),
                thread("c", "p2", "Gamma", ThreadStatus::Failed),
                thread("d", "p2", "Delta", ThreadStatus::Idle),
            ],
            None,
        ),
    );
    assert_eq!(
        rows(&shell),
        vec![
            ("p1".into(), ids(&["a", "b"])),
            ("p2".into(), ids(&["c", "d"]))
        ]
    );
    let view = shell.view();
    let a = row(&view, "a");
    assert_eq!(
        (
            a.title.as_str(),
            a.status,
            a.stage.as_ref().map(|s| s.label.as_str()),
            a.backlog_task.as_deref(),
            a.needs_you
        ),
        (
            "Alpha",
            ThreadStatusView::Idle,
            Some("Build"),
            Some("TASK-1"),
            true
        )
    );
    assert_eq!(row(&view, "b").status, ThreadStatusView::Running);
    assert_eq!(row(&view, "c").status, ThreadStatusView::Failed);

    let mut two = change(2, 1);
    two.threads = vec![thread("a", "p1", "Alpha renamed", ThreadStatus::Running)];
    shell.deliver(&mut desktop, &Message::StateChange(two));
    let view = shell.view();
    assert_eq!(row(&view, "a").title, "Alpha renamed");
    assert_eq!(row(&view, "a").status, ThreadStatusView::Running);
    assert!(!row(&view, "a").needs_you);
    assert_eq!(
        rows(&shell),
        vec![
            ("p1".into(), ids(&["a", "b"])),
            ("p2".into(), ids(&["c", "d"]))
        ]
    );

    let mut three = change(3, 2);
    three.threads = vec![thread("e", "p1", "Epsilon", ThreadStatus::Idle)];
    three.removed_threads = vec!["c".into()];
    three.thread_order = Some(ids(&["e", "d", "b", "a"]));
    shell.deliver(&mut desktop, &Message::StateChange(three));
    assert_eq!(
        rows(&shell),
        vec![
            ("p1".into(), ids(&["e", "b", "a"])),
            ("p2".into(), ids(&["d"]))
        ]
    );
    assert!(desktop.read(&shell).is_empty());

    let before = rows(&shell);
    let mut five = change(5, 4);
    five.removed_threads = vec!["e".into()];
    shell.deliver(&mut desktop, &Message::StateChange(five));
    assert_eq!(rows(&shell), before);
    assert_eq!(
        desktop.read(&shell),
        vec![Message::Subscribe { thread: None }]
    );
    let mut six = change(6, 5);
    six.removed_threads = vec!["e".into()];
    shell.deliver(&mut desktop, &Message::StateChange(six));
    assert_eq!(rows(&shell), before);
    assert!(desktop.read(&shell).is_empty(), "one subscribe for both");
    let mut four = change(4, 3);
    four.threads = vec![thread("e", "p1", "Do not apply yet", ThreadStatus::Idle)];
    shell.deliver(&mut desktop, &Message::StateChange(four));
    assert_eq!(rows(&shell), before);
    assert!(
        shell
            .view()
            .projects
            .iter()
            .flat_map(|p| &p.threads)
            .all(|t| t.title != "Do not apply yet")
    );
    assert!(desktop.read(&shell).is_empty(), "still one subscribe");

    shell.deliver(
        &mut desktop,
        &snapshot(
            7,
            projects,
            vec![thread("z", "p2", "Zeta", ThreadStatus::Idle)],
            None,
        ),
    );
    assert_eq!(rows(&shell), vec![("p2".into(), ids(&["z"]))]);
    let mut eight = change(8, 7);
    eight.threads = vec![thread("y", "p1", "Y", ThreadStatus::Idle)];
    shell.deliver(&mut desktop, &Message::StateChange(eight));
    assert_eq!(
        rows(&shell),
        vec![("p1".into(), ids(&["y"])), ("p2".into(), ids(&["z"]))]
    );
}

fn entries(range: std::ops::Range<u32>) -> Vec<TranscriptEntry> {
    range
        .map(|i| entry(i, EntryKind::Assistant, &format!("entry {i}"), false))
        .collect()
}

fn thread_entries(shell: &Shell) -> Vec<(u32, String, bool)> {
    drawn_rows(&shell.view().thread.unwrap())
}

fn indexes(shell: &Shell) -> Vec<u32> {
    thread_entries(shell).iter().map(|e| e.0).collect()
}

fn online_with_thread() -> (Shell, FakeDesktop) {
    let mut desktop = FakeDesktop::new();
    let shell = online_with_thread_on(&mut desktop);
    (shell, desktop)
}

fn online_with_thread_on(desktop: &mut FakeDesktop) -> Shell {
    let mut shell = paired_online(desktop);
    shell.deliver(
        desktop,
        &snapshot(
            0,
            vec![project("p", "P")],
            vec![
                thread("t", "p", "T", ThreadStatus::Idle),
                thread("u", "p", "U", ThreadStatus::Idle),
            ],
            None,
        ),
    );
    shell
}
#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn open_thread_streams_and_pages_older_entries() {
    let (mut shell, mut desktop) = online_with_thread();
    shell.send(Event::OpenThread { thread: "t".into() });
    assert_eq!(
        desktop.read(&shell),
        vec![Message::Subscribe {
            thread: Some("t".into())
        }]
    );
    let mut page_entries = entries(40..59);
    page_entries.push(entry(59, EntryKind::Assistant, "streaming", true));
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![
                thread("t", "p", "T", ThreadStatus::Running),
                thread("u", "p", "U", ThreadStatus::Idle),
            ],
            Some(page("t", 40, page_entries)),
        ),
    );
    let thread_view = shell.view().thread.unwrap();
    assert_eq!(thread_view.first_index, Some(40));
    let drawn = drawn_rows(&thread_view);
    assert_eq!(drawn.first().unwrap().0, 40);
    assert_eq!(drawn.last().unwrap().0, 59);
    assert!(drawn.last().unwrap().2);
    assert!(thread_view.has_older);

    let mut two = change(2, 1);
    two.transcript = Some(page(
        "t",
        59,
        vec![entry(59, EntryKind::Assistant, "streaming longer", true)],
    ));
    shell.deliver(&mut desktop, &Message::StateChange(two));
    let last = thread_entries(&shell).pop().unwrap();
    assert_eq!(last, (59, "streaming longer".to_owned(), true));

    let mut three = change(3, 2);
    three.transcript = Some(page(
        "t",
        59,
        vec![
            entry(59, EntryKind::Assistant, "streaming longer still", false),
            entry(60, EntryKind::Tool, "tool", false),
        ],
    ));
    shell.deliver(&mut desktop, &Message::StateChange(three));
    let all = thread_entries(&shell);
    assert_eq!(all.len(), 21);
    assert_eq!(all[19], (59, "streaming longer still".to_owned(), false));
    assert_eq!(all[20].0, 60);

    let mut four = change(4, 3);
    four.transcript = Some(page(
        "u",
        59,
        vec![entry(59, EntryKind::Assistant, "other thread", false)],
    ));
    shell.deliver(&mut desktop, &Message::StateChange(four));
    assert_eq!(thread_entries(&shell), all);

    shell.send(Event::LoadOlder);
    shell.send(Event::LoadOlder);
    assert_eq!(
        desktop.read(&shell),
        vec![Message::PageRequest {
            thread: "t".into(),
            before: 40
        }]
    );
    assert!(shell.view().thread.unwrap().loading_older);
    shell.deliver(
        &mut desktop,
        &Message::TranscriptPage(page("t", 20, entries(20..40))),
    );
    assert_eq!(indexes(&shell), (20..=60).collect::<Vec<_>>());
    assert!(!shell.view().thread.unwrap().loading_older);

    shell.send(Event::LoadOlder);
    assert_eq!(
        desktop.read(&shell),
        vec![Message::PageRequest {
            thread: "t".into(),
            before: 20
        }]
    );
    shell.deliver(
        &mut desktop,
        &Message::TranscriptPage(page("t", 0, entries(0..20))),
    );
    assert_eq!(indexes(&shell), (0..=60).collect::<Vec<_>>());
    assert!(!shell.view().thread.unwrap().has_older);
    shell.send(Event::LoadOlder);
    assert!(desktop.read(&shell).is_empty());

    // a push that moves the start while a page request is open
    let (mut shell, mut desktop) = online_with_thread();
    shell.send(Event::OpenThread { thread: "t".into() });
    desktop.read(&shell);
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![
                thread("t", "p", "T", ThreadStatus::Idle),
                thread("u", "p", "U", ThreadStatus::Idle),
            ],
            Some(page("t", 40, entries(40..60))),
        ),
    );
    shell.send(Event::LoadOlder);
    assert_eq!(
        desktop.read(&shell),
        vec![Message::PageRequest {
            thread: "t".into(),
            before: 40
        }]
    );
    let mut two = change(2, 1);
    two.transcript = Some(page("t", 39, entries(39..60)));
    shell.deliver(&mut desktop, &Message::StateChange(two));
    shell.deliver(
        &mut desktop,
        &Message::TranscriptPage(page("t", 20, entries(20..40))),
    );
    assert!(!shell.view().thread.unwrap().loading_older);
    assert_eq!(indexes(&shell), (20..60).collect::<Vec<_>>());
    shell.send(Event::LoadOlder);
    assert_eq!(
        desktop.read(&shell),
        vec![Message::PageRequest {
            thread: "t".into(),
            before: 20
        }]
    );

    // a snapshot after a gap drops the request in flight and asks again; a late page of the
    // dropped request does not end the new one
    shell.deliver(
        &mut desktop,
        &snapshot(
            3,
            vec![project("p", "P")],
            vec![
                thread("t", "p", "T", ThreadStatus::Idle),
                thread("u", "p", "U", ThreadStatus::Idle),
            ],
            Some(page("t", 100, entries(100..120))),
        ),
    );
    assert_eq!(
        desktop.read(&shell),
        vec![Message::PageRequest {
            thread: "t".into(),
            before: 100
        }]
    );
    shell.deliver(
        &mut desktop,
        &Message::TranscriptPage(page("t", 0, entries(0..20))),
    );
    assert!(shell.view().thread.unwrap().loading_older);
    shell.send(Event::LoadOlder);
    assert!(desktop.read(&shell).is_empty());
    shell.deliver(
        &mut desktop,
        &Message::TranscriptPage(page("t", 80, entries(80..100))),
    );
    assert!(!shell.view().thread.unwrap().loading_older);
    assert_eq!(indexes(&shell), (80..120).collect::<Vec<_>>());
}

fn allows(shell: &Shell) -> [bool; 4] {
    let c = shell.view().thread.unwrap().composer;
    [c.can_send, c.can_steer, c.can_queue, c.can_stop]
}

fn command(id: &str, action: ThreadAction) -> Message {
    Message::Command {
        id: id.into(),
        thread: "t".into(),
        action,
    }
}

fn result(id: &str, ok: bool, error: Option<&str>) -> Message {
    Message::CommandResult {
        id: id.into(),
        ok,
        error: error.map(str::to_owned),
        thread: None,
        run: None,
    }
}
#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn composer_sends_steers_queues_and_stops() {
    for version in [MESSAGE_ID_SINCE_VERSION, MESSAGE_ID_SINCE_VERSION - 1] {
        sends_steers_queues_and_stops(version);
    }
    errors_belong_to_their_thread();
    a_waiting_send_keeps_its_result_with_its_thread();
}

#[allow(clippy::too_many_lines, reason = "one scenario, read top to bottom")]
fn sends_steers_queues_and_stops(version: u16) {
    let mut desktop = FakeDesktop::new();
    desktop.versions = VersionRange {
        min: 1,
        max: version,
    };
    let mut shell = online_with_thread_on(&mut desktop);
    let ids = version >= MESSAGE_ID_SINCE_VERSION;
    let start = shell.log.randoms.len();
    shell.send(Event::OpenThread { thread: "t".into() });
    desktop.read(&shell);
    assert_eq!(allows(&shell), [true, false, false, false]);

    shell.send(Event::Send {
        text: String::new(),
    });
    shell.send(Event::Send { text: "   ".into() });
    assert!(desktop.read(&shell).is_empty(), "blank texts send nothing");
    shell.send(Event::Steer {
        text: "Use X".into(),
    });
    assert!(
        desktop.read(&shell).is_empty(),
        "steer is not allowed while idle"
    );

    shell.send(Event::Send { text: "Hi".into() });
    let frames = desktop.read(&shell);
    let hi = sent_id(&shell, start, 0, "c1", ids);
    assert_eq!(
        frames,
        vec![command(
            &hi,
            ThreadAction::Send {
                text: "Hi".into(),
                attachments: Vec::new()
            }
        )]
    );
    assert!(shell.view().thread.unwrap().composer.pending);
    shell.deliver(&mut desktop, &result(&hi, true, None));
    assert!(!shell.view().thread.unwrap().composer.pending);

    let mut running = change(1, 0);
    running.threads = vec![thread("t", "p", "T", ThreadStatus::Running)];
    shell.deliver(&mut desktop, &Message::StateChange(running));
    assert_eq!(allows(&shell), [false, true, true, true]);
    shell.send(Event::Send {
        text: "nope".into(),
    });
    shell.send(Event::Steer { text: " ".into() });
    assert!(desktop.read(&shell).is_empty());

    shell.send(Event::Steer {
        text: "Use X".into(),
    });
    shell.send(Event::Queue {
        text: "Then Y".into(),
    });
    shell.send(Event::Stop);
    let frames = desktop.read(&shell);
    let use_x = sent_id(&shell, start, 1, "c2", ids);
    let then_y = sent_id(&shell, start, 2, "c3", ids);
    let stop = if ids { "c1" } else { "c4" };
    assert_eq!(
        frames,
        vec![
            command(
                &use_x,
                ThreadAction::Steer {
                    text: "Use X".into(),
                    attachments: Vec::new()
                }
            ),
            command(
                &then_y,
                ThreadAction::Queue {
                    text: "Then Y".into(),
                    attachments: Vec::new()
                }
            ),
            command(stop, ThreadAction::Stop),
        ]
    );
    for id in [&use_x, &then_y] {
        assert!(shell.view().thread.unwrap().composer.pending);
        shell.deliver(&mut desktop, &result(id, true, None));
    }
    let composer = shell.view().thread.unwrap().composer;
    assert!(!composer.pending, "a waiting stop is not pending");
    assert!(composer.stopping);
    shell.deliver(&mut desktop, &result(stop, false, Some("Thread busy")));
    let composer = shell.view().thread.unwrap().composer;
    assert!(!composer.pending);
    assert_eq!(composer.error.as_deref(), Some("Thread busy"));
    let asked = shell.log.randoms[start..]
        .iter()
        .filter(|(len, _)| *len == 16)
        .count();
    assert_eq!(asked, if ids { 3 } else { 0 });
    if ids {
        assert!(hi != use_x && use_x != then_y && hi != then_y);
        double_tap_sends_once();
    }
}

/// The id of the `nth` message since `start`: from the random bytes on version 16, else `counted`.
fn sent_id(shell: &Shell, start: usize, nth: usize, counted: &str, ids: bool) -> String {
    if !ids {
        return counted.into();
    }
    let (_, bytes) = shell.log.randoms[start..]
        .iter()
        .filter(|(len, _)| *len == 16)
        .nth(nth)
        .expect("random bytes for a message id");
    format!("m-{}", data_encoding::HEXLOWER.encode(bytes))
}

/// A second send while the core waits for its random bytes goes nowhere.
fn double_tap_sends_once() {
    let (mut shell, mut desktop) = online_with_thread();
    shell.send(Event::OpenThread { thread: "t".into() });
    desktop.read(&shell);
    shell.defer_random = true;
    shell.send(Event::Send {
        text: "First".into(),
    });
    shell.send(Event::Send {
        text: "Second".into(),
    });
    assert!(desktop.read(&shell).is_empty(), "no frame before the bytes");
    assert!(shell.view().thread.unwrap().composer.pending);
    assert_eq!(shell.held_random_count(), 1);
    shell.release_random();
    let frames = desktop.read(&shell);
    assert_eq!(frames.len(), 1);
    let Message::Command {
        action: ThreadAction::Send { text, .. },
        ..
    } = &frames[0]
    else {
        panic!("expected a send command");
    };
    assert_eq!(text, "First");
}

fn a_waiting_send_keeps_its_result_with_its_thread() {
    let (mut shell, mut desktop) = online_with_thread();
    shell.send(Event::OpenThread { thread: "t".into() });
    desktop.read(&shell);
    shell.defer_random = true;
    shell.send(Event::Send {
        text: "to T".into(),
    });
    shell.send(Event::OpenThread { thread: "u".into() });
    desktop.read(&shell);
    shell.release_random();
    let frames = desktop.read(&shell);
    let Message::Command { id, thread, .. } = &frames[0] else {
        panic!("expected a command");
    };
    assert_eq!(thread, "t");
    shell.deliver(&mut desktop, &result(id, false, Some("T is busy")));
    let composer = shell.view().thread.unwrap().composer;
    assert_eq!(composer.error, None);
    assert!(!composer.pending);
}

fn errors_belong_to_their_thread() {
    // an error belongs to its thread
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    let both = || {
        vec![
            thread("t", "p", "T", ThreadStatus::Idle),
            thread("u", "p", "U", ThreadStatus::Idle),
        ]
    };
    shell.deliver(
        &mut desktop,
        &snapshot(0, vec![project("p", "P")], both(), None),
    );
    shell.send(Event::OpenThread { thread: "t".into() });
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            both(),
            Some(page("t", 0, vec![])),
        ),
    );
    let start = shell.log.randoms.len();
    shell.send(Event::Send {
        text: "hello".into(),
    });
    shell.send(Event::Send {
        text: "again".into(),
    });
    shell.send(Event::OpenThread { thread: "u".into() });
    shell.deliver(
        &mut desktop,
        &snapshot(
            2,
            vec![project("p", "P")],
            both(),
            Some(page("u", 0, vec![])),
        ),
    );
    shell.deliver(
        &mut desktop,
        &result(
            &sent_id(&shell, start, 0, "c1", true),
            false,
            Some("T is busy"),
        ),
    );
    let thread_view = shell.view().thread.unwrap();
    assert_eq!(thread_view.id, "u");
    assert_eq!(thread_view.composer.error, None);
    shell.send(Event::Send {
        text: "hello U".into(),
    });
    shell.deliver(
        &mut desktop,
        &result(
            &sent_id(&shell, start, 2, "c3", true),
            false,
            Some("U is busy"),
        ),
    );
    let failed = |shell: &Shell| {
        let thread = shell.view().thread.unwrap();
        assert_eq!(thread.composer.error, None);
        let rows = thread.failed.into_iter();
        rows.map(|m| (m.text, m.reason)).collect::<Vec<_>>()
    };
    let in_u = [("hello U".to_owned(), "U is busy".to_owned())];
    assert_eq!(failed(&shell), in_u);
    shell.deliver(
        &mut desktop,
        &result(
            &sent_id(&shell, start, 1, "c2", true),
            false,
            Some("T is busy"),
        ),
    );
    assert_eq!(failed(&shell), in_u);
}

#[test]
fn composer_view_follows_the_summary_the_run_state_and_the_connection() {
    let (mut shell, mut desktop) = online_with_thread();
    shell.send(Event::OpenThread { thread: "t".into() });
    desktop.read(&shell);
    let with_model = |status| ThreadSummary {
        model: Some("claude-bridge:claude-opus-5-5".into()),
        thinking_level: Some("high".into()),
        ..thread("t", "p", "T", status)
    };
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![with_model(ThreadStatus::Running)],
            Some(page("t", 0, entries(0..5))),
        ),
    );
    let c = shell.view().thread.unwrap().composer;
    assert_eq!(c.model.as_deref(), Some("claude-bridge:claude-opus-5-5"));
    assert_eq!(c.thinking_level.as_deref(), Some("high"));
    assert!(c.running);
    assert!(!c.stale);

    shell.deliver(
        &mut desktop,
        &snapshot(
            2,
            vec![project("p", "P")],
            vec![with_model(ThreadStatus::Idle)],
            Some(page("t", 0, entries(0..5))),
        ),
    );
    let c = shell.view().thread.unwrap().composer;
    assert!(!c.running);
    assert!(!c.stale);

    shell.deliver(
        &mut desktop,
        &snapshot(
            3,
            vec![project("p", "P")],
            vec![with_model(ThreadStatus::Running)],
            Some(page("t", 0, entries(0..5))),
        ),
    );
    assert!(shell.view().thread.unwrap().composer.running);
    shell.presence(false);
    let c = shell.view().thread.unwrap().composer;
    assert!(c.stale);
    assert!(!c.running);
    assert_eq!(c.model.as_deref(), Some("claude-bridge:claude-opus-5-5"));
    assert_eq!(c.thinking_level.as_deref(), Some("high"));
}

/// T and U with T's transcript; `running` sets T's status, `queued` its queue, `cards` its cards.
fn stale_case_snapshot(status: ThreadStatus, queued: bool, card: bool, read_only: bool) -> Message {
    let mut t = thread("t", "p", "T", status);
    if read_only {
        t.workflow_archived = true;
    }
    let Message::StateSnapshot(mut snapshot) = snapshot(
        1,
        vec![project("p", "P")],
        vec![t, thread("u", "p", "U", ThreadStatus::Idle)],
        Some(page("t", 5, entries(5..10))),
    ) else {
        unreachable!()
    };
    if queued {
        snapshot.queue = vec![QueuedMessage {
            id: "q1".into(),
            text: "queued".into(),
            attachments: 0,
            can_steer: false,
            can_edit: false,
            steering: false,
        }];
    }
    if card {
        snapshot.cards = vec![Card {
            id: "card".into(),
            thread: "t".into(),
            subtask: None,
            from: None,
            heading: "Which?".into(),
            options: vec!["A".into()],
            close: CardClose::Dismiss,
        }];
    }
    Message::StateSnapshot(snapshot)
}

fn stale_case(message: &Message) -> (Shell, FakeDesktop) {
    let (mut shell, mut desktop) = online_with_thread();
    shell.send(Event::OpenThread { thread: "t".into() });
    desktop.read(&shell);
    shell.deliver(&mut desktop, message);
    (shell, desktop)
}

fn reconnect_stale(shell: &mut Shell, desktop: &mut FakeDesktop, offline: bool) -> FakeDesktop {
    let mut desktop = desktop.restarted();
    if offline {
        shell.presence(true);
    } else {
        shell.advance(500);
        shell.socket(SocketEvent::Opened);
        shell.presence(true);
    }
    assert_eq!(shell.handshake(&mut desktop), Ok(false));
    assert!(shell.view().stale, "still stale until the snapshot");
    desktop.read(shell);
    desktop
}

fn commands(shell: &Shell, desktop: &mut FakeDesktop) -> Vec<Message> {
    let mut messages = desktop.read(shell);
    messages.retain(|m| matches!(m, Message::Command { .. }));
    messages
}

#[test]
fn a_stop_waiting_at_a_connection_loss_gives_way_to_the_real_state() {
    let running = stale_case_snapshot(ThreadStatus::Running, false, false, false);
    let (mut shell, mut desktop) = stale_case(&running);
    shell.send(Event::Stop);
    let c = shell.view().thread.unwrap().composer;
    assert!(c.stopping && c.running && !c.pending && !c.can_stop);
    assert!(c.can_steer && c.can_queue);
    assert_eq!(commands(&shell, &mut desktop).len(), 1);

    shell.closed(1006);
    let c = shell.view().thread.unwrap().composer;
    assert!(!c.stopping);
    assert_eq!(
        c.error.as_deref(),
        Some("Not confirmed: the connection was lost.")
    );

    let mut desktop = reconnect_stale(&mut shell, &mut desktop, false);
    shell.deliver(&mut desktop, &running);
    let c = shell.view().thread.unwrap().composer;
    assert!(c.running && !c.stopping && c.can_stop);
    assert!(commands(&shell, &mut desktop).is_empty(), "no second stop");
}

#[test]
fn a_late_success_keeps_a_newer_stops_error() {
    let running = stale_case_snapshot(ThreadStatus::Running, false, false, false);
    let (mut shell, mut desktop) = stale_case(&running);
    let sent = |shell: &Shell, desktop: &mut FakeDesktop| {
        let frames = commands(shell, desktop);
        let [Message::Command { id, .. }] = frames.as_slice() else {
            panic!("expected one command");
        };
        id.clone()
    };
    let error = |shell: &Shell| shell.view().thread.unwrap().composer.error;
    let status = |shell: &mut Shell, desktop: &mut FakeDesktop, seq, status| {
        let mut next = change(seq, seq - 1);
        next.threads = vec![thread("t", "p", "T", status)];
        shell.deliver(desktop, &Message::StateChange(next));
    };

    shell.send(Event::Stop);
    let first = sent(&shell, &mut desktop);
    status(&mut shell, &mut desktop, 2, ThreadStatus::Idle);
    status(&mut shell, &mut desktop, 3, ThreadStatus::Running);
    shell.send(Event::Queue {
        text: "Then Y".into(),
    });
    let queued = sent(&shell, &mut desktop);
    shell.send(Event::Stop);
    let second = sent(&shell, &mut desktop);
    shell.deliver(&mut desktop, &result(&second, false, Some("Stop failed")));
    assert_eq!(error(&shell).as_deref(), Some("Stop failed"));

    shell.deliver(&mut desktop, &result(&first, true, None));
    assert_eq!(error(&shell).as_deref(), Some("Stop failed"));
    shell.deliver(&mut desktop, &result(&queued, true, None));
    assert_eq!(error(&shell).as_deref(), Some("Stop failed"));

    shell.send(Event::Stop);
    assert_eq!(error(&shell), None);
}

#[test]
fn unreachable_desktop_keeps_a_stale_view_that_allows_only_send() {
    let running = stale_case_snapshot(ThreadStatus::Running, false, false, false);
    for offline in [true, false] {
        let (mut shell, mut desktop) = stale_case(&running);
        shell.send(Event::Stop);
        assert!(shell.view().thread.unwrap().composer.stopping);
        let mut before = shell.view();
        before.projects.iter_mut().for_each(|p| {
            p.menu = None;
            p.can_decide = false;
            p.threads.iter_mut().for_each(|t| t.can_archive = false);
        });
        desktop.read(&shell);

        if offline {
            shell.presence(false);
        } else {
            shell.closed(1006);
        }
        let view = shell.view();
        assert!(view.stale);
        assert_eq!(view.projects, before.projects);
        let thread_view = view.thread.unwrap();
        assert_eq!(thread_view.items, before.thread.unwrap().items);
        assert!(thread_view.has_older);
        let c = thread_view.composer;
        assert!(c.can_send);
        assert!(!(c.can_steer || c.can_queue || c.can_stop || c.can_attach));
        assert!(!c.pending);
        assert_eq!(
            c.error.as_deref(),
            Some("Not confirmed: the connection was lost.")
        );

        let frames = shell.log.binaries.len();
        shell.send(Event::Steer { text: "Hi".into() });
        shell.send(Event::Queue { text: "Hi".into() });
        shell.send(Event::Stop);
        shell.send(Event::LoadOlder);
        assert_eq!(shell.log.binaries.len(), frames, "nothing is sent");
        assert!(shell.view().thread.unwrap().waiting.is_empty());

        let mut desktop = reconnect_stale(&mut shell, &mut desktop, offline);
        shell.deliver(&mut desktop, &running);
        let view = shell.view();
        assert!(!view.stale);
        let c = view.thread.unwrap().composer;
        assert!(c.can_steer && c.can_queue && c.can_stop);
    }

    let remove = Event::RemoveQueued {
        message: "q1".into(),
    };
    let carded = stale_case_snapshot(ThreadStatus::Idle, false, true, false);
    let queued = stale_case_snapshot(ThreadStatus::Running, true, false, false);
    for (snapshot, event) in [(&carded, Event::DismissCard), (&queued, remove.clone())] {
        let (mut shell, mut desktop) = stale_case(snapshot);
        shell.send(event.clone());
        let view = shell.view().thread.unwrap();
        if matches!(event, Event::RemoveQueued { .. }) {
            assert!(view.queue.is_empty() && !view.composer.pending);
        } else {
            assert!(view.composer.pending);
        }
        shell.closed(1006);
        let c = shell.view().thread.unwrap().composer;
        assert!(!c.pending);
        assert_eq!(
            c.error.as_deref(),
            Some("Not confirmed: the connection was lost.")
        );
        let frames = shell.log.binaries.len();
        shell.send(event);
        shell.send(remove.clone());
        shell.send(Event::PickThreadThinking {
            level: "high".into(),
        });
        assert_eq!(shell.log.binaries.len(), frames, "nothing is sent");
        let mut desktop = reconnect_stale(&mut shell, &mut desktop, false);
        shell.deliver(&mut desktop, snapshot);
        assert!(commands(&shell, &mut desktop).is_empty());
    }

    let read_only = stale_case_snapshot(ThreadStatus::Idle, false, false, true);
    let (mut shell, mut desktop) = stale_case(&read_only);
    shell.closed(1006);
    assert!(!shell.view().thread.unwrap().composer.can_send);
    shell.send(Event::Send {
        text: "text".into(),
    });
    assert!(shell.view().thread.unwrap().waiting.is_empty());
    let mut desktop = reconnect_stale(&mut shell, &mut desktop, false);
    shell.deliver(&mut desktop, &read_only);
    assert!(commands(&shell, &mut desktop).is_empty());
}

#[test]
fn a_snapshot_and_its_same_sequence_changes_give_the_whole_list() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(
        &mut desktop,
        &snapshot(
            4,
            vec![project("p1", "One")],
            vec![thread("a", "p1", "Alpha", ThreadStatus::Idle)],
            None,
        ),
    );
    let mut rest = change(4, 4);
    rest.threads = vec![
        thread("b", "p1", "Beta", ThreadStatus::Idle),
        thread("c", "p1", "Gamma", ThreadStatus::Idle),
    ];
    rest.projects = Some(vec![project("p1", "One"), project("p2", "Two")]);
    rest.thread_order = Some(ids(&["c", "a", "b"]));
    shell.deliver(&mut desktop, &Message::StateChange(rest));
    let mut next = change(5, 4);
    next.threads = vec![thread("d", "p2", "Delta", ThreadStatus::Idle)];
    shell.deliver(&mut desktop, &Message::StateChange(next));
    assert_eq!(
        rows(&shell),
        vec![
            ("p1".into(), ids(&["c", "a", "b"])),
            ("p2".into(), ids(&["d"]))
        ]
    );
    assert!(desktop.read(&shell).is_empty());
}

#[test]
fn a_thread_of_5000_entries_loads_older_entries_page_by_page() {
    const PAGE: u32 = 50;
    let page_of = |start: u32| {
        let entries = (start..start + PAGE)
            .map(|i| entry(i, EntryKind::Assistant, &format!("e{i}"), false))
            .collect();
        page("t", start, entries)
    };
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(
        &mut desktop,
        &snapshot(
            0,
            vec![project("p", "P")],
            vec![thread("t", "p", "T", ThreadStatus::Idle)],
            None,
        ),
    );
    shell.send(Event::OpenThread { thread: "t".into() });
    assert_eq!(
        desktop.read(&shell),
        vec![Message::Subscribe {
            thread: Some("t".into())
        }]
    );
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![thread("t", "p", "T", ThreadStatus::Idle)],
            Some(page_of(4950)),
        ),
    );
    assert!(desktop.read(&shell).is_empty());
    let view = shell.view().thread.unwrap();
    assert_eq!(view.items.len(), 50);
    assert!(view.has_older);

    let mut rounds = 0;
    while indexes(&shell)[0] > 0 {
        let lowest = indexes(&shell)[0];
        shell.send(Event::LoadOlder);
        shell.send(Event::LoadOlder);
        assert_eq!(
            desktop.read(&shell),
            vec![Message::PageRequest {
                thread: "t".into(),
                before: lowest
            }]
        );
        assert!(shell.view().thread.unwrap().loading_older);
        shell.deliver(
            &mut desktop,
            &Message::TranscriptPage(page_of(lowest - PAGE)),
        );
        assert!(!shell.view().thread.unwrap().loading_older);
        assert_eq!(indexes(&shell), ((lowest - PAGE)..5000).collect::<Vec<_>>());
        rounds += 1;
    }
    assert_eq!(rounds, 99);
    assert_eq!(indexes(&shell), (0..5000).collect::<Vec<_>>());
    assert!(!shell.view().thread.unwrap().has_older);
    shell.send(Event::LoadOlder);
    assert!(desktop.read(&shell).is_empty());
}

fn settled_snapshot(seq: u32) -> Message {
    snapshot(
        seq,
        vec![project("p", "P")],
        vec![
            full_thread("w:a", "p", "A", ThreadStatus::Idle, None, None, true),
            thread("w:b", "p", "B", ThreadStatus::Idle),
        ],
        None,
    )
}

#[test]
fn settled_threads_follow_the_mirror_only_while_it_is_current() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    assert_eq!(shell.view().settled_threads, None, "no data yet");

    shell.deliver(&mut desktop, &settled_snapshot(1));
    assert_eq!(shell.view().settled_threads, Some(ids(&["w:b"])));

    let mut page = change(1, 1);
    let mut worker = full_thread("w:k", "p", "K", ThreadStatus::Idle, None, None, true);
    worker.task_lead = Some("w:b".into());
    page.threads = vec![worker, thread("w:c", "p", "C", ThreadStatus::Idle)];
    shell.deliver(&mut desktop, &Message::StateChange(page));
    assert_eq!(shell.view().settled_threads, Some(ids(&["w:b", "w:c"])));

    let mut two = change(2, 1);
    two.threads = vec![thread("w:a", "p", "A", ThreadStatus::Idle)];
    shell.deliver(&mut desktop, &Message::StateChange(two));
    assert_eq!(
        shell.view().settled_threads,
        Some(ids(&["w:a", "w:b", "w:c"]))
    );

    shell.presence(false);
    assert_eq!(shell.view().settled_threads, None);
    shell.closed(1006);
    shell.advance(500);
    shell.socket(SocketEvent::Opened);
    shell.presence(true);
    let mut desktop = desktop.restarted();
    assert_eq!(shell.handshake(&mut desktop), Ok(false));
    assert_eq!(shell.view().settled_threads, None, "still stale");
    desktop.read(&shell);
    shell.deliver(&mut desktop, &settled_snapshot(1));
    assert_eq!(shell.view().settled_threads, Some(ids(&["w:b"])));
}

#[test]
fn snapshot_keeps_older_pages_and_replaces_rows_after_a_gap() {
    let (mut shell, mut desktop) = online_with_thread();
    shell.send(Event::OpenThread { thread: "t".into() });
    desktop.read(&shell);
    let snap = |seq: u32, page_entries: Vec<TranscriptEntry>, start: u32| {
        snapshot(
            seq,
            vec![project("p", "P")],
            vec![thread("t", "p", "T", ThreadStatus::Idle)],
            Some(page("t", start, page_entries)),
        )
    };
    shell.deliver(&mut desktop, &snap(1, entries(100..150), 100));
    shell.send(Event::LoadOlder);
    desktop.read(&shell);
    shell.deliver(
        &mut desktop,
        &Message::TranscriptPage(page("t", 50, entries(50..100))),
    );
    assert_eq!(indexes(&shell), (50..150).collect::<Vec<_>>());

    let mut newer = entries(110..160);
    newer[30] = entry(140, EntryKind::Assistant, "new text", false);
    shell.deliver(&mut desktop, &snap(2, newer, 110));
    assert_eq!(indexes(&shell), (50..160).collect::<Vec<_>>());
    let all = thread_entries(&shell);
    assert_eq!(all[90].1, "new text");
    assert!(shell.view().thread.unwrap().has_older);

    shell.send(Event::LoadOlder);
    assert_eq!(
        desktop.read(&shell),
        vec![Message::PageRequest {
            thread: "t".into(),
            before: 50
        }]
    );
    shell.deliver(&mut desktop, &snap(3, entries(120..170), 120));
    assert_eq!(
        desktop.read(&shell),
        vec![Message::PageRequest {
            thread: "t".into(),
            before: 50
        }],
        "a page in flight when a snapshot arrives is asked for again"
    );
    shell.deliver(
        &mut desktop,
        &Message::TranscriptPage(page("t", 0, entries(0..50))),
    );
    assert_eq!(indexes(&shell), (0..170).collect::<Vec<_>>());
    assert!(!shell.view().thread.unwrap().loading_older);

    shell.deliver(&mut desktop, &snap(4, entries(300..350), 300));
    assert_eq!(indexes(&shell), (300..350).collect::<Vec<_>>());
}

#[test]
fn a_snapshot_without_the_open_page_keeps_rows_refreshing_and_asks_again() {
    let (mut shell, mut desktop) = online_with_thread();
    shell.send(Event::OpenThread { thread: "t".into() });
    desktop.read(&shell);
    let threads = || {
        vec![
            thread("t", "p", "T", ThreadStatus::Idle),
            thread("u", "p", "U", ThreadStatus::Idle),
        ]
    };
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            threads(),
            Some(page("t", 0, entries(0..5))),
        ),
    );
    assert!(!shell.view().thread.unwrap().refreshing);

    shell.presence(false);
    shell.presence(true);
    let mut desktop = desktop.restarted();
    assert_eq!(shell.handshake(&mut desktop), Ok(false));
    assert_eq!(
        desktop.read(&shell),
        vec![Message::Subscribe {
            thread: Some("t".into())
        }]
    );
    shell.deliver(
        &mut desktop,
        &snapshot(1, vec![project("p", "P")], threads(), None),
    );
    let view = shell.view();
    assert!(!view.stale);
    let open = view.thread.unwrap();
    assert_eq!(drawn_rows(&open).len(), 5, "the rows stay");
    assert!(open.refreshing && !open.loading);

    shell.advance(2000);
    assert_eq!(
        desktop.read(&shell),
        vec![Message::Subscribe {
            thread: Some("t".into())
        }]
    );
    shell.deliver(
        &mut desktop,
        &snapshot(
            2,
            vec![project("p", "P")],
            threads(),
            Some(page("t", 0, entries(0..6))),
        ),
    );
    let open = shell.view().thread.unwrap();
    assert!(!open.refreshing);
    assert_eq!(drawn_rows(&open).len(), 6);

    // In the same session, a change with a gap makes the phone resync, and the answer leaves the page out.
    shell.deliver(&mut desktop, &Message::StateChange(change(9, 8)));
    assert_eq!(
        desktop.read(&shell),
        vec![Message::Subscribe {
            thread: Some("t".into())
        }]
    );
    shell.deliver(
        &mut desktop,
        &snapshot(10, vec![project("p", "P")], threads(), None),
    );
    let open = shell.view().thread.unwrap();
    assert_eq!(drawn_rows(&open).len(), 6, "the rows stay");
    assert!(
        open.refreshing,
        "a page-less resync marks the rows refreshing"
    );
    shell.advance(2000);
    assert_eq!(
        desktop.read(&shell),
        vec![Message::Subscribe {
            thread: Some("t".into())
        }]
    );
}

#[test]
fn opening_the_open_thread_again_keeps_its_rows() {
    let (mut shell, mut desktop) = online_with_thread();
    shell.send(Event::OpenThread { thread: "t".into() });
    desktop.read(&shell);
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("p", "P")],
            vec![
                thread("t", "p", "T", ThreadStatus::Idle),
                thread("u", "p", "U", ThreadStatus::Idle),
            ],
            Some(page("t", 0, entries(0..5))),
        ),
    );
    shell.send(Event::NotificationOpened { thread: "t".into() });
    let open = shell.view().thread.unwrap();
    assert_eq!(drawn_rows(&open).len(), 5);
    assert!(!open.loading);
    assert!(desktop.read(&shell).is_empty(), "no subscribe is sent");
}

#[test]
fn rows_get_the_pause_mark_and_the_pause_action() {
    use PauseActionView as A;
    use ThreadIndicatorView as I;
    let t = |id: &str, status, pause, pause_action, needs_you| ThreadSummary {
        pause,
        pause_action,
        ..full_thread(id, "p1", id, status, None, None, needs_you)
    };
    let (idle, running) = (ThreadStatus::Idle, ThreadStatus::Running);
    let paused = Some(ThreadPause::Paused);
    let resume = Some(PauseAction::Resume);
    let threads = vec![
        t("R", running, None, Some(PauseAction::Pause), false),
        t("G", running, Some(ThreadPause::Pausing), None, false),
        t("P", idle, paused, resume, false),
        t("C", idle, paused, None, false),
        t(
            "D",
            idle,
            Some(ThreadPause::PausedDisk),
            Some(PauseAction::ResumeAnyway),
            false,
        ),
        t("Q", idle, paused, resume, true),
        t("I", idle, None, None, false),
    ];
    let state = snapshot(1, vec![project("p1", "One")], threads, None);
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &state);
    let view = shell.view();
    let shown: Vec<_> = ["R", "G", "P", "C", "D", "Q", "I"]
        .into_iter()
        .map(|id| (row(&view, id).indicator, row(&view, id).pause_action))
        .collect();
    assert_eq!(
        shown,
        [
            (I::Running, Some(A::Pause)),
            (I::Pausing, None),
            (I::Paused, Some(A::Resume)),
            (I::Paused, None),
            (I::PausedDisk, Some(A::ResumeAnyway)),
            (I::Waiting, Some(A::Resume)),
            (I::None, None),
        ]
    );

    let nothing_offered_or_sent = |shell: &mut Shell, desktop: &mut FakeDesktop| {
        let view = shell.view();
        let rows = view.projects.iter().flat_map(|p| &p.threads);
        assert_eq!(rows.clone().count(), 7);
        assert!(rows.into_iter().all(|r| r.pause_action.is_none()));
        desktop.read(shell);
        shell.send(Event::PauseThread { thread: "R".into() });
        shell.send(Event::ResumeThread { thread: "P".into() });
        assert!(desktop.read(shell).is_empty());
    };
    shell.presence(false);
    nothing_offered_or_sent(&mut shell, &mut desktop);
    shell.closed(1006);
    shell.advance(500);
    assert_eq!(shell.connect_and_handshake(&mut desktop), Ok(false));
    assert!(shell.view().stale);
    nothing_offered_or_sent(&mut shell, &mut desktop);

    let mut old = FakeDesktop::new();
    old.versions = VersionRange { min: 1, max: 18 };
    let mut shell = paired_online(&mut old);
    shell.deliver(&mut old, &state);
    assert_eq!(old.session.as_ref().map(Session::version), Some(18));
    nothing_offered_or_sent(&mut shell, &mut old);
}
