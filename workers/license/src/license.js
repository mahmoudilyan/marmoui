/**
 * Marmo license key encoding, signing and verification.
 *
 * Pure module: no I/O, no environment access. It uses only the WebCrypto API
 * (`globalThis.crypto.subtle`), so the same code runs in the Cloudflare Worker,
 * in Node >= 20 (tests, `scripts/sign-key.mjs`) and in any modern browser.
 *
 * Key format (shared contract):
 *
 *   "MARMO-" + base64url(payloadJsonUtf8) + "." + base64url(ed25519Signature)
 *
 * The signature covers the ASCII bytes of the base64url payload segment (the
 * text between "MARMO-" and "."), not the decoded JSON. Verifiers therefore
 * never need to re-serialise JSON, and the key is self-describing.
 *
 * Payload:
 *   { v: 1, kid: "k1", plan: "pro"|"team"|"lifetime", cus: "cus_...",
 *     sub: "sub_..."|null, org: "<github login>"|"*", iat: <unix s>, exp: <unix s>|null }
 */

export const KEY_PREFIX = 'MARMO-';
export const PAYLOAD_VERSION = 1;
export const PLANS = Object.freeze(['pro', 'team', 'lifetime']);

/** Grace period added to the subscription item's `current_period_end`. */
export const GRACE_SECONDS = 14 * 24 * 60 * 60;

/**
 * Production public key `k1` (Ed25519), as the raw `x` coordinate of a JWK.
 * Equivalent SPKI PEM:
 *   -----BEGIN PUBLIC KEY-----
 *   MCowBQYDK2VwAyEAdWU0Ir9ruXheog+BqlV3dRIxYrUvd0AS6Vtw3xJW2og=
 *   -----END PUBLIC KEY-----
 */
export const BUILTIN_PUBLIC_KEYS = Object.freeze({
  k1: 'dWU0Ir9ruXheog-BqlV3dRIxYrUvd0AS6Vtw3xJW2og',
});

/**
 * GitHub login rule used for the `org` claim. GitHub logins are
 * case-insensitive, so we always lowercase before validating. Self-serve
 * flows never issue "*" (it fails this regex by construction).
 */
export const GITHUB_LOGIN_RE = /^[a-z0-9](?:[a-z0-9-]{0,38})$/;

const ED25519 = { name: 'Ed25519' };
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

/** Error type for anything wrong with a key presented by a caller. */
export class LicenseError extends Error {
  /**
   * @param {string} message safe to show to the caller
   * @param {string} code machine-readable reason
   */
  constructor(message, code) {
    super(message);
    this.name = 'LicenseError';
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// base64url (RFC 4648 §5, no padding)
// ---------------------------------------------------------------------------

/** @param {Uint8Array} bytes */
export function base64urlEncode(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Strict decoder: rejects padding, whitespace and the standard (+ /) alphabet,
 * so a given byte string has exactly one accepted encoding.
 * @param {string} str
 * @returns {Uint8Array}
 */
export function base64urlDecode(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9_-]*$/.test(str) || str.length % 4 === 1) {
    throw new LicenseError('malformed base64url', 'malformed');
  }
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  // Reject non-canonical encodings (unused trailing bits set).
  if (base64urlEncode(out) !== str) throw new LicenseError('malformed base64url', 'malformed');
  return out;
}

// ---------------------------------------------------------------------------
// Key import
// ---------------------------------------------------------------------------

/** Extract the DER body of a PEM block with the given label. */
function pemToDer(pem, label) {
  const re = new RegExp(`-----BEGIN ${label}-----([\\s\\S]+?)-----END ${label}-----`);
  const m = typeof pem === 'string' ? pem.match(re) : null;
  if (!m) throw new Error(`expected a PEM "${label}" block`);
  const bin = atob(m[1].replace(/\s+/g, ''));
  const der = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) der[i] = bin.charCodeAt(i);
  return der;
}

/**
 * Import an Ed25519 private key from PKCS#8 PEM (what
 * `openssl genpkey -algorithm ed25519` writes).
 * Secrets stored with literal "\n" sequences are tolerated.
 * @param {string} pem
 * @returns {Promise<CryptoKey>}
 */
export function importPrivateKeyPem(pem) {
  const normalised = String(pem).replace(/\\n/g, '\n');
  return crypto.subtle.importKey('pkcs8', pemToDer(normalised, 'PRIVATE KEY'), ED25519, false, ['sign']);
}

/**
 * Import an Ed25519 public key from either SPKI PEM or the raw base64url `x`
 * coordinate (JWK form).
 * @param {string} spec
 * @returns {Promise<CryptoKey>}
 */
export function importPublicKey(spec) {
  const s = String(spec).replace(/\\n/g, '\n').trim();
  if (s.startsWith('-----BEGIN')) {
    return crypto.subtle.importKey('spki', pemToDer(s, 'PUBLIC KEY'), ED25519, false, ['verify']);
  }
  return crypto.subtle.importKey(
    'jwk',
    { kty: 'OKP', crv: 'Ed25519', x: s, ext: true },
    ED25519,
    false,
    ['verify'],
  );
}

