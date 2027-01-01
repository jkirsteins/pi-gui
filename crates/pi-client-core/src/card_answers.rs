//! The card answers the host has not confirmed. Only a card with an answer on its way is hidden,
//! so the next card shows at once, and a failed answer gives back what the user put into it.

use crate::outgoing::{Row, RowState};
use std::collections::BTreeMap;

/// One answer of a card.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct CardAnswer {
    /// The message id of its text.
    pub id: String,
    /// The card.
    pub card: String,
    /// The thread that raised the card.
    pub card_thread: String,
    /// The thread whose composer the answer came from.
    pub thread: String,
    /// The picked option: its place on the card and its label.
    pub option: Option<(u32, String)>,
    /// The text the thread gets; empty for an option alone.
    pub text: String,
    /// What the composer held, which is what goes back into it.
    pub draft: String,
    /// The ids of its attachments, as the surface knows them.
    pub attachments: Vec<String>,
    /// Whether it is on its way in the current session; otherwise it waits for a connection.
    pub sending: bool,
    /// Whether it ever left this surface, so the host may have it.
    pub left: bool,
}

impl CardAnswer {
    fn has_input(&self) -> bool {
        !self.text.is_empty() || !self.attachments.is_empty()
    }
}

/// Where the input of a failed answer goes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CardFailure {
    /// The card shows again: tick its option, and put its draft above the composer.
    CardBack(CardAnswer),
    /// The card was raised by another thread: the draft goes back into the composer it came from.
    DraftBack(CardAnswer),
    /// The text and attachments stay as a failed message of the thread.
    Keep(CardAnswer),
    /// It had only an option: there is nothing to keep.
    Nothing(CardAnswer),
}

/// The answers on their way or waiting, oldest first.
#[derive(Debug, Default)]
pub struct CardAnswers {
    entries: Vec<CardAnswer>,
    /// Why the answer of a card that came back failed, by card thread and card.
    errors: BTreeMap<(String, String), String>,
}

impl CardAnswers {
    /// Records an answer. False while the card has one.
    pub fn send(&mut self, answer: CardAnswer) -> bool {
        if self.hides(&answer.card_thread, &answer.card) {
            return false;
        }
        self.errors
            .remove(&(answer.card_thread.clone(), answer.card.clone()));
        self.entries.push(answer);
        true
    }

    /// Whether the card has an answer the host did not confirm.
    #[must_use]
    pub fn hides(&self, card_thread: &str, card: &str) -> bool {
        self.entries
            .iter()
            .any(|a| a.card_thread == card_thread && a.card == card)
    }

    /// The answer `id`.
    #[must_use]
    pub fn get(&self, id: &str) -> Option<&CardAnswer> {
        self.entries.iter().find(|a| a.id == id)
    }

    /// Why the last answer of a card that shows again failed.
    #[must_use]
    pub fn error(&self, card_thread: &str, card: &str) -> Option<&str> {
        self.errors
            .get(&(card_thread.to_owned(), card.to_owned()))
            .map(String::as_str)
    }

    /// The host took the answer `id`.
    pub fn confirm(&mut self, id: &str) -> Option<CardAnswer> {
        let at = self.entries.iter().position(|a| a.id == id)?;
        Some(self.entries.remove(at))
    }

    /// The answer `id` failed for `reason`. `card_open` says that the open thread is the one the
    /// answer came from and that its card is still open there.
    pub fn fail(&mut self, id: &str, reason: &str, card_open: bool) -> Option<CardFailure> {
        let answer = self.confirm(id)?;
        Some(if card_open {
            self.errors.insert(
                (answer.card_thread.clone(), answer.card.clone()),
                reason.to_owned(),
            );
            CardFailure::CardBack(answer)
        } else if !answer.has_input() {
            CardFailure::Nothing(answer)
        } else if answer.thread != answer.card_thread {
            CardFailure::DraftBack(answer)
        } else {
            CardFailure::Keep(answer)
        })
    }

