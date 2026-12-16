## MODIFIED Requirements

### Requirement: Revoking a phone cuts it off at once and refuses it from then on

Revoking a device SHALL revoke its key and clear it as the paired or the awaiting phone. When it holds the current session, the bridge SHALL drop the session and reconnect at once, so the phone is refused. A new phone that pairs while another phone awaits confirmation SHALL revoke the one that waited. Revoking the awaiting phone while another phone is paired SHALL also revoke the paired phone.

#### Scenario: A revoked phone is cut off and refused, and a newer awaiting phone revokes the older one

- **WHEN** paired phone A has an open session and its first frame decrypted, main sends `revoke` for A, then main sends a message, the new connection gets `ready`, and A sends a new first handshake message without a secret
- **AND** phone B pairs and awaits confirmation, and main sends `revoke` for B
- **AND** phone C pairs and awaits confirmation, the relay sends `phone-left`, and phone D pairs with another secret
- **AND** main sends `confirm` for D, phone E pairs with another secret and awaits confirmation, and main sends `revoke` for E
- **THEN** on A's revoke the bridge reports A disconnected, closes the current connection and asks for a new connection in the same step, and its saved phones have no paired phone and A revoked
- **AND** main's message gives no frame, and A's new handshake gets a refused reply and opens no session
- **AND** on B's revoke the bridge closes the current connection and asks for a new one, reports nothing about B being connected, and its saved phones have no awaiting phone and B revoked
- **AND** after D pairs, D is the awaiting phone and C is revoked
- **AND** on E's revoke the outputs hold a text that parses as `{"type":"drop","phone":"<id of E's secret>"}`, the saved phones have no paired phone and no awaiting phone, D and E are revoked, and D's next handshake gets a refused reply
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_revoked_phone_is_cut_off_and_refused`
