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
    pub fn new() -> Self {
        Self::default()
    }

    pub fn add_pairing(&mut self, secret: PairingSecret, expires_at_ms: u64) {
        self.pairings.push(PendingPairing {
            secret,
            expires_at_ms,
        });
    }

    pub fn revoke(&mut self, key: &PublicKey) {
        self.known.remove(key);
        self.revoked.insert(*key);
    }

    pub fn is_known(&self, key: &PublicKey) -> bool {
        self.known.contains(key)
    }

    pub fn is_revoked(&self, key: &PublicKey) -> bool {
        self.revoked.contains(key)
    }

    pub(crate) fn drop_expired(&mut self, now_ms: u64) {
        self.pairings.retain(|p| now_ms < p.expires_at_ms);
    }

    pub(crate) fn take_pairing(&mut self, secret: &PairingSecret) -> bool {
        let found = self
            .pairings
            .iter()
            .position(|p| bool::from(p.secret.0.ct_eq(&secret.0)));
        match found {
            Some(index) => {
                self.pairings.remove(index);
                true
            }
            None => false,
        }
    }

    pub(crate) fn add_known(&mut self, key: PublicKey) {
        self.known.insert(key);
    }
}
