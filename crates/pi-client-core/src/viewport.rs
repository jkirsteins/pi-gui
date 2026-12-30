//! Where the transcript view goes: the jump-to-latest button, own sends, and (phone) the bottom pin.

/// More than this far from the bottom (px on the desktop, points on the phone), the button shows.
pub const BUTTON_TOLERANCE: f64 = 40.0;
/// At most this far from the bottom, the view is at the bottom.
pub const AT_BOTTOM: f64 = 1.0;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
/// What the jump-to-latest button shows.
pub enum JumpButton {
    #[default]
    /// No button.
    Hidden,
    /// The button says to jump to the latest row.
    Latest,
    /// The button says there is new activity below.
    NewActivity,
}

/// What the user is doing to the scroll view.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ScrollPhase {
    /// Not scrolling.
    Idle,
    /// A finger is down and may start a drag.
    Tracking,
    /// The user is dragging.
    Interacting,
    /// The drag ended and the view coasts.
    Decelerating,
    /// A scroll the app made.
    Animating,
}

/// One sample of the phone's scroll view, in points.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Geometry {
    /// Top edge of the visible part.
    pub top: f64,
    /// Bottom edge of the visible part.
    pub bottom: f64,
    /// Height of the content.
    pub content: f64,
}

/// The viewport state of the open transcript.
#[allow(
    clippy::struct_excessive_bools,
    reason = "independent facts of the view: new activity, following, user scrolling, settle due"
)]
pub struct Viewport {
    thread: Option<String>,
    content: Option<String>,
    new_activity: bool,
    following: bool,
    user_scrolling: bool,
    last: Option<Geometry>,
    to_bottom: u32,
    settle_due: bool,
    button: JumpButton,
}

impl Default for Viewport {
    fn default() -> Self {
        Self::new()
    }
}

impl Viewport {
    /// A viewport that follows, with nothing seen yet.
    #[must_use]
    pub fn new() -> Self {
        Self {
            thread: None,
            content: None,
            new_activity: false,
            following: true,
            user_scrolling: false,
            last: None,
            to_bottom: 0,
            settle_due: false,
            button: JumpButton::Hidden,
        }
    }

    /// Another thread is shown: forget its marker, its new activity and its geometry; follow.
    pub fn show(&mut self, thread: &str) {
        if self.thread.as_deref() == Some(thread) {
            return;
        }
        self.thread = Some(thread.to_string());
        self.content = None;
        self.new_activity = false;
        self.following = true;
        self.user_scrolling = false;
        self.last = None;
        self.button = JumpButton::Hidden;
        self.settle_due = false;
    }

    /// No thread is shown: a pending retry belongs to the thread that was left.
    pub fn leave(&mut self) {
        self.thread = None;
        self.settle_due = false;
    }

    /// Decides the button for the surface's follow state, distance to the bottom and last content marker.
    pub fn button(
        &mut self,
        thread: &str,
        following: bool,
        remaining: f64,
        content: &str,
    ) -> JumpButton {
        self.show(thread);
        if following {
            self.new_activity = false;
        } else if self.content.as_deref().is_some_and(|seen| seen != content) {
            self.new_activity = true;
        }
        self.content = Some(content.to_string());
        self.button = if following || remaining <= BUTTON_TOLERANCE {
            JumpButton::Hidden
        } else if self.new_activity {
            JumpButton::NewActivity
        } else {
            JumpButton::Latest
        };
        self.button
    }

    /// An own send or a button tap: follow, clear new activity, hide the button, raise `to_bottom`.
    pub fn follow(&mut self) {
        self.following = true;
        self.new_activity = false;
        self.button = JumpButton::Hidden;
        self.to_bottom += 1;
        self.settle_due = true;
    }

    /// A scroll to a given entry starts: stop following the bottom and drop a pending settle.
    pub fn leave_bottom(&mut self) {
        self.following = false;
        self.settle_due = false;
    }

    /// The scroll phase changed.
    pub fn phase(&mut self, phase: ScrollPhase) {
        self.user_scrolling = matches!(
            phase,
            ScrollPhase::Tracking | ScrollPhase::Interacting | ScrollPhase::Decelerating
        );
        if self.user_scrolling {
            self.settle_due = false;
        }
    }

    /// True (and `to_bottom` raised) when the view must go to the bottom now.
    pub fn geometry(&mut self, sample: Geometry) -> bool {
        let Some(old) = self.last.replace(sample) else {
            return false;
        };
        let resized = (old.content - sample.content).abs() > 0.5
            || ((old.bottom - old.top) - (sample.bottom - sample.top)).abs() > 0.5;
        let remaining = (sample.content - sample.bottom).max(0.0);
        let moved_up = sample.top < old.top - 0.5 && remaining > AT_BOTTOM;
        // While a request to go to the bottom is pending, an upward move with no user phase is the lazy
        // stack correcting its estimates: no pin now, following stays, and `settle` decides.
        if moved_up && self.settle_due && !self.user_scrolling {
            return false;
        }
        if self.user_scrolling || moved_up {
            self.following = remaining <= AT_BOTTOM;
            return false;
        }
        if resized && self.following {
            if remaining > AT_BOTTOM {
                self.to_bottom += 1;
                self.settle_due = true;
                return true;
            }
            return false;
        }
        if remaining <= AT_BOTTOM {
            self.following = true;
        }
        false
    }

    /// Phone: a short while after a request to go to the bottom. `request` is the `to_bottom` value the
    /// scroll was applied for; only the newest request retries. True (and `to_bottom` raised) when the view
    /// still follows, the user is not scrolling and it stopped short; each request retries at most once.
    pub fn settle(&mut self, request: u32) -> bool {
        if !self.settle_due || request != self.to_bottom {
            return false;
        }
        self.settle_due = false;
        let short = self
            .last
            .is_some_and(|g| (g.content - g.bottom).max(0.0) > AT_BOTTOM);
        if self.following && !self.user_scrolling && short {
            self.to_bottom += 1;
            return true;
        }
        false
    }

    /// Whether the view follows new output.
    #[must_use]
    pub fn following(&self) -> bool {
        self.following
    }

    /// Rises on each request to go to the bottom.
    #[must_use]
    pub fn to_bottom(&self) -> u32 {
        self.to_bottom
    }

    /// The last button decision.
    #[must_use]
    pub fn last_button(&self) -> JumpButton {
        self.button
    }

    /// The last geometry sample.
    #[must_use]
    pub fn last_geometry(&self) -> Option<Geometry> {
        self.last
    }
}
