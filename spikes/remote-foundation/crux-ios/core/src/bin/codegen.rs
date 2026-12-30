#![allow(missing_docs, reason = "spike code that the app does not ship")]

use std::path::PathBuf;

use anyhow::{Context, Result};
use crux_core::type_generation::facet::{Config, TypeRegistry};

use pi_remote_crux_spike::Counter;

fn main() -> Result<()> {
    let out: PathBuf = std::env::args_os()
        .nth(1)
        .context("usage: codegen <output dir>")?
        .into();
    let typegen_app = TypeRegistry::new().register_app::<Counter>()?.build()?;
    typegen_app.swift(&Config::builder("SpikeTypes", &out).build())?;
    Ok(())
}
