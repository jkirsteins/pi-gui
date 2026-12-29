//! The `Effect` enum, apart from the other effect types because the `effect` macro generates
//! public items next to it that cannot carry docs.
#![allow(
    missing_docs,
    reason = "the effect macro generates public items without docs"
)]

use crate::effects::{
    AttestOperation, ImageOperation, NotificationOutcome, PrefsOperation, RandomOperation,
    SignInPageOperation, SocketOperation, StoreOperation, TimerOperation, WaitingStoreOperation,
};
use crux_core::{macros::effect, render::RenderOperation};

#[effect(facet_typegen)]
/// The side effects the core asks the shell to perform.
#[derive(Debug)]
pub enum Effect {
    /// Draw the view model.
    Render(RenderOperation),
    /// Do a WebSocket operation.
    Socket(SocketOperation),
    /// Do a secure store operation.
    Store(StoreOperation),
    /// Do an operation on the store of the waiting messages.
    WaitingStore(WaitingStoreOperation),
    /// Do a preference store operation.
    Prefs(PrefsOperation),
    /// Get random bytes.
    Random(RandomOperation),
    /// Start a timer.
    Timer(TimerOperation),
    /// Attest a key or assert with it.
    Attest(AttestOperation),
    /// Hand the bytes of an image to the shell.
    Image(ImageOperation),
    /// Report whether a notification answer landed.
    NotificationOutcome(NotificationOutcome),
    /// Open or close the sign-in page of an MCP server.
    SignInPage(SignInPageOperation),
}
