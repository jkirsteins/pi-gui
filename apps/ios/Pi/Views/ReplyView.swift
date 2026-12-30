import PiRemoteTypes
import SwiftUI

struct ReplyView: View {
    let index: UInt32
    let blocks: [BlockView]

    var body: some View {
        BlocksView(blocks: blocks)
            .environment(\.imageEntry, index)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("message-\(index)")
    }
}

struct BlocksView: View {
    let blocks: [BlockView]
    var imageHeight: CGFloat = 360

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.sm) {
            ForEach(Array(blocks.enumerated()), id: \.offset) { _, block in
                BlockRow(block: block, imageHeight: imageHeight)
            }
        }
        .foregroundStyle(Theme.Palette.text)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private func attributed(_ spans: [SpanView]) -> AttributedString {
    var result = AttributedString()
    for span in spans {
        var part = AttributedString(span.text)
        if span.code {
            part.font = .system(.body, design: .monospaced)
        } else if span.bold && span.italic {
            part.font = .body.bold().italic()
        } else if span.bold {
            part.font = .body.bold()
        } else if span.italic {
            part.font = .body.italic()
        }
        if span.strike { part.strikethroughStyle = .single }
        if let target = span.link, let url = URL(string: target) { part.link = url }
        result.append(part)
    }
    return result
}

private struct BlockRow: View {
    let block: BlockView
    let imageHeight: CGFloat

    var body: some View {
        switch block {
        case .paragraph(let spans):
            Text(attributed(spans))
        case .heading(let level, let spans):
            Text(attributed(spans)).font(headingFont(level)).bold()
        case .listItem(let depth, let marker, let checked, let spans):
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                if let checked {
                    Image(systemName: checked ? "checkmark.square" : "square")
                } else {
                    Text(verbatim: marker)
                }
                Text(attributed(spans))
            }
            .padding(.leading, 16 * CGFloat(max(Int(depth) - 1, 0)))
        case .quote(let spans):
            Text(attributed(spans))
                .foregroundStyle(Theme.Palette.muted)
                .padding(.leading, Theme.Space.md)
                .overlay(alignment: .leading) {
                    Rectangle().fill(Theme.Palette.line).frame(width: 3)
                }
        case .code(_, let lines):
            CodeBlock(lines: lines)
        case .table(let alignments, let head, let rows):
            TableBlock(alignments: alignments, head: head, rows: rows)
        case .footnote(let label, let spans):
            Text(AttributedString("[\(label)] ") + attributed(spans)).font(.footnote)
        case .rule:
            Divider()
        case .image(let key, let alt, let source, let named):
            TranscriptImage(key: key, alt: alt, source: source, maxHeight: imageHeight, named: named)
        case .diagram(let key, let source):
            DiagramView(key: key, source: source)
        }
    }

    private func headingFont(_ level: UInt8) -> Font {
        switch level {
        case 1: .title
        case 2: .title2
        case 3: .title3
        default: .headline
        }
    }
}

struct CodeBlock: View {
    let lines: [[RunView]]

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            VStack(alignment: .leading, spacing: 0) {
                ForEach(Array(lines.enumerated()), id: \.offset) { _, runs in
                    line(runs)
                        .font(.system(.footnote, design: .monospaced))
                        .lineLimit(1)
                        .fixedSize(horizontal: true, vertical: false)
                }
            }
            .padding(10)
        }
        .background(RoundedRectangle(cornerRadius: Theme.Radius.md).fill(Theme.Palette.surfaceMuted))
    }

    private func line(_ runs: [RunView]) -> Text {
        var result = AttributedString()
        for run in runs {
            var part = AttributedString(run.text)
            part.foregroundColor = color(run.token)
            result.append(part)
        }
        return Text(result)
    }

    private func color(_ token: TokenView) -> Color {
        switch token {
        case .plain: Theme.Palette.text
        case .comment: Theme.Palette.codeComment
        case .keyword: Theme.Palette.codeKeyword
        case .string: Theme.Palette.codeString
        case .number: Theme.Palette.codeNumber
        case .function: Theme.Palette.codeFunction
        case .type: Theme.Palette.codeType
        }
    }
}

private struct TableBlock: View {
    let alignments: [AlignView]
    let head: [CellView]
    let rows: [[CellView]]

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            Grid(alignment: .leading, horizontalSpacing: 0, verticalSpacing: 0) {
                GridRow { cells(head, bold: true) }
                ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                    Divider()
                    GridRow { cells(row, bold: false) }
                }
            }
        }
        .accessibilityIdentifier("table")
    }

    private func cells(_ row: [CellView], bold: Bool) -> some View {
        ForEach(Array(row.enumerated()), id: \.offset) { column, cell in
            let align = column < alignments.count ? alignments[column] : .auto
            Text(attributed(cell.spans))
                .fontWeight(bold ? .bold : .regular)
                .frame(minWidth: 120, alignment: frameAlignment(align))
                .padding(.vertical, 6)
        }
    }

    private func frameAlignment(_ align: AlignView) -> Alignment {
        switch align {
        case .auto, .left: .leading
        case .center: .center
        case .right: .trailing
        }
    }
}
