//! The Run menu and the run view: a project's scripts, and one run's live output as plain text.

use crate::app::{Cmd, Model};
use crate::header::Origin;
use crate::view::{RunMenuView, RunScreenView, RunStateView, ScriptGroupView, ScriptRowView};
use crux_core::Command;
use pi_remote_protocol::{
    Message, PROJECT_ACTIONS_SINCE_VERSION, ProjectAction, RunOutput, RunState, ScriptList,
};

/// The most bytes of raw output the phone holds.
const MAX_OUTPUT_BYTES: usize = 65_536;
const NO_SCRIPTS: &str = "No scripts found in package.json or Makefile";
const RUN_GONE: &str = "This run is no longer available.";

/// The Run menu of one project.
pub(crate) struct RunMenu {
    pub project: String,
    pub list: Option<ScriptList>,
    pub error: Option<String>,
}

/// The run whose output is open.
pub(crate) struct OpenRun {
    pub id: String,
    pub project: String,
    pub header: Option<RunOutput>,
    /// The output as received, with its escape codes.
    pub raw: String,
    pub missing: bool,
    pub error: Option<String>,
}

impl OpenRun {
    fn take(&mut self, output: RunOutput) {
        if output.replace {
            self.raw.clear();
        }
        self.raw.push_str(&output.text);
        self.header = Some(RunOutput {
            text: String::new(),
            ..output
        });
        self.cap();
    }

    fn cap(&mut self) {
        if self.raw.len() <= MAX_OUTPUT_BYTES {
            return;
        }
        let excess = self.raw.len() - MAX_OUTPUT_BYTES;
        let cut = self.raw.as_bytes()[excess..]
            .iter()
            .position(|b| *b == b'\n')
            .map_or_else(
                || {
                    (excess..=self.raw.len())
                        .find(|i| self.raw.is_char_boundary(*i))
                        .unwrap_or(self.raw.len())
                },
                |at| excess + at + 1,
            );
        self.raw.drain(..cut);
    }
}

/// The output as plain text: escape codes removed, carriage returns applied. An escape or a
/// carriage return that is not complete at the end is left out until more output arrives.
pub(crate) fn clean(raw: &str) -> String {
    let chars: Vec<char> = raw.chars().collect();
    let mut out = String::new();
    let mut line_start = 0;
    let mut i = 0;
    while i < chars.len() {
        match chars[i] {
            '\u{1b}' => {
                let Some(&next) = chars.get(i + 1) else { break };
                match next {
                    '[' => {
                        let mut j = i + 2;
                        while chars
                            .get(j)
                            .is_some_and(|c| ('\u{20}'..='\u{3f}').contains(c))
                        {
                            j += 1;
                        }
                        match chars.get(j) {
                            None => break,
                            Some(c) if ('\u{40}'..='\u{7e}').contains(c) => i = j + 1,
                            Some(_) => i = j,
                        }
                    }
                    ']' => {
                        let mut j = i + 2;
                        let end = loop {
                            match (chars.get(j), chars.get(j + 1)) {
                                (Some('\u{7}'), _) => break Some(j + 1),
                                (Some('\u{1b}'), Some('\\')) => break Some(j + 2),
                                (None, _) | (Some('\u{1b}'), None) => break None,
                                _ => j += 1,
                            }
                        };
                        match end {
                            Some(end) => i = end,
                            None => break,
                        }
                    }
                    _ => i += 2,
                }
            }
            '\r' => match chars.get(i + 1) {
                None => break,
                Some('\n') => i += 1,
                Some(_) => {
                    out.truncate(line_start);
                    i += 1;
                }
            },
            '\n' => {
                out.push('\n');
                line_start = out.len();
                i += 1;
            }
            c if c == '\t' || (!c.is_control()) => {
                out.push(c);
                i += 1;
            }
            _ => i += 1,
        }
    }
    out
}

fn run_state_view(state: RunState) -> RunStateView {
    match state {
        RunState::Running => RunStateView::Running,
        RunState::Succeeded => RunStateView::Succeeded,
        RunState::Failed => RunStateView::Failed,
        RunState::Stopped => RunStateView::Stopped,
    }
}

impl Model {
    pub(crate) fn run_menu_view(&self) -> Option<RunMenuView> {
        let menu = self.run_menu.as_ref()?;
        let name = self
            .mirror
            .projects
            .iter()
            .find(|p| p.id == menu.project)
            .map(|p| p.name.clone())
            .unwrap_or_default();
        let list = menu.list.as_ref();
        let subtitle = list
            .filter(|l| !l.folder.is_empty())
            .map(|l| match &l.branch {
                Some(branch) => format!("Runs in {} on {branch}", l.folder),
                None => format!("Runs in {}", l.folder),
            });
        let message = list.and_then(|l| {
            l.error
                .clone()
                .or_else(|| l.groups.is_empty().then(|| NO_SCRIPTS.to_owned()))
        });
        Some(RunMenuView {
            project: menu.project.clone(),
            name,
            subtitle,
            loading: list.is_none(),
            pending: self.header.is_pending(&menu.project),
            groups: list
                .map(|l| {
                    l.groups
                        .iter()
                        .map(|group| ScriptGroupView {
                            label: group.label.clone(),
                            scripts: group
                                .scripts
                                .iter()
                                .map(|s| ScriptRowView {
                                    id: s.id.clone(),
                                    name: s.name.clone(),
                                    command: s.command.clone(),
                                    run: s.run.clone(),
                                })
                                .collect(),
                        })
                        .collect()
                })
                .unwrap_or_default(),
            message,
            error: menu.error.clone(),
        })
    }

