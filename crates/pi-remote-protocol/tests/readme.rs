//! Tests that the protocol README matches the protocol.

use pi_remote_protocol::SUPPORTED_VERSIONS;
use pulldown_cmark::{Event, HeadingLevel, Parser, Tag, TagEnd};

const PROJECTION_NAMES: [&str; 27] = [
    "subscribe",
    "state_snapshot",
    "state_change",
    "page_request",
    "transcript_page",
    "command",
    "command_result",
    "section_request",
    "section_page",
    "answer",
    "dismiss",
    "upload_start",
    "upload_chunk",
    "upload_ack",
    "upload_result",
    "new_thread_options_request",
    "new_thread_options",
    "thread_model_options_request",
    "thread_model_options",
    "backlog_projects_request",
    "backlog_projects",
    "backlog_watch",
    "backlog_list",
    "backlog_task_request",
    "backlog_task_detail",
    "seq",
    "base",
];

const HEADINGS: [(HeadingLevel, &str); 5] = [
    (HeadingLevel::H2, "Protocol"),
    (HeadingLevel::H3, "Projection"),
    (HeadingLevel::H2, "Threat model"),
    (HeadingLevel::H3, "What the relay can see"),
    (HeadingLevel::H3, "What the relay cannot see"),
];

/// Each heading of the README as Markdown renders it, with the text that follows it before the next heading.
fn sections(readme: &str) -> Vec<(HeadingLevel, String, String)> {
    let mut sections: Vec<(HeadingLevel, String, String)> = Vec::new();
    let mut in_heading = false;
    for event in Parser::new(readme) {
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                in_heading = true;
                sections.push((level, String::new(), String::new()));
            }
            Event::End(TagEnd::Heading(_)) => in_heading = false,
            Event::Text(text) | Event::Code(text) => {
                if let Some(last) = sections.last_mut() {
                    if in_heading {
                        last.1.push_str(&text);
                    } else {
                        last.2.push_str(&text);
                        last.2.push(' ');
                    }
                }
            }
            _ => {}
        }
    }
    sections
}

fn has_word(text: &str, word: &str) -> bool {
    text.split(|c: char| !(c.is_ascii_alphanumeric() || c == '_'))
        .any(|w| w == word)
}

fn check_readme(readme: &str) -> Result<(), String> {
    let sections = sections(readme);
    for (level, title) in HEADINGS {
        let (_, _, text) = sections
            .iter()
            .find(|(l, t, _)| *l == level && t == title)
            .ok_or_else(|| format!("missing heading {title}"))?;
        if text.trim().is_empty() {
            return Err(format!("no text under {title}"));
        }
        if title == "Projection"
            && let Some(name) = PROJECTION_NAMES.iter().find(|n| !has_word(text, n))
        {
            return Err(format!("Projection does not name {name}"));
        }
    }
    Ok(())
}

#[test]
fn readme_documents_the_protocol_and_threat_model() {
    let readme = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/README.md"))
        .expect("README.md is readable");
    check_readme(&readme).unwrap();
}

#[test]
fn readme_check_ignores_headings_inside_code_fences() {
    let valid = "## Protocol\n\ntext\n\n### Projection\n\nsubscribe state_snapshot state_change page_request transcript_page section_request section_page answer dismiss upload_start upload_chunk upload_ack upload_result new_thread_options_request new_thread_options thread_model_options_request thread_model_options backlog_projects_request backlog_projects backlog_watch backlog_list backlog_task_request backlog_task_detail command command_result seq base\n\n## Threat model\n\ntext\n\n### What the relay can see\n\ntext\n\n### What the relay cannot see\n\ntext\n";
    assert_eq!(check_readme(valid), Ok(()));
    assert!(check_readme(&valid.replace("base", "bas")).is_err());
    assert!(
        check_readme(&valid.replace(
            "### Projection\n\nsubscribe state_snapshot state_change page_request transcript_page section_request section_page answer dismiss upload_start upload_chunk upload_ack upload_result new_thread_options_request new_thread_options thread_model_options_request thread_model_options backlog_projects_request backlog_projects backlog_watch backlog_list backlog_task_request backlog_task_detail command command_result seq base\n\n",
            ""
        ))
        .is_err()
    );
    assert!(
        check_readme(&valid.replace(
            "backlog_task_detail command ",
            "backlog_task_detail request "
        ))
        .is_err()
    );
    let hide = |before: &str, after: &str| {
        valid.replace(
            "## Threat model\n",
            &format!("{before}## Threat model\n{after}"),
        )
    };
    for (name, text) in [
        ("unclosed backtick fence", hide("```text\n", "")),
        ("closed backtick fence", hide("```text\n", "```\n")),
        (
            "tilde fence to the end",
            format!("{}~~~\n", hide("~~~text\n", "")),
        ),
        ("indented code block", hide("\n    ", "")),
        ("HTML comment", hide("<!--\n", "-->\n")),
        (
            "no text under a heading",
            valid.replace("can see\n\ntext\n", "can see\n"),
        ),
    ] {
        assert!(check_readme(&text).is_err(), "{name} was accepted");
    }
}

