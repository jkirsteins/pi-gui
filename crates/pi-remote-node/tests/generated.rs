//! Tests that the generated TypeScript types of the bridge are up to date.

use std::collections::{BTreeMap, HashMap};
use typeshare_core::context::{ParseContext, ParseFileContext};
use typeshare_core::language::{Language, TypeScript};
use typeshare_core::parser::parse;
use typeshare_core::reconcile::reconcile_aliases;

fn generate(language: &mut dyn Language) -> String {
    let source = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/src/io.rs"))
        .expect("io.rs is readable");
    let parsed = parse(
        &ParseContext::default(),
        ParseFileContext {
            source_code: source,
            crate_name: "pi_remote_node".into(),
            file_name: "io.rs".into(),
            file_path: "src/io.rs".into(),
        },
    )
    .expect("io.rs parses")
    .expect("io.rs has typeshare items");
    let key = parsed.crate_name.clone();
    let mut files = BTreeMap::from_iter([(key.clone(), parsed)]);
    reconcile_aliases(&mut files);
    let parsed = files.remove(&key).expect("the file is still there");
    assert!(parsed.errors.is_empty(), "{:?}", parsed.errors);
    let mut out = Vec::new();
    language
        .generate_types(&mut out, &HashMap::new(), parsed)
        .expect("types generate");
    String::from_utf8(out).expect("output is UTF-8")
}

#[test]
fn generated_types_match_the_rust_io() {
    let typescript = generate(&mut TypeScript {
        no_version_header: true,
        ..Default::default()
    });
    for needle in [
        "export interface BridgeConfig",
        "export type BridgeInput",
        "export type BridgeOutput",
        "export enum RelayStatus",
    ] {
        assert!(typescript.contains(needle), "TypeScript lacks {needle}");
    }
    let path = format!("{}/generated/pi-remote-node.ts", env!("CARGO_MANIFEST_DIR"));
    if std::env::var_os("PI_REMOTE_UPDATE_GENERATED").is_some_and(|v| v == "1") {
        std::fs::write(&path, &typescript).expect("generated file is writable");
    }
    let committed = std::fs::read_to_string(&path).unwrap_or_default();
    assert!(
        committed == typescript,
        "generated/pi-remote-node.ts is stale; run PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-node --test generated"
    );
}
