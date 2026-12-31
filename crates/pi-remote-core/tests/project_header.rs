//! Tests for the project header on the phone: folding, "+" and the header menu.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn folding_threads() -> Vec<ThreadSummary> {
    let mut needs_you = thread("A", "P1", "A", ThreadStatus::Idle);
    needs_you.needs_you = true;
    let mut rolled_up = thread("C", "P1", "C", ThreadStatus::Idle);
    rolled_up.rolled_up_running = true;
    vec![
        needs_you,
        thread("B", "P1", "B", ThreadStatus::Running),
        rolled_up,
        thread("D", "P1", "D", ThreadStatus::Failed),
        thread("E", "P1", "E", ThreadStatus::Idle),
        thread("F", "P2", "F", ThreadStatus::Idle),
    ]
}

fn folding_snapshot() -> Message {
    snapshot(
        1,
        vec![project("P1", "P1"), project("P2", "P2")],
        folding_threads(),
        None,
    )
}

fn project_view(shell: &Shell, id: &str) -> ProjectView {
    shell
        .view()
        .projects
        .into_iter()
        .find(|p| p.id == id)
        .expect("the project is listed")
}

fn toggle(shell: &mut Shell, project: &str) {
    shell.send(Event::ToggleProject {
        project: project.into(),
    });
}

fn restarted(shell: &Shell, prefs: Option<Vec<u8>>, desktop: &mut FakeDesktop) -> Shell {
    let mut next = Shell::with_store(shell.store.clone());
    next.prefs = prefs;
    next.send(Event::Start);
    assert_eq!(next.connect_and_handshake(desktop), Ok(false));
    desktop.read(&next);
    next.deliver(desktop, &folding_snapshot());
    next
}

