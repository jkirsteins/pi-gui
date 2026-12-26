import PiRemoteTypes
import SwiftUI

struct SettingsView: View {
    @ObservedObject var core: CoreShell
    let banner: BannerView

    var body: some View {
        NavigationStack {
            ScrollView {
                Text(verbatim: banner.title)
                    .accessibilityIdentifier("settings-connection")
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding()
            }
            .background(Theme.Palette.main)
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.large)
        }
    }
}
