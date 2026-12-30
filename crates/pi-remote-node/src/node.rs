use crate::{Bridge, BridgeConfig, BridgeInput, Env};
use napi::{Error, Result};
use napi_derive::napi;
use std::time::{SystemTime, UNIX_EPOCH};

struct SystemEnv;

impl Env for SystemEnv {
    #[allow(
        clippy::cast_possible_truncation,
        reason = "milliseconds since 1970 fit in u64 for millions of years"
    )]
    fn now_ms(&mut self) -> u64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_millis() as u64)
    }

    fn random(&mut self, out: &mut [u8]) {
        getrandom::fill(out).expect("the system has randomness");
    }
}

#[napi(js_name = "Bridge")]
pub struct NodeBridge {
    inner: Bridge,
}

#[napi]
impl NodeBridge {
    /// `config` is the JSON of a `BridgeConfig`.
    #[napi(constructor)]
    #[allow(clippy::needless_pass_by_value, reason = "napi passes owned values")]
    pub fn new(config: String) -> Result<Self> {
        let config: BridgeConfig =
            serde_json::from_str(&config).map_err(|e| Error::from_reason(e.to_string()))?;
        let inner = Bridge::new(&config).map_err(|e| Error::from_reason(e.to_string()))?;
        Ok(Self { inner })
    }

    /// `input` is the JSON of a `BridgeInput`; the result is the JSON array of `BridgeOutput`.
    #[napi]
    #[allow(clippy::needless_pass_by_value, reason = "napi passes owned values")]
    pub fn handle(&mut self, input: String) -> Result<String> {
        let input: BridgeInput =
            serde_json::from_str(&input).map_err(|e| Error::from_reason(e.to_string()))?;
        let outputs = self.inner.handle(input, &mut SystemEnv);
        serde_json::to_string(&outputs).map_err(|e| Error::from_reason(e.to_string()))
    }
}
