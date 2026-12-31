## ADDED Requirements

### Requirement: The attach panel shows the latest photos

The + button of the New thread sheet and of the thread composer SHALL open a panel. The panel SHALL show a row of the latest photos, images only, above the options Photo Library, Take Photo and Choose File. Take Photo SHALL show only on a device with a camera. One tap on a photo in the row SHALL attach that photo and close the panel. The app SHALL NOT ask for access to the photo library. Each option SHALL close the panel and open its own picker or the camera.

#### Scenario: One tap in the New thread sheet attaches a recent photo

- **WHEN** the user taps + in the New thread sheet, on a simulator that has photos
- **THEN** the panel shows at least one photo, and the photo is above "Photo Library", which is above "Choose File"
- **WHEN** the user taps the first photo
- **THEN** the panel closes and the sheet shows one image attachment
- **AND** the system showed no permission question

#### Scenario: One tap in a thread attaches a recent photo, also a second time

- **WHEN** the user opens a thread, taps the message box so that the keyboard shows, taps +, and taps the first photo in the row
- **THEN** the panel closes and the composer shows one image attachment
- **WHEN** the user taps + again and taps the same photo
- **THEN** the panel closes and the composer shows two image attachments

#### Scenario: Photo Library and Choose File still open their pickers

- **WHEN** the user taps + in the New thread sheet and then taps "Photo Library"
- **THEN** the panel closes and the full photo picker opens
- **WHEN** the user closes the picker, taps + and then taps "Choose File"
- **THEN** the panel closes and the file picker opens
