//! Tests for the Run menu and the run view.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn scripts_snapshot() -> Message {
    let runs = |id: &str| Project {
        offers_run: true,
        ..project(id, id)
    };
    snapshot(
        1,
        vec![runs("P1"), project("P2", "P2"), runs("P3")],
        vec![
            thread("t1", "P1", "One", ThreadStatus::Idle),
            thread("t2", "P2", "Two", ThreadStatus::Idle),
            thread("t3", "P3", "Three", ThreadStatus::Idle),
        ],
        None,
    )
}

fn online_with_scripts(desktop: &mut FakeDesktop) -> Shell {
    let mut shell = paired_online(desktop);
    shell.deliver(desktop, &scripts_snapshot());
    desktop.read(&shell);
    shell
}

fn script(id: &str, name: &str, command: &str, run: Option<&str>) -> Script {
    Script {
        id: id.into(),
        name: name.into(),
        command: command.into(),
        run: run.map(Into::into),
    }
}

fn scripts(project: &str, folder: &str, branch: Option<&str>, groups: Vec<ScriptGroup>) -> Message {
    Message::Scripts(ScriptList {
        project: project.into(),
        folder: folder.into(),
        branch: branch.map(Into::into),
        groups,
        error: None,
    })
}

fn project_command(id: &str, project: &str, action: ProjectAction) -> Message {
    Message::ProjectCommand {
        id: id.into(),
        project: project.into(),
        action,
    }
}

fn answer(id: &str, error: Option<&str>, run: Option<&str>) -> Message {
    Message::CommandResult {
        id: id.into(),
        ok: error.is_none(),
        error: error.map(str::to_owned),
        thread: None,
        run: run.map(Into::into),
    }
}

fn open_menu(shell: &mut Shell, project: &str) {
    shell.send(Event::OpenRunMenu {
        project: project.into(),
    });
}

fn output(run: &str, state: RunState, ended: Option<&str>, text: &str, replace: bool) -> Message {
    Message::RunOutput(RunOutput {
        run: run.into(),
        name: "dev".into(),
        command: "pnpm run dev".into(),
        state,
        ended: ended.map(Into::into),
        text: text.into(),
        replace,
    })
}

