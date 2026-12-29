//! The rules of the thread and project actions.

use pi_client_core::thread_actions::{
    Action, Candidate, Change, Field, Folder, Live, MenuEntry, OrderEdit, Question, Selection, Set,
    ThreadFlags, apply_order_edit, archive_asks, can_fork, can_stop, change_of, edit, name_changes,
    pinned_order, question, row_button, selection_after_archive, thread_menu,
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
fn mark_read_fork_the_removals_and_stop_show_nothing_early() {
    for action in [
        Action::MarkRead(thread()),
        Action::Fork(thread()),
        Action::RemoveProject("p".to_owned()),
        Action::RemoveWorktree("w".to_owned()),
        Action::Stop(thread()),
    ] {
        assert_eq!(change_of(action.clone()), None, "{action:?}");
    }
    for (action, field) in [
        (
            Action::Archive {
                threads: vec![thread()],
                selection: None,
            },
            Field::ArchivePending,
        ),
        (Action::Restore(thread()), Field::NotArchived),
        (
            Action::Pin {
                thread: thread(),
                pinned: false,
            },
            Field::Pin { pinned: false },
        ),
        (Action::RenameThread(thread()), Field::Title),
        (Action::RenameProject("p".to_owned()), Field::ProjectName),
    ] {
        assert_eq!(change_of(action).map(|change| change.field), Some(field));
    }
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
