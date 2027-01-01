//! Proves that the core keeps no copy of an attachment after its message ended, by counting the
//! live allocations of the attachment's size. This target has one test, so nothing disturbs the
//! count.

#![allow(
    unsafe_code,
    reason = "only a counting global allocator can see that the core freed an internal copy"
)]
#![allow(
    clippy::cast_possible_truncation,
    reason = "the test size is far below the limits"
)]

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;
use std::alloc::{GlobalAlloc, Layout, System};
use std::sync::atomic::{AtomicIsize, Ordering};

/// No other allocation of the test has this size.
const SIZE: usize = 5_000_011;
static LIVE: AtomicIsize = AtomicIsize::new(0);

struct Counting;

// SAFETY: every call goes to the system allocator unchanged; only a counter is kept beside it.
unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        if layout.size() == SIZE {
            LIVE.fetch_add(1, Ordering::SeqCst);
        }
        // SAFETY: the layout is the caller's.
        unsafe { System.alloc(layout) }
    }

    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        if layout.size() == SIZE {
            LIVE.fetch_sub(1, Ordering::SeqCst);
        }
        // SAFETY: the pointer and layout are the caller's.
        unsafe { System.dealloc(ptr, layout) }
    }
}

#[global_allocator]
static ALLOCATOR: Counting = Counting;

fn live() -> isize {
    LIVE.load(Ordering::SeqCst)
}

fn snap(needs_you: bool, listed: bool) -> Message {
    let mut t = thread("t", "p", "T", ThreadStatus::Idle);
    t.needs_you = needs_you;
    let mut list = vec![thread("u", "p", "U", ThreadStatus::Idle)];
    if listed {
        list.push(t);
    }
    snapshot(0, vec![project("p", "P")], list, None)
}

/// A message with a file in the open thread T, whose upload has started.
fn sent_with_file() -> (Shell, FakeDesktop) {
    assert_eq!(live(), 0);
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &snap(false, true));
    shell.send(Event::OpenThread { thread: "t".into() });
    shell.send(Event::Attach {
        thread: "t".into(),
        kind: AttachKind::File,
        name: "b.txt".into(),
        bytes: vec![1; SIZE],
    });
    shell.send(Event::Send {
        text: "look".into(),
    });
    shell.advance(50);
    assert_eq!(live(), 1);
    (shell, desktop)
}

fn open_u(shell: &mut Shell) {
    shell.send(Event::OpenThread { thread: "u".into() });
}

fn upload(shell: &Shell, desktop: &mut FakeDesktop) -> String {
    desktop
        .read(shell)
        .into_iter()
        .find_map(|m| match m {
            Message::UploadStart { upload, .. } => Some(upload),
            _ => None,
        })
        .expect("an upload started")
}

fn refuse(shell: &mut Shell, desktop: &mut FakeDesktop) {
    let upload = upload(shell, desktop);
    let refusal = Message::UploadResult {
        upload,
        ok: false,
        error: Some("no".into()),
    };
    shell.deliver(desktop, &refusal);
}

/// Acknowledges every chunk, accepts the upload and returns the id of the message that follows.
fn finish_upload(shell: &mut Shell, desktop: &mut FakeDesktop) -> String {
    let upload = upload(shell, desktop);
    let mut received = 0;
    for _ in 0..2000 {
        if received >= SIZE as u32 {
            break;
        }
        shell.advance(50);
        for message in desktop.read(shell) {
            if let Message::UploadChunk { offset, data, .. } = message {
                received = (offset + (data.len() / 4 * 3) as u32).min(SIZE as u32);
            }
        }
        if received < SIZE as u32 {
            let ack = Message::UploadAck {
                upload: upload.clone(),
                received,
            };
            shell.deliver(desktop, &ack);
        }
    }
    let done = Message::UploadResult {
        upload,
        ok: true,
        error: None,
    };
    shell.deliver(desktop, &done);
    desktop
        .read(shell)
        .into_iter()
        .find_map(|m| match m {
            Message::Command { id, .. } => Some(id),
            _ => None,
        })
        .expect("the message goes out after its upload")
}

