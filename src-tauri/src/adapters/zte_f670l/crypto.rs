use aes::Aes256;
use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64;
use cbc::cipher::block_padding::NoPadding;
use cbc::cipher::{BlockDecryptMut, BlockEncryptMut, KeyIvInit};
use rand::Rng;
use rand::rngs::OsRng;
use rsa::pkcs8::DecodePublicKey;
use rsa::{Pkcs1v15Encrypt, RsaPublicKey};
use sha2::{Digest, Sha256};

use crate::error::RouterError;

type Aes256CbcEnc = cbc::Encryptor<Aes256>;
type Aes256CbcDec = cbc::Decryptor<Aes256>;

/// Standard 2048-bit RSA public key embedded in PLDT ZTE F670L web UI JS (`asyEncode`).
///
/// Used by ZTE firmware to wrap ephemeral AES key/IV pairs (`encode=...`) on `setEncode` POSTs
/// and to sign POST body SHA-256 digests in the `Check` HTTP header (`commConf.IntegCheck`).
const DEFAULT_ZTE_RSA_PUBKEY_PEM: &str = "-----BEGIN PUBLIC KEY-----\n\
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAodPTerkUVCYmv28SOfRV\n\
7UKHVujx/HjCUTAWy9l0L5H0JV0LfDudTdMNPEKloZsNam3YrtEnq6jqMLJV4ASb\n\
1d6axmIgJ636wyTUS99gj4BKs6bQSTUSE8h/QkUYv4gEIt3saMS0pZpd90y6+B/9\n\
hZxZE/RKU8e+zgRqp1/762TB7vcjtjOwXRDEL0w71Jk9i8VUQ59MR1Uj5E8X3WIc\n\
fYSK5RWBkMhfaTRM6ozS9Bqhi40xlSOb3GBxCmliCifOJNLoO9kFoWgAIw5hkSIb\n\
GH+4Csop9Uy8VvmmB+B3ubFLN35qIa5OG5+SDXn4L7FeAA5lRiGxRi8tsWrtew8w\n\
nwIDAQAB\n\
-----END PUBLIC KEY-----";

/// Runtime transport-encoding flags parsed from ZTE's `commConf` JSON object.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct CommConfFlags {
    pub get_encode: bool,
    pub set_encode: bool,
    pub integ_check: bool,
}

impl CommConfFlags {
    /// Plaintext transport configuration for ZTE ISP firmwares that omit `setEncode`/`IntegCheck`.
    pub(super) const fn plaintext() -> Self {
        Self {
            get_encode: false,
            set_encode: false,
            integ_check: false,
        }
    }
}

impl Default for CommConfFlags {
    fn default() -> Self {
        Self {
            get_encode: true,
            set_encode: true,
            integ_check: true,
        }
    }
}

/// Detected shell crypto configuration parsed from a ZTE Lua/XML (`V9+`) portal shell page.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct DetectedShellCrypto {
    pub comm_conf: CommConfFlags,
    pub rsa_pubkey_pem: Option<String>,
}

/// Extracts `getEncode`, `setEncode`, and `IntegCheck` flags from ZTE shell HTML if present.
pub(super) fn extract_comm_conf_flags(html: &str) -> Option<CommConfFlags> {
    let json_str = extract_comm_conf_json(html)?;
    let val: serde_json::Value = serde_json::from_str(json_str).ok()?;

    let defaults = CommConfFlags::default();
    Some(CommConfFlags {
        get_encode: val
            .get("getEncode")
            .and_then(serde_json::Value::as_bool)
            .unwrap_or(defaults.get_encode),
        set_encode: val
            .get("setEncode")
            .and_then(serde_json::Value::as_bool)
            .unwrap_or(defaults.set_encode),
        integ_check: val
            .get("IntegCheck")
            .and_then(serde_json::Value::as_bool)
            .unwrap_or(defaults.integ_check),
    })
}

fn extract_comm_conf_json(html: &str) -> Option<&str> {
    for (open, close) in [
        ("commConf = JSON.parse('", "')"),
        ("commConf=JSON.parse('", "')"),
        ("commConf = JSON.parse(\"", "\")"),
        ("commConf=JSON.parse(\"", "\")"),
    ] {
        if let Some(pos) = html.find(open) {
            let start = pos + open.len();
            if let Some(end) = html[start..].find(close) {
                return Some(&html[start..start + end]);
            }
        }
    }
    None
}

