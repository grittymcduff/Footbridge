// Encryption that runs on each person's device. The server only ever sees
// what comes out of these functions, never the keys.
//
// Each care circle has one random 256-bit key. Care data is encrypted with
// AES-GCM before upload. Invite links carry the key wrapped with a secret
// that sits after the # in the link, which browsers never send to a server.

const enc = new TextEncoder(),
  dec = new TextDecoder();
const subtle = globalThis.crypto.subtle;

export const toB64 = bytes => {
  let s = '';
  const b = new Uint8Array(bytes);
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const fromB64 = s => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
};
const rand = n => globalThis.crypto.getRandomValues(new Uint8Array(n));

// ---- circle keys ----
export const newCircleKey = () => subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
export const exportKey = async key => toB64(await subtle.exportKey('raw', key));
export const importKey = b64 =>
  subtle.importKey('raw', fromB64(b64), { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);

// The circle id is bound into every ciphertext, so one circle's data can't be
// swapped into another circle by the server.
export async function encryptJSON(key, data, circleId = '') {
  const iv = rand(12);
  const ct = await subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: enc.encode('cc1:' + circleId) },
    key,
    enc.encode(JSON.stringify(data)),
  );
  return { iv: toB64(iv), ciphertext: toB64(ct) };
}
export async function decryptJSON(key, { iv, ciphertext }, circleId = '') {
  const pt = await subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(iv), additionalData: enc.encode('cc1:' + circleId) },
    key,
    fromB64(ciphertext),
  );
  return JSON.parse(dec.decode(pt));
}

// Files (document vault): bound to the circle and the document id so a blob can't be swapped for another.
export async function encryptBytes(key, bytes, circleId, docId) {
  const iv = rand(12);
  const ct = await subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: enc.encode('cc1doc:' + circleId + ':' + docId) },
    key,
    bytes,
  );
  return { iv: toB64(iv), ciphertext: toB64(ct) };
}
export async function decryptBytes(key, { iv, ciphertext }, circleId, docId) {
  return new Uint8Array(
    await subtle.decrypt(
      { name: 'AES-GCM', iv: fromB64(iv), additionalData: enc.encode('cc1doc:' + circleId + ':' + docId) },
      key,
      fromB64(ciphertext),
    ),
  );
}

// ---- invites ----
async function inviteWrapKey(secret) {
  const base = await subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  // The label keeps the app's earlier name on purpose: changing it would stop pending invites from opening.
  return subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode('breadbox invite v1') },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
// Returns what to send the server (wrappedKey, wrapIv) and the secret for the link.
export async function makeInvite(circleKey) {
  const secret = rand(32),
    iv = rand(12);
  const wrapped = await subtle.encrypt(
    { name: 'AES-GCM', iv },
    await inviteWrapKey(secret),
    await subtle.exportKey('raw', circleKey),
  );
  return { secret: toB64(secret), wrappedKey: toB64(wrapped), wrapIv: toB64(iv) };
}
export async function openInvite(secretB64, wrappedKey, wrapIv) {
  const raw = await subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(wrapIv) },
    await inviteWrapKey(fromB64(secretB64)),
    fromB64(wrappedKey),
  );
  return subtle.importKey('raw', raw, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
}
export const inviteLink = (origin, inviteId, secret) => `${origin}/join#${inviteId}.${secret}`;
export function parseInviteLink(link) {
  const frag = String(link).split('#')[1] || '';
  const [inviteId, secret] = frag.split('.');
  if (!inviteId || !secret) throw new Error('That invite link looks incomplete');
  return { inviteId, secret };
}

