//! Tests that the generated Swift types are up to date.

use crux_core::type_generation::facet::{Config, TypeRegistry};
use pi_remote_core::RemoteCore;
use std::path::Path;

fn swift_files(dir: &Path, found: &mut Vec<String>) {
    for entry in std::fs::read_dir(dir).expect("folder is readable") {
        let path = entry.expect("entry is readable").path();
        if path.is_dir() {
            swift_files(&path, found);
        } else if path.extension().is_some_and(|e| e == "swift") {
            found.push(std::fs::read_to_string(&path).expect("file is readable"));
        }
    }
}

#[test]
fn shell_types_generate_swift() {
    let dir = std::env::temp_dir().join(format!("pi-remote-core-typegen-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("temp folder is writable");
    TypeRegistry::new()
        .register_app::<RemoteCore>()
        .expect("the app registers")
        .build()
        .expect("types build")
        .swift(&Config::builder("PiRemoteCoreTypes", &dir).build())
        .expect("Swift is written");
    let mut files = Vec::new();
    swift_files(&dir, &mut files);
    let swift = files.join("\n");
    std::fs::remove_dir_all(&dir).expect("temp folder is removed");

    for name in [
        "ViewModel",
        "enum Event",
        "SocketOperation",
        "SocketEvent",
        "StoreOperation",
        "StoreOutput",
        "WaitingStoreOperation",
        "WaitingStoreOutput",
        "PrefsOperation",
        "PrefsOutput",
        "RandomOperation",
        "TimerOperation",
        "AttestOperation",
        "AttestOutput",
        "RenderOperation",
        "NotificationOutcome",
        "SignInPageOperation",
        "SignInPageOutput",
        "McpCardView",
        "case mcpSkip",
        "case notificationAnswer",
    ] {
        assert!(swift.contains(name), "the Swift types lack {name}");
    }
    let from = swift.find("enum Event").expect("checked above");
    let event = &swift[from..][..swift[from..]
        .find("public func serialize")
        .expect("serialize")];
    for internal in [
        "case loaded",
        "case storeDone",
        "case waitingStored",
        "case graceDue",
        "case prefsLoaded",
        "case prefsDone",
        "case phoneKey",
        "case phoneId",
        "case seed",
        "case jitter",
        "case socket",
        "case retryDue",
        "case heartbeatDue",
        "case proof",
        "case answerDue",
        "case signInPageDone",
    ] {
        assert!(!event.contains(internal), "the Swift Event has {internal}");
    }
}
