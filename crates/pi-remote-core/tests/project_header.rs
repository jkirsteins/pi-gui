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
    assert_eq!(desktop.session.as_ref().map(Session::version), Some(13));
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

    let mut demo = Shell::new();
    demo.send(Event::Start);
    demo.send(Event::StartDemo);
    toggle(&mut demo, "demo-pi-gui");
    let view = project_view(&demo, "demo-pi-gui");
    assert!(view.folded && view.threads.is_empty());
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
    assert!(project_view(&shell, "P1").pending && project_view(&shell, "P2").pending);

    shell.deliver(
        &mut desktop,
        &answer("c1", Some("Workspace name cannot be empty.")),
    );
    let p1 = project_view(&shell, "P1");
    assert!(!p1.pending);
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
            title: "Remove P1 from pi-gui? This will not delete any files.".into(),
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

    let mut demo = Shell::new();
    demo.send(Event::Start);
    demo.send(Event::StartDemo);
    let view = demo.view();
    let menu_of = |id: &str| {
        view.projects
            .iter()
            .find(|p| p.id == id)
            .and_then(|p| p.menu.clone())
    };
    assert!(menu_of("demo-pi-gui").is_some_and(|m| m.run));
    assert!(menu_of("demo-website").is_none_or(|m| !m.run));
    demo.send(Event::OpenRunMenu {
        project: "demo-website".into(),
    });
    assert!(demo.view().run_menu.is_none());
}
