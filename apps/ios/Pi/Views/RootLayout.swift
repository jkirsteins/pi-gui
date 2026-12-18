import SwiftUI

enum RootLayout: Equatable {
    case split, stack

    init(horizontalSizeClass: UserInterfaceSizeClass?, isPad: Bool) {
        self = isPad && horizontalSizeClass == .regular ? .split : .stack
    }
}
