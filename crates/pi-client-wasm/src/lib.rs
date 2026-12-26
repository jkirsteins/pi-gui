//! The window's binding of the shared client core, built as WebAssembly with wasm-bindgen.

use wasm_bindgen::prelude::wasm_bindgen;

/// The client core of one window.
#[wasm_bindgen]
pub struct ClientCore {
    _private: (),
}

#[wasm_bindgen]
impl ClientCore {
    /// Makes the core of a window.
    #[wasm_bindgen(constructor)]
    #[must_use]
    pub fn new() -> ClientCore {
        ClientCore { _private: () }
    }
}

impl Default for ClientCore {
    fn default() -> Self {
        Self::new()
    }
}
