use crate::keys::{PairingSecret, PublicKey};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use subtle::ConstantTimeEq;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct PendingPairing {
    secret: PairingSecret,
    expires_at_ms: u64,
}

/// The desktop's known and revoked device keys and outstanding pairing secrets.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct DeviceRegistry {
    known: BTreeSet<PublicKey>,
    revoked: BTreeSet<PublicKey>,
    pairings: Vec<PendingPairing>,
}

impl DeviceRegistry {
    /// Makes an empty registry.
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// Allows one pairing with the secret until the expiry time.
    pub fn add_pairing(&mut self, secret: PairingSecret, expires_at_ms: u64) {
        self.pairings.push(PendingPairing {
            secret,
            expires_at_ms,
        });
    }

    /// Removes the pending secrets whose phone id is `phone_id`. True when one was removed.
    pub fn cancel_pairing(&mut self, phone_id: &str) -> bool {
        let before = self.pairings.len();
        self.pairings.retain(|p| p.secret.phone_id() != phone_id);
        self.pairings.len() != before
    }

    /// Removes every pending secret.
    pub fn clear_pairings(&mut self) {
        self.pairings.clear();
    }

    /// Revokes a device.
    pub fn revoke(&mut self, key: &PublicKey) {
        self.known.remove(key);
        self.revoked.insert(*key);
    }

    /// Returns the devices that are paired.
    #[must_use]
    pub fn known_devices(&self) -> Vec<PublicKey> {
        self.known.iter().copied().collect()
    }

    /// Tells whether the device is paired.
    #[must_use]
    pub fn is_known(&self, key: &PublicKey) -> bool {
        self.known.contains(key)
    }

    /// Tells whether the device was revoked.
    #[must_use]
    pub fn is_revoked(&self, key: &PublicKey) -> bool {
        self.revoked.contains(key)
    }

    pub(crate) fn drop_expired(&mut self, now_ms: u64) {
        self.pairings.retain(|p| now_ms < p.expires_at_ms);
    }

    pub(crate) fn take_pairing(&mut self, secret: &PairingSecret) -> bool {
        let before = self.pairings.len();
        self.pairings
            .retain(|p| !bool::from(p.secret.0.ct_eq(&secret.0)));
        self.pairings.len() < before
    }

    pub(crate) fn add_known(&mut self, key: PublicKey) {
        self.known.insert(key);
    }
}
