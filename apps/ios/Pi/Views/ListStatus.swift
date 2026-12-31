import PiRemoteTypes
import SwiftUI

struct ListStatusText: View {
    let banner: BannerView
    let font: Font

    var body: some View {
        Text(verbatim: banner.title)
            .font(font.weight(weight))
            .foregroundStyle(color)
            .accessibilityIdentifier("banner-title")
    }

    private var weight: Font.Weight {
        switch banner.tone {
        case .neutral, .good: .regular
        case .warning, .error: .semibold
        }
    }

    private var color: Color {
        switch banner.tone {
        case .neutral, .good: Theme.Palette.mutedStrong
        case .warning: Theme.Palette.warningInk
        case .error: Theme.Palette.errorInk
        }
    }
}
