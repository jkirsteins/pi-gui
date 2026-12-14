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
            .finish()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FrameError {
    Refused,
    Closed,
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

    pub fn version(&self) -> u16 {
        self.version
    }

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