#[allow(clippy::too_many_lines, reason = "one scenario, read top to bottom")]
#[test]
fn the_run_menu_lists_scripts_starts_one_and_opens_its_run() {
    let mut desktop = FakeDesktop::new();
    let mut shell = online_with_scripts(&mut desktop);

    open_menu(&mut shell, "P2");
    assert!(desktop.read(&shell).is_empty());
    assert!(shell.view().run_menu.is_none());

    open_menu(&mut shell, "P1");
    assert_eq!(
        desktop.read(&shell),
        vec![Message::ScriptsRequest {
            project: "P1".into()
        }]
    );
    assert!(shell.view().run_menu.expect("a menu").loading);

    shell.deliver(&mut desktop, &scripts("P2", "other", None, vec![]));
    assert!(shell.view().run_menu.expect("a menu").loading);
    let groups = vec![ScriptGroup {
        label: "package.json".into(),
        scripts: vec![
            script("root:dev", "dev", "vite", Some("run-a")),
            script("root:build", "build", "tsc -b", None),
        ],
    }];
    shell.deliver(&mut desktop, &scripts("P1", "pi-gui", Some("main"), groups));
    let menu = shell.view().run_menu.expect("a menu");
    assert!(!menu.loading);
    assert_eq!(menu.subtitle.as_deref(), Some("Runs in pi-gui on main"));
    assert_eq!(menu.groups.len(), 1);
    assert_eq!(menu.groups[0].label, "package.json");
    let rows = &menu.groups[0].scripts;
    assert_eq!(
        (rows[0].name.as_str(), rows[0].run.as_deref()),
        ("dev", Some("run-a"))
    );
    assert_eq!(
        (rows[1].name.as_str(), rows[1].run.as_deref()),
        ("build", None)
    );

    shell.send(Event::StopRun {
        project: "P1".into(),
        run: "run-a".into(),
    });
    assert_eq!(
        desktop.read(&shell),
        vec![project_command(
            "c1",
            "P1",
            ProjectAction::StopRun {
                run: "run-a".into()
            }
        )]
    );
    shell.deliver(&mut desktop, &answer("c1", None, None));

    for _ in 0..2 {
        shell.send(Event::RunScript {
            project: "P1".into(),
            script: "root:build".into(),
        });
    }
    assert_eq!(
        desktop.read(&shell),
        vec![project_command(
            "c2",
            "P1",
            ProjectAction::RunScript {
                script: "root:build".into()
            }
        )]
    );
    assert!(shell.view().run_menu.expect("a menu").pending);
    shell.deliver(
        &mut desktop,
        &answer("c2", Some("build is already running in pi-gui"), None),
    );
    let menu = shell.view().run_menu.expect("a menu");
    assert_eq!(
        menu.error.as_deref(),
        Some("build is already running in pi-gui")
    );
    assert!(!menu.pending && shell.view().run.is_none());

    shell.send(Event::RunScript {
        project: "P1".into(),
        script: "root:build".into(),
    });
    desktop.read(&shell);
    shell.deliver(&mut desktop, &answer("c3", None, Some("run-b")));
    assert!(shell.view().run_menu.is_none());
    let run = shell.view().run.expect("a run view");
    assert_eq!((run.id.as_str(), run.project.as_str()), ("run-b", "P1"));
    assert!(run.loading);
    assert_eq!(
        desktop.read(&shell),
        vec![Message::WatchRun {
            run: Some("run-b".into())
        }]
    );

    shell.send(Event::CloseRun);
    desktop.read(&shell);
    open_menu(&mut shell, "P1");
    desktop.read(&shell);
    shell.deliver(&mut desktop, &scripts("P1", "pi-gui", None, vec![]));
    let menu = shell.view().run_menu.expect("a menu");
    assert_eq!(menu.subtitle.as_deref(), Some("Runs in pi-gui"));
    assert_eq!(
        menu.message.as_deref(),
        Some("No scripts found in package.json or Makefile")
    );

    shell.send(Event::CloseRunMenu);
    open_menu(&mut shell, "P1");
    desktop.read(&shell);
    shell.deliver(
        &mut desktop,
        &Message::Scripts(ScriptList {
            project: "P1".into(),
            folder: String::new(),
            branch: None,
            groups: vec![],
            error: Some("Scripts can only run in a project folder".into()),
        }),
    );
    assert_eq!(
        shell.view().run_menu.expect("a menu").message.as_deref(),
        Some("Scripts can only run in a project folder")
    );

    shell.send(Event::ShowRun {
        project: "P1".into(),
        run: "run-a".into(),
    });
    assert!(shell.view().run_menu.is_none());
    assert_eq!(shell.view().run.expect("a run view").id, "run-a");
    assert_eq!(
        desktop.read(&shell),
        vec![Message::WatchRun {
            run: Some("run-a".into())
        }]
    );

    // An answer shows on the project's header once its Run menu is gone, not on another menu.
    for lost in [false, true] {
        shell.send(Event::CloseRun);
        shell.send(Event::OpenRunMenu {
            project: "P1".into(),
        });
        shell.send(Event::RunScript {
            project: "P1".into(),
            script: "root:build".into(),
        });
        shell.send(Event::CloseRunMenu);
        open_menu(&mut shell, "P3");
        let id = desktop
            .read(&shell)
            .into_iter()
            .find_map(|m| match m {
                Message::ProjectCommand { id, .. } => Some(id),
                _ => None,
            })
            .expect("a run command");
        if lost {
            shell.closed(1006);
        } else {
            shell.deliver(
                &mut desktop,
                &answer(&id, Some("build is already running in pi-gui"), None),
            );
        }
        let expected = "build is already running in pi-gui";
        assert_eq!(shell.view().run_menu.expect("a menu").error, None);
        let p1 = shell.view().projects.into_iter().find(|p| p.id == "P1");
        assert_eq!(p1.expect("P1").error.as_deref(), Some(expected));
        if lost {
            shell.advance(500);
            shell
                .connect_and_handshake(&mut desktop)
                .expect("reconnect");
            shell.deliver(&mut desktop, &scripts_snapshot());
            assert!(!shell.view().stale);
            let p1 = shell.view().projects.into_iter().find(|p| p.id == "P1");
            assert_eq!(p1.expect("P1").error.as_deref(), Some(expected));
        }
        if !lost {
            shell.send(Event::CloseRunMenu);
        }
    }
}

