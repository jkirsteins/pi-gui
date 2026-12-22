//! Tests for the project header messages of protocol version 5.

use pi_remote_protocol::*;

fn round_trip<T>(value: &T, json: &str)
where
    T: serde::Serialize + serde::de::DeserializeOwned + PartialEq + std::fmt::Debug,
{
    assert_eq!(serde_json::to_string(value).unwrap(), json);
    assert_eq!(&serde_json::from_str::<T>(json).unwrap(), value);
}

fn command(action: ProjectAction, json: &str) {
    round_trip(
        &Message::ProjectCommand {
            id: "c1".into(),
            project: "p".into(),
            action,
        },
        json,
    );
}

fn script(id: &str, name: &str, command: &str, run: Option<&str>) -> Script {
    Script {
        id: id.into(),
        name: name.into(),
        command: command.into(),
        run: run.map(Into::into),
    }
}

#[test]
#[allow(
    clippy::too_many_lines,
    reason = "one test lists every message of the version"
)]
fn project_action_messages_have_the_documented_json_and_older_json_is_unchanged() {
    command(
        ProjectAction::Rename { name: "New".into() },
        r#"{"type":"project_command","content":{"id":"c1","project":"p","action":{"type":"rename","content":{"name":"New"}}}}"#,
    );
    command(
        ProjectAction::HideIcon,
        r#"{"type":"project_command","content":{"id":"c1","project":"p","action":{"type":"hide_icon"}}}"#,
    );
    command(
        ProjectAction::DetectIcon,
        r#"{"type":"project_command","content":{"id":"c1","project":"p","action":{"type":"detect_icon"}}}"#,
    );
    command(
        ProjectAction::RemoveWorktree,
        r#"{"type":"project_command","content":{"id":"c1","project":"p","action":{"type":"remove_worktree"}}}"#,
    );
    command(
        ProjectAction::Remove,
        r#"{"type":"project_command","content":{"id":"c1","project":"p","action":{"type":"remove"}}}"#,
    );
    command(
        ProjectAction::RunScript {
            script: "root:dev".into(),
        },
        r#"{"type":"project_command","content":{"id":"c1","project":"p","action":{"type":"run_script","content":{"script":"root:dev"}}}}"#,
    );
    command(
        ProjectAction::StopRun {
            run: "run-a".into(),
        },
        r#"{"type":"project_command","content":{"id":"c1","project":"p","action":{"type":"stop_run","content":{"run":"run-a"}}}}"#,
    );
    round_trip(
        &Message::ScriptsRequest {
            project: "p".into(),
        },
        r#"{"type":"scripts_request","content":{"project":"p"}}"#,
    );
    round_trip(
        &Message::Scripts(ScriptList {
            project: "p".into(),
            folder: "pi-gui".into(),
            branch: Some("main".into()),
            groups: vec![ScriptGroup {
                label: "package.json".into(),
                scripts: vec![
                    script("root:dev", "dev", "vite", Some("run-a")),
                    script("root:build", "build", "tsc -b", None),
                ],
            }],
            error: None,
        }),
        r#"{"type":"scripts","content":{"project":"p","folder":"pi-gui","branch":"main","groups":[{"label":"package.json","scripts":[{"id":"root:dev","name":"dev","command":"vite","run":"run-a"},{"id":"root:build","name":"build","command":"tsc -b"}]}]}}"#,
    );
    round_trip(
        &Message::Scripts(ScriptList {
            project: "nope".into(),
            folder: String::new(),
            branch: None,
            groups: vec![],
            error: Some("Unknown project".into()),
        }),
        r#"{"type":"scripts","content":{"project":"nope","folder":"","error":"Unknown project"}}"#,
    );
    round_trip(
        &Message::WatchRun {
            run: Some("run-a".into()),
        },
        r#"{"type":"watch_run","content":{"run":"run-a"}}"#,
    );
    round_trip(
        &Message::WatchRun { run: None },
        r#"{"type":"watch_run","content":{}}"#,
    );
    round_trip(
        &Message::RunOutput(RunOutput {
            run: "run-a".into(),
            name: "dev".into(),
            command: "pnpm run dev".into(),
            state: RunState::Failed,
            ended: Some("Exit code 3".into()),
            text: "done\n".into(),
            replace: true,
        }),
        r#"{"type":"run_output","content":{"run":"run-a","name":"dev","command":"pnpm run dev","state":"failed","ended":"Exit code 3","text":"done\n","replace":true}}"#,
    );
    round_trip(
        &Message::RunMissing { run: "gone".into() },
        r#"{"type":"run_missing","content":{"run":"gone"}}"#,
    );
    round_trip(
        &Message::CommandResult {
            id: "c1".into(),
            ok: true,
            error: None,
            thread: None,
            run: Some("run-a".into()),
        },
        r#"{"type":"command_result","content":{"id":"c1","ok":true,"run":"run-a"}}"#,
    );
    round_trip(
        &Project {
            id: "p".into(),
            name: "P".into(),
            offers_worktree: false,
            offers_task_kind: false,
            icon: None,
            offers_run: true,
            offers_remove_worktree: true,
        },
        r#"{"id":"p","name":"P","offers_run":true,"offers_remove_worktree":true}"#,
    );

    round_trip(
        &Project {
            id: "p".into(),
            name: "P".into(),
            offers_worktree: false,
            offers_task_kind: false,
            icon: None,
            offers_run: false,
            offers_remove_worktree: false,
        },
        r#"{"id":"p","name":"P"}"#,
    );
    round_trip(
        &Message::CommandResult {
            id: "c1".into(),
            ok: true,
            error: None,
            thread: None,
            run: None,
        },
        r#"{"type":"command_result","content":{"id":"c1","ok":true}}"#,
    );
}
