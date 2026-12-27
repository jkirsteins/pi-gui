//! Tests for the explicit flush of the window's draft.

use pi_client_core::drafts::{DraftEffect, DraftSync, FlushStep, Target};

#[test]
fn a_flush_during_an_explicit_save_gets_its_own_write_and_the_retry_waits_for_it() {
    let target = Target {
        workspace: "ws".into(),
        session: "A".into(),
    };
    let mut sync = DraftSync::default();
    sync.set_selected(Some(target.clone()));
    sync.select("", 1, None);
    sync.edit("draft");
    assert!(matches!(
        sync.explicit_flush_start(&target),
        FlushStep::Wait(..)
    ));
    let FlushStep::Write(write, _) = sync.explicit_flush_write(&target) else {
        panic!("a write to send");
    };
    let a = write.id;
    let saves: Vec<u32> = sync
        .flush()
        .into_iter()
        .filter_map(|effect| match effect {
            DraftEffect::Save(w) => Some(w.id),
            _ => None,
        })
        .collect();
    let b = saves[0];
    assert_ne!(a, b);
    assert_eq!(sync.explicit_flush_done(a, false), FlushStep::Again);
    let FlushStep::Wait(earlier, _) = sync.explicit_flush_start(&target) else {
        panic!("a wait");
    };
    assert_eq!(earlier, vec![b]);
}
