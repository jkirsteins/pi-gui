//! The JSON mapping of the model and effort pickers.

use pi_client_core::picker::{self, Picker};
use serde::{Deserialize, Serialize};

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
#[allow(
    clippy::struct_excessive_bools,
    reason = "independent facts the window sends; no two exclude each other"
)]
struct Input {
    provider: Option<String>,
    billing: Option<String>,
    model_label: Option<String>,
    thinking_level: Option<String>,
    model_is_default: bool,
    asks_for_model: bool,
    thinking_is_default: bool,
    show_default_value: bool,
    has_models: bool,
    shown_models: bool,
    filtering: bool,
    show_empty_control: bool,
    unselected_label: String,
    empty_label: String,
    empty_title: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PickerOutput<'a> {
    badge: std::borrow::Cow<'a, str>,
    is_default: bool,
    default_value: Option<&'a str>,
}

impl<'a> From<Picker<'a>> for PickerOutput<'a> {
    fn from(picker: Picker<'a>) -> Self {
        Self {
            badge: picker.badge,
            is_default: picker.is_default,
            default_value: picker.default_value,
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Output<'a> {
    model: Option<PickerOutput<'a>>,
    thinking: Option<PickerOutput<'a>>,
    default_model_line: bool,
    empty_heading: Option<&'a str>,
    no_match: bool,
}

pub(crate) fn view_json(input: &str) -> String {
    let input: Input = serde_json::from_str(input).unwrap_or_default();
    let view = picker::view(&picker::Facts {
        provider: input.provider.as_deref(),
        billing: input.billing.as_deref(),
        model_label: input.model_label.as_deref(),
        thinking_level: input.thinking_level.as_deref(),
        model_is_default: input.model_is_default,
        asks_for_model: input.asks_for_model,
        thinking_is_default: input.thinking_is_default,
        show_default_value: input.show_default_value,
        has_models: input.has_models,
        shown_models: input.shown_models,
        filtering: input.filtering,
        show_empty_control: input.show_empty_control,
        unselected_label: &input.unselected_label,
        empty_label: &input.empty_label,
        empty_title: &input.empty_title,
    });
    crate::json(&Output {
        model: view.model.map(Into::into),
        thinking: view.thinking.map(Into::into),
        default_model_line: view.default_model_line,
        empty_heading: view.empty_heading,
        no_match: view.no_match,
    })
}
