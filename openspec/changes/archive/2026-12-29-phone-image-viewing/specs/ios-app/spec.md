## ADDED Requirements

### Requirement: The app keeps images in files and knows how far they are

The app SHALL write an image's pieces to one temporary file and know the received part of its total. The files SHALL go when the thread closes and when the app starts. A named image SHALL take no room until its first piece or its size is there, and none when it fails.

#### Scenario: Pieces become a file and a progress value

- **WHEN** the image store gets the pieces of a PNG of 100000 bytes at the offsets 0 and 48000, then a piece at offset 0 again and the rest from there
- **THEN** its progress is 0.48, then 0.96, then 0.48 and then none, the file holds exactly the PNG, and the store shows the picture only after the last piece
- **WHEN** the store is told that the thread closed
- **THEN** the file is gone
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/ImageFilesTests/testPiecesBecomeAFileAndAProgressValue`

### Requirement: Animated images play without holding their frames

The app SHALL play GIF, animated WebP and animated PNG images from their file, one frame at a time, while they are on screen, and SHALL show the first frame when the system's setting for animated images is off.

#### Scenario: A large GIF plays in little memory

- **WHEN** the test makes a GIF of 60 different frames of 1200 by 900 pixels and shows it for 3 seconds in the app's animated image view
- **THEN** the view showed at least 5 different frames, and the memory footprint of the process grew by less than 80 MB
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/AnimatedImageTests/testALargeGifPlaysInLittleMemory`

### Requirement: The app shows an image's progress and opens it full screen

While an image loads, its placeholder SHALL show the received part as a bar and as text, in the transcript and in the viewer. A tap on an image of the transcript SHALL open it full screen, with Close, zoom by pinch and double tap, and a swipe to the next and the previous image. An image that waits for a tap SHALL show its size and "Tap to load" in the transcript and in the viewer, and the tap SHALL load it.

#### Scenario: The phone shows a large image's progress after a tap, and shows and swipes the thread's images

- **WHEN** a simulator is paired with a real desktop whose thread Alpha holds an old message with `<dir>/first.png` in its text, replies long enough that this message is not in the first page, a reply with `![Second](<dir>/second.png)`, a reply that names a GIF of exactly 5000000 bytes by its path, and a message with the attachment `last.png`
- **AND** the test holds the desktop's reads of the GIF from byte 1975500 on
- **THEN** the GIF's placeholder in the transcript reads its size and "Tap to load"
- **WHEN** the user taps it
- **THEN** the bar on the placeholder is at 40% and its text reads "2.0 of 5.0 MB"
- **WHEN** the user taps `last.png`
- **THEN** it shows full screen, a pinch makes it larger, and with the zoom undone a swipe shows the GIF's placeholder in the viewer, with its bar at 40% and the text "2.0 of 5.0 MB"
- **WHEN** the test moves the hold to byte 3975500, and then ends it
- **THEN** the bar in the viewer goes to 80% and its text to "4.0 of 5.0 MB", and then the GIF shows there
- **AND** two more swipes show `second.png` and `first.png`, one after the other
- **WHEN** a new reply with an image arrives while `first.png` shows
- **THEN** `first.png` still shows, and Close goes back to the transcript
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app shows a large image's progress after a tap, and shows and swipes the thread's images"`
