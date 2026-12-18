## ADDED Requirements

### Requirement: Picked photos and files become attachments of the types the desktop accepts

The app SHALL turn every pick into an attachment in plain Swift code. A PNG, JPEG, GIF or WebP image SHALL keep its bytes and name. Any other image, such as HEIC, and every camera shot SHALL become a JPEG with the extension `.jpg`. Bytes that are not an image SHALL give no attachment. A picked file SHALL be read up to 25 MB and one byte, so a larger one never fills memory and the core refuses it. A picked file of an image type SHALL go the image way.

#### Scenario: Picks become attachments the desktop accepts

- **WHEN** the attachment reader gets a PNG named "a.png", a JPEG named "b.jpg", a GIF named "c.gif" and the WebP header bytes `RIFF` `00 00 00 00` `WEBP` named "d.webp", all made in the test
- **THEN** each becomes an image attachment with the same name and exactly the same bytes
- **WHEN** it gets an 8 by 6 HEIC image named "IMG_1.HEIC", made in the test with ImageIO
- **THEN** it becomes an image attachment named "IMG_1.jpg" whose bytes start with `FF D8 FF` and decode to an 8 by 6 image
- **WHEN** it gets the bytes "not an image" as an image
- **THEN** it gives no attachment
- **WHEN** it gets a 4 by 3 camera shot
- **THEN** it becomes an image attachment named "Photo.jpg" whose bytes start with `FF D8 FF`
- **WHEN** it reads the temporary files "notes.txt" of 10 bytes, "big.bin" of 26214500 bytes and "shot.heic" holding an 8 by 6 HEIC image
- **THEN** "notes.txt" becomes a file attachment with its 10 bytes, "big.bin" becomes a file attachment with exactly its first 26214401 bytes, and "shot.heic" becomes an image attachment named "shot.jpg" whose bytes start with `FF D8 FF`
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/AttachmentReaderTests/testPicksBecomeAttachmentsTheDesktopAccepts`

### Requirement: The composer shows its attachments, the attach menu and the upload progress

The composer SHALL show each image attachment as a thumbnail and each file as a chip with its name and size, each with a remove button of at least 44 by 44 points. When the core allows attachments, the attach button SHALL open a menu with "Photo Library", "Choose File" and, on a device with a camera, "Take Photo". While an upload runs, the composer SHALL show "Uploading <current> of <count> - <percent>%".

#### Scenario: The composer draws attachments with remove buttons, the attach menu and the upload progress

- **WHEN** the demo starts with `PI_TEST_COMPOSER` set to "attachments", which shows an image attachment 1 "photo.jpg" of 1000 bytes and a file attachment 2 "notes.txt" of 2048 bytes and allows attachments, and the user opens the thread `demo-3`
- **THEN** the composer shows `attachment-1` labelled "photo.jpg" and `attachment-2` whose label holds "notes.txt" and "2 KB"
- **AND** `attachment-remove-1` and `attachment-remove-2` are hittable, labelled "Remove photo.jpg" and "Remove notes.txt", and at least 43.5 by 43.5 points
- **AND** the send button is enabled while the text field is empty
- **WHEN** the user taps `composer-attach`
- **THEN** the buttons "Photo Library" and "Choose File" show
- **WHEN** the app starts again with `PI_TEST_COMPOSER` set to "uploading", which shows upload 1 of 2 at 47 percent, and the user opens `demo-3`
- **THEN** `composer-upload` shows with the label "Uploading 1 of 2 - 47%", and the send button is not enabled
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testComposerShowsAttachmentsAndUploadProgress`