/// Whether a rendered Markdown link under the level-2 "Threat model" heading points at the threat model document.
fn links_threat_model(readme: &str) -> bool {
    let mut heading: Option<(HeadingLevel, String)> = None;
    let mut h2 = String::new();
    for event in Parser::new(readme) {
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                if matches!(level, HeadingLevel::H1 | HeadingLevel::H2) {
                    h2.clear();
                }
                heading = Some((level, String::new()));
            }
            Event::End(TagEnd::Heading(_)) => {
                if let Some((HeadingLevel::H2, title)) = heading.take() {
                    h2 = title;
                }
            }
            Event::Text(text) | Event::Code(text) => {
                if let Some((_, title)) = heading.as_mut() {
                    title.push_str(&text);
                }
            }
            Event::Start(Tag::Link { dest_url, .. })
                if heading.is_none()
                    && h2 == "Threat model"
                    && dest_url.as_ref() == "../../docs/remote-threat-model.md" =>
            {
                return true;
            }
            _ => {}
        }
    }
    false
}

fn check_policy(readme: &str) -> Result<(), String> {
    let sections = sections(readme);
    let (_, _, text) = sections
        .iter()
        .find(|(l, t, _)| *l == HeadingLevel::H3 && t == "Compatibility policy")
        .ok_or("missing Compatibility policy")?;
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let range = format!(
        "versions {} to {}",
        SUPPORTED_VERSIONS.min, SUPPORTED_VERSIONS.max
    );
    for needle in [
        "SUPPORTED_VERSIONS",
        range.as_str(),
        "every older protocol version",
        "backward compatible",
        "earlier release of both the app and the desktop",
    ] {
        if !text.contains(needle) {
            return Err(format!("policy lacks {needle}"));
        }
    }
    if readme.contains("version 1 only") {
        return Err("stale version 1 only".into());
    }
    if !links_threat_model(readme) {
        return Err("no threat model link".into());
    }
    Ok(())
}

#[test]
fn readme_states_the_compatibility_policy_and_the_supported_range() {
    const LINK_LINE: &str = "The full threat model, with the test behind each mitigation, is in [docs/remote-threat-model.md](../../docs/remote-threat-model.md).";
    let readme = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/README.md"))
        .expect("README.md is readable");
    assert_eq!(check_policy(&readme), Ok(()));
    let range = format!(
        "versions {} to {}",
        SUPPORTED_VERSIONS.min, SUPPORTED_VERSIONS.max
    );
    assert!(check_policy(&readme.replace(&range, "versions 1 to 3")).is_err());
    assert!(check_policy(&readme.replace("### Compatibility policy", "")).is_err());
    assert!(
        check_policy(&readme.replace("../../docs/remote-threat-model.md", "../../docs/other.md"))
            .is_err()
    );
    assert!(readme.contains(LINK_LINE));
    let fenced = readme.replace(LINK_LINE, &format!("```markdown\n{LINK_LINE}\n```"));
    assert!(check_policy(&fenced).is_err());
    for moved in [format!("## {LINK_LINE}"), format!("# Other\n\n{LINK_LINE}")] {
        assert!(check_policy(&readme.replace(LINK_LINE, &moved)).is_err());
    }
}
