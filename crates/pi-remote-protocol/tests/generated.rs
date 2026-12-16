//! Tests that the generated TypeScript and Swift types match the protocol.

use std::collections::{BTreeMap, HashMap};
use typeshare_core::context::{ParseContext, ParseFileContext};
use typeshare_core::language::{Language, Swift, TypeScript};
use typeshare_core::parser::parse;
use typeshare_core::reconcile::reconcile_aliases;

fn generate(language: &mut dyn Language) -> String {
    let source = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/src/envelope.rs"))
        .expect("envelope.rs is readable");
    let parsed = parse(
        &ParseContext::default(),
        ParseFileContext {
            source_code: source,
            crate_name: "pi_remote_protocol".into(),
            file_name: "envelope.rs".into(),
            file_path: "src/envelope.rs".into(),
        },
    )
    .expect("envelope.rs parses")
    .expect("envelope.rs has typeshare items");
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
fn generated_types_match_the_rust_envelope() {
    let typescript = generate(&mut TypeScript {
        no_version_header: true,
        ..Default::default()
    });
    let swift = generate(&mut Swift {
        no_version_header: true,
        prefix: String::new(),
        ..Default::default()
    });
    for needle in [
        "export interface Hello",
        "export type HelloReply",
        "export type Message",
        "\"presence\"",
        "\"state_snapshot\"",
        "\"state_change\"",
        "\"command\"",
        "\"command_result\"",
        "\"push_registration\"",
        "\"subscribe\"",
        "\"page_request\"",
        "\"transcript_page\"",
        "export interface Project",
        "export interface ThreadSummary",
        "export enum ThreadStatus",
        "export interface TranscriptEntry",
        "export enum EntryKind",
        "export interface TranscriptPage",
        "export interface StateSnapshot",
        "export interface StateChange",
        "export type ThreadAction",
    ] {
        assert!(typescript.contains(needle), "TypeScript lacks {needle}");
    }
    for (file, generated) in [
        ("generated/pi-remote-protocol.ts", typescript),
        ("generated/PiRemoteProtocol.swift", swift),
    ] {
        let path = format!("{}/{file}", env!("CARGO_MANIFEST_DIR"));
        if std::env::var_os("PI_REMOTE_UPDATE_GENERATED").is_some_and(|v| v == "1") {
            std::fs::write(&path, &generated).expect("generated file is writable");
        }
        let committed = std::fs::read_to_string(&path).unwrap_or_default();
        assert!(
            committed == generated,
            "{file} is stale; run PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated"
        );
    }
}
