//! The rules of the thread and project actions.

use pi_client_core::thread_actions::{
    Action, Candidate, Change, Field, Folder, Live, MenuEntry, OrderEdit, PauseAction, PauseFacts,
    Question, Removal, RemovalKind, Selection, Set, ThreadFlags, apply_order_edit, archive_asks,
    can_fork, can_stop, change_of, edit, name_changes, pause_action, pinned_order, question,
    removal, row_button, selection_after_archive, thread_menu,
};
use pi_client_core::thread_tree::ThreadRef;

fn thread() -> ThreadRef {
    ThreadRef::new("w", "s")
}

#[test]
fn stop_is_only_for_a_running_thread_that_no_other_thread_leads() {
    assert!(can_stop(true, false));
    assert!(!can_stop(true, true));
    assert!(!can_stop(false, false));
    assert!(!can_stop(false, true));
}

#[test]
fn fork_is_only_for_a_thread_that_is_not_running() {
    assert!(can_fork(false));
    assert!(!can_fork(true));
}

#[test]
fn an_empty_or_unchanged_name_is_no_change() {
    assert!(name_changes("Alpha".as_bytes(), "Beta".as_bytes()));
    assert!(name_changes("".as_bytes(), "Beta".as_bytes()));
    assert!(name_changes("Alpha".as_bytes(), "alpha".as_bytes()));
    assert!(!name_changes("Alpha".as_bytes(), "Alpha".as_bytes()));
    assert!(!name_changes("Alpha".as_bytes(), "".as_bytes()));
}

#[test]
fn a_thread_that_is_not_done_asks_before_it_archives() {
    assert!(archive_asks(false));
    assert!(!archive_asks(true));
}

#[test]
fn the_four_questions_have_fixed_texts() {
    assert_eq!(
        question(Question::Archive, "title"),
        "Archive \"title\"? It is not done."
    );
    assert_eq!(
        question(Question::RemoveWorktree, "name"),
        "Remove worktree name? This removes the git worktree from disk."
    );
    assert_eq!(
        question(Question::RemoveFromSidebar, "name"),
        "Remove name from the sidebar? This will not delete any files."
    );
    assert_eq!(
        question(Question::RemoveFromApp, "name"),
        "Remove name from the desktop app? This will not delete any files."
    );
}

#[test]
fn fork_and_stop_show_nothing_early() {
    for action in [Action::Fork(thread()), Action::Stop(thread())] {
        assert_eq!(change_of(action.clone()), None, "{action:?}");
    }
    let removal = Removal {
        folders: vec!["p".to_owned()],
        before: Selection::default(),
        next: Selection::default(),
    };
    for (action, field) in [
        (
            Action::Archive {
                threads: vec![thread()],
                selection: None,
            },
            Field::ArchivePending,
        ),
        (Action::Restore(thread()), Field::NotArchived),
        (Action::MarkRead(thread()), Field::Read),
        (
            Action::Pin {
                thread: thread(),
                pinned: false,
            },
            Field::Pin { pinned: false },
        ),
        (Action::RenameThread(thread()), Field::Title),
        (Action::RenameProject("p".to_owned()), Field::ProjectName),
        (Action::RemoveProject(removal.clone()), Field::Removed),
        (Action::RemoveWorktree(removal), Field::Removed),
        (
            Action::ArchiveRun {
                run: "r".to_owned(),
                archived: true,
            },
            Field::RunArchived { archived: true },
        ),
        (
            Action::PauseTask("t".to_owned()),
            Field::TaskStatus { active: false },
        ),
        (
            Action::ResumeTask("t".to_owned()),
            Field::TaskStatus { active: true },
        ),
        (Action::DeleteTask("t".to_owned()), Field::TaskGone),
    ] {
        assert_eq!(change_of(action).map(|change| change.field), Some(field));
    }
}

fn set_of(action: Action, present: bool) -> Option<Set> {
    let change = change_of(action).expect("shows early");
    let live = Live {
        selection: Selection::default(),
        present,
        pinned: false,
    };
    edit(&change, &live).map(|edit| edit.set)
}

#[test]
fn mark_read_runs_and_tasks_set_their_result() {
    let run = |archived| Action::ArchiveRun {
        run: "r".to_owned(),
        archived,
    };
    for (action, set) in [
        (Action::MarkRead(thread()), Set::Read),
        (run(true), Set::RunArchived { archived: true }),
        (run(false), Set::RunArchived { archived: false }),
        (
            Action::PauseTask("t".to_owned()),
            Set::TaskStatus { active: false },
        ),
        (
            Action::ResumeTask("t".to_owned()),
            Set::TaskStatus { active: true },
        ),
        (Action::DeleteTask("t".to_owned()), Set::TaskGone),
    ] {
        assert_eq!(set_of(action.clone(), true), Some(set), "{action:?}");
        assert_eq!(set_of(action.clone(), false), None, "{action:?}");
    }
    assert_eq!(
        change_of(run(true)).and_then(|change| change.item),
        Some("r".to_owned())
    );
}

