//! Archiving a thread from the list, and what commands show before the desktop answers.

use crate::app::{Cmd, Model};
use crate::header::{Confirm, ConfirmKind};
use crate::view::{ConnectionView, ThreadRow};
use crux_core::Command;
use pi_client_core::thread_actions::{
    Action, Change, Field, Question, Removal, Selection, archive_asks, change_of, question,
};
use pi_client_core::thread_marks::is_finished_stage;
use pi_client_core::thread_tree::ThreadRef;
use pi_remote_protocol::{
    ARCHIVE_SINCE_VERSION, Message, Project, ProjectAction, ThreadAction, ThreadSummary,
};

/// What the phone shows of a command before the desktop's list does: an archived row, a renamed
/// project or a removed one. It goes when the desktop refuses it or its list has changed.
pub(crate) struct EarlyChange {
    pub id: String,
    pub change: Change,
    pub project: String,
    /// Whether the desktop took it.
    pub taken: bool,
    /// The typed name of a rename.
    pub name: String,
    /// The project's name at the click.
    pub was: String,
}

impl EarlyChange {
    /// Whether the desktop's list still is as it was at the click.
    fn waits(&self, projects: &[Project], threads: &[ThreadSummary]) -> bool {
        match self.change.field {
            Field::ArchivePending => threads.iter().any(|t| self.change.takes_away(&t.id)),
            _ => projects
                .iter()
                .any(|p| p.id == self.project && p.name == self.was),
        }
    }
}

/// The early change of a project command; `None` for one that shows nothing before the answer.
pub(crate) fn project_change(project: &str, action: &ProjectAction) -> Option<(Change, String)> {
    let removal = || Removal {
        folders: vec![project.to_owned()],
        before: Selection::default(),
        next: Selection::default(),
    };
    let (action, name) = match action {
        ProjectAction::Rename { name } => (Action::RenameProject(project.to_owned()), name.clone()),
        ProjectAction::Remove => (Action::RemoveProject(removal()), String::new()),
        ProjectAction::RemoveWorktree => (Action::RemoveWorktree(removal()), String::new()),
        _ => return None,
    };
    change_of(action).map(|change| (change, name))
}

/// Whether a row of this stage archives without a question.
pub(crate) fn finished(row: &ThreadRow) -> bool {
    row.stage
        .as_ref()
        .is_some_and(|stage| is_finished_stage(&stage.label))
}

impl Model {
    /// Whether archiving is possible: online, fresh and on a desktop that has it.
    pub(crate) fn can_archive(&self) -> bool {
        self.state == ConnectionView::Online
            && !self.stale()
            && self.peer_version >= Some(ARCHIVE_SINCE_VERSION)
    }

    pub(crate) fn is_archiving(&self, thread: &str) -> bool {
        self.early.iter().any(|a| a.change.takes_away(thread))
    }

    fn archivable_row(&self, thread: &str) -> Option<(String, ThreadRow)> {
        self.project_views().into_iter().find_map(|project| {
            let row = project.threads.into_iter().find(|t| t.id == thread)?;
            row.can_archive.then_some((project.id, row))
        })
    }

    pub(crate) fn archive_thread(&mut self, thread: &str) -> Cmd {
        let Some((_, row)) = self.archivable_row(thread) else {
            return Command::done();
        };
        if !archive_asks(finished(&row)) {
            return self.send_archive(thread);
        }
        self.header.confirm = Some(Confirm {
            kind: ConfirmKind::Archive {
                thread: thread.to_owned(),
            },
            title: question(Question::Archive, &row.title),
            button: "Archive".to_owned(),
        });
        Command::done()
    }

    pub(crate) fn send_archive(&mut self, thread: &str) -> Cmd {
        let Some((project, _)) = self.archivable_row(thread) else {
            return Command::done();
        };
        let action = Action::Archive {
            threads: vec![ThreadRef {
                workspace: project.clone(),
                session: thread.to_owned(),
            }],
            selection: None,
        };
        let Some(change) = change_of(action) else {
            return Command::done();
        };
        let id = format!("c{}", self.command_counter + 1);
        self.early.push(EarlyChange {
            id: id.clone(),
            change,
            project: project.clone(),
            taken: false,
            name: String::new(),
            was: String::new(),
        });
        let result = self.transmit(&Message::Command {
            id: id.clone(),
            thread: thread.to_owned(),
            action: ThreadAction::Archive,
        });
        let Ok(send) = result else {
            self.early.retain(|a| a.id != id);
            return Command::done();
        };
        self.command_counter += 1;
        self.header.errors.remove(&project);
        send
    }

    /// Takes the answer of an archive; false when the id is not one.
    pub(crate) fn on_archive_result(&mut self, id: &str, ok: bool, error: Option<String>) -> bool {
        let archive = |a: &EarlyChange| a.id == id && a.change.field == Field::ArchivePending;
        let Some(project) = self
            .early
            .iter()
            .find(|a| archive(a))
            .map(|a| a.project.clone())
        else {
            return false;
        };
        self.answer_early(id, ok);
        if !ok {
            let error = error.unwrap_or_else(|| "The desktop refused the command.".to_owned());
            self.header.errors.insert(project, error);
        }
        true
    }

    /// Keeps the early change of a taken command until the desktop's list changes, and drops a
    /// refused one.
    pub(crate) fn answer_early(&mut self, id: &str, ok: bool) {
        if !ok {
            self.early.retain(|a| a.id != id);
            return;
        }
        if let Some(early) = self.early.iter_mut().find(|a| a.id == id) {
            early.taken = true;
        }
        self.forget_settled();
    }

    /// Forgets the taken changes the desktop's list shows.
    pub(crate) fn forget_settled(&mut self) {
        let mirror = &self.mirror;
        self.early
            .retain(|a| !a.taken || a.waits(&mirror.projects, &mirror.threads));
    }

    /// A fresh snapshot is the truth: it shows what became of every taken change.
    pub(crate) fn forget_taken(&mut self) {
        self.early.retain(|a| !a.taken);
    }

    /// Ends every early change without an error; the fresh snapshot after a reconnect shows the result.
    pub(crate) fn end_early(&mut self) {
        self.early.clear();
    }

    /// The desktop's projects as the phone shows them: with the new names, without the removed ones.
    pub(crate) fn shown_projects(&self) -> Vec<Project> {
        self.mirror
            .projects
            .iter()
            .filter_map(|project| {
                let mut shown = project.clone();
                for early in self.early.iter().filter(|a| a.project == project.id) {
                    match early.change.field {
                        Field::Removed => return None,
                        Field::ProjectName => shown.name.clone_from(&early.name),
                        _ => {}
                    }
                }
                Some(shown)
            })
            .collect()
    }
}
