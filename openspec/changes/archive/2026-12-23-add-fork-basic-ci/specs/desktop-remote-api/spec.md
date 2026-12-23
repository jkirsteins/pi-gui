## MODIFIED Requirements

### Requirement: The desktop sends a project's icon in pages

An `image_request` with a `project_icon` source SHALL be answered whether or not a thread is open. When the project's stored icon has the requested version, main SHALL send its bytes in `image_page` pages like other images. Main SHALL send only bytes whose stored icon hashes to the requested version. A PNG icon SHALL go as stored. On macOS an SVG icon SHALL go as a PNG of at most 128 pixels per side. Elsewhere an SVG icon, and any other request, SHALL get `image_missing`.

#### Scenario: A project's icon is sent in pages and an SVG icon goes as PNG

- **WHEN** the project icon handler gets a state where P1's stored icon is a PNG of 100000 bytes, P2's stored icon is a 64 by 64 SVG of one red square, each named with its version `iconFileVersion(id, storedBytes)` (V1 and V2), and P3 has no icon
- **AND** the phone asks for P1's icon V1 from offset 0 and then from each next offset until it has every byte, with attempt 7 and thread ""
- **THEN** every answer is an `image_page` with thread "", P1's `project_icon` source and attempt 7, the pages join to the stored 100000 bytes, and every answer is at most 65519 bytes as UTF-8 JSON
- **WHEN** the phone asks for P2's icon V2 from offset 0
- **THEN** on macOS the joined pages are a PNG image of 64 by 64 pixels whose first pixel is red, and on other platforms the answer is `image_missing` with thread "", P2's source, offset 0 and attempt 7
- **WHEN** P2's stored icon and the state's version are instead those of an SVG of one red square declaring 30000 by 30000 pixels, and the phone asks for that version from offset 0
- **THEN** within 3 seconds it gets an answer: on macOS an `image_page` whose joined pages are a PNG image whose longer side is 128 pixels, and on other platforms `image_missing`
- **WHEN** the phone asks for P1's icon with the version "old", for P3's icon, for the project "nope", and for P1's icon V1 at offset 100000
- **AND** the state still names V1 but P1's stored icon was replaced by another PNG of 100000 bytes before the read, and the phone asks for V1 from offset 0
- **THEN** each gets `image_missing` with its thread, source, offset and attempt
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-icons.spec.ts -g "a project's icon is sent in pages and an svg icon goes as png"`
