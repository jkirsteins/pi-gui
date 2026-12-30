use curve25519_dalek::montgomery::MontgomeryPoint;
use data_encoding::BASE64URL_NOPAD;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use sha2::{Digest, Sha256};
use snow::params::DHChoice;
use snow::resolvers::{CryptoResolver, DefaultResolver};

const FIELD_PRIME: [u8; 32] = {
    let mut p = [0xff; 32];
    p[0] = 0xed;
    p[31] = 0x7f;
    p
};

/// True for the canonical encoding of a point in the prime-order subgroup, the only keys an honest peer sends.
pub(crate) fn is_valid_public_key(bytes: &[u8]) -> bool {
    let Ok(bytes) = <[u8; 32]>::try_from(bytes) else {
        return false;
    };
    let canonical = bytes
        .iter()
        .rev()
        .zip(FIELD_PRIME.iter().rev())
        .find(|(a, p)| a != p)
        .is_some_and(|(a, p)| a < p);
    canonical
        && MontgomeryPoint(bytes)
            .to_edwards(0)
            .is_some_and(|point| point.is_torsion_free())
}

fn serialize_bytes<S: Serializer>(bytes: &[u8], s: S) -> Result<S::Ok, S::Error> {
    s.serialize_str(&BASE64URL_NOPAD.encode(bytes))
}

fn deserialize_bytes<'de, D: Deserializer<'de>, const N: usize>(d: D) -> Result<[u8; N], D::Error> {
    let text = String::deserialize(d)?;
    let bytes = BASE64URL_NOPAD
        .decode(text.as_bytes())
        .map_err(serde::de::Error::custom)?;
    bytes
        .try_into()
        .map_err(|_| serde::de::Error::custom("wrong length"))
}

/// A Curve25519 public key.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct PublicKey(pub [u8; 32]);

/// A one-time pairing secret.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct PairingSecret(pub [u8; 16]);

impl PairingSecret {
    /// The phone's relay id for this secret: the first 16 bytes of
    /// SHA-256("pi-remote-phone-id-v1\n" || secret), unpadded base64url.
    #[must_use]
    pub fn phone_id(&self) -> String {
        let mut hash = Sha256::new();
        hash.update(b"pi-remote-phone-id-v1\n");
        hash.update(self.0);
        BASE64URL_NOPAD.encode(&hash.finalize()[..16])
    }
}

impl Serialize for PublicKey {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        serialize_bytes(&self.0, s)
    }
}

impl<'de> Deserialize<'de> for PublicKey {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        deserialize_bytes(d).map(PublicKey)
    }
}

impl Serialize for PairingSecret {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        serialize_bytes(&self.0, s)
    }
}

impl<'de> Deserialize<'de> for PairingSecret {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        deserialize_bytes(d).map(PairingSecret)
    }
}

/// A static Curve25519 key pair made from caller-supplied private key bytes.
#[derive(Clone)]
pub struct StaticKeypair {
    /// The public key.
    pub public: PublicKey,
    private: [u8; 32],
}

impl std::fmt::Debug for StaticKeypair {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("StaticKeypair")
            .field("public", &self.public)
            .finish_non_exhaustive()
    }
}

impl StaticKeypair {
    /// Builds a key pair from its private key.
    ///
    /// # Panics
    ///
    /// Never in practice: the `curve25519` feature is always enabled and its keys have 32 bytes.
    #[must_use]
    pub fn from_private(private: [u8; 32]) -> Self {
        let mut dh = DefaultResolver
            .resolve_dh(&DHChoice::Curve25519)
            .expect("the curve25519 feature is enabled");
        dh.set(&private);
        let public = dh
            .pubkey()
            .try_into()
            .expect("a curve25519 key has 32 bytes");
        Self {
            public: PublicKey(public),
            private,
        }
    }

    /// Returns the private key.
    #[must_use]
    pub fn private_bytes(&self) -> [u8; 32] {
        self.private
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use curve25519_dalek::edwards::CompressedEdwardsY;

    #[test]
    fn only_canonical_prime_order_keys_are_valid() {
        let key = StaticKeypair::from_private([7; 32]).public.0;
        assert!(is_valid_public_key(&key));
        assert!(!is_valid_public_key(&[0; 32]));
        let mut high_bit = key;
        high_bit[31] |= 0x80;
        assert!(!is_valid_public_key(&high_bit));
        assert!(!is_valid_public_key(&torsion_twin(key)));
        assert!(!is_valid_public_key(&FIELD_PRIME));
    }

    fn torsion_twin(key: [u8; 32]) -> [u8; 32] {
        let mut y = [0xffu8; 32];
        y[0] = 0xec;
        y[31] = 0x7f;
        let order_two = CompressedEdwardsY(y).decompress().unwrap();
        let point = MontgomeryPoint(key).to_edwards(0).unwrap();
        (point + order_two).to_montgomery().to_bytes()
    }
}
