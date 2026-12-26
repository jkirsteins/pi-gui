//! Composer state: the error under the field, and the text the shell puts into the field.

/// The text for the composer field. The shell fills the field when `id` changes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Fill {
    /// Rises with every fill.
    pub id: u32,
    /// The text to put into the field.
    pub text: String,
}

/// The composer error and fill.
#[derive(Debug, Default)]
pub struct Composer {
    error: Option<(String, String)>,
    fill: Option<Fill>,
    fill_counter: u32,
}

impl Composer {
    /// Shows `message` under the composer of `thread`, replacing any error.
    pub fn set_error(&mut self, thread: &str, message: &str) {
        self.error = Some((thread.to_owned(), message.to_owned()));
    }

    /// Shows the outcome of a failed send: the message, or no error when `error` is None.
    pub fn set_result(&mut self, thread: &str, error: Option<String>) {
        self.error = error.map(|message| (thread.to_owned(), message));
    }

    /// Clears the error, whatever thread it is for. True when there was one.
    pub fn clear(&mut self) -> bool {
        self.error.take().is_some()
    }

    /// Clears the error when it is for `thread`. True when it was cleared.
    pub fn clear_for(&mut self, thread: &str) -> bool {
        if self.error.as_ref().is_some_and(|(t, _)| t == thread) {
            self.error = None;
            return true;
        }
        false
    }

    /// The error shown for `thread`.
    #[must_use]
    pub fn error(&self, thread: &str) -> Option<&str> {
        self.error
            .as_ref()
            .filter(|(t, _)| t == thread)
            .map(|(_, message)| message.as_str())
    }

    /// Puts `text` into the field.
    pub fn fill(&mut self, text: String) {
        self.fill_counter += 1;
        self.fill = Some(Fill {
            id: self.fill_counter,
            text,
        });
    }

    /// The last fill.
    #[must_use]
    pub fn last_fill(&self) -> Option<&Fill> {
        self.fill.as_ref()
    }
}