/// Detects whether a ZTE Lua/XML shell HTML page advertises RSA/AES `setEncode` transport
/// encryption or genuinely omits encryption parameters on a plaintext ISP firmware build.
///
/// Security invariant: Always preserves PLDT F670L's full encrypted defaults when `commConf`,
/// an RSA public key, or any encryption markers (`setEncode`/`getEncode`/`IntegCheck`/
/// `asyEncode`/`encryptKey`/`encodeParaValue`) are present, or when `html` is not a recognized
/// ZTE shell document (`None`).
pub(super) fn detect_shell_crypto_config(html: &str) -> Option<DetectedShellCrypto> {
    let rsa_pubkey_pem = extract_rsa_pubkey_pem(html);
    if let Some(comm_conf) = extract_comm_conf_flags(html) {
        return Some(DetectedShellCrypto {
            comm_conf,
            rsa_pubkey_pem,
        });
    }

    let has_crypto_markers = rsa_pubkey_pem.is_some()
        || html.contains("setEncode")
        || html.contains("getEncode")
        || html.contains("IntegCheck")
        || html.contains("asyEncode")
        || html.contains("encryptKey")
        || html.contains("encodeParaValue");

    if has_crypto_markers {
        return Some(DetectedShellCrypto {
            comm_conf: CommConfFlags::default(),
            rsa_pubkey_pem,
        });
    }

    let looks_like_zte_shell = html.contains("_sessionTmpToken")
        || html.contains("_sessionTOKEN")
        || html.contains("_type=menuView")
        || html.contains("_type=menuData")
        || html.contains("_tag=login_entry")
        || html.contains("menuView");

    if looks_like_zte_shell {
        return Some(DetectedShellCrypto {
            comm_conf: CommConfFlags::plaintext(),
            rsa_pubkey_pem: None,
        });
    }

    None
}

/// Returns `true` when a write field (such as `KeyPassphrase`, `Password`, `NewPassword`)
/// must be encrypted with AES-256-CBC + RSA-2048 `encode` key wrapping.
///
/// Preserves PLDT F670L's encrypted write path whenever both `comm_conf.set_encode` is enabled
/// and the router's XML `<encode>` directive marks the field as encrypted.
pub(super) const fn should_encode_write_field(
    comm_conf: CommConfFlags,
    xml_marks_field_encoded: bool,
) -> bool {
    comm_conf.set_encode && xml_marks_field_encoded
}

/// Extracts a PEM-formatted RSA public key from ZTE shell HTML/JS if present.
///
/// Handles JS string literals where newlines are escaped as `\n`.
pub(super) fn extract_rsa_pubkey_pem(html: &str) -> Option<String> {
    const BEGIN: &str = "-----BEGIN PUBLIC KEY-----";
    const END: &str = "-----END PUBLIC KEY-----";

    let start = html.find(BEGIN)?;
    let rest = &html[start..];
    let end_rel = rest.find(END)? + END.len();
    let raw = &rest[..end_rel];
    let normalized = raw.replace("\\r\\n", "\n").replace("\\n", "\n");

    // Validate before accepting a dynamically extracted key.
    RsaPublicKey::from_public_key_pem(&normalized)
        .ok()
        .map(|_| normalized)
}

/// Generates `len` cryptographically random ASCII digits (`'0'..='9'`), matching ZTE's `randomNum(16)`.
pub(super) fn generate_random_digits(len: usize) -> String {
    let mut rng = OsRng;
    let mut out = String::with_capacity(len);
    for _ in 0..len {
        let digit = rng.gen_range(0u8..10u8);
        out.push((b'0' + digit) as char);
    }
    out
}

/// Derives the 32-byte AES-256 key (`SHA256(key)`) and 16-byte CBC IV (`SHA256(iv)[..16]`)
/// matching ZTE's `CryptoJS.SHA256(key)` / `CryptoJS.SHA256(iv)` behavior.
fn derive_aes_key_and_iv(key: &str, iv: &str) -> ([u8; 32], [u8; 16]) {
    let key_hash: [u8; 32] = Sha256::digest(key.as_bytes()).into();
    let iv_hash: [u8; 32] = Sha256::digest(iv.as_bytes()).into();
    let mut iv_bytes = [0u8; 16];
    iv_bytes.copy_from_slice(&iv_hash[..16]);
    (key_hash, iv_bytes)
}