// ---- recovery code ----
// The circle key written out for people to keep somewhere safe, e.g.
// "K7QM-2XTA-...". Letters that look alike (I, L, O, U) are left out.
const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export async function recoveryCode(key) {
  return codeFromBytes(new Uint8Array(await subtle.exportKey('raw', key)));
}
export async function codeFromBytes(raw) {
  const check = new Uint8Array(await subtle.digest('SHA-256', raw))[0];
  const bytes = [...raw, check];
  let bits = 0,
    val = 0,
    out = '';
  for (const b of bytes) {
    val = (val << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += ALPHA[(val >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits) out += ALPHA[(val << (5 - bits)) & 31];
  return out.match(/.{1,4}/g).join('-');
}
export async function keyFromRecoveryCode(code) {
  return subtle.importKey('raw', await bytesFromCode(code), { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
}
export async function bytesFromCode(code) {
  const clean = code
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  let bits = 0,
    val = 0;
  const bytes = [];
  for (const ch of clean) {
    const v = ALPHA.indexOf(ch);
    if (v < 0) throw new Error('That recovery code has a typo');
    val = (val << 5) | v;
    bits += 5;
    if (bits >= 8) {
      bytes.push((val >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  if (bytes.length < 33) throw new Error('That recovery code is too short');
  const raw = new Uint8Array(bytes.slice(0, 32));
  const check = new Uint8Array(await subtle.digest('SHA-256', raw))[0];
  if (check !== bytes[32]) throw new Error('That recovery code has a typo');
  return raw;
}

// ---- version 2: a key per section, handed to each device separately ----
// Each person cared for has a few sections, each with its own AES key and an
// "epoch" that goes up whenever the key is replaced (after someone loses access).
// Each device has its own ECDH key pair; section keys are handed to a device by
// wrapping them for its public key. A team recovery key pair works the same way.
export const SECTIONS = ['core', 'care', 'docs', 'money'];
const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
export const newDeviceKeys = () => subtle.generateKey(ECDH, false, ['deriveBits']); // private half can't be exported
export const exportPublic = async k => toB64(await subtle.exportKey('raw', k));
const importPublic = b64 => subtle.importKey('raw', fromB64(b64), ECDH, true, []);
export const newSectionKey = () => newCircleKey();

// The recovery key pair: its private half is written out as the recovery code.
export async function newRecoveryKeys() {
  const kp = await subtle.generateKey(ECDH, true, ['deriveBits']);
  const jwk = await subtle.exportKey('jwk', kp.privateKey);
  return { publicKey: kp.publicKey, pub: await exportPublic(kp.publicKey), code: await codeFromBytes(fromB64(jwk.d)) };
}
export async function recoveryPrivateKey(code, pubB64) {
  const d = toB64(await bytesFromCode(code)),
    raw = fromB64(pubB64); // uncompressed point: 0x04 | x | y
  return subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', d, x: toB64(raw.slice(1, 33)), y: toB64(raw.slice(33, 65)), ext: true },
    ECDH,
    false,
    ['deriveBits'],
  );
}

// A short code shown on two devices so a person can check they match before approving.
export async function deviceCode(pubB64) {
  const h = new Uint8Array(await subtle.digest('SHA-256', fromB64(pubB64)));
  const n = ((h[0] << 16) | (h[1] << 8) | h[2]) % 1000000;
  return String(n)
    .padStart(6, '0')
    .replace(/(\d{3})(\d{3})/, '$1 $2');
}

const kad = (circleId, section, epoch, deviceId) => enc.encode(`pl2key:${circleId}:${section}:${epoch}:${deviceId}`);
async function sharedKey(privateKey, publicKey, info) {
  const bits = await subtle.deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256);
  const base = await subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
// Wrap a section key for one device's public key (a fresh key pair each time).
export async function wrapFor(pubB64, sectionKey, circleId, section, epoch, deviceId) {
  const eph = await subtle.generateKey(ECDH, true, ['deriveBits']),
    ad = kad(circleId, section, epoch, deviceId);
  const k = await sharedKey(eph.privateKey, await importPublic(pubB64), ad),
    iv = rand(12);
  const ct = await subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: ad },
    k,
    await subtle.exportKey('raw', sectionKey),
  );
  return JSON.stringify({ epk: await exportPublic(eph.publicKey), iv: toB64(iv), ct: toB64(ct) });
}
export async function unwrapWith(privateKey, wrapped, circleId, section, epoch, deviceId) {
  const w = JSON.parse(wrapped),
    ad = kad(circleId, section, epoch, deviceId);
  const k = await sharedKey(privateKey, await importPublic(w.epk), ad);
  const raw = await subtle.decrypt({ name: 'AES-GCM', iv: fromB64(w.iv), additionalData: ad }, k, fromB64(w.ct));
  return subtle.importKey('raw', raw, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
}
// Section data, bound to the circle, section and epoch.
const sad = (circleId, section, epoch) => enc.encode(`cc2:${circleId}:${section}:${epoch}`);
export async function encryptSection(key, data, circleId, section, epoch) {
  const iv = rand(12);
  const ct = await subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: sad(circleId, section, epoch) },
    key,
    enc.encode(JSON.stringify(data)),
  );
  return { e: epoch, iv: toB64(iv), ct: toB64(ct) };
}
export async function decryptSection(key, { e, iv, ct }, circleId, section) {
  const pt = await subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(iv), additionalData: sad(circleId, section, e) },
    key,
    fromB64(ct),
  );
  return JSON.parse(dec.decode(pt));
}
// A bundle of section keys sealed with a secret (invite links) or an old circle key (upgrades).
export async function sealKeys(wrapKey, keys) {
  const out = {};
  for (const [s, { e, key }] of Object.entries(keys)) out[s] = { e, k: await exportKey(key) };
  const iv = rand(12);
  return {
    iv: toB64(iv),
    ct: toB64(
      await subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: enc.encode('pl2bundle') },
        wrapKey,
        enc.encode(JSON.stringify(out)),
      ),
    ),
  };
}
export async function openKeys(wrapKey, { iv, ct }) {
  const o = JSON.parse(
    dec.decode(
      await subtle.decrypt(
        { name: 'AES-GCM', iv: fromB64(iv), additionalData: enc.encode('pl2bundle') },
        wrapKey,
        fromB64(ct),
      ),
    ),
  );
  const keys = {};
  for (const [s, { e, k }] of Object.entries(o)) keys[s] = { e, key: await importKey(k) };
  return keys;
}
export async function inviteSecretKey(secretB64) {
  return inviteWrapKey(fromB64(secretB64));
}
export const newSecret = () => toB64(rand(32));
// Per-document keys live inside the (encrypted) Documents section.
export const newFileKey = async () => exportKey(await newCircleKey());
export async function encryptFile(keyB64, bytes, circleId, docId) {
  const key = await importKey(keyB64),
    iv = rand(12);
  return {
    iv: toB64(iv),
    ciphertext: toB64(
      await subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: enc.encode('cc2doc:' + circleId + ':' + docId) },
        key,
        bytes,
      ),
    ),
  };
}
export async function decryptFile(keyB64, { iv, ciphertext }, circleId, docId) {
  const key = await importKey(keyB64);
  return new Uint8Array(
    await subtle.decrypt(
      { name: 'AES-GCM', iv: fromB64(iv), additionalData: enc.encode('cc2doc:' + circleId + ':' + docId) },
      key,
      fromB64(ciphertext),
    ),
  );
}

