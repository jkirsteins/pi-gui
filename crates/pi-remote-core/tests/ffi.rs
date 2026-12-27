//! Tests for the FFI bridge.

mod common;

use common::*;
use crux_core::bridge::Request;
use pi_remote_core::ffi::CoreFfi;
use pi_remote_core::*;

fn requests(bytes: &[u8]) -> Vec<Request<EffectFfi>> {
    bincode::deserialize(bytes).expect("requests decode")
}

fn view(core: &CoreFfi) -> ViewModel {
    bincode::deserialize(&core.view()).expect("the view decodes")
}

fn update(core: &CoreFfi, event: &Event) -> Vec<Request<EffectFfi>> {
    requests(&core.update(&bincode::serialize(event).expect("event encodes")))
}

#[test]
fn a_shell_drives_the_core_through_the_ffi_bridge() {
    let core = CoreFfi::new();
    let load = update(&core, &Event::Start);
    let load = load
        .iter()
        .find(|r| matches!(r.effect, EffectFfi::Store(_)))
        .expect("a storage request");
    let after_load = resolve(
        &core,
        load.id.0,
        &StoreOutput::Loaded {
            value: Some(stored_creds()),
        },
    );
    let connect = socket_connect(&after_load).expect("a socket connect request");
    assert_eq!(view(&core).connection, ConnectionView::Connecting);

    let opened = resolve(&core, connect, &SocketEvent::Opened);
    let timer = opened
        .iter()
        .find(|r| matches!(r.effect, EffectFfi::Timer(_)))
        .expect("a timer request");
    let ticked = resolve(&core, timer.id.0, &());
    assert!(
        ticked
            .iter()
            .any(|r| matches!(r.effect, EffectFfi::Timer(_))),
        "a new timer request"
    );

    let unchanged = core.view();
    assert!(core.update(&[0xff, 0xff, 0xff, 0xff, 0xff]).is_empty());
    assert!(core.resolve(9999, &[1, 2, 3]).is_empty());
    assert_eq!(core.view(), unchanged);
}

fn socket_connect(effects: &[Request<EffectFfi>]) -> Option<u32> {
    effects.iter().find_map(|r| match r.effect {
        EffectFfi::Socket(SocketOperation::Connect { .. }) => Some(r.id.0),
        _ => None,
    })
}

fn resolve(core: &CoreFfi, id: u32, output: &impl serde::Serialize) -> Vec<Request<EffectFfi>> {
    requests(&core.resolve(id, &bincode::serialize(output).unwrap()))
}

/// A core with stored credentials loaded, and the id of its connect request.
fn connecting() -> (CoreFfi, u32) {
    connecting_with(stored_creds())
}

fn stored_creds() -> Vec<u8> {
    paired_online(&mut FakeDesktop::new())
        .store
        .expect("stored credentials")
}

fn connecting_with(creds: Vec<u8>) -> (CoreFfi, u32) {
    let core = CoreFfi::new();
    let start = update(&core, &Event::Start);
    let load = start
        .iter()
        .find(|r| matches!(r.effect, EffectFfi::Store(_)))
        .expect("a storage request");
    let after = resolve(
        &core,
        load.id.0,
        &StoreOutput::Loaded { value: Some(creds) },
    );
    let id = socket_connect(&after).expect("a connect request");
    (core, id)
}

#[test]
fn reconnects_hold_only_the_live_socket_stream() {
    let (core, mut id) = connecting();
    for _ in 0..100 {
        resolve(&core, id, &SocketEvent::Closed { code: 1006 });
        assert_eq!(
            core.socket_streams(),
            0,
            "a closed connection holds no stream"
        );
        let next = update(&core, &Event::NetworkChanged);
        id = socket_connect(&next).expect("a new connect request");
    }
    assert_eq!(core.socket_streams(), 1);
}

#[test]
fn a_core_closed_connection_holds_no_socket_stream() {
    let (core, id) = connecting();
    let mut pending = resolve(&core, id, &SocketEvent::Opened);
    assert_eq!(core.socket_streams(), 1);
    let mut closed = false;
    for _ in 0..10 {
        if pending
            .iter()
            .any(|r| matches!(r.effect, EffectFfi::Socket(SocketOperation::Close { .. })))
        {
            closed = true;
            break;
        }
        let timers: Vec<u32> = pending
            .iter()
            .filter(|r| matches!(r.effect, EffectFfi::Timer(_)))
            .map(|r| r.id.0)
            .collect();
        pending = timers
            .into_iter()
            .flat_map(|t| resolve(&core, t, &()))
            .collect();
    }
    assert!(closed, "the core asked to close the connection");
    assert_eq!(core.socket_streams(), 0);
}

#[test]
fn a_late_event_for_a_closed_connection_is_ignored() {
    let (core, id) = connecting();
    resolve(&core, id, &SocketEvent::Closed { code: 1006 });
    update(&core, &Event::NetworkChanged);
    let saved = core.view();
    for late in [SocketEvent::Opened, SocketEvent::Closed { code: 4447 }] {
        assert!(
            core.resolve(id, &bincode::serialize(&late).unwrap())
                .is_empty()
        );
    }
    assert_eq!(core.view(), saved);
}

#[test]
fn a_bad_output_racing_an_update_keeps_the_updates_effects() {
    use std::sync::Barrier;
    let creds = stored_creds();
    for _ in 0..500 {
        let (core, id) = connecting_with(creds.clone());
        let after = resolve(&core, id, &SocketEvent::Closed { code: 1006 });
        let random = after
            .iter()
            .find(|r| matches!(r.effect, EffectFfi::Random(_)))
            .expect("a jitter request")
            .id
            .0;
        let barrier = Barrier::new(2);
        let (a, b) = std::thread::scope(|scope| {
            let a = scope.spawn(|| {
                barrier.wait();
                core.update(&bincode::serialize(&Event::NetworkChanged).unwrap())
            });
            let b = scope.spawn(|| {
                barrier.wait();
                core.resolve(random, &[])
            });
            (a.join().unwrap(), b.join().unwrap())
        });
        let has_connect = [a, b].iter().any(|bytes| {
            bincode::deserialize::<Vec<Request<EffectFfi>>>(bytes)
                .unwrap_or_default()
                .iter()
                .any(|r| matches!(r.effect, EffectFfi::Socket(SocketOperation::Connect { .. })))
        });
        assert!(has_connect, "the update's connect request was lost");
    }
}

fn renders(effects: &[Request<EffectFfi>]) -> usize {
    effects
        .iter()
        .filter(|r| matches!(r.effect, EffectFfi::Render(_)))
        .count()
}

#[test]
fn an_event_that_changes_nothing_visible_requests_no_render() {
    let (core, connect) = connecting();
    let before = core.view();
    assert_eq!(view(&core).connection, ConnectionView::Connecting);
    let edit = Event::EditDraft {
        thread: "T".into(),
        text: "draft".into(),
    };
    for event in [Event::CloseRunMenu, Event::CancelConfirm, edit] {
        let effects = update(&core, &event);
        assert_eq!(renders(&effects), 0, "{event:?} requests no render");
        assert_eq!(core.view(), before, "{event:?} leaves the view bytes");
    }
    let closed = resolve(&core, connect, &SocketEvent::Closed { code: 1006 });
    assert_eq!(renders(&closed), 1, "a changed view requests one render");
    assert_eq!(
        view(&core).connection,
        ConnectionView::Reconnecting { attempt: 1 }
    );
    assert_eq!(
        view(&core).drafts,
        vec![DraftView {
            thread: "T".into(),
            text: "draft".into()
        }]
    );
}