    pub(crate) fn run_view(&self) -> Option<RunScreenView> {
        let run = self.run.as_ref()?;
        let header = run.header.as_ref();
        let pending = self.header.is_pending(&run.project);
        Some(RunScreenView {
            id: run.id.clone(),
            project: run.project.clone(),
            name: header.map(|h| h.name.clone()),
            command: header.map(|h| h.command.clone()),
            state: header.map(|h| run_state_view(h.state)),
            ended: header.and_then(|h| h.ended.clone()),
            text: clean(&run.raw),
            loading: header.is_none() && !run.missing,
            missing: run.missing.then(|| RUN_GONE.to_owned()),
            can_stop: self.can_stop_run(),
            pending,
            error: run.error.clone(),
        })
    }

    fn can_stop_run(&self) -> bool {
        let Some(run) = self.run.as_ref() else {
            return false;
        };
        self.can_header()
            && !run.missing
            && run
                .header
                .as_ref()
                .is_some_and(|h| h.state == RunState::Running)
            && !self.header.is_pending(&run.project)
    }

    fn menu_offers_run(&self, project: &str) -> bool {
        self.can_header()
            && self
                .mirror
                .projects
                .iter()
                .any(|p| p.id == project && p.offers_run)
            && self.mirror.threads.iter().any(|t| t.project_id == project)
    }

    pub(crate) fn open_run_menu(&mut self, project: String) -> Cmd {
        if !self.menu_offers_run(&project) {
            return Command::done();
        }
        let Ok(send) = self.transmit(&Message::ScriptsRequest {
            project: project.clone(),
        }) else {
            return Command::done();
        };
        self.run_menu = Some(RunMenu {
            project,
            list: None,
            error: None,
        });
        send
    }

    pub(crate) fn on_scripts(&mut self, list: ScriptList) {
        if let Some(menu) = self.run_menu.as_mut().filter(|m| m.project == list.project) {
            menu.list = Some(list);
        }
    }

    pub(crate) fn run_script(&mut self, project: &str, script: String) -> Cmd {
        if !self.menu_offers_run(project) {
            return Command::done();
        }
        self.send_project_command(
            project,
            ProjectAction::RunScript { script },
            Origin::RunMenu,
        )
    }

    pub(crate) fn stop_run(&mut self, project: &str, run: String) -> Cmd {
        if !self.menu_offers_run(project) {
            return Command::done();
        }
        self.send_project_command(project, ProjectAction::StopRun { run }, Origin::RunMenu)
    }

    pub(crate) fn show_run(&mut self, project: &str, run: String) -> Cmd {
        if !self.menu_offers_run(project) {
            return Command::done();
        }
        self.open_run(project, run)
    }

    pub(crate) fn open_run(&mut self, project: &str, run: String) -> Cmd {
        self.run_menu = None;
        self.run = Some(OpenRun {
            id: run.clone(),
            project: project.to_owned(),
            header: None,
            raw: String::new(),
            missing: false,
            error: None,
        });
        self.transmit(&Message::WatchRun { run: Some(run) })
            .unwrap_or_else(|_| Command::done())
    }

    pub(crate) fn stop_open_run(&mut self) -> Cmd {
        if !self.can_stop_run() {
            return Command::done();
        }
        let Some(run) = self.run.as_ref() else {
            return Command::done();
        };
        let (project, id) = (run.project.clone(), run.id.clone());
        self.send_project_command(
            &project,
            ProjectAction::StopRun { run: id },
            Origin::RunView,
        )
    }

    pub(crate) fn close_run(&mut self) -> Cmd {
        if self.run.take().is_none() {
            return Command::done();
        }
        if self.session.is_some() && self.peer_version >= Some(PROJECT_ACTIONS_SINCE_VERSION) {
            return self
                .transmit(&Message::WatchRun { run: None })
                .unwrap_or_else(|_| Command::done());
        }
        Command::done()
    }

    pub(crate) fn on_run_output(&mut self, output: RunOutput) {
        if let Some(run) = self.run.as_mut().filter(|r| r.id == output.run) {
            run.missing = false;
            run.take(output);
        }
    }

    pub(crate) fn on_run_missing(&mut self, id: &str) {
        if let Some(run) = self.run.as_mut().filter(|r| r.id == id) {
            run.missing = true;
        }
    }

    /// Watches the open run again on a new session.
    pub(crate) fn rewatch_run(&mut self) -> Option<Cmd> {
        let run = self.run.as_ref()?;
        if self.peer_version < Some(PROJECT_ACTIONS_SINCE_VERSION) {
            return None;
        }
        self.transmit(&Message::WatchRun {
            run: Some(run.id.clone()),
        })
        .ok()
    }
}
