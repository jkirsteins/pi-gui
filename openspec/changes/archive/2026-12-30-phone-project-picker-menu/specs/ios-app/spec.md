## ADDED Requirements

### Requirement: The New thread sheet picks the project from a menu

The New thread sheet SHALL show one project row with the icon and name of the chosen project and a menu symbol. Tapping it SHALL open a native menu with the core's projects in the core's order, each with its icon or the folder symbol, and a checkmark on the chosen one. When the core gives recent projects, the menu SHALL have the groups "Recent" and "Other projects"; otherwise it SHALL have no group titles. While a start is pending, the row SHALL be disabled.

#### Scenario: The user picks a project in the menu and starts a thread in it

- **WHEN** the simulator app is online with the fake desktop, which lists Alpha, Beta, Gamma, Delta and Project, with threads in Project, Beta and Gamma in this recency order and icons for Beta and Delta, and the user taps New thread
- **THEN** the project row shows Project with the folder symbol and the menu symbol, and no other project shows in the sheet
- **WHEN** the user taps the row
- **THEN** the menu shows from top to bottom "Recent", Project, Beta, Gamma, "Other projects", Alpha, Delta and "New project..."
- **AND** only Project is selected, Alpha and Gamma have the folder symbol, and Beta and Delta do not
- **WHEN** the user taps "New project..."
- **THEN** the New project form shows
- **WHEN** the user goes back, picks Gamma in the menu, types "Build it" and taps Send
- **THEN** the row showed Gamma before the send, the row is disabled while the start is pending, and the thread "Started in gamma" opens

#### Scenario: With three projects the menu is one plain list

- **WHEN** the simulator app is online with the fake desktop of the scenario above, the user removes the projects Project and Gamma from their headers, and taps New thread
- **THEN** the project row shows Beta with its icon
- **WHEN** the user taps the row
- **THEN** the menu shows from top to bottom only Beta, Alpha, Delta and "New project...", with no group title, and only Beta is selected

## MODIFIED Requirements

### Requirement: The New thread sheet has a New project row that opens the New project form

When New project is possible, the project menu of the New thread sheet SHALL end with the entry "New project..." with a folder-plus icon. Tapping it SHALL switch the sheet to the New project form and send `OpenNewProject`. The form SHALL have Location, Name with a "Creates" line, and "What do you want to build?". Create SHALL send `CreateProject`, the error SHALL show under the form, and the form SHALL keep its fields after a refusal.

#### Scenario: The sheet's source has the New project row and the form wired to the core

- **WHEN** the app builds, and the check reads `apps/ios/Pi/Views/NewThreadSheet.swift`, `apps/ios/Pi/Views/NewProjectForm.swift` and `apps/ios/Pi/Theme/Theme.swift`
- **THEN** the build succeeds
- **AND** `Theme.Icon.newProject` is `"folder.badge.plus"`, and `NewThreadSheet.swift` has a menu entry with the text "New project..." and `Theme.Icon.newProject`, inside a check of `newProject.available`, and the entry's tap sends `.openNewProject`
- **AND** `NewProjectForm.swift` has the texts "Location", "Name", "Creates " and "What do you want to build?", sends `.createProject(baseFolder:name:text:)`, and shows `newProject.error`
- **AND** `NewProjectForm.swift` never sets `name`, `text` or `baseFolder` to `""` or `nil` outside their `@State` declarations, so the fields keep their text after a refused Create
- **AND** the check ignores comments, and fails for a copy of `NewThreadSheet.swift` without the entry, with the entry outside the check or with the send of `.openNewProject` commented out, for a copy of `NewProjectForm.swift` without the error text, and for a copy of `NewProjectForm.swift` that sets `name = ""` after sending `.createProject`
