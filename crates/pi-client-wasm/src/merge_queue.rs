//! The JSON mapping of the Merge queue row: what the window sends in and what it gets back.

use pi_client_core::merge_queue::{
    self, ChipKind, Entry, Lane, MergeQueueRow, Merged, MergedRowKind, Place, RowState,
};
use serde::{Deserialize, Serialize};

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct ViewInput {
    lanes: Vec<LaneInput>,
    merged: Vec<MergedInput>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct LaneInput {
    activity: String,
    entries: Vec<EntryInput>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct EntryInput {
    head: bool,
    step: String,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct MergedInput {
    joined_ms: Option<i64>,
    merged_ms: Option<i64>,
    listed: bool,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct BadgeInput {
    stage: String,
    status: Option<String>,
    place: Option<PlaceInput>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct PlaceInput {
    step: String,
    head: bool,
    position: Option<u32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
enum ChipKindOut {
    Paused,
    Merging,
    Waiting,
    Fixing,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ChipOut {
    kind: ChipKindOut,
    count: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SummaryOut {
    text: String,
    attention: bool,
    chips: Vec<ChipOut>,
    empty_text: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MarkOut {
    text: String,
    attention: bool,
    status: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BadgeOut {
    label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    mark: Option<MarkOut>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
enum StateOut {
    Open,
    Closed,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
enum KindOut {
    Open,
    Gone,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RowOut {
    index: usize,
    queued_for: String,
    kind: KindOut,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GroupOut {
    rows: Vec<RowOut>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ViewOut {
    state: StateOut,
    summary: SummaryOut,
    shown_lanes: Vec<usize>,
    alert_lanes: Vec<usize>,
    merged_groups: Vec<GroupOut>,
}

fn place_of(input: &PlaceInput) -> Place {
    Place {
        fixing: input.step == "fixing",
        head: input.head,
        position: input.position,
    }
}

/// The row's view as JSON, for the lanes and merges in `input`.
pub fn view_json(row: &MergeQueueRow, input: &str) -> String {
    let input: ViewInput = serde_json::from_str(input).unwrap_or_default();
    let lanes: Vec<Lane> = input
        .lanes
        .iter()
        .map(|lane| Lane {
            paused: lane.activity == "paused",
            entries: lane
                .entries
                .iter()
                .map(|entry| Entry {
                    head: entry.head,
                    fixing: entry.step == "fixing",
                })
                .collect(),
        })
        .collect();
    let merged: Vec<Merged> = input
        .merged
        .iter()
        .map(|record| Merged {
            joined_ms: record.joined_ms,
            merged_ms: record.merged_ms,
            listed: record.listed,
        })
        .collect();
    let view = row.view(&lanes, &merged);
    let out = ViewOut {
        state: match view.state {
            RowState::Open => StateOut::Open,
            RowState::Closed => StateOut::Closed,
        },
        summary: SummaryOut {
            empty_text: view.summary.plain_text().to_owned(),
            chips: view
                .summary
                .chips
                .iter()
                .map(|chip| ChipOut {
                    kind: match chip.kind {
                        ChipKind::Paused => ChipKindOut::Paused,
                        ChipKind::Merging => ChipKindOut::Merging,
                        ChipKind::Waiting => ChipKindOut::Waiting,
                        ChipKind::Fixing => ChipKindOut::Fixing,
                    },
                    count: chip.count,
                })
                .collect(),
            text: view.summary.text,
            attention: view.summary.attention,
        },
        shown_lanes: view.shown_lanes,
        alert_lanes: view.alert_lanes,
        merged_groups: view
            .merged_groups
            .into_iter()
            .map(|group| GroupOut {
                rows: group
                    .rows
                    .into_iter()
                    .map(|row| RowOut {
                        index: row.index,
                        queued_for: row.queued_for,
                        kind: match row.kind {
                            MergedRowKind::Open => KindOut::Open,
                            MergedRowKind::Gone => KindOut::Gone,
                        },
                    })
                    .collect(),
            })
            .collect(),
    };
    crate::json(&out)
}

/// The stage badge of a thread row as JSON.
pub fn stage_badge_json(input: &str) -> String {
    let input: BadgeInput = serde_json::from_str(input).unwrap_or_default();
    let place = input.place.as_ref().map(place_of);
    let queue = input.status.as_deref().zip(place.as_ref());
    let badge = merge_queue::stage_badge(&input.stage, queue);
    crate::json(&BadgeOut {
        label: badge.label,
        mark: badge.mark.map(|mark| MarkOut {
            text: mark.text,
            attention: mark.attention,
            status: mark.status,
        }),
    })
}
