import PiRemoteTypes
import SwiftUI

struct BannerBar: View {
    let banner: BannerView

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.xxs) {
            Text(verbatim: banner.title)
                .font(Theme.Font.bannerTitle)
                .foregroundStyle(Theme.Palette.textStrong)
                .accessibilityIdentifier("banner-title")
            if let detail = banner.detail {
                Text(verbatim: detail)
                    .font(Theme.Font.bannerDetail)
                    .foregroundStyle(Theme.Palette.mutedStrong)
                    .accessibilityIdentifier("banner-detail")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, Theme.Space.lg)
        .padding(.vertical, Theme.Space.sm)
        .background(background, ignoresSafeAreaEdges: [])
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("banner")
    }

    private var background: Color {
        switch banner.tone {
        case .neutral: Theme.Palette.surfaceMuted
        case .good: Theme.Palette.bannerGood
        case .warning: Theme.Palette.bannerWarning
        case .error: Theme.Palette.bannerError
        }
    }
}
