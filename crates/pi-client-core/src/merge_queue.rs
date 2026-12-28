//! The Merge queue row of the window: whether it is open, the clock, and everything it shows.
//!
//! Times are milliseconds since the epoch.

const SECOND_MS: i64 = 1000;
const MINUTE_MS: i64 = 60 * SECOND_MS;
const HOUR_MS: i64 = 60 * MINUTE_MS;
const DAY_MS: i64 = 24 * HOUR_MS;

/// One queued task of a lane.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Entry {
    /// The task is at a head step: updating, checking or merging.
    pub head: bool,
    /// The task is being fixed.
    pub fixing: bool,
}

impl Entry {
    /// The chip that counts the task: `Fixing` when it is being fixed, else `Merging` at a head
    /// step, else `Waiting`. Never `Paused`.
    #[must_use]
    pub fn chip_kind(self) -> ChipKind {
        if self.fixing {
            ChipKind::Fixing
        } else if self.head {
            ChipKind::Merging
        } else {
            ChipKind::Waiting
        }
    }
}

/// One lane: a repository and base branch.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Lane {
    /// The lane is paused.
    pub paused: bool,
    /// The tasks of the lane.
    pub entries: Vec<Entry>,
}

/// A pull request that merged while it was in the queue.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Merged {
    /// When the task joined the queue; None when the stored time is not a date.
    pub joined_ms: Option<i64>,
    /// When the queue saw it merged; None when the stored time is not a date.
    pub merged_ms: Option<i64>,
    /// The sidebar lists the thread of the task, so the row can open it.
    pub listed: bool,
}

/// The place of a thread in the queue.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Place {
    /// The task is being fixed.
    pub fixing: bool,
    /// The task is at a head step.
    pub head: bool,
    /// The 1-based place in the lane's order; none for a fixing task.
    pub position: Option<u32>,
}

/// What a chip of the summary counts.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ChipKind {
    /// The paused lanes.
    Paused,
    /// The tasks at a head step.
    Merging,
    /// The tasks that wait for their turn.
    Waiting,
    /// The tasks that are being fixed.
    Fixing,
}

/// One count of the summary that is not zero.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Chip {
    /// What it counts.
    pub kind: ChipKind,
    /// The count, above zero.
    pub count: u32,
}

/// The summary of the row: its chips, its text, and whether it needs attention.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Summary {
    /// The text: the accessible name of the chips, and what an empty queue shows.
    pub text: String,
    /// A lane is paused or a task is being fixed.
    pub attention: bool,
    /// The counts that are not zero, in the order paused, merging, waiting, fixing.
    pub chips: Vec<Chip>,
}

impl Summary {
    /// The text the row shows in place of the chips: the text when there is no chip, else nothing.
    #[must_use]
    pub fn plain_text(&self) -> &str {
        if self.chips.is_empty() {
            &self.text
        } else {
            ""
        }
    }
}

/// The short mark on a queued thread's row.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Mark {
    /// "Fixing", "Head" or the place.
    pub text: String,
    /// The task is being fixed.
    pub attention: bool,
    /// The status line of the task.
    pub status: String,
}

/// What a thread row's stage badge shows.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct StageBadge {
    /// The accessible label.
    pub label: String,
    /// The queue mark, when the thread is queued.
    pub mark: Option<Mark>,
}

/// Whether the row shows its lanes.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum RowState {
    /// The lanes and recent merges show.
    Open,
    /// Only the summary shows.
    #[default]
    Closed,
}

/// What a merged row does.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MergedRowKind {
    /// It opens its thread.
    Open,
    /// Its thread is not listed, so it opens nothing.
    Gone,
}

/// A merged row.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct MergedRow {
    /// The index in the merged records.
    pub index: usize,
    /// How long the task was queued.
    pub queued_for: String,
    /// What the row does.
    pub kind: MergedRowKind,
}

/// A group of merged rows.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct MergedGroup {
    /// The rows.
    pub rows: Vec<MergedRow>,
}

/// What the row shows.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct RowView {
    /// Open or closed.
    pub state: RowState,
    /// The summary line.
    pub summary: Summary,
    /// The indices of the lanes shown in full.
    pub shown_lanes: Vec<usize>,
    /// The indices of the lanes whose errors show on the closed row.
    pub alert_lanes: Vec<usize>,
    /// The groups of recent merges shown.
    pub merged_groups: Vec<MergedGroup>,
}

/// The state of the Merge queue row of a window.
#[derive(Debug, Default)]
pub struct MergeQueueRow {
    open: bool,
    now_ms: i64,
    revision: u32,
}

/// How long ago, as "just now", "<n> min ago", "<n> h ago" or "<n> d ago".
#[must_use]
pub fn ago_text(at_ms: i64, now_ms: i64) -> String {
    let elapsed = (now_ms - at_ms).max(0);
    if elapsed < MINUTE_MS {
        "just now".to_owned()
    } else if elapsed < HOUR_MS {
        format!("{} min ago", elapsed / MINUTE_MS)
    } else if elapsed < DAY_MS {
        format!("{} h ago", elapsed / HOUR_MS)
    } else {
        format!("{} d ago", elapsed / DAY_MS)
    }
}

