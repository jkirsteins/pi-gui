#![allow(missing_docs, reason = "spike code that the app does not ship")]

use napi_derive::napi;

#[napi]
#[must_use]
pub fn spike_add(a: u32, b: u32) -> u32 {
    a + b
}
