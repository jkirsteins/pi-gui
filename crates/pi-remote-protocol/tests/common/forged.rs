use curve25519_dalek::{edwards::CompressedEdwardsY, montgomery::MontgomeryPoint};
use pi_remote_protocol::*;
use snow::params::{CipherChoice, DHChoice, HashChoice};
use snow::resolvers::{CryptoResolver, DefaultResolver};
use snow::types::{Cipher, Dh, Hash, Random};

/// The key plus the order-2 point: a different canonical encoding of the same identity.
pub fn torsion_twin(key: [u8; 32]) -> [u8; 32] {
    let mut y = [0xffu8; 32];
    y[0] = 0xec;
    y[31] = 0x7f;
    let order_two = CompressedEdwardsY(y).decompress().unwrap();
    let point = MontgomeryPoint(key).to_edwards(0).unwrap();
    (point + order_two).to_montgomery().to_bytes()
}

struct ForgedDh {
    inner: Box<dyn Dh>,
    forged: bool,
    forged_public: [u8; 32],
    zero_static_dh: bool,
}

impl Dh for ForgedDh {
    fn name(&self) -> &'static str {
        self.inner.name()
    }
    fn pub_len(&self) -> usize {
        self.inner.pub_len()
    }
    fn priv_len(&self) -> usize {
        self.inner.priv_len()
    }
    fn set(&mut self, privkey: &[u8]) {
        self.forged = true;
        self.inner.set(privkey);
    }
    fn generate(&mut self, rng: &mut dyn Random) -> Result<(), snow::Error> {
        self.forged = false;
        self.inner.generate(rng)
    }
    fn pubkey(&self) -> &[u8] {
        if self.forged {
            &self.forged_public
        } else {
            self.inner.pubkey()
        }
    }
    fn privkey(&self) -> &[u8] {
        self.inner.privkey()
    }
    fn dh(&self, pubkey: &[u8], out: &mut [u8]) -> Result<(), snow::Error> {
        if self.forged && self.zero_static_dh {
            out[..32].fill(0);
            return Ok(());
        }
        self.inner.dh(pubkey, out)
    }
}

struct FillRandom(u8);

impl Random for FillRandom {
    fn try_fill_bytes(&mut self, dest: &mut [u8]) -> Result<(), snow::Error> {
        dest.fill(self.0);
        Ok(())
    }
}

struct ForgedResolver {
    forged_public: [u8; 32],
    zero_static_dh: bool,
    seed: u8,
}

impl CryptoResolver for ForgedResolver {
    fn resolve_rng(&self) -> Option<Box<dyn Random>> {
        Some(Box::new(FillRandom(self.seed)))
    }
    fn resolve_dh(&self, choice: &DHChoice) -> Option<Box<dyn Dh>> {
        Some(Box::new(ForgedDh {
            inner: DefaultResolver.resolve_dh(choice)?,
            forged: false,
            forged_public: self.forged_public,
            zero_static_dh: self.zero_static_dh,
        }))
    }
    fn resolve_hash(&self, choice: &HashChoice) -> Option<Box<dyn Hash>> {
        DefaultResolver.resolve_hash(choice)
    }
    fn resolve_cipher(&self, choice: &CipherChoice) -> Option<Box<dyn Cipher>> {
        DefaultResolver.resolve_cipher(choice)
    }
}

/// A first message that carries `forged_public` as the phone's static key.
pub fn forged_first(
    private: [u8; 32],
    forged_public: [u8; 32],
    zero_static_dh: bool,
    desktop: &PublicKey,
    secret: Option<&PairingSecret>,
    seed: u8,
) -> Vec<u8> {
    let resolver = ForgedResolver {
        forged_public,
        zero_static_dh,
        seed,
    };
    let mut state = snow::Builder::with_resolver(
        "Noise_IK_25519_ChaChaPoly_BLAKE2s".parse().unwrap(),
        Box::new(resolver),
    )
    .local_private_key(&private)
    .unwrap()
    .remote_public_key(&desktop.0)
    .unwrap()
    .prologue(b"pi-remote-protocol")
    .unwrap()
    .build_initiator()
    .unwrap();
    let hello = Hello {
        versions: SUPPORTED_VERSIONS,
        pairing_secret: secret.map(|s| data_encoding::BASE64URL_NOPAD.encode(&s.0)),
        name: None,
    };
    let mut out = vec![0u8; 65535];
    let n = state
        .write_message(&serde_json::to_vec(&hello).unwrap(), &mut out)
        .unwrap();
    out.truncate(n);
    out
}
