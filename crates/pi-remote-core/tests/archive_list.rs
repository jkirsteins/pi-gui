//! Tests for the Archive tab, against a fake desktop.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::{ArchivedTask, Message, VersionRange};

fn task(thread: &str, title: &str, epic: Option<&str>, summary: Option<&str>) -> ArchivedTask {
    ArchivedTask {
        thread: thread.into(),
        title: title.into(),
        project: "game".into(),
        epic: epic.map(Into::into),
        archived_at: "2027-01-01T10:00:00.000Z".into(),
        summary: summary.map(Into::into),
        report: summary
            .map(|_| {
                vec![
                    "Task closed after 11 h 48 min.".into(),
                    "- Disk space freed: 38 GB".into(),
                ]
            })
            .unwrap_or_default(),
        cleanup: summary.map(|_| "Deleted three simulators.".into()),
    }
}

#[test]
fn opening_the_archive_asks_the_desktop_and_shows_its_tasks() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    assert_eq!(shell.view().archive, None);

    shell.send(Event::OpenArchive);
    assert!(desktop.read(&shell).contains(&Message::ArchiveRequest));
    let view = shell.view().archive.expect("open");
    assert!(view.loading);
    assert_eq!(view.rows, vec![]);
    assert_eq!(view.unavailable, None);

    shell.deliver(
        &mut desktop,
        &Message::ArchiveList {
            tasks: vec![
                task(
                    "t1",
                    "[Done] TASK-22: Teal icon",
                    Some("TASK-20: New look"),
                    Some("11 h 48 min - 38 GB"),
                ),
                task("t2", "Notes", None, None),
            ],
        },
    );
    let view = shell.view().archive.expect("open");
    assert!(!view.loading);
    assert_eq!(
        view.rows,
        vec![
            ArchiveRowView {
                id: "t1".into(),
                title: "[Done] TASK-22: Teal icon".into(),
                context: "game - TASK-20: New look".into(),
                summary: Some("11 h 48 min - 38 GB".into()),
                archived_at: "2027-01-01T10:00:00.000Z".into(),
                report: vec![
                    "Task closed after 11 h 48 min.".into(),
                    "- Disk space freed: 38 GB".into(),
                ],
                cleanup: Some("Deleted three simulators.".into()),
            },
            ArchiveRowView {
                id: "t2".into(),
                title: "Notes".into(),
                context: "game".into(),
                summary: None,
                archived_at: "2027-01-01T10:00:00.000Z".into(),
                report: vec![],
                cleanup: None,
            },
        ]
    );

    shell.send(Event::CloseArchive);
    assert_eq!(shell.view().archive, None);
    // An answer that comes after the tab closed opens nothing.
    shell.deliver(&mut desktop, &Message::ArchiveList { tasks: vec![] });
    assert_eq!(shell.view().archive, None);
}

#[test]
fn opening_the_archive_again_asks_again_and_keeps_the_rows_meanwhile() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.send(Event::OpenArchive);
    desktop.read(&shell);
    shell.deliver(
        &mut desktop,
        &Message::ArchiveList {
            tasks: vec![task("t2", "Notes", None, None)],
        },
    );
    shell.send(Event::OpenArchive);
    assert!(desktop.read(&shell).contains(&Message::ArchiveRequest));
    let view = shell.view().archive.expect("open");
    assert_eq!(view.rows.len(), 1);
    assert!(!view.loading);
}

#[test]
fn an_older_desktop_is_not_asked_and_the_tab_says_why() {
    let mut old = FakeDesktop::new();
    old.versions = VersionRange { min: 1, max: 19 };
    let mut shell = paired_online(&mut old);
    shell.send(Event::OpenArchive);
    assert!(!old.read(&shell).contains(&Message::ArchiveRequest));
    let view = shell.view().archive.expect("open");
    assert!(!view.loading);
    assert_eq!(
        view.unavailable.as_deref(),
        Some("Update the desktop app on your Mac to see archived tasks here.")
    );
}
