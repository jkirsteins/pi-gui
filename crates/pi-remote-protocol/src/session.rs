use crate::envelope::Message;

const MAX_PLAINTEXT: usize = 65535 - 16;

/// An open encrypted session. The first refused frame closes it.
pub struct Session {
    pub(crate) transport: snow::TransportState,
    pub(crate) version: u16,
    pub(crate) closed: bool,
}

impl std::fmt::Debug for Session {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Session")
            .field("version", &self.version)
            .field("closed", &self.closed)
            .finish_non_exhaustive()
    }
}

/// Why a frame could not be sent or read.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FrameError {
    /// The peer refused the frame.
    Refused,
    /// The session is closed.
    Closed,
    /// The frame is too large.
    TooLarge,
}

impl Session {
    pub(crate) fn new(transport: snow::TransportState, version: u16) -> Self {
        Self {
            transport,
            version,
            closed: false,
        }
    }

    /// Returns the protocol version of the session.
    #[must_use]
    pub fn version(&self) -> u16 {
        self.version
    }

    /// Encrypts a message into a frame.
    ///
    /// # Errors
    ///
    /// Returns [`FrameError::Closed`] after a refused frame and [`FrameError::TooLarge`] when the
    /// message does not fit in one frame.
    ///
    /// # Panics
    ///
    /// Never in practice: a message always serializes and a checked plaintext fits one Noise message.
    pub fn encrypt(&mut self, message: &Message) -> Result<Vec<u8>, FrameError> {
        if self.closed {
            return Err(FrameError::Closed);
        }
        let json = serde_json::to_vec(message).expect("a message always serializes");
        if json.len() > MAX_PLAINTEXT {
            return Err(FrameError::TooLarge);
        }
        let mut out = vec![0u8; json.len() + 16];
        let n = self
            .transport
            .write_message(&json, &mut out)
            .expect("the plaintext fits in one Noise message");
        out.truncate(n);
        Ok(out)
    }

    /// Decrypts a frame into a message.
    ///
    /// # Errors
    ///
    /// Returns [`FrameError::Closed`] when the session is closed and [`FrameError::Refused`] when
    /// the frame does not decrypt or parse; a refused frame closes the session.
    pub fn decrypt(&mut self, frame: &[u8]) -> Result<Message, FrameError> {
        if self.closed {
            return Err(FrameError::Closed);
        }
        let mut out = vec![0u8; frame.len()];
        let message = self
            .transport
            .read_message(frame, &mut out)
            .ok()
            .and_then(|n| serde_json::from_slice::<Message>(&out[..n]).ok());
        message.ok_or_else(|| {
            self.closed = true;
            FrameError::Refused
        })
    }
}
