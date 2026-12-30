# Spec Delta

## ADDED Requirements

### Requirement: The lead puts screenshots of visible work in the summary

For work with a visible result, the lead's instructions SHALL tell it to put screenshots of the final code after the text of the summary, and then the link of a live preview that answers. Each caption SHALL say what the image shows, its commit and its time. When no screenshot can be taken, the task SHALL go on. The `summary` description of `set_stage` SHALL say that embedded images do not count toward the limit.

#### Scenario: The lead puts screenshots and a live preview in the summary

- **WHEN** the Merge section of `plugins/lifecycle/prompts/lead.md` is read and the lifecycle extension is loaded with a fake `pi` that records registered tools
- **THEN** one line says that work with a visible result gets screenshots of the final code after the text of the summary, as markdown images with an absolute path in angle brackets and a caption with what it shows, the commit and the time, and that they do not count toward the 800 characters
- **AND** the same line says to ask the implementer for missing screenshots before the archive message, to check that a live preview answers and then add its link after the screenshots, to say so in the text and go on when no screenshot can be taken, and that work with no visible result needs none
- **AND** the description of the `summary` property of `set_stage` contains "at most 800 characters; embedded images do not count."

### Requirement: The implementer takes screenshots of visible work

The implementer's instructions SHALL tell it to take screenshots of work with a visible result after its last code commit, and again after each later fix that changes what is visible. They SHALL tell it to keep the files out of the repository and to report them to the lead.

#### Scenario: The implementer takes screenshots of visible work and reports them

- **WHEN** `plugins/lifecycle/prompts/implementer.md` is read
- **THEN** one line says to take screenshots of work with a visible result after the last code commit and before the report, and again after each later fix that changes what is visible
- **AND** the same line says to save them in the scratch folder and never commit them, to report each file's absolute path, what it shows, the commit and the time, and to report it when there is no way to take one
