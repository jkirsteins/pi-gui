//! The Archive tab: the archived tasks and threads the user started, as the desktop lists them.

use crate::app::{Cmd, Model};
use crate::view::{ArchiveRowView, ArchiveView, ConnectionView};
use crux_core::Command;
use pi_remote_protocol::{ARCHIVE_LIST_SINCE_VERSION, ArchivedTask, Message};

/// The open Archive tab.
pub(crate) struct OpenArchive {
    /// The tasks, once the desktop answered.
    pub tasks: Option<Vec<ArchivedTask>>,
}

impl Model {
    /// Whether the desktop can list its archive: it is online and new enough. The list is only
    /// read, so it does not wait for the first snapshot.
    fn offers_archive_list(&self) -> bool {
        self.state == ConnectionView::Online
            && self.session_version() >= Some(ARCHIVE_LIST_SINCE_VERSION)
    }

    /// Opens the tab, or asks again when it is open. The rows it has stay until the answer.
    pub(crate) fn open_archive(&mut self) -> Cmd {
        if self.archive_list.is_none() {
            self.archive_list = Some(OpenArchive { tasks: None });
        }
        if !self.offers_archive_list() {
            return Command::done();
        }
        self.transmit(&Message::ArchiveRequest)
            .unwrap_or_else(|_| Command::done())
    }

    pub(crate) fn on_archive_list(&mut self, tasks: Vec<ArchivedTask>) {
        if let Some(open) = self.archive_list.as_mut() {
            open.tasks = Some(tasks);
        }
    }

    /// Asks for the list again on a new session, when the tab is open.
    pub(crate) fn reask_archive(&mut self) -> Vec<Cmd> {
        if self.archive_list.is_none() || !self.offers_archive_list() {
            return Vec::new();
        }
        self.transmit(&Message::ArchiveRequest)
            .into_iter()
            .collect()
    }

    pub(crate) fn archive_view(&self) -> Option<ArchiveView> {
        let open = self.archive_list.as_ref()?;
        let old = self.state == ConnectionView::Online
            && self.session_version() < Some(ARCHIVE_LIST_SINCE_VERSION);
        Some(ArchiveView {
            rows: open
                .tasks
                .iter()
                .flatten()
                .map(|task| ArchiveRowView {
                    id: task.thread.clone(),
                    title: task.title.clone(),
                    context: match &task.epic {
                        Some(epic) => format!("{} - {epic}", task.project),
                        None => task.project.clone(),
                    },
                    summary: task.summary.clone(),
                    archived_at: task.archived_at.clone(),
                    report: task.report.clone(),
                    cleanup: task.cleanup.clone(),
                })
                .collect(),
            loading: open.tasks.is_none() && self.offers_archive_list(),
            unavailable: old.then(|| {
                "Update the desktop app on your Mac to see archived tasks here.".to_owned()
            }),
        })
    }
}
