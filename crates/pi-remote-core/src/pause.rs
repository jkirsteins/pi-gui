//! Pausing and resuming a thread from the list, and what the row shows until the desktop does.

use crate::app::{Cmd, Model};
use crate::mirror::row_mark;
use crate::view::{ConnectionView, PauseActionView, ThreadIndicatorView, ThreadRow};
use crux_core::Command;
use pi_remote_protocol::{
    Message, PAUSE_SINCE_VERSION, PauseAction, ThreadAction, ThreadPause, ThreadSummary,
};

/// A pause or resume the desktop's list does not show yet.
pub(crate) struct PauseCommand {
    pub id: String,
    pub thread: String,
    pub project: String,
    /// The action the row offered when it was sent.
    pub sent_for: PauseAction,
    /// Whether the desktop took it.
    pub taken: bool,
}

impl PauseCommand {
    /// Whether the desktop's list still offers what the command was sent for.
    pub(crate) fn waits(&self, threads: &[ThreadSummary]) -> bool {
        threads
            .iter()
            .any(|t| t.id == self.thread && t.pause_action == Some(self.sent_for))
    }
}

impl Model {
    /// Whether pausing is possible: online, fresh and on a desktop that has it.
    pub(crate) fn can_pause(&self) -> bool {
        self.state == ConnectionView::Online
            && !self.stale()
            && self.peer_version >= Some(PAUSE_SINCE_VERSION)
    }

    /// Takes the offer away where it cannot be used, and marks a row whose command waits.
    pub(crate) fn show_pause(&self, row: &mut ThreadRow, can_pause: bool) {
        if !can_pause {
            row.pause_action = None;
        }
        let Some(waiting) = self.pauses.iter().find(|c| c.thread == row.id) else {
            return;
        };
        row.pause_action = None;
        if waiting.sent_for == PauseAction::Pause {
            if let Some(summary) = self.mirror.summary(&row.id) {
                row.indicator = row_mark(&ThreadSummary {
                    pause: Some(ThreadPause::Pausing),
                    ..summary.clone()
                });
            }
        } else if matches!(
            row.indicator,
            ThreadIndicatorView::Paused | ThreadIndicatorView::PausedDisk
        ) {
            row.indicator = ThreadIndicatorView::Resuming;
        }
    }

    /// Sends a pause, or a resume when `pause` is false, if the row offers it now.
    pub(crate) fn pause_thread(&mut self, thread: &str, pause: bool) -> Cmd {
        let offered = self.project_views().into_iter().find_map(|project| {
            let row = project.threads.into_iter().find(|t| t.id == thread)?;
            Some((project.id, row.pause_action?))
        });
        let Some((project, offered)) = offered else {
            return Command::done();
        };
        let (action, sent_for) = match offered {
            PauseActionView::Pause if pause => (ThreadAction::Pause, PauseAction::Pause),
            PauseActionView::Resume if !pause => (ThreadAction::Resume, PauseAction::Resume),
            PauseActionView::ResumeAnyway if !pause => {
                (ThreadAction::Resume, PauseAction::ResumeAnyway)
            }
            _ => return Command::done(),
        };
        let id = format!("c{}", self.command_counter + 1);
        let Ok(send) = self.transmit(&Message::Command {
            id: id.clone(),
            thread: thread.to_owned(),
            action,
        }) else {
            return Command::done();
        };
        self.command_counter += 1;
        self.header.errors.remove(&project);
        self.pauses.push(PauseCommand {
            id,
            thread: thread.to_owned(),
            project,
            sent_for,
            taken: false,
        });
        send
    }

    /// Takes the answer of a pause or resume; false when the id is not one.
    pub(crate) fn on_pause_result(&mut self, id: &str, ok: bool, error: Option<String>) -> bool {
        let Some(project) = self
            .pauses
            .iter()
            .find(|c| c.id == id)
            .map(|c| c.project.clone())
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
}