/// How long a merged task was in the queue, as "<n> s", "<n> min" or "<n> h".
#[must_use]
pub fn queued_for_text(joined_ms: i64, merged_ms: i64) -> String {
    let elapsed = (merged_ms - joined_ms).max(0);
    if elapsed < MINUTE_MS {
        format!("{} s", elapsed / SECOND_MS)
    } else if elapsed < HOUR_MS {
        format!("{} min", elapsed / MINUTE_MS)
    } else {
        format!("{} h", elapsed / HOUR_MS)
    }
}

/// The one line the closed row shows.
#[must_use]
pub fn summary(lanes: &[Lane], last_merged_ms: Option<i64>, now_ms: i64) -> Summary {
    if lanes.is_empty() {
        let text = match last_merged_ms {
            Some(at) => format!("Empty - last merge {}", ago_text(at, now_ms)),
            None => "Empty".to_owned(),
        };
        return Summary {
            text,
            ..Summary::default()
        };
    }
    let paused = lanes.iter().filter(|lane| lane.paused).count();
    let tasks = |kind: ChipKind| {
        lanes
            .iter()
            .flat_map(|lane| lane.entries.iter())
            .filter(|entry| entry.chip_kind() == kind)
            .count()
    };
    let merging = tasks(ChipKind::Merging);
    let waiting = tasks(ChipKind::Waiting);
    let fixing = tasks(ChipKind::Fixing);
    let paused_text = match paused {
        0 => None,
        1 => Some("Lane paused".to_owned()),
        n => Some(format!("{n} lanes paused")),
    };
    let parts: Vec<String> = [
        paused_text,
        (merging > 0).then(|| format!("{merging} merging")),
        (waiting > 0).then(|| format!("{waiting} waiting")),
        (fixing > 0).then(|| format!("{fixing} fixing")),
    ]
    .into_iter()
    .flatten()
    .collect();
    let chips = [
        (ChipKind::Paused, paused),
        (ChipKind::Merging, merging),
        (ChipKind::Waiting, waiting),
        (ChipKind::Fixing, fixing),
    ]
    .into_iter()
    .filter(|(_, count)| *count > 0)
    .map(|(kind, count)| Chip {
        kind,
        count: u32::try_from(count).unwrap_or(u32::MAX),
    })
    .collect();
    Summary {
        text: parts.join(", "),
        attention: paused > 0 || fixing > 0,
        chips,
    }
}

/// The short mark on a queued thread's row: its place, "Head" or "Fixing".
#[must_use]
pub fn mark(place: &Place, status: &str) -> Mark {
    let (text, attention) = if place.fixing {
        ("Fixing".to_owned(), true)
    } else if place.head {
        ("Head".to_owned(), false)
    } else {
        (place.position.unwrap_or(1).to_string(), false)
    };
    Mark {
        text,
        attention,
        status: status.to_owned(),
    }
}

/// The stage badge of a thread row; `queue` is the status line and place of a queued thread.
#[must_use]
pub fn stage_badge(stage: &str, queue: Option<(&str, &Place)>) -> StageBadge {
    match queue {
        Some((status, place)) => StageBadge {
            label: format!("Stage: {stage}. {status}"),
            mark: Some(mark(place, status)),
        },
        None => StageBadge {
            label: format!("Stage: {stage}"),
            mark: None,
        },
    }
}

impl MergeQueueRow {
    /// Opens a closed row and closes an open one.
    pub fn toggle(&mut self) {
        self.open = !self.open;
        self.revision = self.revision.wrapping_add(1);
    }

    /// Sets the clock.
    pub fn tick(&mut self, now_ms: i64) {
        self.now_ms = now_ms;
        self.revision = self.revision.wrapping_add(1);
    }

    /// A number that changes whenever what the row shows may have changed.
    #[must_use]
    pub fn revision(&self) -> u32 {
        self.revision
    }

    /// What the row shows for these lanes and recent merges (newest first).
    #[must_use]
    pub fn view(&self, lanes: &[Lane], merged: &[Merged]) -> RowView {
        let summary = summary(lanes, merged.first().and_then(|m| m.merged_ms), self.now_ms);
        let indices: Vec<usize> = (0..lanes.len()).collect();
        if !self.open {
            return RowView {
                state: RowState::Closed,
                summary,
                shown_lanes: Vec::new(),
                alert_lanes: indices,
                merged_groups: Vec::new(),
            };
        }
        let rows: Vec<MergedRow> = merged
            .iter()
            .enumerate()
            .map(|(index, record)| MergedRow {
                index,
                queued_for: match (record.joined_ms, record.merged_ms) {
                    (Some(joined), Some(merged)) => queued_for_text(joined, merged),
                    _ => "unknown".to_owned(),
                },
                kind: if record.listed {
                    MergedRowKind::Open
                } else {
                    MergedRowKind::Gone
                },
            })
            .collect();
        RowView {
            state: RowState::Open,
            summary,
            shown_lanes: indices,
            alert_lanes: Vec::new(),
            merged_groups: if rows.is_empty() {
                Vec::new()
            } else {
                vec![MergedGroup { rows }]
            },
        }
    }
}
