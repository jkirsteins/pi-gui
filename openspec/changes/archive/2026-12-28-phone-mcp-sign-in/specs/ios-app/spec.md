## ADDED Requirements

### Requirement: The thread screen shows the MCP card

The thread screen SHALL draw the view model's MCP card above the message box, and above the read-only box in a read-only thread, with the accessibility identifiers `mcp-card-heading`, `mcp-card-status`, `mcp-card-message`, `mcp-card-sign-in`, `mcp-card-check-again` and `mcp-card-skip`. A part the view model does not have SHALL not show.

#### Scenario: The simulator app continues a helper's run without the server

- **WHEN** a pi-gui desktop in e2e test mode with phone access on a local relay has a thread "Lead" with a read-only helper whose run waits for server "srv", which needs sign-in, and the app on a new simulator pairs with it and opens the helper
- **THEN** within 120 seconds the app shows `mcp-card-heading` `Waiting for MCP server "srv"`, "Sign in" and "Continue without it", and the read-only box
- **WHEN** the app taps "Continue without it"
- **THEN** the MCP card goes away, the helper's run ends with the model's answer, and the server got no tool call
- **AND** the XCUITest run exits with code 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app continues a helper's run without an MCP server"`

### Requirement: The sign-in page opens in the app and its redirect is caught on the phone

The app SHALL open the sign-in link in a system sign-in page inside the app. While the page is open, and only then, it SHALL listen on the phone's own loopback address of the redirect. It SHALL take only a GET of exactly the redirect's path that has a `state` and a `code` or an `error`, and SHALL then close the page. It SHALL report exactly one result: the full redirect URL, that the user closed the page, or that it could not open. It SHALL NOT log the URL.

#### Scenario: The app catches the redirect of a sign-in page

- **WHEN** the test itself serves a sign-in page over plain HTTP on `127.0.0.1`, whose "Approve" link goes to the redirect address with `code=c0de&state=s1`, and the app, in a simulator with the debug seam for the sign-in page, opens the page with the redirect address `http://127.0.0.1:<port>/callback` and the test taps "Approve"
- **THEN** the page closes and the app reports `http://127.0.0.1:<port>/callback?code=c0de&state=s1`
- **AND** the same holds for `http://localhost:<port>/cb/x` and for `http://[::1]:<port>/callback`
- **AND** the same holds when the app is in the background for 45 seconds between opening the page and the tap
- **AND** after each result a connection to the redirect's port is refused
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/SignInPageTests/testTheAppCatchesTheRedirect`

#### Scenario: Closing the page or another request catches nothing

- **WHEN** the page is open as above and the test sends `GET /favicon.ico`, `GET /callback` with no query and `POST /callback?code=c0de&state=s1` to the redirect's port
- **THEN** each gets 404, the page stays open and no result is reported
- **WHEN** the test then taps the page's Cancel button
- **THEN** the app reports that the page was closed, once
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/SignInPageTests/testClosingThePageCatchesNothing`