// ---- push notifications (RFC 8291, "aes128gcm") ----
// The app encrypts each notification for one browser's subscription keys, so the
// Footbridge server and the push service only ever handle ciphertext.
const hkdf = async (salt, ikm, info, len) =>
  new Uint8Array(
    await subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt, info },
      await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']),
      len * 8,
    ),
  );
const cat = (...a) => {
  const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
  let i = 0;
  for (const x of a) {
    o.set(x, i);
    i += x.length;
  }
  return o;
};
export async function encryptPush(p256dhB64, authB64, payload) {
  const ua = fromB64(p256dhB64),
    auth = fromB64(authB64);
  const as = await subtle.generateKey(ECDH, true, ['deriveBits']),
    asPub = new Uint8Array(await subtle.exportKey('raw', as.publicKey));
  const shared = new Uint8Array(
    await subtle.deriveBits(
      { name: 'ECDH', public: await subtle.importKey('raw', ua, ECDH, false, []) },
      as.privateKey,
      256,
    ),
  );
  const ikm = await hkdf(auth, shared, cat(enc.encode('WebPush: info\0'), ua, asPub), 32);
  const salt = rand(16);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(
    await subtle.encrypt(
      { name: 'AES-GCM', iv: nonce },
      key,
      cat(enc.encode(JSON.stringify(payload)), new Uint8Array([2])),
    ),
  );
  const rs = new Uint8Array([0, 0, 16, 0]); // record size 4096
  return toB64(cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct));
}

// ---- keeping keys on this device (browser only) ----
// Keys are stored in IndexedDB on this device. A new device gets the key from
// a fresh invite link or the recovery code.
function idb() {
  return new Promise((ok, fail) => {
    // Store name kept from the app's earlier name: renaming it would lose every device's keys.
    const r = indexedDB.open('breadbox-keys', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('keys');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function tx(mode, fn) {
  const db = await idb();
  return new Promise((ok, fail) => {
    const t = db.transaction('keys', mode),
      req = fn(t.objectStore('keys'));
    t.oncomplete = () => ok(req?.result);
    t.onerror = () => fail(t.error);
  });
}
export const keyStore = {
  // also holds this device's key pair, under 'device:<userId>'
  get: circleId => tx('readonly', s => s.get(circleId)),
  put: (circleId, key) => tx('readwrite', s => s.put(key, circleId)),
  remove: circleId => tx('readwrite', s => s.delete(circleId)),
};
