//! The rule for image paths in text.

use pi_client_core::image_paths::{NamedImages, PathText, decoded_path, image_paths};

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

#[test]
fn a_windows_file_url_and_its_drive_path_are_one_image() {
    for (embedded, bare) in [
        ("file:///C:/shots/step.png", "C:/shots/step.png"),
        ("file:///C:/shots/step.png", r"C:\shots\step.png"),
        ("C:/a%20b.png", "file:///C:/a b.png"),
    ] {
        let mut images = NamedImages::default();
        images.embedded(embedded);
        let named = images.block(&[(PathText::Code, bare)]);
        assert!(named.is_empty(), "{embedded} and {bare}: {named:?}");
    }
    assert_eq!(decoded_path("/tmp/a%20b.png"), "/tmp/a b.png");
    assert_eq!(decoded_path("file:///tmp/x.png"), "/tmp/x.png");
    assert_eq!(decoded_path("/C/x.png"), "/C/x.png");
}

#[test]
fn a_posix_path_that_looks_like_a_drive_stays_its_own_image() {
    let mut images = NamedImages::default();
    images.embedded("C:/shots/step.png");
    let named = images.block(&[(PathText::Code, "/C:/shots/step.png")]);
    assert_eq!(named, ["/C:/shots/step.png"]);
    assert_eq!(decoded_path("/C:/x.png"), "/C:/x.png");
}
