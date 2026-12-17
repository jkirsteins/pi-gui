import PiRemoteTypes
import SwiftUI

struct ComposerBar: View {
    @ObservedObject var core: CoreShell
    let composer: ComposerView
    @State private var text = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let error = composer.error {
                Text(verbatim: error)
                    .font(.footnote)
                    .foregroundStyle(.red)
                    .accessibilityIdentifier("composer-error")
            }
            TextField("Message", text: $text)
                .textFieldStyle(.roundedBorder)
                .accessibilityIdentifier("composer-field")
            ViewThatFits(in: .horizontal) {
                HStack { buttons }
                VStack(alignment: .leading) { buttons }
            }
            .buttonStyle(.bordered)
        }
        .padding()
        .background(.bar)
    }

    @ViewBuilder
    private var buttons: some View {
        if composer.canSend {
            Button("Send") { submit(.send(text: text)) }
                .accessibilityIdentifier("send")
        }
        if composer.canSteer {
            Button("Steer") { submit(.steer(text: text)) }
                .accessibilityIdentifier("steer")
        }
        if composer.canQueue {
            Button("Queue") { submit(.queue(text: text)) }
                .accessibilityIdentifier("queue")
        }
        if composer.canStop {
            Button("Stop") { core.send(.stop) }
                .accessibilityIdentifier("stop")
        }
        if composer.pending { ProgressView() }
    }

    private func submit(_ event: Event) {
        core.send(event)
        text = ""
    }
}