/// Encrypts a field value using ZTE's exact `encodeParaValue(src, key, iv)` algorithm:
/// AES-256-CBC with `ZeroPadding`, key = `SHA256(key)`, IV = `SHA256(iv)[0..16]`, output = Base64.
pub(super) fn encode_para_value(src: &str, key: &str, iv: &str) -> Result<String, RouterError> {
    if src.is_empty() {
        return Ok(String::new());
    }

    let (key_bytes, iv_bytes) = derive_aes_key_and_iv(key, iv);
    let mut buf = src.as_bytes().to_vec();
    let rem = buf.len() % 16;
    if rem != 0 {
        buf.resize(buf.len() + (16 - rem), 0u8);
    }
    let msg_len = buf.len();

    let encryptor = Aes256CbcEnc::new_from_slices(&key_bytes, &iv_bytes).map_err(|_| {
        RouterError::ParseError("Failed to initialize router payload cipher.".into())
    })?;

    let ciphertext = encryptor
        .encrypt_padded_mut::<NoPadding>(&mut buf, msg_len)
        .map_err(|_| RouterError::ParseError("Failed to encrypt router payload field.".into()))?;

    Ok(BASE64.encode(ciphertext))
}

/// Decrypts a field value encoded by ZTE's `decodeParaValue(src, key, iv)` algorithm:
/// Base64 -> AES-256-CBC with `ZeroPadding` unpad -> UTF-8.
///
/// Returns `None` if decoding, decryption, or UTF-8 validation fails.
fn decode_para_value(src: &str, key: &str, iv: &str) -> Option<String> {
    let trimmed = src.trim();
    if trimmed.is_empty() {
        return None;
    }

    let mut buf = BASE64.decode(trimmed).ok()?;
    if buf.is_empty() || !buf.len().is_multiple_of(16) {
        return None;
    }

    let (key_bytes, iv_bytes) = derive_aes_key_and_iv(key, iv);
    let decryptor = Aes256CbcDec::new_from_slices(&key_bytes, &iv_bytes).ok()?;
    let decrypted = decryptor.decrypt_padded_mut::<NoPadding>(&mut buf).ok()?;

    // CryptoJS ZeroPadding strips all trailing 0x00 bytes.
    let unpadded_len = decrypted
        .iter()
        .rposition(|&b| b != 0)
        .map(|idx| idx + 1)
        .unwrap_or(0);
    if unpadded_len == 0 {
        return None;
    }

    let text = std::str::from_utf8(&decrypted[..unpadded_len]).ok()?;
    if text.is_empty() || text == "failed" {
        return None;
    }

    Some(text.to_string())
}

/// Implements ZTE's exact `getDecodeValue(data)` helper:
/// `key = _sessionTmpToken`, `iv = reverse(_sessionTmpToken)`, AES-256-CBC ZeroPadding decrypt.
pub(super) fn decode_get_value(raw: &str, session_token: &str) -> Option<String> {
    if session_token.is_empty() {
        return None;
    }
    let reversed_iv: String = session_token.chars().rev().collect();
    decode_para_value(raw, session_token, &reversed_iv)
}

/// Fallback decoder for firmware variants that Base64-encode `<encode>KeyPassphrase</encode>`
/// directly without AES session wrapping.
///
/// Only succeeds when `raw` is strictly valid standard Base64 whose decoded bytes are non-empty
/// printable ASCII (`0x20..=0x7E`), avoiding accidental corruption of plaintext passphrases.
pub(super) fn try_decode_base64_ascii(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.len() < 4 || !trimmed.len().is_multiple_of(4) {
        return None;
    }

    let bytes = BASE64.decode(trimmed).ok()?;
    if bytes.is_empty() || !bytes.iter().all(|&b| (0x20..=0x7E).contains(&b)) {
        return None;
    }

    String::from_utf8(bytes).ok()
}

/// Encrypts `plaintext` with ZTE's RSA-2048 public key using RSAES-PKCS1-v1_5 and returns Base64,
/// matching `JSEncrypt.encrypt(srcStr)` in ZTE's `asyEncode(srcStr)`.
fn asy_encode(plaintext: &str, pubkey_pem: Option<&str>) -> Result<String, RouterError> {
    let pem = pubkey_pem.unwrap_or(DEFAULT_ZTE_RSA_PUBKEY_PEM);
    let pub_key = RsaPublicKey::from_public_key_pem(pem)
        .map_err(|_| RouterError::ParseError("Failed to parse router RSA public key.".into()))?;

    let mut rng = OsRng;
    let encrypted = pub_key
        .encrypt(&mut rng, Pkcs1v15Encrypt, plaintext.as_bytes())
        .map_err(|_| {
            RouterError::ParseError("Failed to RSA-encrypt router control payload.".into())
        })?;

    Ok(BASE64.encode(encrypted))
}

