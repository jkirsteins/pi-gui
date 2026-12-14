use pulldown_cmark::{Event, HeadingLevel, Parser, Tag, TagEnd};

const HEADINGS: [(HeadingLevel, &str); 4] = [
    (HeadingLevel::H2, "Protocol"),
    (HeadingLevel::H2, "Threat model"),
    (HeadingLevel::H3, "What the relay can see"),
    (HeadingLevel::H3, "What the relay cannot see"),
];

/// Each heading of the README as Markdown renders it, with whether text follows it before the next heading.
fn sections(readme: &str) -> Vec<(HeadingLevel, String, bool)> {
    let mut sections: Vec<(HeadingLevel, String, bool)> = Vec::new();
    let mut in_heading = false;
    for event in Parser::new(readme) {
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                in_heading = true;
                sections.push((level, String::new(), false));
            }
            Event::End(TagEnd::Heading(_)) => in_heading = false,
            Event::Text(text) | Event::Code(text) => {
                if let Some(last) = sections.last_mut() {
                    if in_heading {
                        last.1.push_str(&text);
                    } else if !text.trim().is_empty() {
                        last.2 = true;
                    }
                }
            }
            _ => {}
        }
    }
    sections
}

fn check_readme(readme: &str) -> Result<(), String> {
    let sections = sections(readme);
    for (level, title) in HEADINGS {
        let (_, _, has_text) = sections
            .iter()
            .find(|(l, t, _)| *l == level && t == title)
            .ok_or_else(|| format!("missing heading {title}"))?;
        if !has_text {
            return Err(format!("no text under {title}"));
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
    let valid = "## Protocol\n\ntext\n\n## Threat model\n\ntext\n\n### What the relay can see\n\ntext\n\n### What the relay cannot see\n\ntext\n";
    assert_eq!(check_readme(valid), Ok(()));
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
