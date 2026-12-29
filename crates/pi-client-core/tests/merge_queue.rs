//! The Merge queue row: its summary, times, marks and views.

use pi_client_core::merge_queue::{
    ChipKind, Entry, Lane, MergeQueueRow, Merged, MergedRowKind, Place, RowState, ago_text, mark,
    queued_for_text, stage_badge, summary,
};

const MIN: i64 = 60_000;
const HOUR: i64 = 60 * MIN;
const NOW: i64 = 1_800_000_000_000;

fn entry(head: bool, fixing: bool) -> Entry {
    Entry { head, fixing }
}

fn lane(paused: bool, entries: Vec<Entry>) -> Lane {
    Lane { paused, entries }
}

fn merged(listed: bool) -> Merged {
    Merged {
        joined_ms: Some(NOW - HOUR - 54 * MIN),
        merged_ms: Some(NOW - HOUR),
        listed,
    }
}

#[test]
fn summary_says_empty_with_the_last_merge() {
    let empty = summary(&[], None, NOW);
    assert_eq!((empty.text.as_str(), empty.attention), ("Empty", false));
    let last = summary(&[], Some(NOW - 4 * HOUR), NOW);
    assert_eq!(last.text, "Empty - last merge 4 h ago");
    assert!(!last.attention);
}

#[test]
fn summary_counts_merging_waiting_and_fixing() {
    let lanes = [lane(
        false,
        vec![entry(true, false), entry(false, false), entry(false, false)],
    )];
    let line = summary(&lanes, Some(NOW - HOUR), NOW);
    assert_eq!(
        (line.text.as_str(), line.attention),
        ("1 merging, 2 waiting", false)
    );
    let fixing = summary(&[lane(false, vec![entry(false, true)])], None, NOW);
    assert_eq!((fixing.text.as_str(), fixing.attention), ("1 fixing", true));
}

#[test]
fn a_task_counts_in_one_chip() {
    assert_eq!(entry(true, false).chip_kind(), ChipKind::Merging);
    assert_eq!(entry(false, false).chip_kind(), ChipKind::Waiting);
    assert_eq!(entry(false, true).chip_kind(), ChipKind::Fixing);
    assert_eq!(entry(true, true).chip_kind(), ChipKind::Fixing);
    let line = summary(&[lane(false, vec![entry(true, true)])], None, NOW);
    assert_eq!(line.text, "1 fixing");
}

#[test]
fn a_paused_lane_leads_the_summary() {
    let one = [lane(
        true,
        vec![entry(false, false), entry(false, false), entry(false, true)],
    )];
    let line = summary(&one, None, NOW);
    assert_eq!(line.text, "Lane paused, 2 waiting, 1 fixing");
    assert!(line.attention);
    let two = [
        lane(true, vec![entry(false, false)]),
        lane(true, vec![entry(false, false)]),
    ];
    assert_eq!(summary(&two, None, NOW).text, "2 lanes paused, 2 waiting");
}

#[test]
fn summary_carries_the_counts_its_text_is_built_from() {
    let chips = |lanes: &[Lane]| -> Vec<(ChipKind, u32)> {
        summary(lanes, None, NOW)
            .chips
            .iter()
            .map(|chip| (chip.kind, chip.count))
            .collect()
    };
    assert!(chips(&[]).is_empty());
    let empty = summary(&[], Some(NOW - 4 * HOUR), NOW);
    assert!(empty.chips.is_empty());
    assert_eq!(empty.plain_text(), "Empty - last merge 4 h ago");

    let lanes = [
        lane(
            false,
            vec![
                entry(true, false),
                entry(false, false),
                entry(false, false),
                entry(false, true),
            ],
        ),
        lane(true, vec![entry(true, false)]),
        lane(true, vec![]),
    ];
    let line = summary(&lanes, None, NOW);
    assert_eq!(line.text, "2 lanes paused, 2 merging, 2 waiting, 1 fixing");
    assert_eq!(line.plain_text(), "");
    assert_eq!(
        chips(&lanes),
        [
            (ChipKind::Paused, 2),
            (ChipKind::Merging, 2),
            (ChipKind::Waiting, 2),
            (ChipKind::Fixing, 1),
        ]
    );
    let some = [lane(false, vec![entry(false, true), entry(false, false)])];
    assert_eq!(
        chips(&some),
        [(ChipKind::Waiting, 1), (ChipKind::Fixing, 1)]
    );
}