/// Implements ZTE's `encodeKey(key, iv)` helper: `asyEncode(format!("{key}+{iv}"))`.
pub(super) fn encode_key(
    key: &str,
    iv: &str,
    pubkey_pem: Option<&str>,
) -> Result<String, RouterError> {
    let kv = format!("{key}+{iv}");
    asy_encode(&kv, pubkey_pem)
}

/// Computes the `Check` HTTP header required when `commConf.IntegCheck` is enabled:
/// `asyEncode(hex(SHA256(post_body)))`.
pub(super) fn compute_integrity_check_header(
    post_body: &str,
    pubkey_pem: Option<&str>,
) -> Result<String, RouterError> {
    let digest_hex = hex::encode(Sha256::digest(post_body.as_bytes()));
    asy_encode(&digest_hex, pubkey_pem)
}

/// Encodes a single string matching JavaScript's `encodeURIComponent`.
fn encode_uri_component(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for byte in input.as_bytes() {
        let keep = byte.is_ascii_alphanumeric()
            || matches!(
                byte,
                b'-' | b'_' | b'.' | b'!' | b'~' | b'*' | b'\'' | b'(' | b')'
            );
        if keep {
            out.push(*byte as char);
        } else {
            out.push('%');
            let hi = (byte >> 4) & 0x0F;
            let lo = byte & 0x0F;
            out.push(hex_upper_nibble(hi));
            out.push(hex_upper_nibble(lo));
        }
    }
    out
}

fn hex_upper_nibble(n: u8) -> char {
    match n {
        0..=9 => (b'0' + n) as char,
        10..=15 => (b'A' + (n - 10)) as char,
        _ => '0',
    }
}

