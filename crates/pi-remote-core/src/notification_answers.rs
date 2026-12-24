//! Answers the user chose on a phone notification: sent over a fresh session, each reported once.

use crate::app::{Cmd, Model};
use crate::effects::{Event, NotificationOutcome, TimerOperation};
use crux_core::Command;
use pi_remote_protocol::{Message, ThreadAction};

const ANSWER_MS: u32 = 20_000;
const NOT_PAIRED: &str = "This phone is not paired.";
const OFFLINE: &str = "The desktop is offline.";
const CLOSED: &str = "The connection closed before the desktop confirmed the answer.";
const REFUSED: &str = "The desktop refused the answer.";
const LATE: &str = "The desktop did not answer in time.";

/// An answer chosen on a notification that the desktop has not confirmed yet.
pub(crate) struct NotificationAnswer {
    id: String,
    thread: String,
    card: String,
    option: u32,
    /// The command id, once the answer went out.
    command: Option<String>,
}

impl Model {
    pub(crate) fn on_notification_answer(
        &mut self,
        id: String,
        thread: String,
        card: String,
        option: u32,
    ) -> Cmd {
        self.notification_answers.push(NotificationAnswer {
            id: id.clone(),
            thread,
            card,
            option,
            command: None,
        });
        let due = Command::request_from_shell(TimerOperation { ms: ANSWER_MS })
            .then_send(move |()| Event::AnswerDue(id));
        due.and(self.route_notification_answers())
    }

    fn route_notification_answers(&mut self) -> Cmd {
        if self.state == crate::view::ConnectionView::Starting {
            return Command::done();
        }
        if self.creds.is_none() || self.demo.is_some() {
            self.finish_answers(|_| true, NOT_PAIRED);
            return Command::done();
        }
        if self.answer_conn == Some(self.conn) {
            return self.send_notification_answers();
        }
        if self.live {
            self.session_end();
            let close = self.close_socket();
            return close.and(self.connect());
        }
        self.connect()
    }

    /// Sends every answer that has not gone out, on the session of the connection made for them.
    pub(crate) fn send_notification_answers(&mut self) -> Cmd {
        if self.session.is_none() || self.answer_conn != Some(self.conn) {
            return Command::done();
        }
        let mut cmds = Vec::new();
        for index in 0..self.notification_answers.len() {
            if self.notification_answers[index].command.is_some() {
                continue;
            }
            let id = format!("c{}", self.command_counter + 1);
            let answer = &self.notification_answers[index];
            let message = Message::Command {
                id: id.clone(),
                thread: answer.thread.clone(),
                action: ThreadAction::Answer {
                    card: answer.card.clone(),
                    option: Some(answer.option),
                    text: None,
                },
            };
            if let Ok(send) = self.transmit(message) {
                self.command_counter += 1;
                self.notification_answers[index].command = Some(id);
                cmds.push(send);
            } else {
                let id = self.notification_answers[index].id.clone();
                self.finish_answers(|a| a.id == id, CLOSED);
                return Command::all(cmds);
            }
        }
        Command::all(cmds)
    }

    /// The desktop's result for a notification answer's command; false when it is not one.
    pub(crate) fn notification_result(
        &mut self,
        command: &str,
        ok: bool,
        error: Option<String>,
    ) -> bool {
        let Some(at) = self
            .notification_answers
            .iter()
            .position(|a| a.command.as_deref() == Some(command))
        else {
            return false;
        };
        let answer = self.notification_answers.remove(at);
        self.forget_answer_conn();
        let error = (!ok).then(|| error.unwrap_or_else(|| REFUSED.to_owned()));
        self.notification_outcomes.push(NotificationOutcome {
            id: answer.id,
            error,
        });
        true
    }

    /// The session ended: the answers that went out on it are lost.
    pub(crate) fn end_notification_answers(&mut self) {
        self.finish_answers(|a| a.command.is_some(), CLOSED);
    }

    pub(crate) fn notification_answers_offline(&mut self) {
        self.finish_answers(|_| true, OFFLINE);
    }

    pub(crate) fn notification_answers_unpaired(&mut self) {
        self.finish_answers(|_| true, NOT_PAIRED);
    }

    pub(crate) fn on_answer_due(&mut self, id: &str) {
        self.finish_answers(|a| a.id == id, LATE);
    }

    fn finish_answers(&mut self, which: impl Fn(&NotificationAnswer) -> bool, error: &str) {
        let (done, kept): (Vec<_>, Vec<_>) = std::mem::take(&mut self.notification_answers)
            .into_iter()
            .partition(|a| which(a));
        self.notification_answers = kept;
        self.forget_answer_conn();
        for answer in done {
            self.notification_outcomes.push(NotificationOutcome {
                id: answer.id,
                error: Some(error.to_owned()),
            });
        }
    }

    /// With no answer waiting, the next one needs a connection of its own again.
    fn forget_answer_conn(&mut self) {
        if self.notification_answers.is_empty() {
            self.answer_conn = None;
        }
    }

    /// The outcomes reached since the last call, as effects.
    pub(crate) fn drain_notification_outcomes(&mut self) -> Cmd {
        let outcomes = std::mem::take(&mut self.notification_outcomes);
        Command::all(
            outcomes
                .into_iter()
                .map(|outcome| Command::notify_shell(outcome).into())
                .collect::<Vec<Cmd>>(),
        )
    }
}
