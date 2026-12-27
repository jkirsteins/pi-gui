//! The Merge queue row through the window's JSON binding.

use pi_client_wasm::ClientCore;
use pi_client_wasm::merge_queue_stage_badge;

#[test]
fn the_view_and_badge_json_use_the_window_names() {
    let mut core = ClientCore::new();
    core.merge_queue_tick(1_800_000_000_000.0);
    core.merge_queue_toggle();
    let input = r#"{"lanes":[{"activity":"paused","entries":[{"head":false,"step":"fixing"}]}],
        "merged":[{"joinedMs":1799999000000,"mergedMs":1799999999000,"listed":false}]}"#;
    let view = core.merge_queue_view(input);
    assert!(view.contains(r#""state":"open""#), "{view}");
    assert!(
        view.contains(
            r#""summary":{"text":"Lane paused, 1 fixing","attention":true,"chips":[{"kind":"paused","count":1},{"kind":"fixing","count":1}],"emptyText":""}"#
        ),
        "{view}"
    );
    assert!(view.contains(r#""shownLanes":[0]"#), "{view}");
    assert!(view.contains(r#""alertLanes":[]"#), "{view}");
    assert!(
        view.contains(
            r#""mergedGroups":[{"rows":[{"index":0,"queuedFor":"16 min","kind":"gone"}]}]"#
        ),
        "{view}"
    );

    let queued = merge_queue_stage_badge(
        r#"{"stage":"Ready","status":"Approved for merge - merging","place":{"step":"fixing","head":false}}"#,
    );
    assert!(
        queued.contains(r#""label":"Stage: Ready. Approved for merge - merging""#),
        "{queued}"
    );
    assert!(
        queued.contains(r#""mark":{"text":"Fixing","attention":true"#),
        "{queued}"
    );
    let plain = merge_queue_stage_badge(r#"{"stage":"Ready"}"#);
    assert_eq!(plain, r#"{"label":"Stage: Ready"}"#);
}

#[test]
fn a_null_time_keeps_the_rest_of_the_view() {
    let mut core = ClientCore::new();
    core.merge_queue_tick(1_800_000_000_000.0);
    let input = r#"{"lanes":[{"activity":"paused","entries":[{"head":false,"step":"waiting"}]}],
        "merged":[{"joinedMs":1799999000000,"mergedMs":1799999999000,"listed":true},
                  {"joinedMs":null,"mergedMs":1799999999000,"listed":true}]}"#;
    let closed = core.merge_queue_view(input);
    assert!(closed.contains("Lane paused, 1 waiting"), "{closed}");
    let empty = core.merge_queue_view(r#"{"lanes":[],"merged":[]}"#);
    assert!(
        empty.contains(
            r#""summary":{"text":"Empty","attention":false,"chips":[],"emptyText":"Empty"}"#
        ),
        "{empty}"
    );
    assert!(closed.contains(r#""alertLanes":[0]"#), "{closed}");
    core.merge_queue_toggle();
    let open = core.merge_queue_view(input);
    assert!(open.contains(r#""shownLanes":[0]"#), "{open}");
    assert!(open.contains(r#""queuedFor":"unknown""#), "{open}");
}
