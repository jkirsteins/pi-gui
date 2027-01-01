//! What the model and effort pickers show, including their Default lines.

use std::borrow::Cow;

/// The facts the window has about one thread's pickers.
#[derive(Clone, Copy, Debug, Default)]
#[allow(
    clippy::struct_excessive_bools,
    reason = "independent facts the window sends; no two exclude each other"
)]
pub struct Facts<'a> {
    /// The provider of the model in use.
    pub provider: Option<&'a str>,
    /// How the model in use is billed: `plan`, `extra_usage` or `api`.
    pub billing: Option<&'a str>,
    /// The name of the model in use, when there is one.
    pub model_label: Option<&'a str>,
    /// The thread's effort; none for a model without thinking levels.
    pub thinking_level: Option<&'a str>,
    /// The user has not picked a model.
    pub model_is_default: bool,
    /// There is no model to start on, so the picker asks for one instead of reading Default.
    pub asks_for_model: bool,
    /// The user has not picked an effort.
    pub thinking_is_default: bool,
    /// A running thread: a Default line names the value the thread runs on.
    pub show_default_value: bool,
    /// There is a model to pick.
    pub has_models: bool,
    /// The list shows a model line after filtering.
    pub shown_models: bool,
    /// The filter has text.
    pub filtering: bool,
    /// Draw the model button also when there is no model to pick.
    pub show_empty_control: bool,
    /// The button text when no model is chosen.
    pub unselected_label: &'a str,
    /// The button text when there is no model at all.
    pub empty_label: &'a str,
    /// The heading of a list with no model at all.
    pub empty_title: &'a str,
}

/// One picker's button and Default line.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Picker<'a> {
    /// The button text.
    pub badge: Cow<'a, str>,
    /// The Default line is the active one.
    pub is_default: bool,
    /// The second text of the Default line.
    pub default_value: Option<&'a str>,
}

/// What both pickers show.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct View<'a> {
    /// Absent when there is nothing to pick from.
    pub model: Option<Picker<'a>>,
    /// Absent in a running thread whose model has no thinking levels.
    pub thinking: Option<Picker<'a>>,
    /// The model list shows its Default line: not while filtered.
    pub default_model_line: bool,
    /// The heading shown in place of the model lines, when there are none.
    pub empty_heading: Option<&'a str>,
    /// The filter matches no model.
    pub no_match: bool,
}

const DEFAULT: &str = "Default";

fn billing_label(provider: Option<&str>, billing: Option<&str>) -> Option<&'static str> {
    // No plan is claimed for "Sign in with ChatGPT" on openai.
    match billing? {
        "api" => Some("API key"),
        _ if provider == Some("openai") => None,
        "plan" => Some("Plan"),
        "extra_usage" => Some("Extra usage"),
        _ => None,
    }
}

#[must_use]
/// What the pickers show for these facts.
pub fn view<'a>(facts: &Facts<'a>) -> View<'a> {
    let model_is_default = facts.model_is_default && !facts.asks_for_model;
    let has_control = facts.model_label.is_some() || facts.has_models;
    let model = (has_control || facts.show_empty_control).then(|| {
        let fallback = if facts.has_models {
            facts.unselected_label
        } else {
            facts.empty_label
        };
        Picker {
            badge: if model_is_default {
                billing_label(facts.provider, facts.billing)
                    .map_or(Cow::Borrowed(DEFAULT), |label| {
                        Cow::Owned(format!("{DEFAULT} - {label}"))
                    })
            } else {
                Cow::Borrowed(facts.model_label.unwrap_or(fallback))
            },
            is_default: model_is_default,
            default_value: facts
                .model_label
                .filter(|_| model_is_default && facts.show_default_value),
        }
    });
    let level = facts.thinking_level.filter(|level| !level.is_empty());
    // New thread keeps the picker without a level, so that an effort can still be picked there.
    let thinking = (level.is_some() || !facts.show_default_value).then(|| Picker {
        badge: Cow::Borrowed(
            level
                .filter(|_| !facts.thinking_is_default)
                .unwrap_or(DEFAULT),
        ),
        is_default: facts.thinking_is_default,
        default_value: level.filter(|_| facts.thinking_is_default && facts.show_default_value),
    });
    let no_match = facts.has_models && facts.filtering && !facts.shown_models;
    View {
        model,
        thinking,
        default_model_line: !facts.filtering,
        empty_heading: (!facts.shown_models).then_some(if no_match {
            "No matching models"
        } else {
            facts.empty_title
        }),
        no_match,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn facts() -> Facts<'static> {
        Facts {
            model_label: Some("GPT-5"),
            thinking_level: Some("medium"),
            has_models: true,
            shown_models: true,
            unselected_label: "Pick a model",
            ..Facts::default()
        }
    }

    #[test]
    fn a_picker_on_default_reads_default_and_names_its_value_only_in_a_thread() {
        let on_default = Facts {
            model_is_default: true,
            thinking_is_default: true,
            ..facts()
        };
        let new_thread = view(&on_default);
        let thread = view(&Facts {
            show_default_value: true,
            ..on_default
        });
        for (shown, model, effort) in [
            (new_thread, None, None),
            (thread, Some("GPT-5"), Some("medium")),
        ] {
            let pickers = [shown.model, shown.thinking].map(Option::unwrap);
            assert_eq!(
                pickers.each_ref().map(|picker| picker.badge.as_ref()),
                [DEFAULT; 2]
            );
            assert_eq!(pickers.map(|picker| picker.default_value), [model, effort]);
        }
    }

    #[test]
    fn a_model_on_default_names_its_billing() {
        let shown = view(&Facts {
            billing: Some("api"),
            model_is_default: true,
            ..facts()
        });
        assert_eq!(shown.model.unwrap().badge, "Default - API key");
    }

    #[test]
    fn a_picked_value_is_named_and_no_usable_default_asks_for_a_model() {
        assert_eq!(view(&facts()).model.unwrap().badge, "GPT-5");
        let asking = view(&Facts {
            model_label: None,
            model_is_default: true,
            asks_for_model: true,
            ..facts()
        });
        assert_eq!(asking.model.unwrap().badge, "Pick a model");
    }

    #[test]
    fn new_thread_shows_the_effort_picker_without_a_level() {
        let without = Facts {
            thinking_level: None,
            thinking_is_default: true,
            ..facts()
        };
        let effort = view(&without).thinking.unwrap();
        assert_eq!(effort.badge, DEFAULT);
        assert!(effort.is_default);
        assert_eq!(effort.default_value, None);
        let thread = view(&Facts {
            show_default_value: true,
            ..without
        });
        assert_eq!(thread.thinking, None);
    }
}
