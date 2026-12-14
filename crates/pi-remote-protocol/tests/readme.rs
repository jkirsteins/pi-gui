#[test]
fn readme_documents_the_protocol_and_threat_model() {
    let readme = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/README.md"))
        .expect("README.md is readable");
    let lines: Vec<&str> = readme.lines().collect();
    for heading in [
        "## Protocol",
        "## Threat model",
        "### What the relay can see",
        "### What the relay cannot see",
    ] {
        let at = lines
            .iter()
            .position(|l| *l == heading)
            .unwrap_or_else(|| panic!("missing heading {heading}"));
        let text = lines[at + 1..]
            .iter()
            .take_while(|l| !l.starts_with('#'))
            .any(|l| !l.trim().is_empty());
        assert!(text, "no text under {heading}");
    }
}
