## ADDED Requirements

### Requirement: The iOS shell handles every effect of the core

The shell's effect switch in `CoreShell.perform` SHALL name every case of the core's `Effect`, including the new `Prefs` effect, and SHALL have no `default` case, so the app does not compile when a core effect has no handler.

#### Scenario: The app builds with a handler for every core effect

- **WHEN** the iOS app and its core are built from the command line, with the Swift types generated from the core
- **THEN** the build succeeds, so `CoreShell.perform` has a case for `prefs` and for every other effect of the core
- **AND** `apps/ios/Pi/Shell/CoreShell.swift` has no `default:` in the switch of `perform`
- **Verified by:** `node apps/ios/scripts/ios.mjs build && ! awk '/func perform\(_ effect: Effect/,/^    }$/' apps/ios/Pi/Shell/CoreShell.swift | grep -q 'default:'`
