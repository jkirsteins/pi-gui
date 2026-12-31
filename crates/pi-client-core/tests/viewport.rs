//! The viewport rules of the shared client core.

use pi_client_core::viewport::{Geometry, JumpButton, ScrollPhase, Viewport};

fn geo(top: f64, bottom: f64, content: f64) -> Geometry {
    Geometry {
        top,
        bottom,
        content,
    }
}

fn following_at_bottom() -> Viewport {
    let mut v = Viewport::new();
    v.show("t");
    assert!(!v.geometry(geo(1000.0, 1800.0, 1800.0)));
    v
}

#[test]
fn idle_growth_pins_to_the_bottom() {
    let mut v = following_at_bottom();
    assert!(v.geometry(geo(1000.0, 1800.0, 2000.0)));
    assert_eq!(v.to_bottom(), 1);
    assert!(v.following());
}

#[test]
fn growth_while_the_user_scrolls_never_pins() {
    for phase in [
        ScrollPhase::Interacting,
        ScrollPhase::Tracking,
        ScrollPhase::Decelerating,
    ] {
        let mut v = following_at_bottom();
        v.phase(phase);
        assert!(!v.geometry(geo(1000.0, 1800.0, 2000.0)), "{phase:?}");
        assert_eq!(v.to_bottom(), 0);
        assert!(!v.following());
        assert_eq!(v.button("t", v.following(), 200.0, "a"), JumpButton::Latest);
    }
}

#[test]
fn growth_with_the_top_edge_moved_up_never_pins() {
    let mut v = following_at_bottom();
    assert!(!v.geometry(geo(970.0, 1770.0, 2000.0)));
    assert_eq!(v.to_bottom(), 0);
    assert!(!v.following());
    assert_eq!(v.button("t", v.following(), 230.0, "a"), JumpButton::Latest);
}

#[test]
fn growth_after_the_user_scrolled_up_and_went_idle_never_pins() {
    let mut v = following_at_bottom();
    v.phase(ScrollPhase::Interacting);
    assert!(!v.geometry(geo(500.0, 1300.0, 1800.0)));
    v.phase(ScrollPhase::Idle);
    assert!(!v.geometry(geo(500.0, 1300.0, 2000.0)));
    assert_eq!(v.to_bottom(), 0);
    assert!(!v.following());
    assert_eq!(v.button("t", v.following(), 700.0, "a"), JumpButton::Latest);
}

#[test]
fn a_shrinking_container_still_pins() {
    let mut v = following_at_bottom();
    assert!(v.geometry(geo(1000.0, 1500.0, 1800.0)));
    assert_eq!(v.to_bottom(), 1);
    assert!(v.following());
}

#[test]
fn the_button_tolerance_is_40() {
    let mut v = Viewport::new();
    assert_eq!(v.button("t", false, 40.0, "a"), JumpButton::Hidden);
    assert_eq!(v.button("t", false, 41.0, "a"), JumpButton::Latest);
    assert_eq!(v.button("t", false, 300.0, "b"), JumpButton::NewActivity);
    assert_eq!(v.button("t", true, 300.0, "c"), JumpButton::Hidden);
}

#[test]
fn an_app_scroll_that_stops_short_keeps_following_and_the_next_growth_pins() {
    let mut v = following_at_bottom();
    assert!(v.geometry(geo(1000.0, 1800.0, 2400.0)));
    assert!(!v.geometry(geo(1500.0, 2300.0, 2400.0)));
    assert!(v.following());
    assert!(v.geometry(geo(1500.0, 2300.0, 2500.0)));
    assert_eq!(v.to_bottom(), 2);
}

#[test]
fn an_idle_sample_at_the_bottom_follows_again() {
    let mut v = following_at_bottom();
    v.phase(ScrollPhase::Interacting);
    assert!(!v.geometry(geo(500.0, 1300.0, 1800.0)));
    assert!(!v.following());
    v.phase(ScrollPhase::Idle);
    assert!(!v.geometry(geo(1000.0, 1800.0, 1800.0)));
    assert!(v.following());
}

#[test]
fn content_that_shrinks_under_a_view_at_the_bottom_keeps_following() {
    let mut v = following_at_bottom();
    assert!(!v.geometry(geo(700.0, 1500.0, 1500.0)));
    assert!(v.following());
    assert_eq!(v.to_bottom(), 0);
}

#[test]
fn a_settle_after_a_user_scroll_does_not_pin() {
    let mut v = following_at_bottom();
    assert!(v.geometry(geo(1000.0, 1800.0, 2100.0)));
    v.phase(ScrollPhase::Interacting);
    assert!(!v.geometry(geo(600.0, 1400.0, 2100.0)));
    v.phase(ScrollPhase::Idle);
    assert!(!v.settle(v.to_bottom()));
    assert_eq!(v.to_bottom(), 1);
    assert!(!v.following());
}