/// Moves the failed message of T into the composer, removes its file and returns the copies left.
fn after_edit(shell: &mut Shell, end: &str) -> isize {
    shell.send(Event::OpenThread { thread: "t".into() });
    let thread = shell.view().thread.expect("T is open");
    let [failed] = thread.failed.as_slice() else {
        panic!("{end}: {:?}", thread.failed);
    };
    shell.send(Event::EditFailed {
        id: failed.id.clone(),
    });
    let id = shell.view().thread.expect("T is open").composer.attachments[0].id;
    shell.send(Event::RemoveAttachment { id });
    live()
}

/// The copies left after the desktop answered the message while U is open, and after the user
/// edited a failed one.
fn after_answer(ok: bool) -> (isize, Option<isize>) {
    let (mut shell, mut desktop) = sent_with_file();
    open_u(&mut shell);
    let id = finish_upload(&mut shell, &mut desktop);
    assert_eq!(live(), 1);
    let answer = Message::CommandResult {
        id,
        ok,
        error: None,
        thread: None,
        run: None,
    };
    shell.deliver(&mut desktop, &answer);
    let left = live();
    (
        left,
        (!ok).then(|| after_edit(&mut shell, "answered not ok")),
    )
}

/// The copies left after a message that waits, because the upload was interrupted, ended as `end`, and after the user edited a failed one.
fn after_wait(end: &str) -> (isize, Option<isize>) {
    let (mut shell, mut desktop) = sent_with_file();
    shell.closed(1006);
    let id = shell.view().thread.expect("T is open").waiting[0]
        .id
        .clone();
    open_u(&mut shell);
    assert_eq!(live(), 1);
    match end {
        "cancel" => shell.send(Event::CancelWaiting { id }),
        "unpair" => shell.send(Event::Unpair),
        _ => {
            shell.advance(500);
            shell
                .connect_and_handshake(&mut desktop)
                .expect("reconnects");
            desktop.read(&shell);
            shell.deliver(&mut desktop, &snap(end == "card", end != "unlisted"));
            shell.advance(50);
            if end == "refused" {
                refuse(&mut shell, &mut desktop);
            }
            shell.advance(5000);
        }
    }
    if end == "unlisted" {
        let mut listed = change(1, 0);
        listed.threads = vec![thread("t", "p", "T", ThreadStatus::Idle)];
        shell.deliver(&mut desktop, &Message::StateChange(listed));
    }
    if end != "unpair" {
        shell.send(Event::OpenThread { thread: "t".into() });
        let thread = shell.view().thread.expect("T is open");
        assert!(thread.waiting.is_empty(), "{end}: the message ended");
    }
    let left = live();
    let failed = !matches!(end, "cancel" | "unpair");
    (left, failed.then(|| after_edit(&mut shell, end)))
}

#[test]
fn no_copy_of_an_attachment_stays_after_its_message_ended() {
    let mut left = Vec::new();
    {
        let (mut shell, mut desktop) = sent_with_file();
        refuse(&mut shell, &mut desktop);
        assert_eq!(live(), 1, "the composer has it back");
        let id = shell.view().thread.expect("T is open").composer.attachments[0].id;
        shell.send(Event::RemoveAttachment { id });
        left.push(("refused, T open", (live(), None)));
    }
    {
        let (mut shell, mut desktop) = sent_with_file();
        open_u(&mut shell);
        refuse(&mut shell, &mut desktop);
        left.push(("refused, U open", (live(), None)));
    }
    left.push(("answered ok", after_answer(true)));
    left.push(("answered not ok", after_answer(false)));
    for end in ["cancel", "card", "unlisted", "unpair", "refused"] {
        left.push((end, after_wait(end)));
    }
    assert_eq!(
        left,
        [
            ("refused, T open", (0, None)),
            ("refused, U open", (0, None)),
            ("answered ok", (0, None)),
            ("answered not ok", (1, Some(0))),
            ("cancel", (0, None)),
            ("card", (1, Some(0))),
            ("unlisted", (1, Some(0))),
            ("unpair", (0, None)),
            ("refused", (1, Some(0))),
        ]
    );
}
