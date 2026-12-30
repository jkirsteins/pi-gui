//! The project header: folding, the "+" choice, the header menu and its commands.

use crate::app::{Cmd, Model};
use crate::archive::{EarlyChange, project_change};
use crate::connection::NOT_CONFIRMED;
use crate::effects::{Event, HeaderAction, PrefsOperation, PrefsOutput};
use crate::view::{ConfirmView, ProjectMenuView, ProjectView, ThreadIndicatorView};
use crux_core::Command;
use pi_client_core::thread_actions::{Question, archive_asks, name_changes, question, trim_name};
use pi_client_core::thread_marks::{Mark, folder_activity};
use pi_remote_protocol::{Message, PROJECT_ACTIONS_SINCE_VERSION, Project, ProjectAction};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

/// Where a project command was taken, and so where its answer shows.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Origin {
    Header,
    RunMenu,
    RunView,
    Decisions,
}

/// A project command sent and not answered yet.
pub(crate) struct PendingProjectCommand {
    pub id: String,
    pub project: String,
    pub origin: Origin,
    pub starts_run: bool,
    /// The run a stop is for.
    pub run: Option<String>,
}

/// What a confirmation is for.
pub(crate) enum ConfirmKind {
    Project {
        project: String,
        action: HeaderAction,
    },
    Archive {
        thread: String,
    },
}

/// A question asked before a header action or a thread archive.
pub(crate) struct Confirm {
    pub kind: ConfirmKind,
    pub title: String,
    pub button: String,
}

/// The phone's own preferences, kept through the shell's preference store.
#[derive(Serialize, Deserialize, Default)]
struct Prefs {
    #[serde(default)]
    folded: BTreeSet<String>,
}

/// The state of the project headers.
#[derive(Default)]
pub(crate) struct Header {
    pub folded: BTreeSet<String>,
    pub new_thread_project: Option<String>,
    /// The projects as the New thread sheet lists them since it opened: the recent ones first.
    pub new_thread_order: Option<Vec<String>>,
    /// How many projects at the start of that order are recent.
    pub new_thread_recent: usize,
    pub pending: Vec<PendingProjectCommand>,
    pub errors: std::collections::BTreeMap<String, String>,
    pub confirm: Option<Confirm>,
}

/// The shared mark behind a row's indicator.
fn mark_of(indicator: ThreadIndicatorView) -> Mark {
    match indicator {
        ThreadIndicatorView::Waiting => Mark::Waiting,
        ThreadIndicatorView::Running | ThreadIndicatorView::RunningRolledUp => Mark::Running,
        ThreadIndicatorView::Ready => Mark::Ready,
        ThreadIndicatorView::CiWaiting | ThreadIndicatorView::CiWaitingRolledUp => Mark::Ci,
        ThreadIndicatorView::Sleeping | ThreadIndicatorView::SleepingRolledUp => Mark::Sleeping,
        ThreadIndicatorView::Failed => Mark::Failed,
        ThreadIndicatorView::Pausing => Mark::Pausing,
        ThreadIndicatorView::Paused | ThreadIndicatorView::Resuming => Mark::UserPaused,
        ThreadIndicatorView::PausedDisk => Mark::Paused,
        ThreadIndicatorView::None => Mark::None,
    }
}

impl Header {
    pub(crate) fn is_pending(&self, project: &str) -> bool {
        self.pending.iter().any(|c| c.project == project)
    }
}

impl Model {
    /// Whether header actions are possible: online, fresh and on a desktop that has them.
    pub(crate) fn can_header(&self) -> bool {
        self.state == crate::view::ConnectionView::Online
            && !self.stale()
            && self.peer_version >= Some(PROJECT_ACTIONS_SINCE_VERSION)
    }

    /// A project the phone's list shows: it has at least one thread.
    pub(crate) fn listed_project(&self, id: &str) -> Option<Project> {
        self.shown_projects()
            .into_iter()
            .find(|p| p.id == id)
            .filter(|p| self.mirror.threads.iter().any(|t| t.project_id == p.id))
    }