#[test]
fn a_settle_retries_a_short_pin_once() {
    let mut v = following_at_bottom();
    assert!(v.geometry(geo(1000.0, 1800.0, 2100.0)));
    assert!(!v.geometry(geo(1295.0, 2095.0, 2100.0)));
    assert!(v.settle(v.to_bottom()));
    assert_eq!(v.to_bottom(), 2);
    assert!(!v.settle(v.to_bottom()));
}

#[test]
fn probe_upward_move_with_shrink_while_a_pin_is_pending_does_not_pin_and_a_drag_cancels_the_settle()
{
    let mut v = following_at_bottom();
    assert!(v.geometry(geo(1000.0, 1800.0, 2100.0)));
    assert!(!v.geometry(geo(970.0, 1770.0, 2000.0)));
    assert_eq!(v.to_bottom(), 1);
    v.phase(ScrollPhase::Tracking);
    v.phase(ScrollPhase::Interacting);
    assert!(!v.geometry(geo(900.0, 1700.0, 2000.0)));
    v.phase(ScrollPhase::Idle);
    assert!(!v.settle(v.to_bottom()));
    assert!(!v.following());
    assert_eq!(v.to_bottom(), 1);
}

#[test]
fn implementer_trace_estimate_correction_after_a_send_pin_still_lands_at_the_bottom() {
    let mut v = Viewport::new();
    v.show("t");
    assert!(!v.geometry(geo(500.0, 798.0, 4356.0)));
    v.follow();
    assert!(!v.geometry(geo(3638.0, 3936.0, 4356.0)));
    assert!(!v.geometry(geo(3191.0, 3489.0, 3506.0)));
    assert!(v.following());
    assert!(v.settle(v.to_bottom()));
    assert_eq!(v.to_bottom(), 2);
}

#[test]
fn an_upward_move_with_no_pin_pending_stops_following() {
    let mut v = following_at_bottom();
    assert!(!v.geometry(geo(970.0, 1770.0, 1800.0)));
    assert!(!v.following());
}

#[test]
fn after_a_user_phase_an_idle_upward_move_stops_following_even_after_a_pin() {
    let mut v = following_at_bottom();
    assert!(v.geometry(geo(1000.0, 1800.0, 2000.0)));
    v.phase(ScrollPhase::Interacting);
    v.phase(ScrollPhase::Idle);
    assert!(!v.geometry(geo(1170.0, 1970.0, 2000.0)));
    assert!(!v.geometry(geo(1140.0, 1940.0, 2200.0)));
    assert!(!v.following());
    assert!(!v.settle(v.to_bottom()));
}

#[test]
fn a_stale_settle_does_not_consume_a_newer_pin_during_a_drag() {
    let mut v = following_at_bottom();
    assert!(v.geometry(geo(1000.0, 1800.0, 2000.0)));
    let a = v.to_bottom();
    assert!(!v.geometry(geo(1200.0, 2000.0, 2000.0)));
    assert!(v.geometry(geo(1200.0, 2000.0, 2200.0)));
    let b = v.to_bottom();
    assert!(!v.geometry(geo(1170.0, 1970.0, 2200.0)));
    assert!(!v.settle(a));
    assert_eq!(v.to_bottom(), b);
    v.phase(ScrollPhase::Tracking);
    v.phase(ScrollPhase::Idle);
    assert!(!v.settle(b));
    assert_eq!(v.to_bottom(), b);
}

#[test]
fn a_settle_from_a_thread_that_was_left_does_not_pin_the_next_thread() {
    let mut v = Viewport::new();
    v.show("A");
    v.geometry(geo(500.0, 1300.0, 5000.0));
    v.follow();
    let a = v.to_bottom();
    v.show("B");
    assert!(!v.geometry(geo(1200.0, 2000.0, 2000.0)));
    assert!(!v.geometry(geo(1170.0, 1970.0, 2000.0)));
    assert!(!v.settle(a));
    assert_eq!(v.to_bottom(), a);
}

#[test]
fn a_settle_after_the_thread_closed_and_reopened_does_not_pin() {
    let mut v = Viewport::new();
    v.show("A");
    v.geometry(geo(500.0, 1300.0, 5000.0));
    v.follow();
    let a = v.to_bottom();
    v.leave();
    v.show("A");
    assert!(!v.geometry(geo(1200.0, 2000.0, 2100.0)));
    assert!(!v.settle(a));
    assert_eq!(v.to_bottom(), a);
}
