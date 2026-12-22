//! Tests that the protocol README matches the protocol.

use pulldown_cmark::{Event, HeadingLevel, Parser, Tag, TagEnd};

const PROJECTION_NAMES: [&str; 19] = [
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
    let valid = "## Protocol\n\ntext\n\n### Projection\n\nsubscribe state_snapshot state_change page_request transcript_page section_request section_page answer dismiss upload_start upload_chunk upload_ack upload_result new_thread_options_request new_thread_options command command_result seq base\n\n## Threat model\n\ntext\n\n### What the relay can see\n\ntext\n\n### What the relay cannot see\n\ntext\n";
    assert_eq!(check_readme(valid), Ok(()));
    assert!(check_readme(&valid.replace("base", "bas")).is_err());
    assert!(
        check_readme(&valid.replace(
            "### Projection\n\nsubscribe state_snapshot state_change page_request transcript_page section_request section_page answer dismiss upload_start upload_chunk upload_ack upload_result new_thread_options_request new_thread_options command command_result seq base\n\n",
            ""
        ))
        .is_err()
    );
    assert!(
        check_readme(&valid.replace("new_thread_options command ", "new_thread_options request "))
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
