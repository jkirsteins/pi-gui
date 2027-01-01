//! Tests for the disk size line of a thread row.

mod common;
use common::*;
use pi_remote_protocol::*;

#[test]
fn a_row_shows_the_disk_size_the_desktop_sends_and_none_otherwise() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    let mut heavy = thread("A", "P", "Phone project picker", ThreadStatus::Idle);
    heavy.disk_size = Some("155 GB".into());
    let light = thread("B", "P", "Small fix", ThreadStatus::Idle);
    shell.deliver(
        &mut desktop,
        &snapshot(1, vec![project("P", "P")], vec![heavy, light], None),
    );
    let sizes: Vec<(String, Option<String>)> = shell.view().projects[0]
        .threads
        .iter()
        .map(|row| (row.id.clone(), row.disk_size.clone()))
        .collect();
    assert_eq!(
        sizes,
        vec![
            ("A".to_owned(), Some("155 GB on disk".to_owned())),
            ("B".to_owned(), None)
        ]
    );
}
