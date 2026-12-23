## ADDED Requirements

### Requirement: A removed view's disposal error reaches the view owner

When a thread publishes its views again without a view whose backend host is active, the runtime disposes that host at once. If that disposal fails, the runtime SHALL keep the error. Main's next `views.dispose` request for that view SHALL reject with it, so that the desktop view owner reports it through its `onDiagnostic` callback. A failed disposal SHALL NOT keep the removed view, its connections or the other removed views alive.

#### Scenario: One failed disposer is reported and does not hold back the other view

- **GIVEN** a view owner joined to a runtime view host, with two active views, one of which has a backend disposer that throws "fixture disposal failed"
- **WHEN** the thread publishes the same generation again with no views
- **THEN** no view is listed, the other view's connection is unavailable, its backend is disposed once, and the owner's `onDiagnostic` receives "fixture disposal failed"
- **Verified by:** `pnpm --filter @pi-gui/pi-sdk-driver build && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/extension-view-owner.spec.ts -g "one failed disposer cannot retain another removed view or its connections"`
