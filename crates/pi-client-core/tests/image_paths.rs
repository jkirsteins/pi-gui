//! The rule for image paths in text.

use pi_client_core::image_paths::{PathText, image_paths};

#[test]
fn paths_in_text_are_found_by_one_rule() {
    let text = |text| image_paths(text, PathText::Text);
    assert_eq!(text("See /tmp/a.png."), ["/tmp/a.png"]);
    assert_eq!(
        text("(/tmp/b.JPG), \"/tmp/c.webp\""),
        ["/tmp/b.JPG", "/tmp/c.webp"]
    );
    assert_eq!(text("file:///tmp/d%20e.gif"), ["file:///tmp/d%20e.gif"]);
    assert_eq!(text(r"C:\shots\f.png"), [r"C:\shots\f.png"]);
    for none in [
        "/tmp/g.png:12",
        "~/h.png src/i.png j.png",
        "https://x.test/k.png //host/l.png file://host/m.png",
        "/tmp/n.txt",
        "/tmp/my shot.png",
    ] {
        assert!(text(none).is_empty(), "{none}");
    }
    let code = |code| image_paths(code, PathText::Code);
    assert_eq!(code("/tmp/my shot.png"), ["/tmp/my shot.png"]);
    assert_eq!(code("open /tmp/o.png"), ["/tmp/o.png"]);
}