fn folder(id: &str, root: Option<&str>, removed: bool, sessions: &[&str]) -> Folder {
    Folder {
        id: id.to_owned(),
        worktree: root.is_some(),
        root: root.map(str::to_owned),
        removed,
        sessions: sessions
            .iter()
            .map(|id| Candidate {
                id: (*id).to_owned(),
                ..Candidate::default()
            })
            .collect(),
    }
}

fn on(workspace: &str, session: &str) -> Selection {
    Selection {
        workspace: Some(workspace.to_owned()),
        session: Some(session.to_owned()),
        view: Some("threads".to_owned()),
    }
}

/// Two projects, the second with a kept and a removed worktree.
fn folders() -> Vec<Folder> {
    vec![
        folder("gone", Some("p"), true, &["g"]),
        folder("p", None, false, &["p1"]),
        folder("kept", Some("p"), false, &["k"]),
        folder("q", None, false, &["q1", "q2"]),
    ]
}

#[test]
fn removing_a_project_takes_its_removed_worktrees_and_selects_the_first_folder_left() {
    for current in [on("p", "p1"), on("q", "q2")] {
        let removal = removal(RemovalKind::Project, "p", &folders(), &current)
            .expect("a project removal shows early");
        assert_eq!(removal.folders, ["gone", "p"]);
        assert_eq!(removal.before, current);
        assert_eq!(removal.next, on("kept", "k"));
    }
    let only = [folder("p", None, false, &["p1"])];
    let last = removal(RemovalKind::Project, "p", &only, &on("p", "p1")).expect("shows early");
    assert_eq!(last.next, on("", ""));
}

#[test]
fn removing_a_project_selects_as_the_desktop_does_past_a_removed_worktree() {
    let next = |removed: &[&str], q: &[(&str, bool)], current: Selection| {
        let mut q_folder = folder("q", None, false, &[]);
        q_folder.sessions = q
            .iter()
            .map(|(id, gone)| Candidate {
                id: (*id).to_owned(),
                gone: *gone,
                ..Candidate::default()
            })
            .collect();
        let folders = [
            folder("p", None, false, &["p1"]),
            folder("w", Some("p"), true, removed),
            q_folder,
        ];
        removal(RemovalKind::Project, "p", &folders, &current)
            .expect("early")
            .next
    };
    let archived = [("q1", true), ("q2", true)];
    assert_eq!(next(&["w1"], &archived, on("p", "p1")), on("q", ""));
    let mixed = [("q1", true), ("q2", false), ("q3", false)];
    assert_eq!(next(&["w1"], &mixed, on("p", "p1")), on("q", "q2"));
    assert_eq!(next(&["w1"], &mixed, on("q", "q3")), on("q", "q2"));
    // A worktree with no thread names none, so the desktop keeps the selected one if it can.
    assert_eq!(next(&[], &mixed, on("q", "q3")), on("q", "q3"));
}

#[test]
fn removing_a_worktree_shows_early_only_when_its_project_is_not_listed() {
    let orphan = [
        folder("q", None, false, &["q1"]),
        folder("w", Some("p"), false, &["w1"]),
    ];
    let selected = removal(RemovalKind::Worktree, "w", &orphan, &on("w", "w1")).expect("early");
    assert_eq!(selected.folders, ["w"]);
    assert_eq!(selected.next, on("q", "q1"));
    let other = removal(RemovalKind::Worktree, "w", &orphan, &on("q", "q1")).expect("early");
    assert_eq!(other.next, on("q", "q1"));
    assert_eq!(
        removal(RemovalKind::Worktree, "kept", &folders(), &on("kept", "k")),
        None
    );
}

#[test]
fn a_removal_does_not_move_a_selection_the_user_moved() {
    let removal = removal(RemovalKind::Project, "p", &folders(), &on("p", "p1")).expect("early");
    let change = change_of(Action::RemoveProject(removal)).expect("early");
    let after = |selection| {
        edit(
            &change,
            &Live {
                selection,
                present: false,
                pinned: false,
            },
        )
        .expect("a removal still applies when the project is gone")
    };
    let held = after(on("p", "p1"));
    assert_eq!(held.set, Set::Removed);
    assert_eq!(held.selection, Some(on("kept", "k")));
    assert!(held.clear_composer);
    let moved = after(on("q", "q2"));
    assert_eq!(moved.selection, None);
    assert!(!moved.clear_composer);
}

#[test]
fn a_pinned_thread_goes_first_in_the_pinned_order() {
    let order = || vec!["a".to_owned(), "b".to_owned(), "c".to_owned()];
    assert_eq!(pinned_order(order(), "c", true), ["c", "a", "b"]);
    assert_eq!(pinned_order(order(), "d", true), ["d", "a", "b", "c"]);
    assert_eq!(pinned_order(order(), "b", false), ["a", "c"]);
}

