import PiRemoteTypes
import SwiftUI

private struct FadeEdges: Equatable {
    var leading = false
    var trailing = false
}

struct TaskPillRow: View {
    @ObservedObject var core: CoreShell
    let pills: [PillView]
    let selectedPill: UInt32?
    let firstWaitingPill: UInt32?
    let lastWaitingPill: UInt32?
    @State private var visibleIds: Set<String> = []
    @State private var fade = FadeEdges()

    private var selectedId: String? {
        selectedPill.flatMap { pills.indices.contains(Int($0)) ? pills[Int($0)].id : nil }
    }

    private var visibleRange: ClosedRange<Int>? {
        let positions = pills.indices.filter { visibleIds.contains(pills[$0].id) }
        guard let low = positions.first, let high = positions.last else { return nil }
        return low...high
    }

    private var leadingDot: Bool {
        guard let first = firstWaitingPill, let range = visibleRange else { return false }
        return Int(first) < range.lowerBound
    }

    private var trailingDot: Bool {
        guard let last = lastWaitingPill, let range = visibleRange else { return false }
        return Int(last) > range.upperBound
    }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: Theme.Space.sm) {
                    ForEach(pills, id: \.id) { pill in
                        pillButton(pill)
                            .id(pill.id)
                            .onScrollVisibilityChange(threshold: 0.5) { shown in
                                if shown { visibleIds.insert(pill.id) } else { visibleIds.remove(pill.id) }
                            }
                    }
                }
                .padding(.horizontal)
                .padding(.vertical, Theme.Space.sm)
            }
            .onScrollGeometryChange(for: FadeEdges.self) { geometry in
                FadeEdges(
                    leading: geometry.visibleRect.minX > 1,
                    trailing: geometry.visibleRect.maxX < geometry.contentSize.width - 1)
            } action: { _, edges in
                fade = edges
            }
            .mask(fadeMask)
            .onAppear { scrollToSelected(proxy, animated: false) }
            .onChange(of: selectedId) { scrollToSelected(proxy, animated: true) }
        }
        .background(Theme.Palette.main)
        .overlay(alignment: .leading) { waitingDot(visible: leadingDot, id: "pill-row-waiting-leading") }
        .overlay(alignment: .trailing) { waitingDot(visible: trailingDot, id: "pill-row-waiting-trailing") }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("pill-row")
        .accessibilityValue(fadeValue)
    }

    private var fadeValue: String {
        [fade.leading ? "fade-leading" : nil, fade.trailing ? "fade-trailing" : nil]
            .compactMap { $0 }.joined(separator: " ")
    }

    private var fadeMask: some View {
        LinearGradient(
            stops: [
                .init(color: fade.leading ? .clear : .black, location: 0),
                .init(color: .black, location: fade.leading ? edgeFraction : 0),
                .init(color: .black, location: fade.trailing ? 1 - edgeFraction : 1),
                .init(color: fade.trailing ? .clear : .black, location: 1),
            ],
            startPoint: .leading, endPoint: .trailing)
    }

    private var edgeFraction: CGFloat { 0.08 }

    private func scrollToSelected(_ proxy: ScrollViewProxy, animated: Bool) {
        guard let id = selectedId else { return }
        if animated {
            withAnimation { proxy.scrollTo(id, anchor: .center) }
        } else {
            proxy.scrollTo(id, anchor: .center)
        }
    }

    @ViewBuilder
    private func waitingDot(visible: Bool, id: String) -> some View {
        if visible {
            Circle().fill(Theme.Palette.warning).frame(width: 8, height: 8)
                .padding(.horizontal, Theme.Space.xs)
                .allowsHitTesting(false)
                .accessibilityLabel("Needs you")
                .accessibilityIdentifier(id)
        }
    }

    private func pillButton(_ pill: PillView) -> some View {
        Button {
            core.send(.openThread(thread: pill.id))
        } label: {
            HStack(spacing: Theme.Space.xs) {
                mark(pill.indicator)
                Text(verbatim: pill.label)
                    .font(Theme.Font.rowMeta)
                    .lineLimit(1)
                if pill.modelMark != nil {
                    Color.clear.frame(width: Self.markSize, height: Self.markSize)
                }
            }
            .padding(.horizontal, Theme.Space.md)
            .padding(.vertical, Theme.Space.xs)
            .foregroundStyle(pill.selected ? Theme.Palette.textStrong : Theme.Palette.muted)
            .background(pill.selected ? Theme.Palette.surfaceMuted : Color.clear, in: Capsule())
            .overlay(
                Capsule().stroke(pill.selected ? Theme.Palette.lineStrong : Theme.Palette.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: pill.label))
        .accessibilityValue(Self.value(pill.indicator))
        .accessibilityAddTraits(pill.selected ? .isSelected : [])
        .accessibilityIdentifier("pill-\(pill.id)")
        .overlay(alignment: .trailing) { modelMark(pill) }
    }

    private static let markSize: CGFloat = 12

    private static func asset(_ mark: ModelMarkView) -> (name: String, label: String) {
        switch mark {
        case .claude: ("ModelMarkClaude", "Claude model")
        case .openai: ("ModelMarkOpenAI", "OpenAI model")
        case .generic: ("ModelMarkGeneric", "Model")
        }
    }

    @ViewBuilder
    private func modelMark(_ pill: PillView) -> some View {
        if let mark = pill.modelMark {
            let asset = Self.asset(mark)
            Image(asset.name)
                .renderingMode(mark == .claude ? .original : .template)
                .resizable()
                .scaledToFit()
                .frame(width: Self.markSize, height: Self.markSize)
                .foregroundStyle(pill.selected ? Theme.Palette.textStrong : Theme.Palette.muted)
                .padding(.trailing, Theme.Space.md)
                .allowsHitTesting(false)
                .accessibilityLabel(Text(verbatim: asset.label))
                .accessibilityIdentifier("pill-\(pill.id)-model-mark")
        }
    }

    private static func value(_ indicator: ThreadIndicatorView) -> String {
        switch indicator {
        case .running: "running"
        case .runningRolledUp: "running-rolled-up"
        case .waiting: "waiting"
        case .ready: "ready"
        case .failed: "failed"
        case .ciWaiting: "ci-waiting"
        case .ciWaitingRolledUp: "ci-waiting-rolled-up"
        case .sleeping: "sleeping"
        case .sleepingRolledUp: "sleeping-rolled-up"
        // A pill carries no pause.
        case .none, .pausing, .paused, .pausedDisk, .resuming: "none"
        }
    }

    @ViewBuilder
    private func mark(_ indicator: ThreadIndicatorView) -> some View {
        switch indicator {
        case .running:
            RunningSpinner()
        case .runningRolledUp:
            RunningSpinner(color: Theme.Palette.mutedStrong)
        case .ciWaiting:
            CiWaitingRing()
        case .ciWaitingRolledUp:
            CiWaitingRing(color: Theme.Palette.mutedStrong)
        case .sleeping:
            SleepingMoon()
        case .sleepingRolledUp:
            SleepingMoon(color: Theme.Palette.muted)
        case .waiting:
            Circle().fill(Theme.Palette.warning).frame(width: 8, height: 8)
        case .failed:
            Circle().fill(Theme.Palette.error).frame(width: 8, height: 8)
        // A pill carries no pause.
        case .none, .ready, .pausing, .paused, .pausedDisk, .resuming:
            EmptyView()
        }
    }
}

