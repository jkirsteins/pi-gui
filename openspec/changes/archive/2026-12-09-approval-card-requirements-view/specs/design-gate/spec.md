## ADDED Requirements

### Requirement: The Specs tab carries an outline without the spec headings

The system SHALL attach to the approval request's Specs tab, next to its markdown, an outline of the change's specs: one group per capability, one item per requirement and one detail per scenario, titled by name without the "Requirement:" or "Scenario:" prefix. The outline SHALL leave out each file's title line, the "Purpose" heading and the "ADDED", "MODIFIED" and "REMOVED Requirements" headings, keep all other text, and mark modified and removed requirements with a badge.

#### Scenario: A change with added, modified, removed and renamed requirements

- **WHEN** a change has a capability "farewell" whose spec has the title line "# Spec Delta", a "Purpose" section, one added requirement with two scenarios and one modified requirement with one scenario, and a capability "greeting" with one removed requirement and then a "## RENAMED Requirements" section with a FROM line and a TO line
- **THEN** the Specs tab keeps its markdown, and its outline has the groups "farewell" and "greeting" in that order
- **AND** "farewell" has exactly the Purpose text as its text, and its items are the added requirement with no badge and the modified requirement with the badge "Modified", titled by their names
- **AND** the added requirement's text is its SHALL text, and its details are its two scenarios, titled by their names, with their WHEN, THEN and Verified by lines as text
- **AND** the "greeting" item has the badge "Removed", and the text of the "greeting" group is exactly the "## RENAMED Requirements" heading followed by its FROM and TO lines
- **AND** the detail noun is "scenario" in singular and "scenarios" in plural
- **AND** no title or text in the outline contains "Spec Delta", the line "## Purpose", or a line "## ADDED Requirements", "## MODIFIED Requirements" or "## REMOVED Requirements", and no item or detail title contains "Requirement:" or "Scenario:"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "the Specs tab outlines each capability's requirements and scenarios without the spec headings"`