    /// The rows of the answers that came from `thread`, oldest first.
    #[must_use]
    pub fn rows(&self, thread: &str) -> Vec<Row> {
        self.entries
            .iter()
            .filter(|a| a.thread == thread)
            .map(|a| {
                let state = if a.sending {
                    RowState::Sending
                } else {
                    RowState::Waiting { left: a.left }
                };
                let mut row = Row::on_its_way(&a.id, &a.text, a.attachments.clone(), state);
                row.option = a.option.as_ref().map(|(_, label)| label.clone());
                row
            })
            .collect()
    }

    /// Every answer, oldest first.
    #[must_use]
    pub fn all(&self) -> &[CardAnswer] {
        &self.entries
    }

    /// Gives the answer recorded under `provisional` its message id.
    pub fn identify(&mut self, provisional: &str, id: &str) -> bool {
        let found = self.entries.iter_mut().find(|a| a.id == provisional);
        found.map(|answer| id.clone_into(&mut answer.id)).is_some()
    }

    /// Marks the answer `id` as on its way.
    pub fn start(&mut self, id: &str) {
        if let Some(answer) = self.entries.iter_mut().find(|a| a.id == id) {
            answer.sending = true;
            answer.left = true;
        }
    }

    /// The session ended. With `repeatable`, what is on its way waits again under its id.
    /// Otherwise returns the ids of those the host may have, which the caller fails.
    pub fn end_session(&mut self, repeatable: bool) -> Vec<String> {
        let mut lost = Vec::new();
        for answer in &mut self.entries {
            answer.sending = false;
            if answer.left && !repeatable {
                lost.push(answer.id.clone());
            }
        }
        lost
    }

    /// Forgets everything, as the end of a pairing does.
    pub fn clear(&mut self) {
        *self = Self::default();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn answer(id: &str, card: &str, text: &str) -> CardAnswer {
        CardAnswer {
            id: id.into(),
            card: card.into(),
            card_thread: "t".into(),
            thread: "t".into(),
            text: text.into(),
            sending: true,
            left: true,
            ..CardAnswer::default()
        }
    }

    #[test]
    fn a_card_with_an_answer_is_hidden_and_takes_no_second_one() {
        let mut answers = CardAnswers::default();
        assert!(answers.send(answer("1", "c", "a")));
        assert!(!answers.send(answer("2", "c", "b")));
        assert!(answers.hides("t", "c"));
        assert!(!answers.hides("t", "d"));
        assert_eq!(answers.rows("t").len(), 1);
        answers.confirm("1");
        assert!(!answers.hides("t", "c"));
    }

    #[test]
    fn a_failure_says_where_the_input_goes() {
        let mut answers = CardAnswers::default();
        answers.send(answer("1", "c", "a"));
        assert!(matches!(
            answers.fail("1", "no", true),
            Some(CardFailure::CardBack(_))
        ));
        assert_eq!(answers.error("t", "c"), Some("no"));
        answers.send(answer("2", "c", "a"));
        assert_eq!(answers.error("t", "c"), None);
        assert!(matches!(
            answers.fail("2", "closed", false),
            Some(CardFailure::Keep(_))
        ));
        let mut other = answer("3", "c", "a");
        other.thread = "u".into();
        answers.send(other);
        assert!(matches!(
            answers.fail("3", "closed", false),
            Some(CardFailure::DraftBack(_))
        ));
        answers.send(answer("4", "c", ""));
        assert!(matches!(
            answers.fail("4", "closed", false),
            Some(CardFailure::Nothing(_))
        ));
        assert_eq!(answers.fail("4", "closed", false), None);
    }

    #[test]
    fn a_lost_session_keeps_the_answer_only_for_a_host_that_knows_repeats() {
        let mut answers = CardAnswers::default();
        answers.send(answer("1", "c", "a"));
        assert!(answers.end_session(true).is_empty());
        assert_eq!(answers.rows("t")[0].state, RowState::Waiting { left: true });
        answers.start("1");
        assert_eq!(answers.end_session(false), ["1"]);
    }
}
