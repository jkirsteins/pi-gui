//! Archiving a thread from the list.

use crate::app::{Cmd, Model};
use crate::connection::NOT_CONFIRMED;
use crate::header::{Confirm, ConfirmKind};
use crate::view::{ConnectionView, StageToneView, ThreadRow};
use crux_core::Command;
use pi_remote_protocol::{ARCHIVE_SINCE_VERSION, Message, ThreadAction};

/// An archive sent and not answered yet.
pub(crate) struct PendingArchive {
    pub id: String,
    pub thread: String,
    pub project: String,
}

impl Model {
    /// Whether archiving is possible: the demo, or online, fresh and on a desktop that has it.
    pub(crate) fn can_archive(&self) -> bool {
        self.state == ConnectionView::Demo
            || (self.state == ConnectionView::Online
                && !self.stale()
                && self.peer_version >= Some(ARCHIVE_SINCE_VERSION))
    }

    pub(crate) fn is_archiving(&self, thread: &str) -> bool {
        self.archiving.iter().any(|a| a.thread == thread)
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
        let finished = row.stage.as_ref().is_some_and(|stage| {
            matches!(
                stage.tone,
                StageToneView::Done | StageToneView::Merged | StageToneView::Closed
            )
        });
        if finished {
            return self.send_archive(thread);
        }
        self.header.confirm = Some(Confirm {
            kind: ConfirmKind::Archive {
                thread: thread.to_owned(),
            },
            title: format!("Archive \"{}\"? It is not done.", row.title),
            button: "Archive".to_owned(),
        });
        Command::done()
    }

    pub(crate) fn send_archive(&mut self, thread: &str) -> Cmd {
        let Some((project, _)) = self.archivable_row(thread) else {
            return Command::done();
        };
        let id = format!("c{}", self.command_counter + 1);
        self.archiving.push(PendingArchive {
            id: id.clone(),
            thread: thread.to_owned(),
            project: project.clone(),
        });
        let result = self.transmit(Message::Command {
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
        let pending = self.archiving.remove(at);
        if !ok {
            let error = error.unwrap_or_else(|| "The desktop refused the command.".to_owned());
            self.header.errors.insert(pending.project, error);
        }
        true
    }

    /// Ends every pending archive as not confirmed.
    pub(crate) fn end_archives(&mut self) {
        for pending in std::mem::take(&mut self.archiving) {
            self.header
                .errors
                .insert(pending.project, NOT_CONFIRMED.into());
        }
    }
}