#[test]
fn folding_stays_on_the_phone_and_survives_a_restart() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    assert_eq!(desktop.session.as_ref().map(Session::version), Some(19));
    shell.deliver(&mut desktop, &folding_snapshot());
    desktop.read(&shell);

    toggle(&mut shell, "P1");
    let (p1, p2) = (project_view(&shell, "P1"), project_view(&shell, "P2"));
    assert!(p1.folded && p1.threads.is_empty() && p1.active == 3);
    assert!(!p2.folded && p2.threads.len() == 1 && p2.active == 0);
    assert!(desktop.read(&shell).is_empty());
    assert_eq!(
        shell.prefs.as_deref(),
        Some(br#"{"folded":["P1"]}"#.as_slice())
    );

    shell.presence(false);
    toggle(&mut shell, "P2");
    assert!(project_view(&shell, "P2").folded);
    toggle(&mut shell, "P2");
    assert!(!project_view(&shell, "P2").folded);
    assert_eq!(
        shell.prefs.as_deref(),
        Some(br#"{"folded":["P1"]}"#.as_slice())
    );

    let saved = shell.prefs.clone();
    let mut relaunched = restarted(&shell, saved, &mut desktop);
    let (p1, p2) = (
        project_view(&relaunched, "P1"),
        project_view(&relaunched, "P2"),
    );
    assert!(p1.folded && p1.active == 3 && p1.threads.is_empty());
    assert!(!p2.folded);
    assert!(relaunched.log.prefs.contains(&PrefsOperation::Load));
    toggle(&mut relaunched, "nope");
    assert_eq!(
        relaunched.prefs.as_deref(),
        Some(br#"{"folded":["P1"]}"#.as_slice())
    );

    let garbled = restarted(&shell, Some(b"not json".to_vec()), &mut desktop);
    assert!(garbled.view().projects.iter().all(|p| !p.folded));
}

#[test]
fn plus_chooses_its_project_for_the_new_thread_sheet() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    let threads = ["P1", "P2", "P3"]
        .iter()
        .map(|p| thread(&format!("t-{p}"), p, "T", ThreadStatus::Idle))
        .collect();
    let projects = ["P1", "P2", "P3"].iter().map(|p| project(p, p)).collect();
    shell.deliver(&mut desktop, &snapshot(1, projects, threads, None));
    assert_eq!(shell.view().new_thread.project.as_deref(), Some("P1"));
    shell.send(Event::OpenNewThread {
        project: Some("P2".into()),
    });
    assert_eq!(shell.view().new_thread.project.as_deref(), Some("P2"));
    shell.send(Event::OpenNewThread { project: None });
    assert_eq!(shell.view().new_thread.project.as_deref(), Some("P1"));
    shell.send(Event::OpenNewThread {
        project: Some("P2".into()),
    });
    shell.send(Event::OpenNewThread {
        project: Some("nope".into()),
    });
    assert_eq!(shell.view().new_thread.project.as_deref(), Some("P1"));
}

fn header_snapshot() -> Message {
    let p1 = Project {
        icon: Some("aaa".into()),
        offers_run: true,
        ..project("P1", "P1")
    };
    let p2 = Project {
        offers_remove_worktree: true,
        ..project("P2", "P2")
    };
    snapshot(
        1,
        vec![p1, p2],
        vec![
            thread("t1", "P1", "One", ThreadStatus::Idle),
            thread("t2", "P2", "Two", ThreadStatus::Idle),
        ],
        None,
    )
}

fn online_with_headers(desktop: &mut FakeDesktop) -> Shell {
    let mut shell = paired_online(desktop);
    shell.deliver(desktop, &header_snapshot());
    desktop.read(&shell);
    shell
}

fn command_message(id: &str, project: &str, action: ProjectAction) -> Message {
    Message::ProjectCommand {
        id: id.into(),
        project: project.into(),
        action,
    }
}

fn answer(id: &str, error: Option<&str>) -> Message {
    Message::CommandResult {
        id: id.into(),
        ok: error.is_none(),
        error: error.map(str::to_owned),
        thread: None,
        run: None,
    }
}

fn rename(shell: &mut Shell, project: &str, name: &str) {
    shell.send(Event::RenameProject {
        project: project.into(),
        name: name.into(),
    });
}

fn act(shell: &mut Shell, project: &str, action: HeaderAction) {
    shell.send(Event::ProjectAction {
        project: project.into(),
        action,
    });
}

#[test]
fn header_actions_send_one_command_per_project_and_show_the_answer() {
    let mut desktop = FakeDesktop::new();
    let mut shell = online_with_headers(&mut desktop);
    let (p1, p2) = (project_view(&shell, "P1"), project_view(&shell, "P2"));
    assert_eq!(
        p1.menu,
        Some(ProjectMenuView {
            hide_icon: true,
            remove_worktree: false,
            run: true
        })
    );
    assert_eq!(
        p2.menu,
        Some(ProjectMenuView {
            hide_icon: false,
            remove_worktree: true,
            run: false
        })
    );

    rename(&mut shell, "P1", "  ");
    rename(&mut shell, "P1", "P1");
    assert!(desktop.read(&shell).is_empty());

    rename(&mut shell, "P1", "  New  ");
    act(&mut shell, "P1", HeaderAction::DetectIcon);
    act(&mut shell, "P2", HeaderAction::DetectIcon);
    assert_eq!(
        desktop.read(&shell),
        vec![
            command_message("c1", "P1", ProjectAction::Rename { name: "New".into() }),
            command_message("c2", "P2", ProjectAction::DetectIcon),
        ]
    );
    let p1 = project_view(&shell, "P1");
    assert!(!p1.pending);
    assert_eq!(p1.name, "New");
    assert!(project_view(&shell, "P2").pending);

    shell.deliver(
        &mut desktop,
        &answer("c1", Some("Workspace name cannot be empty.")),
    );
    let p1 = project_view(&shell, "P1");
    assert!(!p1.pending);
    assert_eq!(p1.name, "P1");
    assert_eq!(p1.error.as_deref(), Some("Workspace name cannot be empty."));
    assert!(project_view(&shell, "P2").pending);

    act(&mut shell, "P1", HeaderAction::HideIcon);
    assert_eq!(project_view(&shell, "P1").error, None);
    assert_eq!(
        desktop.read(&shell),
        vec![command_message("c3", "P1", ProjectAction::HideIcon)]
    );

    shell.closed(1006);
    for id in ["P1", "P2"] {
        let view = project_view(&shell, id);
        assert!(!view.pending);
        assert_eq!(view.error, None);
    }
    shell.advance(500);
    shell.connect_and_handshake(&mut desktop).unwrap();
    shell.deliver(&mut desktop, &header_snapshot());
    for id in ["P1", "P2"] {
        assert_eq!(project_view(&shell, id).error, None);
    }
}

fn nothing_possible(shell: &mut Shell, desktop: &mut FakeDesktop) {
    assert!(shell.view().projects.iter().all(|p| p.menu.is_none()));
    rename(shell, "P1", "New");
    act(shell, "P1", HeaderAction::HideIcon);
    act(shell, "P1", HeaderAction::DetectIcon);
    act(shell, "P2", HeaderAction::RemoveWorktree);
    act(shell, "P1", HeaderAction::Remove);
    assert!(shell.view().confirm.is_none());
    shell.send(Event::ConfirmAction);
    shell.send(Event::OpenRunMenu {
        project: "P1".into(),
    });
    assert!(shell.view().run_menu.is_none());
    if desktop.session.is_some() {
        assert!(desktop.read(shell).is_empty());
    }
}

#[test]
fn removes_ask_first_and_header_actions_need_an_online_version_5_desktop() {
    let mut desktop = FakeDesktop::new();
    let mut shell = online_with_headers(&mut desktop);

    act(&mut shell, "P1", HeaderAction::Remove);
    assert_eq!(
        shell.view().confirm,
        Some(ConfirmView {
            title: "Remove P1 from the desktop app? This will not delete any files.".into(),
            button: "Remove".into()
        })
    );
    assert!(desktop.read(&shell).is_empty());
    shell.send(Event::CancelConfirm);
    assert!(shell.view().confirm.is_none());
    assert!(desktop.read(&shell).is_empty());

    act(&mut shell, "P1", HeaderAction::RemoveWorktree);
    assert!(shell.view().confirm.is_none());
    assert!(desktop.read(&shell).is_empty());

    act(&mut shell, "P2", HeaderAction::RemoveWorktree);
    let confirm = shell.view().confirm.expect("a confirmation");
    assert_eq!(
        confirm.title,
        "Remove worktree P2? This removes the git worktree from disk."
    );
    assert_eq!(confirm.button, "Remove worktree");
    shell.send(Event::ConfirmAction);
    assert_eq!(
        desktop.read(&shell),
        vec![command_message("c1", "P2", ProjectAction::RemoveWorktree)]
    );
    assert!(shell.view().confirm.is_none());

    act(&mut shell, "P1", HeaderAction::Remove);
    shell.presence(false);
    shell.send(Event::ConfirmAction);
    assert!(shell.view().confirm.is_none());
    assert!(desktop.read(&shell).is_empty());

    nothing_possible(&mut shell, &mut desktop);

    let mut desktop = FakeDesktop::new();
    let mut stale = online_with_headers(&mut desktop);
    stale.closed(1006);
    stale.advance(500);
    assert_eq!(stale.connect_and_handshake(&mut desktop), Ok(false));
    assert!(stale.view().stale);
    desktop.read(&stale);
    nothing_possible(&mut stale, &mut desktop);

    let mut old = FakeDesktop::new();
    old.versions = VersionRange { min: 1, max: 4 };
    let mut v4 = paired_online(&mut old);
    assert_eq!(old.session.as_ref().map(Session::version), Some(4));
    v4.deliver(&mut old, &header_snapshot());
    old.read(&v4);
    nothing_possible(&mut v4, &mut old);
}

fn listed_names(shell: &Shell) -> Vec<String> {
    shell.view().projects.into_iter().map(|p| p.name).collect()
}

fn new_thread_names(shell: &Shell) -> Vec<String> {
    let projects = shell.view().new_thread.projects;
    projects.into_iter().map(|p| p.name).collect()
}

fn remove(shell: &mut Shell, project: &str, action: HeaderAction) {
    act(shell, project, action);
    shell.send(Event::ConfirmAction);
}

fn three_projects(seq: u32, p1: &str, with_p2: bool) -> Message {
    let mut projects = vec![project("P1", p1)];
    if with_p2 {
        projects.push(Project {
            offers_remove_worktree: true,
            ..project("P2", "P2")
        });
    }
    projects.push(project("P3", "P3"));
    let threads = projects
        .iter()
        .map(|p| {
            let id = format!("t-{}", p.id);
            thread(&id, &p.id, "T", ThreadStatus::Idle)
        })
        .collect();
    snapshot(seq, projects, threads, None)
}

/// The change that leaves P1 with this name, and P3, after the state numbered `base`.
fn without_p2(base: u32, p1: &str) -> Message {
    Message::StateChange(StateChange {
        projects: Some(vec![project("P1", p1), project("P3", "P3")]),
        removed_threads: vec!["t-P2".into()],
        ..change(base + 1, base)
    })
}

#[test]
fn phone_project_actions_show_their_result_at_once() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &three_projects(1, "P1", true));
    desktop.read(&shell);

    rename(&mut shell, "P1", "New");
    remove(&mut shell, "P2", HeaderAction::RemoveWorktree);
    remove(&mut shell, "P3", HeaderAction::Remove);
    assert_eq!(listed_names(&shell), ["New"]);
    assert_eq!(new_thread_names(&shell), ["New"]);
    let p1 = project_view(&shell, "P1");
    assert!(!p1.pending && p1.error.is_none());
    assert_eq!(desktop.read(&shell).len(), 3);

    shell.deliver(&mut desktop, &answer("c1", Some("no rename")));
    shell.deliver(&mut desktop, &answer("c3", Some("no removal")));
    assert_eq!(listed_names(&shell), ["P1", "P3"]);
    assert_eq!(
        project_view(&shell, "P1").error.as_deref(),
        Some("no rename")
    );
    let p3 = project_view(&shell, "P3");
    assert_eq!(p3.error.as_deref(), Some("no removal"));
    assert_eq!(p3.threads.len(), 1);

    shell.deliver(&mut desktop, &answer("c2", Some("no worktree removal")));
    let p2 = project_view(&shell, "P2");
    assert_eq!(p2.error.as_deref(), Some("no worktree removal"));
    assert_eq!(p2.threads.len(), 1);

    remove(&mut shell, "P2", HeaderAction::RemoveWorktree);
    assert_eq!(listed_names(&shell), ["P1", "P3"]);
    shell.deliver(&mut desktop, &answer("c4", None));
    assert_eq!(listed_names(&shell), ["P1", "P3"]);
    shell.deliver(&mut desktop, &without_p2(1, "P1"));
    assert_eq!(listed_names(&shell), ["P1", "P3"]);

    rename(&mut shell, "P1", "Again");
    assert_eq!(listed_names(&shell), ["Again", "P3"]);
    shell.deliver(&mut desktop, &answer("c5", None));
    assert_eq!(listed_names(&shell), ["Again", "P3"]);
    shell.deliver(&mut desktop, &without_p2(2, "Again"));
    assert_eq!(listed_names(&shell), ["Again", "P3"]);
    shell.deliver(&mut desktop, &without_p2(3, "Other"));
    assert_eq!(listed_names(&shell), ["Other", "P3"]);

    rename(&mut shell, "P1", "Lost");
    remove(&mut shell, "P3", HeaderAction::Remove);
    assert_eq!(listed_names(&shell), ["Lost"]);
    desktop.read(&shell);
    shell.closed(1006);
    shell.advance(500);
    shell.connect_and_handshake(&mut desktop).unwrap();
    desktop.read(&shell);
    shell.deliver(&mut desktop, &three_projects(5, "Lost", false));
    assert_eq!(listed_names(&shell), ["Lost", "P3"]);
    assert!(shell.view().projects.iter().all(|p| p.error.is_none()));
    let resent = desktop.read(&shell);
    assert!(
        !resent
            .iter()
            .any(|m| matches!(m, Message::ProjectCommand { .. }))
    );
}

