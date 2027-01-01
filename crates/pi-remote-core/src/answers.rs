//! The card answers the desktop has not confirmed. The shared client core holds them; this module
//! decides when each one goes and puts back what a failed one had.

use crate::app::{Cmd, Model};
use crate::connection::NOT_CONFIRMED;
use crate::effects::{Event, RandomOperation};
use crux_core::Command;
use pi_client_core::card_answers::{CardAnswer, CardFailure};
use pi_client_core::drafts::returned;
use pi_client_core::message_id::message_id;
use pi_client_core::outgoing::Failed;
use pi_remote_protocol::{ANSWER_ID_SINCE_VERSION, Card, FrameError, Message, ThreadAction};

/// Marks the id an answer has until the shell returns the bytes of its message id.
const PROVISIONAL: &str = "card:";

impl Model {
    /// The open thread's first card with no answer on its way.
    pub(crate) fn shown_card(&self) -> Option<&Card> {
        self.mirror
            .cards
            .iter()
            .find(|card| !self.card_answers.hides(&card.thread, &card.id))
    }

    /// Send with a card shown: the card closes at once and the answer goes when it can.
    pub(crate) fn answer(&mut self, text: &str) -> Cmd {
        let Some(card) = self.shown_card() else {
            return Command::done();
        };
        if self.card_pending(&card.id) {
            return Command::done();
        }
        let Some(open) = self.mirror.open().map(str::to_owned) else {
            return Command::done();
        };
        let option = self
            .ticked
            .as_ref()
            .filter(|(id, _)| *id == card.id)
            .and_then(|(_, at)| Some((*at, card.options.get(*at as usize)?.clone())));
        let text = if text.trim().is_empty() { "" } else { text };
        if option.is_none() && text.is_empty() {
            return Command::done();
        }
        let provisional = format!("{PROVISIONAL}{}", card.id);
        let answer = CardAnswer {
            id: provisional.clone(),
            card: card.id.clone(),
            card_thread: card.thread.clone(),
            thread: open.clone(),
            option,
            text: text.to_owned(),
            draft: text.to_owned(),
            ..CardAnswer::default()
        };
        if !self.card_answers.send(answer) {
            return Command::done();
        }
        self.ticked = None;
        self.composer.clear_for(&open);
        self.drafts.clear(&open);
        self.viewport.follow();
        Command::request_from_shell(RandomOperation { len: 16 }).then_send(move |bytes| {
            Event::AnswerId {
                answer: provisional,
                bytes,
            }
        })
    }

    pub(crate) fn on_answer_id(&mut self, provisional: &str, bytes: &[u8]) -> Cmd {
        match <[u8; 16]>::try_from(bytes) {
            Ok(random) => {
                self.card_answers.identify(provisional, &message_id(random));
            }
            Err(_) => self.fail_card_answer(provisional, "Not sent."),
        }
        Command::done()
    }

    /// Sends the answers that may go now, oldest first.
    pub(crate) fn send_card_answers(&mut self) -> Cmd {
        let due: Vec<CardAnswer> = self
            .card_answers
            .all()
            .iter()
            .filter(|a| !a.sending && !a.id.starts_with(PROVISIONAL))
            .cloned()
            .collect();
        let mut command = Command::done();
        for answer in due {
            let message = Message::Command {
                id: answer.id.clone(),
                thread: answer.card_thread,
                action: ThreadAction::Answer {
                    card: answer.card,
                    option: answer.option.map(|(at, _)| at),
                    text: (!answer.text.is_empty()).then_some(answer.text),
                },
            };
            match self.transmit(&message) {
                Ok(send) => {
                    self.card_answers.start(&answer.id);
                    command = command.and(send);
                }
                Err(FrameError::TooLarge) => {
                    self.fail_card_answer(&answer.id, "Too long to send.");
                }
                Err(_) => {}
            }
        }
        command
    }

    /// Whether the waiting message `id` goes after an answer of its thread.
    pub(crate) fn waits_for_answer(&self, id: &str) -> bool {
        self.outgoing.waiting_message(id).is_some_and(|waiting| {
            self.card_answers
                .all()
                .iter()
                .any(|a| a.thread == waiting.thread || a.card_thread == waiting.thread)
        })
    }

    /// Takes the desktop's answer to a card answer. False when `id` is not one on its way.
    pub(crate) fn on_card_answer_result(
        &mut self,
        id: &str,
        ok: bool,
        error: Option<&str>,
    ) -> bool {
        if !self.card_answers.get(id).is_some_and(|a| a.sending) {
            return false;
        }
        if ok {
            self.card_answers.confirm(id);
        } else {
            self.fail_card_answer(id, error.unwrap_or("The desktop refused the command."));
        }
        true
    }

    /// Makes what the ended session left unanswered wait again, or fail on an older desktop.
    pub(crate) fn end_card_answer_session(&mut self) {
        let repeatable = self.peer_version >= Some(ANSWER_ID_SINCE_VERSION);
        for id in self.card_answers.end_session(repeatable) {
            self.fail_card_answer(&id, NOT_CONFIRMED);
        }
    }

    fn fail_card_answer(&mut self, id: &str, reason: &str) {
        let Some(answer) = self.card_answers.get(id) else {
            return;
        };
        let open = self.mirror.open() == Some(answer.thread.as_str());
        let card_open = open
            && self
                .mirror
                .cards
                .iter()
                .any(|c| c.id == answer.card && c.thread == answer.card_thread);
        let Some(failure) = self.card_answers.fail(id, reason, card_open) else {
            return;
        };
        match failure {
            CardFailure::CardBack(answer) => {
                self.ticked = answer.option.map(|(at, _)| (answer.card, at));
                self.put_back(&answer.thread, &answer.draft);
                self.composer.set_error(&answer.thread, reason);
            }
            CardFailure::DraftBack(answer) => {
                self.put_back(&answer.thread, &answer.draft);
                if open {
                    self.composer.set_error(&answer.thread, reason);
                }
            }
            CardFailure::Keep(answer) => self.outgoing.keep_failed(Failed {
                id: answer.id,
                thread: answer.thread,
                text: answer.text,
                reason: reason.to_owned(),
                attachments: Vec::new(),
                retryable: true,
            }),
            CardFailure::Nothing(answer) => {
                if open {
                    self.composer.set_error(&answer.thread, reason);
                }
            }
        }
    }

    /// Puts `text` above what the composer of `thread` holds.
    pub(crate) fn put_back(&mut self, thread: &str, text: &str) {
        if text.is_empty() {
            return;
        }
        let text = returned(text, self.drafts.text(thread).unwrap_or_default());
        self.fill_draft(thread, text);
    }

    /// Replaces the composer text of `thread`, and the field's when it is open.
    pub(crate) fn fill_draft(&mut self, thread: &str, text: String) {
        self.drafts.edit(thread, &text);
        if self.mirror.open() == Some(thread) {
            self.composer.fill(text);
        }
    }
}
