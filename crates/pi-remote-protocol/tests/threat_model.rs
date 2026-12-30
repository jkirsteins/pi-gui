//! Tests that every mitigation of the threat model names a test that exists.

use std::collections::HashMap;
use std::path::Path;

const SECTIONS: [&str; 4] = [
    "Relay operator",
    "Network attacker",
    "Stolen phone",
    "Leaked pairing QR code",
];

/// Every test reference of a line, as (path, name).
fn references(line: &str) -> Vec<(String, String)> {
    let mut found = Vec::new();
    let mut rest = line;
    while let Some(at) = rest.find("Test: `") {
        rest = &rest[at + "Test: `".len()..];
        let Some(end) = rest.find('`') else { break };
        let path = rest[..end].to_owned();
        rest = &rest[end + 1..];
        let Some(inner) = rest.strip_prefix(" `") else {
            continue;
        };
        let Some(end) = inner.find('`') else { break };
        found.push((path, inner[..end].to_owned()));
        rest = &inner[end + 1..];
    }
    found
}

/// Whether `items`, or an inline module among them, has a function `name` with a `#[test]` attribute.
fn has_rust_test(items: &[syn::Item], name: &str) -> bool {
    items.iter().any(|item| match item {
        syn::Item::Fn(f) => {
            f.sig.ident == name && f.attrs.iter().any(|a| a.path().is_ident("test"))
        }
        syn::Item::Mod(m) => m
            .content
            .as_ref()
            .is_some_and(|(_, items)| has_rust_test(items, name)),
        _ => false,
    })
}

fn rust_defines_test(text: &str, name: &str) -> Result<bool, String> {
    let file = syn::parse_file(text).map_err(|e| e.to_string())?;
    Ok(has_rust_test(&file.items, name))
}

fn node_tests(root: &Path, file: &Path) -> Result<Vec<String>, String> {
    let output = std::process::Command::new("node")
        .arg(root.join("scripts/list-node-tests.mjs"))
        .arg(file)
        .output()
        .map_err(|e| format!("node did not start: {e}"))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).into_owned());
    }
    serde_json::from_slice(&output.stdout).map_err(|e| e.to_string())
}

fn test_exists(
    root: &Path,
    listed: &mut HashMap<String, Vec<String>>,
    path: &str,
    name: &str,
) -> Result<(), String> {
    let file = root.join(path);
    let found = match Path::new(path).extension().and_then(|e| e.to_str()) {
        Some("rs") => {
            let text = std::fs::read_to_string(&file)
                .map_err(|_| format!("{path} is not a readable file"))?;
            rust_defines_test(&text, name).map_err(|e| format!("{path} does not parse: {e}"))?
        }
        Some("mjs") => {
            if !file.is_file() {
                return Err(format!("{path} is not a readable file"));
            }
            if !listed.contains_key(path) {
                listed.insert(path.to_owned(), node_tests(root, &file)?);
            }
            listed[path].iter().any(|n| n == name)
        }
        _ => return Err(format!("{path} is not a .rs or .mjs file")),
    };
    if found {
        Ok(())
    } else {
        Err(format!("{path} has no test {name}"))
    }
}