/// The change that leaves P1 with this name among three projects.
fn p1_named(base: u32, p1: &str) -> Message {
    Message::StateChange(StateChange {
        projects: Some(vec![
            project("P1", p1),
            Project {
                offers_remove_worktree: true,
                ..project("P2", "P2")
            },
            project("P3", "P3"),
        ]),
        ..change(base + 1, base)
    })
}

#[test]
fn early_project_changes_wait_for_the_desktop_list_to_show_them() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &three_projects(1, "A", true));
    desktop.read(&shell);
    let p1 = |shell: &Shell| project_view(shell, "P1").name;

    // Two renames taken before the list shows either: the later one stays.
    rename(&mut shell, "P1", "B");
    shell.deliver(&mut desktop, &answer("c1", None));
    rename(&mut shell, "P1", "C");
    shell.deliver(&mut desktop, &answer("c2", None));
    assert_eq!(p1(&shell), "C");
    shell.deliver(&mut desktop, &p1_named(1, "B"));
    assert_eq!(p1(&shell), "C");
    shell.deliver(&mut desktop, &p1_named(2, "C"));
    shell.deliver(&mut desktop, &p1_named(3, "B"));
    assert_eq!(p1(&shell), "B");

    // The desktop trims U+FEFF, so this is no change and sends nothing.
    desktop.read(&shell);
    rename(&mut shell, "P1", "B\u{feff}");
    assert!(desktop.read(&shell).is_empty());
    assert_eq!(p1(&shell), "B");

    // A rename from the desktop does not bring a removed project back.
    remove(&mut shell, "P2", HeaderAction::RemoveWorktree);
    let renamed = Message::StateChange(StateChange {
        projects: Some(vec![
            project("P1", "B"),
            project("P2", "Renamed"),
            project("P3", "P3"),
        ]),
        ..change(5, 4)
    });
    shell.deliver(&mut desktop, &renamed);
    shell.deliver(&mut desktop, &answer("c3", None));
    assert_eq!(listed_names(&shell), ["B", "P3"]);
    shell.deliver(&mut desktop, &without_p2(5, "B"));
    assert_eq!(listed_names(&shell), ["B", "P3"]);
}