/// Builds a `key=value&...` POST body matching ZTE's `InitialPostData` (`encodeURIComponent`),
/// ensuring the `Check` header SHA-256 digest is computed over the exact transmitted bytes.
pub(super) fn encode_zte_form_body(pairs: &[(&str, &str)]) -> String {
    let mut body = String::new();
    for (idx, (key, value)) in pairs.iter().enumerate() {
        if idx > 0 {
            body.push('&');
        }
        body.push_str(key);
        body.push('=');
        body.push_str(&encode_uri_component(value));
    }
    body
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aes_encode_and_decode_round_trip_across_block_boundaries() {
        let key = "1234567890123456";
        let iv = "6543210987654321";

        let samples = [
            "12345678",                      // 8 bytes (< 1 block)
            "ExamplePass24G!",               // 15 bytes (1 byte pad)
            "Exactly16Chars!!",              // 16 bytes (exact block boundary)
            "SeventeenChars17!",             // 17 bytes (2 blocks)
            "Pass with spaces & symbols ~!", // 29 bytes
            &"A".repeat(63),                 // max WPA2 passphrase length (63 bytes)
        ];

        for plain in samples {
            let encrypted = encode_para_value(plain, key, iv).expect("encode should succeed");
            assert_ne!(encrypted, plain);
            let raw_ct = BASE64
                .decode(&encrypted)
                .expect("ciphertext must be valid Base64");
            assert_eq!(raw_ct.len() % 16, 0);

            let decrypted = decode_para_value(&encrypted, key, iv).expect("decode should succeed");
            assert_eq!(decrypted, plain);
        }
    }

    #[test]
    fn decode_get_value_uses_reversed_session_token_as_iv() {
        let session_token = "st9876543210abcdef";
        let reversed_iv: String = session_token.chars().rev().collect();

        let encrypted = encode_para_value("ExamplePass5G!", session_token, &reversed_iv).unwrap();
        assert_eq!(
            decode_get_value(&encrypted, session_token).as_deref(),
            Some("ExamplePass5G!")
        );

        // Wrong token must fail cleanly rather than panicking.
        let wrong = decode_get_value(&encrypted, "wrong_session_token");
        assert_ne!(wrong.as_deref(), Some("ExamplePass5G!"));
    }

    #[test]
    fn rsa_asy_encode_and_integrity_check_produce_valid_2048bit_ciphertext() {
        let encoded_kv =
            encode_key("1234567890123456", "6543210987654321", None).expect("RSA encrypt");
        let raw_kv = BASE64.decode(&encoded_kv).expect("valid base64");
        assert_eq!(raw_kv.len(), 256); // 2048-bit RSA output = 256 bytes

        let body = encode_zte_form_body(&[
            ("IF_ACTION", "Apply"),
            ("ESSID", "Home WiFi"),
            ("_sessionTOKEN", "tok_test_123"),
        ]);
        assert_eq!(
            body,
            "IF_ACTION=Apply&ESSID=Home%20WiFi&_sessionTOKEN=tok_test_123"
        );

        let check = compute_integrity_check_header(&body, None).expect("Check header");
        let raw_check = BASE64.decode(&check).expect("valid base64");
        assert_eq!(raw_check.len(), 256);
    }

    #[test]
    fn generates_16_random_decimal_digits() {
        let digits = generate_random_digits(16);
        assert_eq!(digits.len(), 16);
        assert!(digits.bytes().all(|b| b.is_ascii_digit()));
    }

    #[test]
    fn extracts_comm_conf_and_rsa_pubkey_from_html() {
        let html = format!(
            r#"<script>
commConf = JSON.parse('{{"webEnable":true,"setEncode":true,"IntegCheck":true,"getEncode":false}}');
var pubKey = "{}";
</script>"#,
            DEFAULT_ZTE_RSA_PUBKEY_PEM.replace('\n', "\\n")
        );

        let flags = extract_comm_conf_flags(&html).expect("should parse commConf");
        assert!(!flags.get_encode);
        assert!(flags.set_encode);
        assert!(flags.integ_check);

        let extracted_pem = extract_rsa_pubkey_pem(&html).expect("should extract PEM");
        assert_eq!(extracted_pem, DEFAULT_ZTE_RSA_PUBKEY_PEM);
    }

    #[test]
    fn try_decode_base64_ascii_decodes_valid_base64_and_ignores_plaintext() {
        let b64 = BASE64.encode("ExamplePass24G!");
        assert_eq!(
            try_decode_base64_ascii(&b64).as_deref(),
            Some("ExamplePass24G!")
        );
        // Plaintext passphrase with non-base64 chars or non-multiple-of-4 length returns None.
        assert_eq!(try_decode_base64_ascii("ExamplePass24G!"), None);
        assert_eq!(try_decode_base64_ascii("abc"), None);
    }

    #[test]
    fn detect_shell_crypto_config_preserves_pldt_encryption_and_handles_plaintext_isp_builds() {
        // 1. PLDT shell with explicit commConf + RSA key preserves full encryption.
        let pldt_html = format!(
            r#"<html><script>
commConf = JSON.parse('{{"setEncode":true,"IntegCheck":true,"getEncode":true}}');
var pubKey = "{}";
</script></html>"#,
            DEFAULT_ZTE_RSA_PUBKEY_PEM.replace('\n', "\\n")
        );
        let pldt = detect_shell_crypto_config(&pldt_html).expect("PLDT shell should detect");
        assert_eq!(pldt.comm_conf, CommConfFlags::default());
        assert_eq!(
            pldt.rsa_pubkey_pem.as_deref(),
            Some(DEFAULT_ZTE_RSA_PUBKEY_PEM)
        );
        assert!(should_encode_write_field(pldt.comm_conf, true));
        assert!(!should_encode_write_field(pldt.comm_conf, false));

        // 2. Shell mentioning asyEncode/encryptKey without commConf keeps full encryption.
        let partial_crypto_html = r#"<html><script>var _sessionTmpToken = "st1"; function asyEncode(x){return x;}</script></html>"#;
        let partial = detect_shell_crypto_config(partial_crypto_html)
            .expect("partial crypto markers should detect");
        assert_eq!(partial.comm_conf, CommConfFlags::default());

        // 3. Explicit commConf with setEncode=false & IntegCheck=false disables write encryption.
        let disabled_html = r#"<html><script>commConf=JSON.parse('{"setEncode":false,"IntegCheck":false,"getEncode":false}');</script></html>"#;
        let disabled =
            detect_shell_crypto_config(disabled_html).expect("disabled commConf should detect");
        assert_eq!(disabled.comm_conf, CommConfFlags::plaintext());
        assert!(!should_encode_write_field(disabled.comm_conf, true));

        // 4. Genuine ZTE shell HTML omitting all crypto/commConf/RSA markers falls back to plaintext.
        let plaintext_isp_html = r#"<html><script>var _sessionTmpToken = "st999"; loadPage("/?_type=menuView&_tag=statusMgr");</script></html>"#;
        let plaintext = detect_shell_crypto_config(plaintext_isp_html)
            .expect("plaintext ZTE shell should detect");
        assert_eq!(plaintext.comm_conf, CommConfFlags::plaintext());
        assert_eq!(plaintext.rsa_pubkey_pem, None);

        // 5. Empty or unrecognized response returns None so caller keeps safe encrypted defaults.
        assert_eq!(detect_shell_crypto_config(""), None);
        assert_eq!(
            detect_shell_crypto_config("<html><body>Redirecting...</body></html>"),
            None
        );
    }
}
