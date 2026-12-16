import PiRemoteTypes
import SwiftUI

struct BannerBar: View {
    let banner: BannerView

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: banner.title)
                .font(.headline)
                .accessibilityIdentifier("banner-title")
            if let detail = banner.detail {
                Text(verbatim: detail)
                    .font(.footnote)
                    .accessibilityIdentifier("banner-detail")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal)
        .padding(.vertical, 8)
        .background(background)
    }

    private var background: Color {
        switch banner.tone {
        case .neutral: Color.gray.opacity(0.15)
        case .good: Color.green.opacity(0.2)
        case .warning: Color.orange.opacity(0.25)
        case .error: Color.red.opacity(0.25)
        }
    }
}
