## MODIFIED Requirements

### Requirement: The desktop sends the open thread's images in pages and refuses all others

The desktop SHALL answer an `image_request` for the subscribed thread with pages of the image, each message at most 65519 bytes, or with `image_missing`. It SHALL send only an image attachment of a projected user entry, or a local image file that the open thread's projected text names, and only when it starts with a PNG, JPEG, GIF or WebP signature. To a phone below protocol version 18 it SHALL send the original bytes, and only of an image of at most 4194304 bytes.

#### Scenario: Image requests get pages of the open thread's images and image_missing for everything else

- **WHEN** a phone view with a phone at protocol version 17 is subscribed to thread T, whose user entry 0 has a 150000-byte PNG attachment, whose assistant entry 1 names, as markdown images, a 100000-byte PNG file `shot.png`, a 5000000-byte PNG file `big.png`, a text file `fake.png`, a folder `folder.png` and a missing `gone.png`, all in a temporary folder, and whose open question record's section names a 2000-byte JPEG file `note.jpg` in that folder
- **AND** the phone sends `image_request` for attachment 0 of entry 0, the file `shot.png` and the file `note.jpg`, each from offset 0 and then from each next offset until `total`
- **AND** the phone sends `image_request` for attachment 0 of entry 1, attachment 1 of entry 0, the files `big.png`, `fake.png`, `folder.png` and `gone.png`, a PNG file `other.png` in that folder that no entry names, the path `//host/share/x.png`, `shot.png` from an offset past its size, and `shot.png` for another thread
- **THEN** the pages of each of the first three images join to exactly its bytes, each page's `total` is that byte count, and each page message is at most 65519 bytes as UTF-8 JSON
- **AND** every request of the second group gets one `image_missing` naming the same image, except the request for another thread, which gets no answer
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-images.spec.ts -g "image requests get pages of the open thread's images and image_missing for everything else"`

## ADDED Requirements

### Requirement: A phone from version 18 gets a phone-sized copy of a still image

To a phone at protocol version 18 or later, a desktop on macOS SHALL send a still image as a HEIC copy whose short side is at most 1320 pixels, never enlarged, with its orientation and transparency kept. It SHALL send the original when the original is animated, fits one page, or is not larger than the copy, when the copy fails or takes over 10 seconds, and on every other platform.

#### Scenario: Still images go as smaller copies and animated images go unchanged

- **WHEN** a phone at version 18 fetches these files that the open thread names: a 3024 by 1898 PNG of text and shapes over 100 KB, a 2000 by 1500 JPEG with EXIF orientation 6 over 100 KB, an 800 by 600 PNG over 100 KB with transparent pixels, a GIF, an animated WebP and an animated PNG of over 100 KB each, a 20000-byte PNG, and a 1800 by 1200 JPEG of noise saved at quality 5, whose copy is larger than it
- **THEN** on macOS the first three are HEIC files smaller than their originals: the first is 2103 by 1320, the second has a short side of 1320 and orientation 6, and the third is 800 by 600 and has transparency
- **AND** the other five are byte for byte the originals, and on another platform all eight are
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-image-copy.spec.ts -g "still images go as smaller copies and animated images go unchanged"`

### Requirement: A phone from version 18 gets a large image only when it asks for it

To a phone at protocol version 18 or later, an image with more than 4194304 bytes to send SHALL be answered with one empty page and its `total`, unless the request has `large`. With `large` the desktop SHALL send it in pages, reading only the bytes of each page. Every page of an image except the last SHALL hold the same number of bytes.

#### Scenario: A large image sends its size first and its pages when asked

- **WHEN** a phone at version 18 asks, from offset 0 and without `large`, for a 5000000-byte GIF and for a 3 GiB sparse file that starts with a GIF signature, both named by the open thread
- **THEN** each answer is one `image_page` at offset 0 with empty data and that file's size as `total`
- **WHEN** it asks for the 5000000-byte GIF with `large` from offset 0 and from each next offset, and for one page of the sparse file with `large` at offset 3000000000
- **THEN** the pages of the first join to its bytes and all but the last hold the same number of bytes, and the sparse file's page arrives within 2 seconds
- **WHEN** it asks with `large` for a 5000000-byte GIF that the thread does not name
- **THEN** it gets `image_missing`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-images.spec.ts -g "a large image sends its size first and its pages when asked"`

### Requirement: Image pages are paced and do not hold up other messages

The desktop SHALL answer the requests for one image in the order they came. It SHALL send at most 32 image pages at once and then at most 30 a second. Other messages SHALL NOT wait for image pages.

#### Scenario: Forty page requests are answered in order while a state change goes out at once

- **WHEN** a phone at version 18 sends 40 requests for 40 pages of one image at once, on a controlled clock, and the open thread changes right after the first answers went out
- **THEN** 32 pages go out at once, in the order asked, the state change goes out before the other 8, and those 8 go out in order at most 30 a second
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-images.spec.ts -g "forty page requests are answered in order while a state change goes out at once"`