struct ReadOnlyBox: View {
    @ObservedObject var core: CoreShell
    let readOnly: ReadOnlyView
    let card: CardView?
    let composer: ComposerView

    var body: some View {
        VStack(spacing: Theme.Space.sm) {
            if let card {
                if card.ticked != nil {
                    Button("Send") { core.send(.send(text: "")) }
                        .buttonStyle(.borderedProminent)
                        .disabled(card.pending || composer.stale)
                        .accessibilityIdentifier("send")
                }
            }
            Text(verbatim: readOnly.notice)
                .font(Theme.Font.rowMeta)
                .foregroundStyle(Theme.Palette.muted)
                .multilineTextAlignment(.center)
                .accessibilityIdentifier("read-only-notice")
            if composer.model != nil || composer.thinkingLevel != nil {
                HStack(spacing: Theme.Space.sm) {
                    if let model = composer.model {
                        ComposerChip(label: model).accessibilityIdentifier("composer-model")
                    }
                    if let level = composer.thinkingLevel {
                        ComposerChip(label: level).accessibilityIdentifier("composer-thinking")
                    }
                }
            }
            if let button = readOnly.button {
                Button {
                    core.send(.openThread(thread: button.target))
                } label: {
                    Text(verbatim: button.label)
                }
                .buttonStyle(.bordered)
                .accessibilityIdentifier("chat-with-lead")
            }
        }
        .frame(maxWidth: .infinity)
        .padding()
        .background(.bar)
    }
}