#[test]
fn the_menu_follows_the_flags() {
    use MenuEntry::{
        AddScheduledTask, Archive, CopyId, EditScheduledTask, MarkRead, Pin, Rename, Restore, Unpin,
    };
    assert_eq!(
        thread_menu(ThreadFlags::default()),
        [Rename, Pin, Archive, AddScheduledTask, CopyId]
    );
    assert_eq!(
        thread_menu(ThreadFlags {
            pinned: true,
            unseen: true,
            task_member: true,
            scheduled: true,
            ..ThreadFlags::default()
        }),
        [Unpin, Archive, MarkRead, EditScheduledTask, CopyId]
    );
    let archived = ThreadFlags {
        archived: true,
        ..ThreadFlags::default()
    };
    assert_eq!(
        thread_menu(archived),
        [Rename, Restore, AddScheduledTask, CopyId]
    );
    assert_eq!(
        thread_menu(ThreadFlags {
            worktree_removed: true,
            ..archived
        }),
        [Rename, AddScheduledTask, CopyId]
    );
    assert_eq!(row_button(false, true), Some(Archive));
    assert_eq!(row_button(true, true), None);
}

#[test]
fn the_archived_thread_on_screen_gives_way_to_the_next_of_its_project() {
    let session = |id: &str, updated, title| Candidate {
        id: id.to_owned(),
        gone: false,
        updated,
        title,
    };
    let folders = [
        Folder {
            id: "p".to_owned(),
            sessions: vec![session("new", 9, 0)],
            ..Folder::default()
        },
        Folder {
            id: "w".to_owned(),
            worktree: true,
            root: Some("p".to_owned()),
            sessions: vec![session("s", 8, 0), session("b", 1, 1), session("a", 1, 0)],
            ..Folder::default()
        },
    ];
    let on = Selection {
        workspace: Some("w".to_owned()),
        session: Some("s".to_owned()),
        view: Some("threads".to_owned()),
    };
    // The same folder first, then the later update, then the earlier title.
    let next = selection_after_archive(&on, &folders, &thread(), &[]);
    assert_eq!(next.session.as_deref(), Some("a"));
}

#[test]
fn a_pin_edit_gives_the_pinned_order_of_the_core() {
    let cases = [
        (true, &["w:c"][..], &["w:c", "w:a"][..]),
        (false, &[][..], &["w:a"][..]),
    ];
    for (pinned, insert, expected) in cases {
        let change = change_of(Action::Pin {
            thread: ThreadRef::new("w", "c"),
            pinned,
        })
        .expect("a pin shows early");
        let live = Live {
            selection: Selection::default(),
            present: true,
            pinned: !pinned,
        };
        let Some(Set::Pin { order, .. }) = edit(&change, &live).map(|edit| edit.set) else {
            panic!("a pin edit");
        };
        assert_eq!(
            order,
            OrderEdit {
                drop: "w:c".to_owned(),
                at: 0,
                insert: insert.iter().map(|key| (*key).to_owned()).collect(),
            }
        );
        let before = vec!["w:a".to_owned(), "w:c".to_owned()];
        assert_eq!(apply_order_edit(before, &order), expected);

        let no_thread = Change {
            threads: Vec::new(),
            ..change
        };
        assert_eq!(edit(&no_thread, &live), None);
    }
}

#[test]
fn the_pause_action_follows_the_pause_facts() {
    let pausable = PauseFacts {
        available: true,
        ..PauseFacts::default()
    };
    let paused = PauseFacts {
        paused: true,
        ..PauseFacts::default()
    };
    let disk_paused = PauseFacts {
        disk: true,
        ..paused
    };
    assert_eq!(pause_action(pausable), Some(PauseAction::Pause));
    assert_eq!(pause_action(paused), Some(PauseAction::Resume));
    assert_eq!(pause_action(disk_paused), Some(PauseAction::ResumeAnyway));
    for none in [
        PauseFacts::default(),
        PauseFacts {
            pausing: true,
            ..PauseFacts::default()
        },
        PauseFacts {
            pausing: true,
            disk: true,
            ..PauseFacts::default()
        },
        PauseFacts {
            child: true,
            ..paused
        },
        PauseFacts {
            child: true,
            ..disk_paused
        },
    ] {
        assert_eq!(pause_action(none), None, "{none:?}");
    }

    let plain = thread_menu(ThreadFlags::default());
    for (action, entry) in [
        (PauseAction::Pause, MenuEntry::Pause),
        (PauseAction::Resume, MenuEntry::Resume),
        (PauseAction::ResumeAnyway, MenuEntry::ResumeAnyway),
    ] {
        let flags = ThreadFlags {
            pause: Some(action),
            ..ThreadFlags::default()
        };
        let mut expected = plain.clone();
        let after_archive = expected
            .iter()
            .position(|entry| *entry == MenuEntry::Archive)
            .expect("the menu has Archive")
            + 1;
        expected.insert(after_archive, entry);
        assert_eq!(thread_menu(flags), expected, "{action:?}");
        let archived = ThreadFlags {
            archived: true,
            ..flags
        };
        assert_eq!(
            thread_menu(archived),
            thread_menu(ThreadFlags {
                archived: true,
                ..ThreadFlags::default()
            }),
            "{action:?}"
        );
    }
}
