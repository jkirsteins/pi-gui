//! Tests for the fake desktop host.

use pi_client_core::testing::{FakeHost, Plan, Reply, Request, RequestKind};

fn send(id: u64) -> Request {
    Request {
        id,
        kind: RequestKind::Send,
        thread: "t1".into(),
        text: Some("hello".into()),
        card: None,
    }
}

#[test]
fn the_fake_host_delays_holds_and_fails_replies() {
    let mut host = FakeHost::new();
    host.plan(RequestKind::Send, Plan::Delay(200));
    host.receive(send(1));
    assert!(host.advance(199).is_empty());
    assert_eq!(host.advance(1), vec![Reply::Answer(send(1))]);

    host.plan(RequestKind::Send, Plan::Hold);
    host.receive(send(2));
    assert!(host.advance(10_000).is_empty());
    assert_eq!(host.held(), vec![2]);
    assert_eq!(host.release(2), Some(Reply::Answer(send(2))));
    assert!(host.held().is_empty());

    host.plan(RequestKind::Send, Plan::Fail("desktop refused".into()));
    host.receive(send(3));
    assert_eq!(
        host.advance(0),
        vec![Reply::Failure(send(3), "desktop refused".into())]
    );
}
