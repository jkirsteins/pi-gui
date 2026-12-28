//! The failed messages the core keeps.

use pi_client_core::outgoing::{Failed, Outgoing, SendFailure};

fn failed(id: &str, thread: &str, text: &str, reason: &str) -> Failed {
    Failed {
        id: id.to_owned(),
        thread: thread.to_owned(),
        text: text.to_owned(),
        reason: reason.to_owned(),
        waited: false,
    }
}

#[test]
fn failed_messages_are_kept_per_thread_with_their_reason() {
    let mut outgoing = Outgoing::new(SendFailure::ShowError);
    outgoing.begin("T", "1", "a", "one");
    outgoing.begin("U", "2", "b", "two");
    outgoing.begin("T", "3", "c", "three");
    outgoing.begin("T", "4", "d", "");
    outgoing.settle("1", false, Some("No API key".into()));
    outgoing.settle("2", false, None);
    outgoing.settle("3", true, None);
    outgoing.settle("4", false, None);

    let one = failed("a", "T", "one", "No API key");
    let two = failed("b", "U", "two", "The message was not sent.");
    assert_eq!(outgoing.failed("T"), vec![&one]);
    assert_eq!(outgoing.failed("U"), vec![&two]);

    outgoing.clear();
    assert_eq!(outgoing.failed("T"), vec![&one]);
    assert_eq!(outgoing.failed("U"), vec![&two]);

    outgoing.drop_failed("a");
    for n in 0..51 {
        let id = format!("s{n}");
        outgoing.begin("T", &id, &format!("m{n}"), "again");
        outgoing.settle(&id, false, None);
    }
    let kept: Vec<&str> = outgoing.failed("T").iter().map(|f| f.id.as_str()).collect();
    assert_eq!(kept.len(), 50);
    assert_eq!((kept[0], kept[49]), ("m1", "m50"));
    assert!(outgoing.failed("U").is_empty());

    outgoing.clear_failed();
    assert!(outgoing.failed("T").is_empty());
}
