const HEADINGS: [&str; 4] = [
    "## Protocol",
    "## Threat model",
    "### What the relay can see",
    "### What the relay cannot see",
];

fn check_readme(readme: &str) -> Result<(), String> {
    let mut in_fence = false;
    let mut outside = Vec::new();
    for line in readme.lines() {
        if line.trim_start().starts_with("```") {
            in_fence = !in_fence;
        } else if !in_fence {
            outside.push(line);
        }
    }
    if in_fence {
        return Err("README.md has an unclosed code fence".into());
    }
    for heading in HEADINGS {
        let at = outside
            .iter()
            .position(|l| *l == heading)
            .ok_or_else(|| format!("missing heading {heading}"))?;
        let has_text = outside[at + 1..]
            .iter()
            .take_while(|l| !l.starts_with('#'))
            .any(|l| !l.trim().is_empty());
        if !has_text {
            return Err(format!("no text under {heading}"));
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
    let valid: String = HEADINGS
        .iter()
        .map(|h| format!("{h}\n\ntext\n\n"))
        .collect();
    assert_eq!(check_readme(&valid), Ok(()));

    let open = "```text\n## Threat model\n";
    let unclosed = valid.replace("## Threat model\n", open);
    assert!(check_readme(&unclosed).is_err());

    let hidden = valid.replace("## Threat model\n\ntext\n", &format!("{open}\ntext\n```\n"));
    assert!(check_readme(&hidden).is_err());
}
