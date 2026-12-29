//! Mermaid diagrams drawn to PNG with merman and the bundled Inter font.

use merman::svg::export::{NativeFontContext, NativeFontLimits, RasterOptions};
use merman::{MermaidConfig, OperationControl, PngRequest, Renderer};
use sha2::{Digest, Sha256};
use std::cell::OnceCell;

/// The config keys a diagram may not change, as the desktop locks them.
const SECURE_KEYS: [&str; 12] = [
    "secure",
    "securityLevel",
    "startOnLoad",
    "maxTextSize",
    "suppressErrorRendering",
    "maxEdges",
    "theme",
    "themeVariables",
    "themeCSS",
    "darkMode",
    "useMaxWidth",
    "dompurifyConfig",
];

const INTER: &[u8] = include_bytes!("../assets/Inter-Regular.ttf");

struct Drawing {
    fonts: NativeFontContext,
    light: Renderer,
    dark: Renderer,
}

thread_local! {
    static DRAWING: OnceCell<Result<Drawing, String>> = const { OnceCell::new() };
}

/// The key of a diagram source: `mermaid:` and the hex of the first 16 bytes of its SHA-256.
#[must_use]
pub fn key(source: &str) -> String {
    let digest = Sha256::digest(source.as_bytes());
    format!("mermaid:{}", data_encoding::HEXLOWER.encode(&digest[..16]))
}

fn renderer(dark: bool, fonts: &NativeFontContext) -> Result<Renderer, String> {
    let config = MermaidConfig::from_value(serde_json::json!({
        "theme": if dark { "dark" } else { "default" },
        "themeVariables": { "background": "transparent" },
        "secure": SECURE_KEYS,
    }));
    Renderer::builder()
        .with_site_config(config)
        .with_native_font_context(fonts.clone())
        .map_err(|e| e.to_string())?
        .build()
        .map_err(|e| e.to_string())
}

fn drawing() -> Result<Drawing, String> {
    let fonts = NativeFontContext::from_font_bytes(
        [INTER.to_vec()],
        NativeFontLimits::default(),
        &OperationControl::new(),
    )
    .map_err(|e| e.to_string())?;
    Ok(Drawing {
        light: renderer(false, &fonts)?,
        dark: renderer(true, &fonts)?,
        fonts,
    })
}

/// Draws a diagram to PNG, in Mermaid's `dark` theme or its `default` one.
///
/// # Errors
///
/// The first line of the error, when the source does not parse or is not a supported diagram.
pub fn render_png(source: &str, dark: bool) -> Result<Vec<u8>, String> {
    DRAWING.with(|cell| {
        let drawing = cell.get_or_init(drawing).as_ref().map_err(Clone::clone)?;
        let renderer = if dark { &drawing.dark } else { &drawing.light };
        let request = PngRequest {
            svg: renderer.default_svg_request(),
            options: RasterOptions::default()
                .with_scale(2.0)
                .with_font_context(drawing.fonts.clone()),
        };
        renderer
            .render_png_with(source, request, OperationControl::new())
            .map(|output| output.bytes().to_vec())
            .map_err(|error| {
                let line = error.to_string().lines().next().unwrap_or("").to_owned();
                if line.is_empty() {
                    "Unknown error".to_owned()
                } else {
                    line
                }
            })
    })
}
