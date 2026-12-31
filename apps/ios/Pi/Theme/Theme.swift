import SwiftUI
import UIKit

extension Color {
    init(light: UInt32, dark: UInt32) {
        self.init(
            uiColor: UIColor { traits in
                let hex = traits.userInterfaceStyle == .dark ? dark : light
                return UIColor(
                    red: CGFloat((hex >> 16) & 0xFF) / 255,
                    green: CGFloat((hex >> 8) & 0xFF) / 255,
                    blue: CGFloat(hex & 0xFF) / 255,
                    alpha: 1
                )
            })
    }
}

extension View {
    func minTouchTarget() -> some View {
        frame(minWidth: Theme.Touch.target, minHeight: Theme.Touch.target)
            .contentShape(Rectangle())
    }
}

/// The desktop's Default theme.
enum Theme {
    enum Palette {
        static let sidebar = Color(light: 0xf6f6f6, dark: 0x181817)
        static let main = Color(light: 0xffffff, dark: 0x1d1d1c)
        static let surface = Color(light: 0xffffff, dark: 0x222221)
        static let surfaceMuted = Color(light: 0xf6f6f6, dark: 0x282827)
        static let line = Color(light: 0xe5e5e5, dark: 0x343433)
        static let lineStrong = Color(light: 0xd6d6d6, dark: 0x494947)
        static let text = Color(light: 0x3e3e3b, dark: 0xd3d3cf)
        static let textStrong = Color(light: 0x282825, dark: 0xeeeeea)
        static let muted = Color(light: 0x71716f, dark: 0xa1a19e)
        static let mutedStrong = Color(light: 0x5c5c59, dark: 0xb8b8b4)
        static let mutedSoft = Color(light: 0x787876, dark: 0x969693)
        static let accent = Color(light: 0x526795, dark: 0x9aaed8)
        static let error = Color(light: 0xc45666, dark: 0xe05467)
        static let success = Color(light: 0x2ea043, dark: 0x40c977)
        static let warningInk = Color(light: 0x9a5200, dark: 0xe8a04c)
        static let errorInk = Color(light: 0xb23b4d, dark: 0xf0808f)
        static let warning = Color(light: 0xd97706, dark: 0xd97706)
        static let merged = Color(light: 0x8250df, dark: 0xa371f7)
        static let doneInk = Color(light: 0x2a5831, dark: 0xa8dfbc)
        static let mergedInk = Color(light: 0x4c386f, dark: 0xd0bcef)
        static let closedInk = Color(light: 0x663a3f, dark: 0xe8b0b6)
        static let bannerGood = Color(light: 0xe2f2e5, dark: 0x223529)
        static let bannerWarning = Color(light: 0xfaecdc, dark: 0x372a19)
        static let bannerError = Color(light: 0xf9eef0, dark: 0x312324)
        static let codeComment = Color(light: 0x6e7781, dark: 0x8b949e)
        static let codeKeyword = Color(light: 0xcf222e, dark: 0xff7b72)
        static let codeString = Color(light: 0x0a3069, dark: 0xa5d6ff)
        static let codeNumber = Color(light: 0x0550ae, dark: 0x79c0ff)
        static let codeFunction = Color(light: 0x8250df, dark: 0xd2a8ff)
        static let codeType = Color(light: 0x953800, dark: 0xffa657)
    }

    enum Space {
        static let xxs: CGFloat = 2
        static let xs: CGFloat = 4
        static let sm: CGFloat = 8
        static let md: CGFloat = 12
        static let lg: CGFloat = 16
        static let xl: CGFloat = 24
    }

    enum Radius {
        static let sm: CGFloat = 6
        static let md: CGFloat = 8
        static let lg: CGFloat = 10
        static let xl: CGFloat = 12
    }

    enum Font {
        static let rowTitle = SwiftUI.Font.body
        static let rowMeta = SwiftUI.Font.footnote
        static let badge = SwiftUI.Font.caption2.weight(.semibold)
        static let projectName = SwiftUI.Font.subheadline.weight(.medium)
        static let bannerTitle = SwiftUI.Font.subheadline.weight(.semibold)
        static let bannerDetail = SwiftUI.Font.footnote
        static let body = SwiftUI.Font.body
        static let toolLabel = SwiftUI.Font.footnote
        static let meta = SwiftUI.Font.caption
    }

    enum Touch {
        static let target: CGFloat = 44
    }

    enum Attachment {
        static let thumbnail: CGFloat = 56
        static let chipMaxWidth: CGFloat = 240
    }

    enum Icon {
        static let folder = "folder"
        static let newThread = "square.and.pencil"
        static let newProject = "folder.badge.plus"
        static let menu = "chevron.up.chevron.down"
        static let chosen = "checkmark.circle.fill"
        static let ready = "checkmark"
        static let scan = "qrcode.viewfinder"
        static let diff = "plus.forwardslash.minus"
        static let terminal = "terminal"
        static let file = "doc.text"
        static let spark = "sparkle"
        static let paused = "pause.fill"
        static let resume = "play.fill"
    }
}