#[test]
fn times_read_as_short_texts() {
    assert_eq!(ago_text(NOW - 30_000, NOW), "just now");
    assert_eq!(ago_text(NOW - 5 * MIN, NOW), "5 min ago");
    assert_eq!(ago_text(NOW - 60 * MIN, NOW), "1 h ago");
    assert_eq!(ago_text(NOW - 26 * HOUR, NOW), "1 d ago");
    assert_eq!(queued_for_text(NOW - 23_000, NOW), "23 s");
    assert_eq!(queued_for_text(NOW - 6 * MIN - 10_000, NOW), "6 min");
    assert_eq!(queued_for_text(NOW - 2 * HOUR - 5 * MIN, NOW), "2 h");
}

#[test]
fn a_queued_thread_mark_is_its_place_head_or_fixing() {
    let head = Place {
        fixing: false,
        head: true,
        position: Some(1),
    };
    let second = Place {
        fixing: false,
        head: false,
        position: Some(2),
    };
    let fixing = Place {
        fixing: true,
        head: false,
        position: None,
    };
    let m = mark(&head, "s");
    assert_eq!(
        (m.text.as_str(), m.attention, m.status.as_str()),
        ("Head", false, "s")
    );
    let m = mark(&second, "s");
    assert_eq!((m.text.as_str(), m.attention), ("2", false));
    let m = mark(&fixing, "s");
    assert_eq!((m.text.as_str(), m.attention), ("Fixing", true));

    let queued = stage_badge("Ready", Some(("Approved for merge - merging", &head)));
    assert_eq!(queued.label, "Stage: Ready. Approved for merge - merging");
    assert_eq!(queued.mark.map(|m| m.text), Some("Head".to_owned()));
    let plain = stage_badge("Ready", None);
    assert_eq!(plain.label, "Stage: Ready");
    assert!(plain.mark.is_none());
}

#[test]
fn the_closed_row_shows_no_lane_and_keeps_lane_errors() {
    let row = MergeQueueRow::default();
    let lanes = [lane(false, vec![entry(true, false)]), lane(false, vec![])];
    let view = row.view(&lanes, &[merged(true)]);
    assert_eq!(view.state, RowState::Closed);
    assert!(view.shown_lanes.is_empty());
    assert_eq!(view.alert_lanes, vec![0, 1]);
    assert!(view.merged_groups.is_empty());
}

#[test]
fn the_open_row_shows_lanes_and_recent_merges() {
    let mut row = MergeQueueRow::default();
    row.toggle();
    let lanes = [lane(false, vec![entry(true, false)]), lane(false, vec![])];
    let view = row.view(&lanes, &[merged(true), merged(false)]);
    assert_eq!(view.state, RowState::Open);
    assert_eq!(view.shown_lanes, vec![0, 1]);
    assert!(view.alert_lanes.is_empty());
    assert_eq!(view.merged_groups.len(), 1);
    let rows = &view.merged_groups[0].rows;
    assert_eq!(
        (rows[0].index, rows[0].queued_for.as_str(), rows[0].kind),
        (0, "54 min", MergedRowKind::Open)
    );
    assert_eq!(rows[1].kind, MergedRowKind::Gone);
    assert!(row.view(&lanes, &[]).merged_groups.is_empty());
    row.toggle();
    assert_eq!(row.view(&lanes, &[]).state, RowState::Closed);
}

#[test]
fn a_tick_moves_the_clock_and_the_revision() {
    let mut row = MergeQueueRow::default();
    row.tick(NOW);
    let before = row.revision();
    let last = [merged(true)];
    assert_eq!(
        row.view(&[], &last).summary.text,
        "Empty - last merge 1 h ago"
    );
    row.tick(NOW + 2 * HOUR);
    assert!(row.revision() != before);
    assert_eq!(
        row.view(&[], &last).summary.text,
        "Empty - last merge 3 h ago"
    );
    let after_tick = row.revision();
    row.toggle();
    assert!(row.revision() != after_tick);
}

#[test]
fn a_merge_with_an_unknown_time_keeps_the_rest_of_the_view() {
    let mut row = MergeQueueRow::default();
    row.tick(NOW);
    let lanes = [lane(true, vec![entry(false, false)])];
    let unknown = Merged {
        joined_ms: None,
        ..merged(true)
    };
    let records = [merged(true), unknown];
    let closed = row.view(&lanes, &records);
    assert_eq!(closed.summary.text, "Lane paused, 1 waiting");
    assert_eq!(closed.alert_lanes, vec![0]);
    row.toggle();
    let open = row.view(&lanes, &records);
    assert_eq!(open.shown_lanes, vec![0]);
    assert_eq!(open.merged_groups.len(), 1);
    let rows = &open.merged_groups[0].rows;
    assert_eq!(rows.len(), 2);
    assert_eq!(rows[1].queued_for, "unknown");
    let no_time = Merged {
        merged_ms: None,
        ..merged(true)
    };
    assert_eq!(row.view(&[], &[no_time]).summary.text, "Empty");
}