#[allow(clippy::too_many_lines, reason = "one scenario, read top to bottom")]
#[test]
fn the_run_view_shows_clean_live_output_stops_the_run_and_follows_it_after_a_reconnect() {
    let mut desktop = FakeDesktop::new();
    let mut shell = online_with_scripts(&mut desktop);
    shell.send(Event::ShowRun {
        project: "P1".into(),
        run: "run-a".into(),
    });
    desktop.read(&shell);
    shell.deliver(
        &mut desktop,
        &output(
            "run-a",
            RunState::Running,
            None,
            "\u{1b}[31mRED\u{1b}[0m\r\n50%\r100%\n\u{1b}]0;title\u{7}x\u{1b}[3",
            true,
        ),
    );
    let run = shell.view().run.expect("a run view");
    assert!(!run.loading && run.can_stop);
    assert_eq!(run.name.as_deref(), Some("dev"));
    assert_eq!(run.command.as_deref(), Some("pnpm run dev"));
    assert_eq!(run.state, Some(RunStateView::Running));
    assert_eq!(run.text, "RED\n100%\nx");

    shell.deliver(
        &mut desktop,
        &output("run-a", RunState::Running, None, "1mY\n", false),
    );
    shell.deliver(
        &mut desktop,
        &output("run-b", RunState::Running, None, "other", false),
    );
    assert_eq!(
        shell.view().run.expect("a run view").text,
        "RED\n100%\nxY\n"
    );

    let lines = "a".repeat(99) + "\n";
    // One frame holds at most 65519 bytes, so the 700 lines come in seven messages.
    for _ in 0..7 {
        shell.deliver(
            &mut desktop,
            &output("run-a", RunState::Running, None, &lines.repeat(100), false),
        );
    }
    let text = shell.view().run.expect("a run view").text;
    assert!(text.len() <= 65_536 && !text.contains("RED") && text.ends_with('\n'));
    assert!(text.starts_with(&lines));

    for _ in 0..2 {
        shell.send(Event::StopOpenRun);
    }
    assert_eq!(
        desktop.read(&shell),
        vec![project_command(
            "c1",
            "P1",
            ProjectAction::StopRun {
                run: "run-a".into()
            }
        )]
    );
    let run = shell.view().run.expect("a run view");
    assert!(run.pending && !run.can_stop);
    shell.deliver(&mut desktop, &answer("c1", Some("Unknown run"), None));
    let run = shell.view().run.expect("a run view");
    assert_eq!(run.error.as_deref(), Some("Unknown run"));
    assert!(!run.pending);

    shell.send(Event::StopOpenRun);
    shell.send(Event::ShowRun {
        project: "P1".into(),
        run: "run-c".into(),
    });
    shell.deliver(&mut desktop, &answer("c2", Some("Unknown run"), None));
    let run = shell.view().run.expect("a run view");
    assert_eq!((run.id.as_str(), run.error.clone()), ("run-c", None));
    let p1 = shell.view().projects.into_iter().find(|p| p.id == "P1");
    assert_eq!(p1.expect("P1").error.as_deref(), Some("Unknown run"));
    assert_eq!(
        desktop.read(&shell),
        vec![
            project_command(
                "c2",
                "P1",
                ProjectAction::StopRun {
                    run: "run-a".into()
                }
            ),
            Message::WatchRun {
                run: Some("run-c".into())
            }
        ]
    );
    shell.send(Event::ShowRun {
        project: "P1".into(),
        run: "run-a".into(),
    });
    assert_eq!(shell.view().run.expect("a run view").id, "run-a");
    assert_eq!(
        desktop.read(&shell),
        vec![Message::WatchRun {
            run: Some("run-a".into())
        }]
    );

    shell.deliver(
        &mut desktop,
        &output("run-a", RunState::Failed, Some("Exit code 3"), "", false),
    );
    let run = shell.view().run.expect("a run view");
    assert_eq!(run.state, Some(RunStateView::Failed));
    assert_eq!(run.ended.as_deref(), Some("Exit code 3"));
    assert!(!run.can_stop);
    shell.send(Event::StopOpenRun);
    assert!(desktop.read(&shell).is_empty());

    shell.closed(1006);
    shell.advance(500);
    assert_eq!(shell.connect_and_handshake(&mut desktop), Ok(false));
    assert_eq!(
        desktop.read(&shell),
        vec![
            Message::Subscribe { thread: None },
            Message::WatchRun {
                run: Some("run-a".into())
            }
        ]
    );

    shell.deliver(
        &mut desktop,
        &Message::RunMissing {
            run: "run-a".into(),
        },
    );
    assert_eq!(
        shell.view().run.expect("a run view").missing.as_deref(),
        Some("This run is no longer available.")
    );
    shell.send(Event::CloseRun);
    assert_eq!(desktop.read(&shell), vec![Message::WatchRun { run: None }]);
    assert!(shell.view().run.is_none());
}