    pub(crate) fn project_views(&self) -> Vec<ProjectView> {
        let can = self.can_header();
        let can_archive = self.can_archive();
        let can_pause = self.can_pause();
        let shown = self.shown_projects();
        self.mirror
            .projects_view()
            .into_iter()
            .filter_map(|view| {
                let project = shown.iter().find(|p| p.id == view.id)?;
                Some((view, project))
            })
            .map(|(mut view, project)| {
                view.name.clone_from(&project.name);
                view.threads.retain(|row| !self.is_archiving(&row.id));
                view.icon = self.icon_key(project);
                view.folded = self.header.folded.contains(&view.id);
                for row in &mut view.threads {
                    self.show_pause(row, can_pause);
                }
                if view.folded {
                    view.active =
                        folder_activity(view.threads.iter().map(|t| mark_of(t.indicator))).count;
                    view.threads.clear();
                }
                view.menu = Some(project).filter(|_| can).map(|p| ProjectMenuView {
                    hide_icon: p.icon.is_some(),
                    remove_worktree: p.offers_remove_worktree,
                    run: p.offers_run,
                });
                for row in &mut view.threads {
                    row.can_archive = can_archive;
                    row.archive_asks = archive_asks(crate::archive::finished(row));
                }
                view.can_decide = can && self.offers_decisions();
                // A command whose result shows at once needs no spinner.
                view.pending = self.header.pending.iter().any(|c| {
                    c.project == view.id && !self.early.iter().any(|early| early.id == c.id)
                });
                view.error = self.header.errors.get(&view.id).cloned();
                view
            })
            .collect()
    }

    pub(crate) fn confirm_view(&self) -> Option<ConfirmView> {
        self.header.confirm.as_ref().map(|c| ConfirmView {
            title: c.title.clone(),
            button: c.button.clone(),
        })
    }

    pub(crate) fn load_prefs() -> Cmd {
        Command::request_from_shell(PrefsOperation::Load).then_send(|output| {
            Event::PrefsLoaded(match output {
                PrefsOutput::Loaded { value } => value,
                PrefsOutput::Done => None,
            })
        })
    }

    pub(crate) fn on_prefs_loaded(&mut self, value: Option<Vec<u8>>) -> Cmd {
        self.header.folded = value
            .and_then(|bytes| serde_json::from_slice::<Prefs>(&bytes).ok())
            .map(|prefs| prefs.folded)
            .unwrap_or_default();
        Command::done()
    }

    pub(crate) fn toggle_project(&mut self, project: String) -> Cmd {
        if self.listed_project(&project).is_none() {
            return Command::done();
        }
        if !self.header.folded.remove(&project) {
            self.header.folded.insert(project);
        }
        let prefs = Prefs {
            folded: self.header.folded.clone(),
        };
        let Ok(value) = serde_json::to_vec(&prefs) else {
            return Command::done();
        };
        Command::request_from_shell(PrefsOperation::Save { value }).then_send(|_| Event::PrefsDone)
    }

    pub(crate) fn rename_project(&mut self, project: &str, name: &str) -> Cmd {
        let name = trim_name(name);
        let current = self.listed_project(project).map(|p| p.name);
        if current.is_none_or(|current| !name_changes(current.as_bytes(), name.as_bytes())) {
            return Command::done();
        }
        let action = ProjectAction::Rename {
            name: name.to_owned(),
        };
        self.send_project_command(project, action, Origin::Header)
    }

    pub(crate) fn header_action(&mut self, project: &str, action: HeaderAction) -> Cmd {
        if !self.can_header() {
            return Command::done();
        }
        let Some(listed) = self.listed_project(project) else {
            return Command::done();
        };
        let name = listed.name.clone();
        let offered = match action {
            HeaderAction::HideIcon => listed.icon.is_some(),
            HeaderAction::RemoveWorktree => listed.offers_remove_worktree,
            HeaderAction::DetectIcon | HeaderAction::Remove => true,
        };
        if !offered {
            return Command::done();
        }
        let (title, button) = match action {
            HeaderAction::Remove => (question(Question::RemoveFromApp, &name), "Remove"),
            HeaderAction::RemoveWorktree => {
                (question(Question::RemoveWorktree, &name), "Remove worktree")
            }
            HeaderAction::HideIcon => {
                return self.send_project_command(project, ProjectAction::HideIcon, Origin::Header);
            }
            HeaderAction::DetectIcon => {
                return self.send_project_command(
                    project,
                    ProjectAction::DetectIcon,
                    Origin::Header,
                );
            }
        };
        self.header.confirm = Some(Confirm {
            kind: ConfirmKind::Project {
                project: project.to_owned(),
                action,
            },
            title,
            button: button.to_owned(),
        });
        Command::done()
    }

    pub(crate) fn confirm_action(&mut self) -> Cmd {
        let Some(confirm) = self.header.confirm.take() else {
            return Command::done();
        };
        let (project, action) = match confirm.kind {
            ConfirmKind::Archive { thread } => return self.send_archive(&thread),
            ConfirmKind::Project { project, action } => (project, action),
        };
        let action = match action {
            HeaderAction::RemoveWorktree => ProjectAction::RemoveWorktree,
            HeaderAction::Remove => ProjectAction::Remove,
            HeaderAction::HideIcon => ProjectAction::HideIcon,
            HeaderAction::DetectIcon => ProjectAction::DetectIcon,
        };
        self.send_project_command(&project, action, Origin::Header)
    }

