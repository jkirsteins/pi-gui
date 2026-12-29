## ADDED Requirements

### Requirement: The New thread sheet has a New project row that opens the New project form

When New project is possible, the New thread sheet SHALL show a "New project..." row after the last project, in the accent color with a folder-plus icon. Tapping it SHALL switch the sheet to the New project form and send `OpenNewProject`. The form SHALL have Location, Name with a "Creates" line, and "What do you want to build?". Create SHALL send `CreateProject`, the error SHALL show under the form, and the form SHALL keep its fields after a refusal. Details are in design.md, decision 5.

#### Scenario: The sheet's source has the New project row and the form wired to the core

- **WHEN** the app builds, and the check reads `apps/ios/Pi/Views/NewThreadSheet.swift`, `apps/ios/Pi/Views/NewProjectForm.swift` and `apps/ios/Pi/Theme/Theme.swift`
- **THEN** the build succeeds
- **AND** `Theme.Icon.newProject` is `"folder.badge.plus"`, and `NewThreadSheet.swift` draws a row with the text "New project..." and `Theme.Icon.newProject` in `Theme.Palette.accent`, after the `ForEach` over the projects and inside a check of `newProject.available`, and the row's tap sends `.openNewProject`
- **AND** `NewProjectForm.swift` has the texts "Location", "Name", "Creates " and "What do you want to build?", sends `.createProject(baseFolder:name:text:)`, and shows `newProject.error`
- **AND** `NewProjectForm.swift` never sets `name`, `text` or `baseFolder` to `""` or `nil` outside their `@State` declarations, so the fields keep their text after a refused Create
- **AND** the check fails for a copy of `NewThreadSheet.swift` without the row, for a copy of `NewProjectForm.swift` without the error text, and for a copy of `NewProjectForm.swift` that sets `name = ""` after sending `.createProject`
- **Verified by:** `node apps/ios/scripts/ios.mjs build && node --test --test-name-pattern "new project sheet" apps/ios/scripts/new-project-sheet.test.mjs`
