//! The row mark rules.

use pi_client_core::thread_list::{preview_len, preview_overflows};
use pi_client_core::thread_marks::{
    Activity, Facts, Mark, RowMark, Worker, folder_activity, has_top_row, is_finished_stage,
    rolled_up_workers, shown_stage, thread_mark,
};

fn own(bits: u32) -> RowMark {
    thread_mark(Facts(bits), Facts::default())
}

fn under(own: u32, nested: u32) -> RowMark {
    thread_mark(Facts(own), Facts(nested))
}

fn mark(mark: Mark, rolled_up: bool) -> RowMark {
    RowMark { mark, rolled_up }
}

#[test]
fn a_row_shows_the_first_mark_that_applies() {
    let order = [
        (Facts::QUESTION, Mark::Waiting),
        (Facts::PAUSE, Mark::UserPaused),
        (Facts::STALLED, Mark::Stalled),
        (Facts::RUNNING, Mark::Running),
        (Facts::PAUSED_WAIT, Mark::Paused),
        (Facts::SLOT_WAIT, Mark::Slot),
        (Facts::READY, Mark::Ready),
        (Facts::CI, Mark::Ci),
        (Facts::SLEEPING, Mark::Sleeping),
        (Facts::FAILED, Mark::Failed),
        (Facts::UNSEEN, Mark::Unseen),
    ];
    for (at, &(_, expected)) in order.iter().enumerate() {
        let all = order[at..].iter().fold(0, |bits, (bit, _)| bits | bit);
        assert_eq!(own(all), mark(expected, false));
    }
    assert_eq!(own(0), mark(Mark::None, false));
}

#[test]
fn a_pause_says_how_it_came() {
    assert_eq!(
        own(Facts::PAUSE | Facts::PAUSING).mark,
        Mark::Pausing,
        "a pause that takes effect"
    );
    assert_eq!(own(Facts::PAUSE | Facts::PAUSE_DISK).mark, Mark::Paused);
}

#[test]
fn threads_under_a_row_give_it_their_mark() {
    assert_eq!(under(0, Facts::QUESTION), mark(Mark::Waiting, true));
    assert_eq!(
        under(Facts::RUNNING, Facts::QUESTION),
        mark(Mark::Waiting, true)
    );
    assert_eq!(
        under(Facts::FINISHED, Facts::QUESTION),
        mark(Mark::None, false),
        "a finished row does not ask for the user"
    );
    assert_eq!(under(Facts::CI, Facts::RUNNING), mark(Mark::Running, true));
    assert_eq!(under(Facts::FAILED, Facts::CI), mark(Mark::Ci, true));
    assert_eq!(
        under(Facts::SLEEPING, Facts::CI),
        mark(Mark::Sleeping, false)
    );
}

#[test]
fn a_task_in_the_merge_queue_is_not_ready_for_the_user() {
    assert_eq!(own(Facts::READY | Facts::IN_MERGE_QUEUE).mark, Mark::None);
}

#[test]
fn a_sleeping_task_member_of_a_lead_that_waits_on_ci_waits_on_ci() {
    assert_eq!(own(Facts::SLEEPING | Facts::TASK_CI).mark, Mark::Ci);
    assert_eq!(own(Facts::TASK_CI).mark, Mark::None);
}

#[test]
fn the_finished_stages() {
    for stage in ["Done", "Merged", "Closed"] {
        assert!(is_finished_stage(stage));
    }
    assert!(!is_finished_stage("Ready"));
}

#[test]
fn a_row_shows_merged_before_queued_before_its_own_stage() {
    assert_eq!(shown_stage("Ready", true, true, false), Some("Merged"));
    assert_eq!(shown_stage("Ready", false, true, false), Some("Queued"));
    assert_eq!(shown_stage("Ready", false, false, false), Some("Ready"));
    assert_eq!(shown_stage("Closed", true, true, false), Some("Closed"));
}

#[test]
fn a_workflow_row_shows_only_a_finished_stage() {
    for stage in ["Done", "Merged", "Closed"] {
        assert_eq!(shown_stage(stage, true, true, true), Some(stage));
    }
    for (merged, queued) in [(false, false), (true, false), (false, true), (true, true)] {
        assert_eq!(shown_stage("Discuss", merged, queued, true), None);
    }
}

#[test]
fn only_a_thread_of_its_own_has_a_top_row() {
    assert!(has_top_row(false, false));
    assert!(!has_top_row(true, false));
    assert!(!has_top_row(false, true));
}

#[test]
fn waiting_and_running_rows_count_as_active() {
    assert_eq!(
        folder_activity([
            Mark::Waiting,
            Mark::Running,
            Mark::Failed,
            Mark::Running,
            Mark::Stalled
        ]),
        Activity {
            waiting: true,
            running: true,
            count: 4
        }
    );
}

#[test]
fn rolled_up_work_is_named_by_subtask_role_and_helper_count() {
    let labels = ["Designer".to_owned(), "Implementer".to_owned()];
    let running = |role| Worker {
        running: true,
        role,
        ..Worker::default()
    };
    let subtask = |rank, id: &str| Worker {
        running: true,
        task: Some((rank, id.to_owned())),
        ..Worker::default()
    };
    assert_eq!(
        rolled_up_workers(
            &[
                running(None),
                running(Some(1)),
                subtask(2, "TASK-1.10"),
                running(Some(0)),
                subtask(1, "TASK-1.2"),
                running(None),
            ],
            &labels
        )
        .as_deref(),
        Some("TASK-1.2, TASK-1.10, Designer, Implementer, 2 helpers")
    );
    assert_eq!(rolled_up_workers(&[Worker::default()], &labels), None);
}

#[test]
fn preview_overflows_only_past_the_limit() {
    assert!(!preview_overflows(5));
    assert!(preview_overflows(6));
    for count in 0..=12 {
        assert_eq!(preview_overflows(count), preview_len(count, false) < count);
    }
}
