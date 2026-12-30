//! Writes the generated Swift types of the core.

use crux_core::type_generation::facet::{Config, TypeRegistry};
use pi_remote_core::RemoteCore;

fn main() {
    let out = std::env::args()
        .nth(1)
        .expect("usage: codegen <output folder>");
    TypeRegistry::new()
        .register_app::<RemoteCore>()
        .expect("the core's types register")
        .build()
        .expect("the type registry builds")
        .swift(&Config::builder("PiRemoteTypes", &out).build())
        .expect("the Swift package is written");
}
