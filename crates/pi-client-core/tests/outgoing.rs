//! The failed messages the core keeps.

use pi_client_core::outgoing::{Failed, Outgoing};

fn failed(id: &str, thread: &str, text: &str, reason: &str) -> Failed {
    Failed {
        id: id.to_owned(),
        thread: thread.to_owned(),
        text: text.to_owned(),
        reason: reason.to_owned(),
        attachments: Vec::new(),
        retryable: true,
    }
}

#[test]
fn failed_messages_are_kept_per_thread_with_their_reason() {
    let mut outgoing = Outgoing::default();
    outgoing.begin("T", "1", "a", "one");
    outgoing.begin("U", "2", "b", "two");
    outgoing.begin("T", "3", "c", "three");
    outgoing.begin("T", "4", "d", "");
    outgoing.settle("1", false, Some("No API key"));
    outgoing.settle("2", false, None);
    outgoing.settle("3", true, None);
    outgoing.settle("4", false, None);

    let one = failed("a", "T", "one", "No API key");
    let two = failed("b", "U", "two", "The message was not sent.");
    // A message with only attachments has no text and is kept too.
    let four = failed("d", "T", "", "The message was not sent.");
    assert_eq!(outgoing.failed("T"), vec![&one, &four]);
    assert_eq!(outgoing.failed("U"), vec![&two]);

    outgoing.clear();
    assert_eq!(outgoing.failed("T"), vec![&one, &four]);
    assert_eq!(outgoing.failed("U"), vec![&two]);

    outgoing.drop_failed("a");
    outgoing.drop_failed("d");
    for n in 0..51 {
        let id = format!("s{n}");
        outgoing.begin("T", &id, &format!("m{n}"), "again");
        outgoing.settle(&id, false, None);
    }
    let kept: Vec<&str> = outgoing.failed("T").iter().map(|f| f.id.as_str()).collect();
    assert_eq!(kept.len(), 51);
    assert_eq!((kept[0], kept[50]), ("m0", "m50"));
    assert_eq!(outgoing.failed("U"), vec![&two]);

    outgoing.clear_failed();
    assert!(outgoing.failed("T").is_empty());
}
