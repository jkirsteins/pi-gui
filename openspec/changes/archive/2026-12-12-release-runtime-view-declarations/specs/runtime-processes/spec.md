## ADDED Requirements

### Requirement: The runtime releases extension view declarations it no longer needs

The runtime process SHALL hold no reference to an extension view declaration or its backend after the view is unregistered, after its thread's extensions reload, or after its generation is invalidated. Releasing a declaration SHALL dispose the backend host built from it. Activating a released declaration SHALL fail with the error "Desktop view declaration is unknown".

#### Scenario: Unregistering a view releases its declaration and backend

- **GIVEN** a runtime view host where one thread published views A and B in one generation, and B's backend host is active
- **WHEN** the thread publishes the same generation again with only view A
- **THEN** B's backend host is disposed, B's declaration is garbage collected, activating B fails with "Desktop view declaration is unknown", and A can still be activated
- **Verified by:** `pnpm --dir packages/pi-sdk-driver exec tsc -p tsconfig.json && node --test --test-name-pattern "unregistering a view releases its declaration and backend" packages/pi-sdk-driver/test/runtime-view-host.test.mts`

#### Scenario: Repeated reloads do not grow the held declarations

- **GIVEN** a runtime view host in one family process
- **WHEN** one thread reloads 20 times, each time publishing one view under a new generation and activating its backend, once with an invalidation before each new generation and once without it
- **THEN** in both runs only the latest declaration is still alive after garbage collection, and the 19 older backend hosts are disposed
- **Verified by:** `pnpm --dir packages/pi-sdk-driver exec tsc -p tsconfig.json && node --test --test-name-pattern "repeated reloads do not grow the held declarations" packages/pi-sdk-driver/test/runtime-view-host.test.mts`

#### Scenario: Invalidating a generation releases its declarations

- **GIVEN** a runtime view host where two threads each published one view under their own generation, and both backends are active
- **WHEN** the first thread's generation is invalidated
- **THEN** the first thread's declaration is garbage collected and activating it fails with "Desktop view declaration is unknown", while the second thread's view can still be activated
- **Verified by:** `pnpm --dir packages/pi-sdk-driver exec tsc -p tsconfig.json && node --test --test-name-pattern "invalidating a generation releases its declarations" packages/pi-sdk-driver/test/runtime-view-host.test.mts`
