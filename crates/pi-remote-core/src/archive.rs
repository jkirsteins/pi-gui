//! Archiving a thread from the list.

use crate::app::{Cmd, Model};
use crate::header::{Confirm, ConfirmKind};
use crate::view::{ConnectionView, ThreadRow};
use crux_core::Command;
use pi_client_core::thread_actions::{Action, Change, Question, archive_asks, change_of, question};
use pi_client_core::thread_marks::is_finished_stage;
use pi_client_core::thread_tree::ThreadRef;
use pi_remote_protocol::{ARCHIVE_SINCE_VERSION, Message, ThreadAction};

/// An archive the phone sent. Its row stays out of the list until the desktop refuses it or drops the thread.
pub(crate) struct PendingArchive {
    pub id: String,
    /// What the archive takes out of the list.
    pub change: Change,
    pub project: String,
    /// Whether the desktop took it.
    pub taken: bool,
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
        self.archiving.iter().any(|a| a.change.takes_away(thread))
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
        self.archiving.push(PendingArchive {
            id: id.clone(),
            change,
            project: project.clone(),
            taken: false,
        });
        let result = self.transmit(&Message::Command {
            id: id.clone(),
            thread: thread.to_owned(),
            action: ThreadAction::Archive,
        });
        let Ok(send) = result else {
            self.archiving.retain(|a| a.id != id);
            return Command::done();
        };
        self.command_counter += 1;
        self.header.errors.remove(&project);
        send
    }

    /// Takes the answer of an archive; false when the id is not one.
    pub(crate) fn on_archive_result(&mut self, id: &str, ok: bool, error: Option<String>) -> bool {
        let Some(at) = self.archiving.iter().position(|a| a.id == id) else {
            return false;
        };
        if ok {
            self.archiving[at].taken = true;
            self.forget_archived();
            return true;
        }
        let pending = self.archiving.remove(at);
        let error = error.unwrap_or_else(|| "The desktop refused the command.".to_owned());
        self.header.errors.insert(pending.project, error);
        true
    }

    /// Forgets the taken archives whose thread the desktop dropped.
    pub(crate) fn forget_archived(&mut self) {
        let threads = &self.mirror.threads;
        self.archiving
            .retain(|a| !a.taken || threads.iter().any(|t| a.change.takes_away(&t.id)));
    }

    /// A fresh snapshot is the truth: a taken archive whose thread it still has shows its row again.
    pub(crate) fn forget_taken_archives(&mut self) {
        self.archiving.retain(|a| !a.taken);
    }

    /// Ends every pending archive without an error; the fresh snapshot after a reconnect shows the result.
    pub(crate) fn end_archives(&mut self) {
        self.archiving.clear();
    }
}
