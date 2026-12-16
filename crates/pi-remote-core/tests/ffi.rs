//! Tests for the FFI bridge.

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

fn last_text(view: &ViewModel) -> String {
    view.thread
        .as_ref()
        .unwrap()
        .entries
        .last()
        .unwrap()
        .text
        .clone()
}

#[test]
fn a_shell_drives_the_core_through_the_ffi_bridge() {
    let core = CoreFfi::new();
    let load = update(&core, &Event::Start);
    let load = load
        .iter()
        .find(|r| matches!(r.effect, EffectFfi::Store(_)))
        .expect("a storage request");
    let loaded = bincode::serialize(&StoreOutput::Loaded { value: None }).unwrap();
    let _ = core.resolve(load.id.0, &loaded);
    assert_eq!(view(&core).connection, ConnectionView::Unpaired);

    let started = update(&core, &Event::StartDemo);
    assert!(
        started
            .iter()
            .any(|r| matches!(r.effect, EffectFfi::Render(_)))
    );
    let timer = started
        .iter()
        .find(|r| matches!(r.effect, EffectFfi::Timer(_)))
        .expect("a timer request");
    let opened = update(
        &core,
        &Event::OpenThread {
            thread: "demo-1".into(),
        },
    );
    assert!(
        opened
            .iter()
            .any(|r| matches!(r.effect, EffectFfi::Render(_)))
    );
    let before = view(&core);
    assert_eq!(before.connection, ConnectionView::Demo);
    assert!(
        before
            .thread
            .as_ref()
            .unwrap()
            .entries
            .last()
            .unwrap()
            .streaming
    );

    let after_tick = requests(&core.resolve(timer.id.0, &bincode::serialize(&()).unwrap()));
    assert!(
        after_tick
            .iter()
            .any(|r| matches!(r.effect, EffectFfi::Render(_)))
    );
    assert!(
        after_tick
            .iter()
            .any(|r| matches!(r.effect, EffectFfi::Timer(_)))
    );
    let after = view(&core);
    assert_eq!(after.connection, ConnectionView::Demo);
    assert!(last_text(&after).len() > last_text(&before).len());

    let unchanged = core.view();
    assert!(core.update(&[0xff, 0xff, 0xff, 0xff, 0xff]).is_empty());
    assert!(core.resolve(9999, &[1, 2, 3]).is_empty());
    assert_eq!(core.view(), unchanged);
}