/**
 * Import a `{kid: spec}` map of public keys into `{kid: CryptoKey}`.
 * @param {Record<string,string>} specs
 * @returns {Promise<Record<string,CryptoKey>>}
 */
export async function importPublicKeys(specs) {
  const out = {};
  for (const [kid, spec] of Object.entries(specs || {})) {
    out[kid] = await importPublicKey(spec);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Payload
// ---------------------------------------------------------------------------

/**
 * Normalise and validate a GitHub owner login. Returns the lowercase login,
 * or null when the input is not a valid login.
 * @param {unknown} value
 * @returns {string|null}
 */
export function normalizeGithubOwner(value) {
  if (typeof value !== 'string') return null;
  // Tolerate a leading "@" or a pasted profile URL; nothing else.
  let v = value.trim().toLowerCase();
  v = v.replace(/^https?:\/\/(www\.)?github\.com\//, '').replace(/\/+$/, '').replace(/^@/, '');
  return GITHUB_LOGIN_RE.test(v) ? v : null;
}

/**
 * Build a payload with a fixed key order, so equal inputs always serialise to
 * the same bytes (and therefore the same key: Ed25519 is deterministic).
 */
export function buildPayload({ kid, plan, cus, sub = null, org, iat, exp = null }) {
  const payload = {
    v: PAYLOAD_VERSION,
    kid: String(kid),
    plan,
    cus: String(cus),
    sub: sub == null ? null : String(sub),
    org: String(org),
    iat: Math.floor(Number(iat)),
    exp: exp == null ? null : Math.floor(Number(exp)),
  };
  validatePayload(payload);
  return payload;
}

/** Throw a LicenseError if the payload does not match the contract shape. */
export function validatePayload(p) {
  const bad = (what) => {
    throw new LicenseError(`invalid payload: ${what}`, 'invalid_payload');
  };
  if (!p || typeof p !== 'object' || Array.isArray(p)) bad('not an object');
  if (p.v !== PAYLOAD_VERSION) bad('v');
  if (typeof p.kid !== 'string' || !/^[A-Za-z0-9_-]{1,32}$/.test(p.kid)) bad('kid');
  if (!PLANS.includes(p.plan)) bad('plan');
  if (typeof p.cus !== 'string' || p.cus.length === 0 || p.cus.length > 255) bad('cus');
  if (p.sub !== null && (typeof p.sub !== 'string' || p.sub.length === 0)) bad('sub');
  if (typeof p.org !== 'string' || (p.org !== '*' && !GITHUB_LOGIN_RE.test(p.org))) bad('org');
  if (!Number.isSafeInteger(p.iat) || p.iat < 0) bad('iat');
  if (p.exp !== null && (!Number.isSafeInteger(p.exp) || p.exp < 0)) bad('exp');
  return p;
}

// ---------------------------------------------------------------------------
// Sign / parse / verify
// ---------------------------------------------------------------------------

/**
 * Sign a payload and return the license key string.
 * @param {object} payload validated payload (see buildPayload)
 * @param {CryptoKey} privateKey Ed25519 private key
 * @returns {Promise<string>}
 */
export async function signLicense(payload, privateKey) {
  validatePayload(payload);
  const segment = base64urlEncode(encoder.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign(ED25519, privateKey, encoder.encode(segment)));
  return `${KEY_PREFIX}${segment}.${base64urlEncode(sig)}`;
}

/**
 * Split and decode a key without checking the signature.
 * @param {string} key
 * @returns {{payload: object, segment: string, signature: Uint8Array}}
 */
export function parseLicense(key) {
  if (typeof key !== 'string' || key.length > 4096) {
    throw new LicenseError('malformed key', 'malformed');
  }
  const trimmed = key.trim();
  if (!trimmed.startsWith(KEY_PREFIX)) throw new LicenseError('malformed key', 'malformed');
  const body = trimmed.slice(KEY_PREFIX.length);
  const parts = body.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new LicenseError('malformed key', 'malformed');
  }
  const [segment, sigPart] = parts;
  let payload;
  try {
    payload = JSON.parse(decoder.decode(base64urlDecode(segment)));
  } catch {
    throw new LicenseError('malformed key', 'malformed');
  }
  const signature = base64urlDecode(sigPart);
  if (signature.length !== 64) throw new LicenseError('malformed key', 'malformed');
  validatePayload(payload);
  return { payload, segment, signature };
}

/**
 * Verify a key's signature against the public key named by its `kid`.
 * Does NOT check `exp` or `org`: callers decide (refresh accepts any age).
 *
 * @param {string} key
 * @param {Record<string,CryptoKey>} publicKeys kid -> imported public key
 * @returns {Promise<object>} the verified payload
 */
export async function verifyLicense(key, publicKeys) {
  const { payload, segment, signature } = parseLicense(key);
  const pub = Object.prototype.hasOwnProperty.call(publicKeys, payload.kid)
    ? publicKeys[payload.kid]
    : null;
  if (!pub) throw new LicenseError('unknown key id', 'unknown_kid');
  const ok = await crypto.subtle.verify(ED25519, pub, signature, encoder.encode(segment));
  if (!ok) throw new LicenseError('invalid signature', 'bad_signature');
  return payload;
}