    /// Sends one project command, unless the project has one pending or header actions are not possible.
    pub(crate) fn send_project_command(
        &mut self,
        project: &str,
        action: ProjectAction,
        origin: Origin,
    ) -> Cmd {
        if !self.can_header() || self.header.is_pending(project) {
            return Command::done();
        }
        let id = format!("c{}", self.command_counter + 1);
        let starts_run = matches!(action, ProjectAction::RunScript { .. });
        let run = match &action {
            ProjectAction::StopRun { run } => Some(run.clone()),
            _ => None,
        };
        let early = project_change(project, &action);
        let was = self.names_before_rename(project);
        let result = self.transmit(&Message::ProjectCommand {
            id: id.clone(),
            project: project.to_owned(),
            action,
        });
        let Ok(send) = result else {
            return Command::done();
        };
        self.command_counter += 1;
        self.clear_origin_error(project, origin, run.as_deref());
        if let (Some((change, name)), Some(was)) = (early, was) {
            self.early.push(EarlyChange {
                id: id.clone(),
                change,
                project: project.to_owned(),
                taken: false,
                name,
                was,
            });
        }
        self.header.pending.push(PendingProjectCommand {
            id,
            project: project.to_owned(),
            origin,
            starts_run,
            run,
        });
        send
    }

    fn clear_origin_error(&mut self, project: &str, origin: Origin, run: Option<&str>) {
        match origin {
            Origin::RunMenu => {
                if let Some(menu) = self.run_menu.as_mut().filter(|m| m.project == project) {
                    menu.error = None;
                    return;
                }
            }
            Origin::RunView => {
                if let Some(open) = self
                    .run
                    .as_mut()
                    .filter(|open| run == Some(open.id.as_str()))
                {
                    open.error = None;
                    return;
                }
            }
            Origin::Decisions => {
                if let Some(sheet) = self.decisions.as_mut() {
                    sheet.error = None;
                }
                return;
            }
            Origin::Header => {}
        }
        self.header.errors.remove(project);
    }

    /// Shows an error in the Run menu or run view where its command was taken; false when that surface is gone.
    fn show_in_run_surface(&mut self, pending: &PendingProjectCommand, error: String) -> bool {
        match pending.origin {
            Origin::RunMenu => {
                if let Some(menu) = self
                    .run_menu
                    .as_mut()
                    .filter(|m| m.project == pending.project)
                {
                    menu.error = Some(error);
                    return true;
                }
            }
            Origin::RunView => {
                if let Some(open) = self
                    .run
                    .as_mut()
                    .filter(|open| pending.run.as_deref() == Some(open.id.as_str()))
                {
                    open.error = Some(error);
                    return true;
                }
            }
            Origin::Decisions => {
                if self.show_decision_error(&pending.project, error.clone()) {
                    return true;
                }
            }
            Origin::Header => {}
        }
        false
    }

    /// Shows an error where its command was taken, or on the project's header when that menu or run view is gone.
    fn show_answer_error(&mut self, pending: &PendingProjectCommand, error: String) {
        if !self.show_in_run_surface(pending, error.clone()) {
            self.header.errors.insert(pending.project.clone(), error);
        }
    }

    /// Takes the answer of a project command; `None` when the id is not one.
    pub(crate) fn on_project_result(
        &mut self,
        id: &str,
        ok: bool,
        error: Option<String>,
        run: Option<String>,
    ) -> Option<Cmd> {
        if self.on_archive_result(id, ok, error.clone())
            || self.on_pause_result(id, ok, error.clone())
        {
            return Some(Command::done());
        }
        let at = self.header.pending.iter().position(|c| c.id == id)?;
        let pending = self.header.pending.remove(at);
        self.answer_early(id, ok);
        if !ok {
            let error = error.unwrap_or_else(|| "The desktop refused the command.".to_owned());
            self.show_answer_error(&pending, error);
            return Some(Command::done());
        }
        if pending.origin == Origin::Decisions {
            return Some(self.on_project_decision_result(&pending.project, true, None));
        }
        if pending.starts_run
            && pending.origin == Origin::RunMenu
            && let Some(run) = run
        {
            return Some(self.open_run(&pending.project, run));
        }
        Some(Command::done())
    }

    /// Ends every pending project command; a lost one shows only in an open Run menu or run view.
    pub(crate) fn end_project_commands(&mut self) {
        for pending in std::mem::take(&mut self.header.pending) {
            self.show_in_run_surface(&pending, NOT_CONFIRMED.into());
        }
    }
}
