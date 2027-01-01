//! A fake desktop host and one suite of core tests that runs on both surfaces.

pub mod host;
pub mod suite;

pub use host::{FakeHost, Plan, Reply, Request, RequestKind};
pub use suite::{CardRow, HostQueued, ListRow, ListThread, Listed, QueueRow, Shows, Surface};
