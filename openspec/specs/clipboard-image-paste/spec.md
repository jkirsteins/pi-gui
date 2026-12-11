# clipboard-image-paste Specification

## Purpose

TBD - created by archiving change remove-renderer-sync-clipboard-read. Update Purpose after archive.

## Requirements

### Requirement: The paste shortcut attaches a clipboard image once

When the clipboard holds an image and the user presses Cmd+V (macOS) or Ctrl+V (Windows, Linux) in a composer, the image SHALL be attached exactly once to that composer as `pasted-image.png`. No text SHALL be inserted. Main's keyboard handler does this; the renderer does not read the clipboard on the shortcut.

#### Scenario: Paste shortcut attaches a clipboard image in the thread composer

- **WHEN** a thread is open, its composer has focus, the Electron clipboard holds a PNG image, and Cmd/Ctrl+V is sent to the window as native input
- **THEN** the thread composer shows exactly one attachment, named `pasted-image.png`, and the composer text stays empty
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:clipboard-paste --grep "paste shortcut attaches a clipboard image once in the thread composer"`

#### Scenario: Paste shortcut attaches a clipboard image in the new-thread composer

- **WHEN** the New thread view is open, its composer has focus, the Electron clipboard holds a PNG image, and Cmd/Ctrl+V is sent to the window as native input
- **THEN** the new-thread composer shows exactly one attachment, named `pasted-image.png`, and the composer text stays empty
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:clipboard-paste --grep "paste shortcut attaches a clipboard image once in the new-thread composer"`

### Requirement: Edit > Paste attaches a clipboard image once

When the clipboard holds an image and the composer receives a DOM `paste` event (Edit > Paste, the context menu, or `webContents.paste()`), the image SHALL be attached exactly once to that composer. No text SHALL be inserted.

#### Scenario: Edit > Paste attaches a clipboard image once in the thread composer

- **WHEN** a thread is open, its composer has focus, the Electron clipboard holds a PNG image, and main calls `webContents.paste()` on the window
- **THEN** once the first attachment is visible, the thread composer shows exactly one attachment, named `image.png`, and the composer text stays empty
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:clipboard-paste --grep "edit paste attaches a clipboard image once in the thread composer" --repeat-each=5`

#### Scenario: Edit > Paste attaches a clipboard image once in the new-thread composer

- **WHEN** the New thread view is open, its composer has focus, the Electron clipboard holds a PNG image, and main calls `webContents.paste()` on the window
- **THEN** once the first attachment is visible, the new-thread composer shows exactly one attachment, named `image.png`, and the composer text stays empty
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:clipboard-paste --grep "edit paste attaches a clipboard image once in the new-thread composer" --repeat-each=5`

### Requirement: The paste shortcut pastes clipboard text

When the clipboard holds only text and the user presses Cmd/Ctrl+V in a composer, the composer SHALL insert the text and attach nothing.

#### Scenario: Paste shortcut pastes clipboard text in the thread composer

- **WHEN** a thread is open, its composer has focus, the Electron clipboard holds the text `pasted clipboard text`, and the user presses Cmd/Ctrl+V in the composer
- **THEN** the composer text is `pasted clipboard text` and the composer shows no attachment
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:clipboard-paste --grep "paste shortcut pastes clipboard text in the thread composer"`
