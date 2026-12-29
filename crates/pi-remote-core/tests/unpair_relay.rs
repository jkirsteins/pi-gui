//! Unpair tells the relay first, but only on a socket the relay has proven.

mod common;
use common::*;
use pi_remote_core::*;

const UNPAIR: &str = r#"{"type":"unpair"}"#;

fn unpair_texts(shell: &Shell) -> usize {
    shell
        .log
        .socket_ops
        .iter()
        .filter(|op| matches!(op, SocketOperation::SendText { text, .. } if text == UNPAIR))
        .count()
}

#[test]
fn unpair_tells_the_relay_first_only_on_a_proven_socket() {
    // Online: the relay sent presence on this socket.
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    let conn = shell.log.connects.last().expect("a socket").0;
    shell.send(Event::Unpair);
    assert_eq!(shell.log.texts.last().map(String::as_str), Some(UNPAIR));
    let ops = &shell.log.socket_ops;
    let sent = ops
        .iter()
        .position(|op| matches!(op, SocketOperation::SendText { conn: c, text } if *c == conn && text == UNPAIR))
        .expect("the unpair text went out on the current socket");
    let closed = ops
        .iter()
        .position(|op| matches!(op, SocketOperation::Close { conn: c } if *c == conn))
        .expect("the socket was closed");
    assert!(sent < closed, "the unpair text comes before the close");
    assert_eq!(shell.log.stores.last(), Some(&StoreOperation::Delete));
    assert_eq!(shell.store, None);

    // Closed with 1006 and waiting to reconnect.
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.closed(1006);
    shell.send(Event::Unpair);
    assert_eq!(unpair_texts(&shell), 0);
    assert_eq!(shell.store, None);

    // A new socket got its challenge but no presence yet.
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.closed(1006);
    shell.advance(600_000);
    shell.socket(SocketEvent::Opened);
    shell.challenge("bm9uY2Vub25jZW5vbmNlbm9uY2Vub25jZW5vbmNlbm8");
    shell.send(Event::Unpair);
    assert_eq!(unpair_texts(&shell), 0);
    assert_eq!(shell.store, None);
}