fn check(doc: &str, root: &Path) -> Result<(), String> {
    let mut fence = false;
    let mut section = String::new();
    let mut subsection = String::new();
    let mut with_subsection: Vec<(String, String)> = Vec::new();
    let mut items: Vec<(String, usize)> = Vec::new();
    let mut refs = Vec::new();
    let mut relay_risks = String::new();
    for line in doc.lines() {
        if line.starts_with("```") {
            fence = !fence;
            continue;
        }
        if fence {
            continue;
        }
        refs.extend(references(line));
        if let Some(title) = line.strip_prefix("## ") {
            title.trim().clone_into(&mut section);
            subsection.clear();
        } else if let Some(title) = line.strip_prefix("### ") {
            title.trim().clone_into(&mut subsection);
            with_subsection.push((section.clone(), subsection.clone()));
        } else if line.starts_with("- ") && subsection == "Mitigations" {
            let found = references(line);
            if found.is_empty() {
                return Err(format!("a mitigation names no test: {line}"));
            }
            items.push((section.clone(), found.len()));
        } else if section == "Relay operator" && subsection == "Residual risks" {
            relay_risks.push_str(line);
        }
    }
    for name in SECTIONS {
        if !items.iter().any(|(s, _)| s == name) {
            return Err(format!("{name} has no mitigation"));
        }
        if !with_subsection
            .iter()
            .any(|(s, sub)| s == name && sub == "Residual risks")
        {
            return Err(format!("{name} has no Residual risks"));
        }
    }
    if !relay_risks.contains("TASK-374") {
        return Err("the relay operator risks do not name TASK-374".into());
    }
    let mut listed = HashMap::new();
    for (path, name) in refs {
        test_exists(root, &mut listed, &path, &name)?;
    }
    Ok(())
}

#[test]
fn the_threat_model_links_every_mitigation_to_an_existing_test() {
    let root = Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/../.."));
    let doc = std::fs::read_to_string(root.join("docs/remote-threat-model.md"))
        .expect("docs/remote-threat-model.md is readable");
    assert_eq!(check(&doc, root), Ok(()));

    let first = doc.find("Test: `").expect("a reference");
    let (path, name) = references(&doc[first..]).remove(0);
    let (head, tail) = doc.split_at(first);
    let renamed = format!(
        "{head}{}",
        tail.replacen(&format!("`{name}`"), "`no_such_test`", 1)
    );
    assert!(check(&renamed, root).is_err());
    let moved = format!(
        "{head}{}",
        tail.replacen(&format!("`{path}`"), "`crates/no-such-file.rs`", 1)
    );
    assert!(check(&moved, root).is_err());

    let bare = doc.replacen(
        "### Mitigations\n",
        "### Mitigations\n\n- A mitigation with no test.\n",
        1,
    );
    assert!(check(&bare, root).is_err());

    let start = doc.find("## Stolen phone").expect("the section");
    let end = doc[start + 3..]
        .find("\n## ")
        .map_or(doc.len(), |at| start + 3 + at + 1);
    let without = format!("{}{}", &doc[..start], &doc[end..]);
    assert!(check(&without, root).is_err());

    let risk = doc.replacen(
        "### Residual risks\n\n",
        "### Residual risks\n\n- A residual risk. Test: `crates/no-such-file.rs` `no_such_test`\n",
        1,
    );
    assert!(risk != doc);
    assert!(check(&risk, root).is_err());

    for (text, name, ok) in [
        (
            "/* #[test]\nfn gone() {} */\nfn other() {}\n",
            "gone",
            false,
        ),
        (
            "// #[test]\n// fn gone() {}\nfn other() {}\n",
            "gone",
            false,
        ),
        ("fn helper() {}\n", "helper", false),
        ("#[test]\nfn here() {}\n", "here", true),
        (
            "#[test]\n#[allow(\n    clippy::too_many_lines,\n    reason = \"r\"\n)]\nfn here() {}\n",
            "here",
            true,
        ),
        (
            "mod inner {\n    #[test]\n    fn here() {}\n}\n",
            "here",
            true,
        ),
    ] {
        assert_eq!(rust_defines_test(text, name), Ok(ok), "{text}");
    }

    let scratch =
        std::env::temp_dir().join(format!("pi-threat-model-{}.test.mjs", std::process::id()));
    std::fs::write(
        &scratch,
        "import test from \"node:test\";\n/* test(\"gone\", () => {}); */\nconst text = 'test(\"also gone\", () => {})';\ntest(\n  \"here\",\n  async () => {},\n);\n",
    )
    .expect("the scratch file is written");
    let listed = node_tests(root, &scratch);
    std::fs::remove_file(&scratch).ok();
    assert_eq!(listed, Ok(vec!["here".to_owned()]));
}
