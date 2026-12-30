//! Reads a transcript item of the window into the core's event rules.

use pi_client_core::events::{
    call_failure, decision_label, event_tool, first_line, note_event, plan_preview,
};
use serde::Serialize;
use serde_json::Value;

#[derive(Serialize)]
struct Input {
    name: String,
    value: String,
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
struct View {
    kind: &'static str,
    label: &'static str,
    preview: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    failure: Option<String>,
    #[serde(skip_serializing_if = "String::is_empty")]
    text: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    inputs: Vec<Input>,
    #[serde(skip_serializing_if = "String::is_empty")]
    result: String,
}

fn string(value: &Value) -> &str {
    value.as_str().unwrap_or_default()
}

fn shown(value: &Value) -> String {
    value
        .as_str()
        .map_or_else(|| value.to_string(), str::to_owned)
}

fn ids(value: &Value) -> Vec<String> {
    value.as_array().into_iter().flatten().map(shown).collect()
}

fn custom_view(item: &Value) -> Option<View> {
    let decision = &item["decision"];
    if decision.is_object() {
        return Some(View {
            kind: "decision",
            label: decision_label(string(&decision["decidedBy"])),
            preview: string(&decision["what"]).to_owned(),
            ..View::default()
        });
    }
    let (kind, label) = note_event(string(&item["customType"]))?;
    Some(View {
        kind: kind.name(),
        label,
        preview: first_line(string(&item["text"])).to_owned(),
        ..View::default()
    })
}

fn tool_view(item: &Value) -> Option<View> {
    let tool = event_tool(string(&item["toolName"]))?;
    let input = &item["input"];
    let preview = tool.preview_key.map_or_else(
        || {
            plan_preview(
                &ids(&input["satisfied"]),
                &ids(&input["drop"]),
                &ids(&input["add"]),
                !input["edges"].is_null(),
                !input["milestones"].is_null(),
            )
        },
        |key| first_line(string(&input[key])).to_owned(),
    );
    let result = item["output"]["content"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|part| string(&part["text"]))
        .filter(|text| !text.is_empty())
        .collect::<Vec<_>>()
        .join("\n");
    let failure = call_failure(
        string(&item["output"]["details"]["error"]),
        item["status"] == "error",
        &result,
    );
    let text = tool
        .text_key
        .map(|key| string(&input[key]).to_owned())
        .filter(|text| !text.is_empty())
        .unwrap_or_else(|| preview.clone());
    let inputs = input
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(name, _)| Some(name.as_str()) != tool.text_key)
        .map(|(name, value)| Input {
            name: name.clone(),
            value: shown(value),
        })
        .collect();
    Some(View {
        kind: tool.kind.name(),
        label: tool.label,
        preview,
        failure,
        text,
        inputs,
        result,
    })
}

pub(crate) fn view_json(item: &str) -> Option<String> {
    let item: Value = serde_json::from_str(item).ok()?;
    let view = match string(&item["kind"]) {
        "custom" => custom_view(&item),
        "tool" => tool_view(&item),
        _ => None,
    }?;
    serde_json::to_string(&view).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_refused_call_carries_its_text_other_inputs_and_reason() {
        let view = view_json(
            r#"{"kind":"tool","toolName":"send_message_to_thread","status":"success",
            "input":{"thread_id":"t9","message":"\nLine one\nLine two"},
            "output":{"content":[{"type":"text","text":"Unknown"}],"details":{"error":"Unknown"}}}"#,
        )
        .unwrap_or_default();
        let view: Value = serde_json::from_str(&view).unwrap_or_default();
        assert_eq!(view["preview"], "Line one");
        assert_eq!(view["inputs"][0]["name"], "thread_id");
        assert_eq!(view["failure"], "Unknown");
        assert_eq!(view_json(r#"{"kind":"tool","toolName":"read"}"#), None);
    }
}
