// Footbridge API, a Cloudflare Worker.
// The server knows who is in which care circle and stores each circle's data
// as an encrypted blob. It never sees the key, so it can't read care details.

import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose';
import SCHEMA from '../schema.sql';

const GOOGLE_JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const APPLE_JWKS = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));

const ROLES = ['owner', 'caregiver', 'aide', 'viewer', 'recipient'];
const CAN_WRITE = new Set(['owner', 'caregiver', 'aide', 'recipient']);
const CAN_INVITE = new Set(['owner', 'caregiver']); // also who can change what others can see
// Sections, each with its own key. Everyone on a team gets 'core'; the rest can be switched per member.
const SECTIONS = ['core', 'care', 'docs', 'money'];
const DEFAULT_SECTIONS = {
  owner: SECTIONS,
  caregiver: SECTIONS,
  aide: ['core', 'care', 'docs'],
  viewer: ['core'],
  recipient: ['core', 'care'],
};
const secList = (s, role) => (s ? s.split(',').filter(x => SECTIONS.includes(x)) : DEFAULT_SECTIONS[role] || ['core']);
function parseSections(v) {
  if (!Array.isArray(v)) throw new HttpError(400, 'sections must be a list');
  const out = [...new Set(['core', ...v.filter(x => SECTIONS.includes(x))])];
  return SECTIONS.filter(x => out.includes(x)).join(',');
}
const SESSION_DAYS = 30;
const MAX_BLOB = 1_500_000; // characters of base64 ciphertext
const MAX_DOC = 1_850_000; // one encrypted document (about 1.35 MB before encryption); D1 rows top out at 2 MB
const MAX_DOCS = 60; // documents per circle
const COOKIE = 'pl_session';
const CONSENT_VERSION = '2026-12-04'; // bump when the consent wording changes
// A parent or guardian's consent for a child's profile (COPPA). Recorded per adult: who agreed,
// to which wording, and when. Nothing about the child is stored here.
const CHILD_CONSENT_VERSION = '2026-12-18';

// ---------- small helpers ----------
class HttpError extends Error {
  constructor(status, msg, extra) {
    super(msg);
    this.status = status;
    this.extra = extra; // more fields for the JSON reply, e.g. { code }
  }
}
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });
const now = () => Math.floor(Date.now() / 1000);
const b64url = bytes =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const randomId = (n = 16) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const list = s =>
  (s || '')
    .split(',')
    .map(x => x.trim())
    .filter(Boolean);
async function sha256(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return b64url(new Uint8Array(d));
}
async function body(req) {
  if (!(req.headers.get('content-type') || '').includes('application/json')) throw new HttpError(415, 'Send JSON');
  try {
    return await req.json();
  } catch {
    throw new HttpError(400, 'Bad JSON');
  }
}
const str = (v, max, name) => {
  if (typeof v !== 'string' || !v.length || v.length > max) throw new HttpError(400, `Invalid ${name}`);
  return v;
};

// ---------- sessions ----------
// ---------- first-run setup ----------
// The database tables and the session-signing key are created automatically
// the first time the server runs, so deploying needs no manual steps.
const SCHEMA_VERSION = '8';
// Columns added after the first release; each is applied once and "duplicate column" is ignored.
const ALTERS = [
  'ALTER TABLE members ADD COLUMN sections TEXT',
  'ALTER TABLE invites ADD COLUMN sections TEXT',
  'ALTER TABLE circles ADD COLUMN recovery_pub TEXT',
  'ALTER TABLE circles ADD COLUMN rotate_pending TEXT',
  'ALTER TABLE devices ADD COLUMN asked_at INTEGER',
  'ALTER TABLE circles ADD COLUMN kind TEXT',
];
let ready = null;
function ensureReady(env) {
  ready ??= (async () => {
    const v = await env.DB.prepare("SELECT value FROM settings WHERE key = 'schema_version'")
      .first()
      .catch(() => null);
    if (v?.value === SCHEMA_VERSION) return;
    const stmts = SCHEMA.replace(/--[^\n]*/g, '')
      .split(';')
      .map(s => s.trim())
      .filter(Boolean);
    await env.DB.batch([...stmts.map(s => env.DB.prepare(s))]);
    for (const a of ALTERS)
      await env.DB.prepare(a)
        .run()
        .catch(e => {
          if (!/duplicate column/i.test(String(e?.message || e))) throw e;
        });
    await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('schema_version', ?)")
      .bind(SCHEMA_VERSION)
      .run();
  })().catch(e => {
    ready = null;
    throw e;
  });
  return ready;
}
let sessionKey = null;
async function secretKey(env) {
  if (env.SESSION_SECRET) {
    if (env.SESSION_SECRET.length < 32) throw new HttpError(500, 'SESSION_SECRET is too short');
    return new TextEncoder().encode(env.SESSION_SECRET);
  }
  if (!sessionKey) {
    await env.DB.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('session_secret', ?)")
      .bind(randomId(48))
      .run();
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'session_secret'").first();
    sessionKey = new TextEncoder().encode(row.value);
  }
  return sessionKey;
}
async function issueSession(env, user, req) {
  const token = await new SignJWT({ uid: user.id })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(await secretKey(env));
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  const cookie = `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`;
  // token is also returned for the future native apps, which send it as a Bearer header
  return json({ user: publicUser(user), token }, 200, { 'set-cookie': cookie });
}
async function currentUser(req, env) {
  const auth = req.headers.get('authorization');
  const fromCookie = (req.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  const token = auth?.startsWith('Bearer ') ? auth.slice(7) : fromCookie?.slice(COOKIE.length + 1);
  if (!token) throw new HttpError(401, 'Sign in first');
  let uid;
  try {
    ({
      payload: { uid },
    } = await jwtVerify(token, await secretKey(env), { algorithms: ['HS256'] }));
  } catch {
    throw new HttpError(401, 'Session expired');
  }
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(uid).first();
  if (!user) throw new HttpError(401, 'Account not found');
  return user;
}
const publicUser = u => ({ id: u.id, provider: u.provider, email: u.email, displayName: u.display_name });

async function upsertUser(env, provider, sub, email, displayName) {
  const found = await env.DB.prepare('SELECT * FROM users WHERE provider = ? AND provider_sub = ?')
    .bind(provider, sub)
    .first();
  if (found) {
    if (email && email !== found.email)
      await env.DB.prepare('UPDATE users SET email = ? WHERE id = ?').bind(email, found.id).run();
    return { ...found, email: email || found.email };
  }
  const user = {
    id: crypto.randomUUID(),
    provider,
    provider_sub: sub,
    email: email || null,
    display_name: (displayName || '').slice(0, 80),
    created_at: now(),
  };
  await env.DB.prepare(
    'INSERT INTO users (id, provider, provider_sub, email, display_name, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(user.id, provider, sub, user.email, user.display_name, user.created_at)
    .run();
  return user;
}

// ---------- sign-in ----------
async function signInGoogle(req, env) {
  const { idToken } = await body(req);
  const aud = list(env.GOOGLE_CLIENT_IDS);
  if (!aud.length) throw new HttpError(503, 'Google sign-in not configured');
  let p;
  try {
    ({ payload: p } = await jwtVerify(str(idToken, 5000, 'token'), GOOGLE_JWKS, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: aud,
    }));
  } catch {
    throw new HttpError(401, 'Google sign-in could not be verified');
  }
  if (p.email && p.email_verified === false) throw new HttpError(401, 'Google email not verified');
  return issueSession(env, await upsertUser(env, 'google', p.sub, p.email, p.name), req);
}
async function signInApple(req, env) {
  const { idToken, name } = await body(req); // Apple only shares the name on the very first sign-in
  const aud = list(env.APPLE_CLIENT_IDS);
  if (!aud.length) throw new HttpError(503, 'Apple sign-in not configured');
  let p;
  try {
    ({ payload: p } = await jwtVerify(str(idToken, 5000, 'token'), APPLE_JWKS, {
      issuer: 'https://appleid.apple.com',
      audience: aud,
    }));
  } catch {
    throw new HttpError(401, 'Apple sign-in could not be verified');
  }
  return issueSession(env, await upsertUser(env, 'apple', p.sub, p.email, typeof name === 'string' ? name : ''), req);
}
// Email sign-in shows once Cloudflare Email Sending is set up (the EMAIL binding plus EMAIL_SENDING = "true"),
// or in local dev, where the link is shown on screen instead of being sent.
const emailReady = env => (env.EMAIL_SENDING === 'true' && !!env.EMAIL) || env.ALLOW_DEV_LOGIN === 'true';
const MAIL_FROM = 'no-reply@footbridgecare.com';
const LINK_ORIGINS = [
  'https://footbridgecare.com',
  'https://www.footbridgecare.com',
  'https://footbridge.timothy-cronin.workers.dev',
];
// Links in emails only ever point at Footbridge's own addresses (local dev keeps its own).
function linkOrigin(req, env) {
  const o = new URL(req.url).origin;
  return LINK_ORIGINS.includes(o) || env.ALLOW_DEV_LOGIN === 'true' ? o : LINK_ORIGINS[0];
}
function signInEmail(link, lang) {
  const es = lang === 'es';
  const subject = es ? 'Tu enlace para entrar a Footbridge' : 'Your Footbridge sign-in link';
  const lines = es
    ? [
        'Hola:',
        'Toca el botón para entrar a Footbridge. El enlace sirve una sola vez y vence en 15 minutos.',
        'Entrar a Footbridge',
        'Si no pediste este correo, puedes ignorarlo. Nadie puede entrar sin este enlace.',
      ]
    : [
        'Hi there,',
        'Tap the button to sign in to Footbridge. The link works once and expires in 15 minutes.',
        'Sign in to Footbridge',
        "If you didn't ask for this, you can ignore it. No one can sign in without this link.",
      ];
  const text = `${lines[0]}\n\n${lines[1]}\n\n${link}\n\n${lines[3]}\n\nFootbridge · footbridgecare.com`;
  const html = `<!doctype html><html lang="${es ? 'es' : 'en'}"><body style="margin:0;background:#f6f3ec;font-family:Arial,Helvetica,sans-serif;color:#17293a">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
<p style="font:700 24px Georgia,serif;color:#1b3447;margin:0 0 24px">Footbridge</p>
<p style="font-size:17px;line-height:1.5;margin:0 0 12px">${lines[0]}</p>
<p style="font-size:17px;line-height:1.5;margin:0 0 24px">${lines[1]}</p>
<p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;background:#1b3447;color:#ffffff;font-size:18px;font-weight:700;text-decoration:none;padding:14px 24px;border-radius:12px">${lines[2]}</a></p>
<p style="font-size:14px;line-height:1.5;color:#4b5d6c;margin:0 0 8px">${lines[3]}</p>
<p style="font-size:13px;color:#4b5d6c;margin:24px 0 0">footbridgecare.com</p>
</div></body></html>`;
  return { subject, text, html };
}
async function emailStart(req, env) {
  if (!emailReady(env)) throw new HttpError(503, "Email sign-in isn't set up yet");
  const { email, lang } = await body(req);
  const addr = str(email, 254, 'email').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) throw new HttpError(400, 'Invalid email');
  await env.DB.prepare('DELETE FROM email_tokens WHERE expires_at < ?').bind(now()).run(); // clear old links
  // At most 3 live links per address, so nobody can flood someone's inbox. Answer the same either way.
  const live = await env.DB.prepare('SELECT COUNT(*) AS n FROM email_tokens WHERE email = ?').bind(addr).first();
  if (live && live.n >= 3) return json({ sent: true });
  const token = randomId(24);
  const hash = await sha256(token);
  await env.DB.prepare('INSERT INTO email_tokens (token_hash, email, expires_at) VALUES (?, ?, ?)')
    .bind(hash, addr, now() + 900)
    .run();
  const link = `${linkOrigin(req, env)}/signin#email-token=${token}`;
  if (env.EMAIL_SENDING === 'true' && env.EMAIL) {
    try {
      await env.EMAIL.send({ to: addr, from: MAIL_FROM, ...signInEmail(link, lang === 'es' ? 'es' : 'en') });
    } catch (e) {
      console.log('email send failed', e && e.code, e && e.message);
      await env.DB.prepare('DELETE FROM email_tokens WHERE token_hash = ?').bind(hash).run();
      throw new HttpError(502, "We couldn't send the email. Try again in a minute.");
    }
  }
  return json({ sent: true, ...(env.ALLOW_DEV_LOGIN === 'true' ? { devLink: link } : {}) });
}
async function emailVerify(req, env) {
  const { token } = await body(req);
  const hash = await sha256(str(token, 100, 'token'));
  const row = await env.DB.prepare('DELETE FROM email_tokens WHERE token_hash = ? RETURNING email, expires_at')
    .bind(hash)
    .first();
  if (!row || row.expires_at < now()) throw new HttpError(401, 'That sign-in link has expired');
  return issueSession(env, await upsertUser(env, 'email', row.email, row.email, ''), req);
}
async function signInDev(req, env) {
  if (env.ALLOW_DEV_LOGIN !== 'true') throw new HttpError(404, 'Not found');
  const { name } = await body(req);
  const n = str(name, 80, 'name');
  return issueSession(env, await upsertUser(env, 'dev', n.toLowerCase(), null, n), req);
}

// ---------- account ----------
async function getMe(user, env) {
  const { results } = await env.DB.prepare(
    `SELECT m.circle_id AS id, m.role, m.display_name AS displayName, c.kind
      FROM members m JOIN circles c ON c.id = m.circle_id WHERE m.user_id = ? ORDER BY m.joined_at, m.rowid`,
  )
    .bind(user.id)
    .all();
  const c = await env.DB.prepare("SELECT version, agreed_at FROM consents WHERE user_id = ? AND kind = 'health'")
    .bind(user.id)
    .first();
  return json({
    user: publicUser(user),
    circles: results,
    consent: {
      health: c ? { version: c.version, agreedAt: c.agreed_at, current: c.version === CONSENT_VERSION } : null,
      version: CONSENT_VERSION,
      childVersion: CHILD_CONSENT_VERSION,
    },
  });
}
// Health data may only be stored after the person has agreed to it.
async function requireConsent(env, user) {
  const c = await env.DB.prepare("SELECT 1 FROM consents WHERE user_id = ? AND kind = 'health'").bind(user.id).first();
  if (!c) throw new HttpError(403, 'Please agree to how Footbridge stores health information first');
}
async function patchMe(req, user, env) {
  const { displayName, consent } = await body(req);
  if (consent !== undefined) {
    const [kind, ver] = String(consent).split(':');
    const want = { health: CONSENT_VERSION, child: CHILD_CONSENT_VERSION }[kind];
    if (!want || ver !== want) throw new HttpError(400, 'Unknown consent');
    await env.DB.prepare('INSERT OR REPLACE INTO consents (user_id, kind, version, agreed_at) VALUES (?, ?, ?, ?)')
      .bind(user.id, kind, want, now())
      .run();
    if (displayName === undefined) return json({ ok: true });
  }
  const n = str(displayName, 80, 'name');
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET display_name = ? WHERE id = ?').bind(n, user.id),
    env.DB.prepare('UPDATE members SET display_name = ? WHERE user_id = ?').bind(n, user.id),
  ]);
  return json({ ok: true });
}
// Required by Apple: people can delete their account from inside the app.
async function deleteMe(user, env) {
  const { results: owned } = await env.DB.prepare("SELECT circle_id FROM members WHERE user_id = ? AND role = 'owner'")
    .bind(user.id)
    .all();
  const stmts = [];
  for (const { circle_id } of owned) {
    const heir = await env.DB.prepare(
      "SELECT user_id FROM members WHERE circle_id = ? AND user_id != ? AND role = 'caregiver' ORDER BY joined_at LIMIT 1",
    )
      .bind(circle_id, user.id)
      .first();
    if (heir)
      stmts.push(
        env.DB.prepare("UPDATE members SET role = 'owner' WHERE circle_id = ? AND user_id = ?").bind(
          circle_id,
          heir.user_id,
        ),
      );
    else
      stmts.push(
        env.DB.prepare('DELETE FROM keyring WHERE circle_id = ?').bind(circle_id),
        env.DB.prepare('DELETE FROM docs WHERE circle_id = ?').bind(circle_id),
        env.DB.prepare('DELETE FROM circles WHERE id = ?').bind(circle_id),
      ); // nobody left to look after it
  }
  const { results: mine } = await env.DB.prepare('SELECT circle_id, role, sections FROM members WHERE user_id = ?')
    .bind(user.id)
    .all();
  for (const m of mine)
    if (
      await env.DB.prepare('SELECT 1 FROM members WHERE circle_id = ? AND user_id != ?')
        .bind(m.circle_id, user.id)
        .first()
    )
      await markRotation(env, m.circle_id, secList(m.sections, m.role));
  stmts.push(
    env.DB.prepare('DELETE FROM keyring WHERE device_id IN (SELECT id FROM devices WHERE user_id = ?)').bind(user.id),
  );
  stmts.push(env.DB.prepare('DELETE FROM devices WHERE user_id = ?').bind(user.id));
  stmts.push(
    env.DB.prepare('DELETE FROM push_queue WHERE sub_id IN (SELECT id FROM push_subs WHERE user_id = ?)').bind(user.id),
  );
  stmts.push(env.DB.prepare('DELETE FROM push_subs WHERE user_id = ?').bind(user.id));
  stmts.push(env.DB.prepare('DELETE FROM members WHERE user_id = ?').bind(user.id));
  stmts.push(env.DB.prepare('DELETE FROM consents WHERE user_id = ?').bind(user.id));
  stmts.push(env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id));
  await env.DB.batch(stmts);
  return json({ deleted: true }, 200, { 'set-cookie': `${COOKIE}=; Path=/; Max-Age=0` });
}

// ---------- circles ----------
async function memberRow(env, circleId, userId) {
  const m = await env.DB.prepare('SELECT role, sections FROM members WHERE circle_id = ? AND user_id = ?')
    .bind(circleId, userId)
    .first();
  if (!m) throw new HttpError(404, 'Circle not found');
  return { role: m.role, sections: secList(m.sections, m.role) };
}
async function myDevice(req, env, user) {
  const id = req.headers.get('x-device');
  if (!id) return null;
  const d = await env.DB.prepare('SELECT id FROM devices WHERE id = ? AND user_id = ?').bind(id, user.id).first();
  return d ? d.id : null;
}
async function membership(env, circleId, userId) {
  const m = await env.DB.prepare('SELECT role FROM members WHERE circle_id = ? AND user_id = ?')
    .bind(circleId, userId)
    .first();
  if (!m) throw new HttpError(404, 'Circle not found'); // same answer as "doesn't exist", so ids can't be probed
  return m.role;
}
function blob(b) {
  return { iv: str(b.iv, 64, 'iv'), ciphertext: str(b.ciphertext, MAX_BLOB, 'ciphertext') };
}
async function createCircle(req, user, env) {
  const b = await body(req);
  const rec = b.recoveryPub ? str(b.recoveryPub, 200, 'recoveryPub') : null,
    // 'link': a conversation between two people this person cares for (see addLinkMember)
    kind = b.kind === 'link' ? 'link' : null;
  await requireConsent(env, user);
  const id = crypto.randomUUID(),
    t = now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO circles (id, created_by, created_at, recovery_pub, kind) VALUES (?, ?, ?, ?, ?)').bind(
      id,
      user.id,
      t,
      rec,
      kind,
    ),
    env.DB.prepare(
      "INSERT INTO members (circle_id, user_id, role, display_name, joined_at) VALUES (?, ?, 'owner', ?, ?)",
    ).bind(id, user.id, user.display_name, t),
    env.DB.prepare(
      "INSERT INTO circle_data (circle_id, version, iv, ciphertext, updated_at, updated_by) VALUES (?, 0, '', '', ?, ?)",
    ).bind(id, t, user.id), // empty until the first save
  ]);
  return json({ id, role: 'owner', version: 0, kind }, 201);
}
// A family conversation (a 'link' circle) holds two people someone cares for, so they can message
// each other. Only someone who manages both can add them: the caller must own the link and be an
// owner or caregiver where that person is the one cared for. They join as 'recipient'. The caller's
// device then hands the key to the devices that person already uses.
async function addLinkMember(req, id, user, env) {
  const b = await body(req),
    target = str(b.userId, 80, 'userId'),
    via = str(b.via, 80, 'via');
  const link = await env.DB.prepare('SELECT kind FROM circles WHERE id = ?').bind(id).first();
  if (link?.kind !== 'link') throw new HttpError(400, 'Not a family conversation');
  if ((await membership(env, id, user.id)) !== 'owner')
    throw new HttpError(403, 'Only the person who set this up can add to it');
  if (!CAN_INVITE.has(await membership(env, via, user.id).catch(() => null)))
    throw new HttpError(403, 'You can only connect people you help care for');
  const row = await env.DB.prepare(
    'SELECT role, display_name AS displayName FROM members WHERE circle_id = ? AND user_id = ?',
  )
    .bind(via, target)
    .first();
  if (row?.role !== 'recipient') throw new HttpError(400, 'That person needs their own Footbridge screen first');
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM members WHERE circle_id = ? AND role = 'recipient'")
    .bind(id)
    .first();
  if (count.n >= 2) throw new HttpError(400, 'A family conversation is between two people');
  await env.DB.prepare(
    "INSERT OR IGNORE INTO members (circle_id, user_id, role, display_name, joined_at) VALUES (?, ?, 'recipient', ?, ?)",
  )
    .bind(id, target, row.displayName, now())
    .run();
  return json({ added: true }, 201);
}
async function getCircle(req, id, user, env, url) {
  const me = await memberRow(env, id, user.id),
    role = me.role;
  const since = Number(url.searchParams.get('since') || 0);
  const data = await env.DB.prepare(
    'SELECT version, iv, ciphertext, updated_at AS updatedAt, updated_by AS updatedBy FROM circle_data WHERE circle_id = ?',
  )
    .bind(id)
    .first();
  const { results: rows } = await env.DB.prepare(
    'SELECT user_id AS userId, role, sections, display_name AS displayName, joined_at AS joinedAt FROM members WHERE circle_id = ? ORDER BY joined_at, rowid',
  )
    .bind(id)
    .all();
  // Devices of members, and whether each has been let in (holds any key for this circle).
  const { results: devs } = await env.DB.prepare(
    `SELECT d.id, d.user_id AS userId, d.pubkey, d.label, d.created_at AS createdAt,
      (SELECT GROUP_CONCAT(k.section || ':' || k.epoch) FROM keyring k WHERE k.circle_id = ? AND k.device_id = d.id) AS held
    FROM devices d JOIN members m ON m.user_id = d.user_id AND m.circle_id = ?`,
  )
    .bind(id, id)
    .all();
  const members = rows.map(m => ({
    ...m,
    sections: secList(m.sections, m.role),
    devices: devs
      .filter(d => d.userId === m.userId)
      .map(({ userId, held, ...d }) => ({ ...d, held: held ? held.split(',') : [], admitted: !!held })),
  }));
  const dev = await myDevice(req, env, user);
  const { results: keys } = dev
    ? await env.DB.prepare(
        "SELECT device_id AS deviceId, section, epoch, wrapped FROM keyring WHERE circle_id = ? AND (device_id = ? OR device_id = 'legacy')",
      )
        .bind(id, dev)
        .all()
    : { results: [] };
  const circ = await env.DB.prepare(
    'SELECT recovery_pub AS recoveryPub, rotate_pending AS rotatePending, kind FROM circles WHERE id = ?',
  )
    .bind(id)
    .first();
  const base = {
    role,
    sections: me.sections,
    members,
    keys,
    recoveryPub: circ?.recoveryPub || null,
    kind: circ?.kind || null,
    rotatePending: CAN_INVITE.has(role) && !!circ?.rotatePending,
  };
  // ?since=N lets the app poll cheaply: no blob when nothing has changed
  if (since && data.version === since) return json({ ...base, changed: false, version: data.version });
  return json({ ...base, changed: true, data });
}
// Keys for the team recovery key pair; only owners and caregivers, who are trusted with the recovery code.
async function getRecoveryKeys(id, user, env) {
  const me = await memberRow(env, id, user.id);
  if (!CAN_INVITE.has(me.role)) throw new HttpError(403, 'Only the owner or a caregiver can use the recovery code');
  const { results } = await env.DB.prepare(
    "SELECT section, epoch, wrapped FROM keyring WHERE circle_id = ? AND device_id = 'recovery'",
  )
    .bind(id)
    .all();
  const circ = await env.DB.prepare('SELECT recovery_pub AS recoveryPub FROM circles WHERE id = ?').bind(id).first();
  return json({ keys: results, recoveryPub: circ?.recoveryPub || null });
}
// Hand section keys to devices. Owners and caregivers can hand keys to any member's
// device (only for sections that member may see); anyone can hand keys to their own devices.
async function putKeys(req, id, user, env) {
  const me = await memberRow(env, id, user.id),
    manager = CAN_INVITE.has(me.role);
  const b = await body(req),
    entries = Array.isArray(b.entries) ? b.entries.slice(0, 400) : [];
  const stmts = [],
    t = now(),
    cache = new Map();
  for (const e of entries) {
    const section = String(e.section),
      epoch = Number(e.epoch),
      dev = String(e.deviceId || '');
    if (!SECTIONS.includes(section) || !Number.isInteger(epoch) || epoch < 1) throw new HttpError(400, 'Bad key entry');
    const wrapped = str(e.wrapped, 2000, 'wrapped');
    if (dev === 'recovery' || dev === 'legacy') {
      if (!manager) throw new HttpError(403, 'Not allowed');
    } else {
      if (!cache.has(dev))
        cache.set(
          dev,
          await env.DB.prepare(
            'SELECT d.user_id AS uid, m.role, m.sections FROM devices d JOIN members m ON m.user_id = d.user_id AND m.circle_id = ? WHERE d.id = ?',
          )
            .bind(id, dev)
            .first(),
        );
      const d = cache.get(dev);
      if (!d) throw new HttpError(400, 'That device is not on this team');
      if (d.uid !== user.id && !manager) throw new HttpError(403, 'Not allowed');
      if (!secList(d.sections, d.role).includes(section))
        throw new HttpError(403, 'That person does not have access to this section');
      if (d.uid === user.id && !me.sections.includes(section))
        throw new HttpError(403, 'You do not have access to this section');
    }
    stmts.push(
      env.DB.prepare(
        'INSERT OR REPLACE INTO keyring (circle_id, device_id, section, epoch, wrapped, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).bind(id, dev, section, epoch, wrapped, t),
    );
  }
  // After a section gets a new key, older keys for it are thrown away.
  if (b.prune && typeof b.prune === 'object') {
    if (!manager) throw new HttpError(403, 'Not allowed');
    for (const [s, ep] of Object.entries(b.prune))
      if (SECTIONS.includes(s) && Number.isInteger(ep))
        stmts.push(
          env.DB.prepare('DELETE FROM keyring WHERE circle_id = ? AND section = ? AND epoch < ?').bind(id, s, ep),
        );
  }
  // Claiming a new key for a section: the batch fails if someone else already made one with that number.
  if (b.claim && typeof b.claim === 'object') {
    if (!manager) throw new HttpError(403, 'Not allowed');
    for (const [s, ep] of Object.entries(b.claim))
      if (SECTIONS.includes(s) && Number.isInteger(ep))
        stmts.unshift(
          env.DB.prepare('INSERT INTO epochs (circle_id, section, epoch, created_at) VALUES (?, ?, ?, ?)').bind(
            id,
            s,
            ep,
            t,
          ),
        );
  }
  if (b.recoveryPub) {
    if (!manager) throw new HttpError(403, 'Not allowed');
    stmts.push(
      env.DB.prepare('UPDATE circles SET recovery_pub = ? WHERE id = ?').bind(
        str(b.recoveryPub, 200, 'recoveryPub'),
        id,
      ),
    );
  }
  if (b.dropLegacy) {
    if (!manager) throw new HttpError(403, 'Not allowed');
    stmts.push(env.DB.prepare("DELETE FROM keyring WHERE circle_id = ? AND device_id = 'legacy'").bind(id));
  }
  if (stmts.length) {
    try {
      await env.DB.batch(stmts);
    } catch (e) {
      if (/UNIQUE|constraint/i.test(String(e?.message || e)))
        throw new HttpError(409, 'Someone else just changed access; try again');
      throw e;
    }
  }
  return json({ ok: true, saved: entries.length });
}
// When someone leaves on their own, the next owner or caregiver to open the circle gives
// what they could see new keys. Claiming is atomic, so only one person does it.
async function claimRotation(id, user, env) {
  const me = await memberRow(env, id, user.id);
  if (!CAN_INVITE.has(me.role)) throw new HttpError(403, 'Not allowed');
  const cur = await env.DB.prepare('SELECT rotate_pending AS p FROM circles WHERE id = ?').bind(id).first();
  if (!cur?.p) return json({ sections: [] });
  // Clear it only if nobody else did in the meantime; whoever clears it does the work.
  const r = await env.DB.prepare('UPDATE circles SET rotate_pending = NULL WHERE id = ? AND rotate_pending = ?')
    .bind(id, cur.p)
    .run();
  return json({ sections: r.meta?.changes === 1 ? cur.p.split(',') : [] });
}
async function markRotation(env, circleId, sections) {
  const cur = await env.DB.prepare('SELECT rotate_pending AS p FROM circles WHERE id = ?').bind(circleId).first();
  const all = [...new Set([...(cur?.p ? cur.p.split(',') : []), ...sections])].join(',');
  await env.DB.prepare('UPDATE circles SET rotate_pending = ? WHERE id = ?').bind(all, circleId).run();
}

// ---------- push notifications ----------
// VAPID identifies this server to browsers' push services. The key pair is made once and kept in settings.
const b64u = b =>
  btoa(String.fromCharCode(...new Uint8Array(b)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const unb64u = s =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c =>
    c.charCodeAt(0),
  );
let vapidKeys = null;
async function vapid(env) {
  if (vapidKeys) return vapidKeys;
  let row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'vapid'").first();
  if (!row) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const v = JSON.stringify({
      priv: await crypto.subtle.exportKey('jwk', kp.privateKey),
      pub: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)),
    });
    await env.DB.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('vapid', ?)").bind(v).run();
    row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'vapid'").first();
  }
  const v = JSON.parse(row.value);
  vapidKeys = {
    pub: v.pub,
    key: await crypto.subtle.importKey('jwk', v.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']),
  };
  return vapidKeys;
}
async function vapidHeader(env, endpoint) {
  const { pub, key } = await vapid(env),
    enc = s => b64u(new TextEncoder().encode(JSON.stringify(s)));
  const unsigned =
    enc({ typ: 'JWT', alg: 'ES256' }) +
    '.' +
    enc({ aud: new URL(endpoint).origin, exp: now() + 12 * 3600, sub: 'mailto:hello@footbridgecare.com' });
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned));
  return `vapid t=${unsigned}.${b64u(sig)}, k=${pub}`;
}
// Sends one already-encrypted notification. Push services that say the subscription is gone get it removed.
// With no body it's a bare nudge: the service worker shows the "approve a new device" notice.
async function sendPush(env, sub, bodyB64) {
  const headers = { Authorization: await vapidHeader(env, sub.endpoint), TTL: '86400', Urgency: 'high' };
  if (bodyB64) Object.assign(headers, { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream' });
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    body: bodyB64 ? unb64u(bodyB64) : undefined,
    headers,
  }).catch(() => null);
  if (res && (res.status === 404 || res.status === 410))
    await env.DB.prepare('DELETE FROM push_subs WHERE id = ?').bind(sub.id).run();
  return res?.status || 0;
}
async function subscribePush(req, user, env) {
  const b = await body(req),
    endpoint = str(b.endpoint, 1000, 'endpoint');
  if (!/^https:\/\//.test(endpoint) && !(env.ALLOW_DEV_LOGIN === 'true' && /^http:\/\/127\.0\.0\.1[:/]/.test(endpoint)))
    throw new HttpError(400, 'Bad endpoint'); // local tests use a stand-in push service
  const old = await env.DB.prepare('SELECT id FROM push_subs WHERE endpoint = ?').bind(endpoint).first(),
    id = old?.id || randomId(12);
  await env.DB.prepare(
    'INSERT OR REPLACE INTO push_subs (id, user_id, endpoint, p256dh, auth, label, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(
      id,
      user.id,
      endpoint,
      str(b.p256dh, 200, 'p256dh'),
      str(b.auth, 100, 'auth'),
      String(b.label || '').slice(0, 60),
      now(),
    )
    .run();
  return json({ id });
}
async function unsubscribePush(subId, user, env) {
  await env.DB.batch([
    env.DB.prepare(
      'DELETE FROM push_queue WHERE sub_id IN (SELECT id FROM push_subs WHERE id = ? AND user_id = ?)',
    ).bind(subId, user.id),
    env.DB.prepare('DELETE FROM push_subs WHERE id = ? AND user_id = ?').bind(subId, user.id),
  ]);
  return json({ removed: true });
}
// Who on this team can get notifications: their subscriptions' public keys, so the app can encrypt for them.
async function pushTargets(id, user, env) {
  await memberRow(env, id, user.id);
  const { results } = await env.DB.prepare(
    `SELECT s.id AS subId, s.p256dh, s.auth, m.user_id AS userId, m.role, m.display_name AS name
    FROM push_subs s JOIN members m ON m.user_id = s.user_id AND m.circle_id = ?`,
  )
    .bind(id)
    .all();
  return json({ targets: results });
}
// Send now, or queue for later. Items are encrypted by the app; tags let a reminder be replaced or cancelled.
async function pushNotify(req, id, user, env) {
  const me = await memberRow(env, id, user.id);
  if (me.role === 'viewer') throw new HttpError(403, 'View-only members cannot send notifications');
  // A week of reminders for a bigger family can run to a few thousand items.
  const b = await body(req),
    items = Array.isArray(b.items) ? b.items.slice(0, 4000) : [],
    t = now(),
    stmts = [];
  if (Array.isArray(b.cancel))
    for (const tag of b.cancel.slice(0, 200))
      stmts.push(
        env.DB.prepare("DELETE FROM push_queue WHERE circle_id = ? AND tag LIKE ? ESCAPE '\\'").bind(
          id,
          String(tag).replace(/[%_\\]/g, '\\$&') + '%',
        ),
      );
  let sent = 0;
  // The team's devices, looked up once rather than per item.
  const { results: subs } = await env.DB.prepare(
      'SELECT s.* FROM push_subs s JOIN members m ON m.user_id = s.user_id AND m.circle_id = ?',
    )
      .bind(id)
      .all(),
    byId = new Map(subs.map(s => [s.id, s]));
  for (const it of items) {
    const sub = byId.get(String(it.subId));
    if (!sub) continue;
    const bodyB64 = str(it.body, 6000, 'body'),
      at = Number(it.fireAt) || 0;
    if (at > t + 30)
      stmts.push(
        env.DB.prepare(
          'INSERT OR REPLACE INTO push_queue (circle_id, sub_id, tag, fire_at, body, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        ).bind(id, sub.id, str(it.tag || randomId(8), 120, 'tag'), at, bodyB64, t),
      );
    else if ((await sendPush(env, sub, bodyB64)) < 300) sent++;
  }
  for (let i = 0; i < stmts.length; i += 500) await env.DB.batch(stmts.slice(i, i + 500));
  return json({ sent, queued: items.length - sent });
}
// Every minute: send reminders that are due.
async function sendDue(env) {
  await ensureReady(env);
  const { results } = await env.DB.prepare(
    'SELECT q.rowid AS rid, q.body, s.id, s.endpoint FROM push_queue q JOIN push_subs s ON s.id = q.sub_id WHERE q.fire_at <= ? ORDER BY q.fire_at LIMIT 200',
  )
    .bind(now())
    .all();
  for (const r of results) {
    await sendPush(env, r, r.body);
    await env.DB.prepare('DELETE FROM push_queue WHERE rowid = ?').bind(r.rid).run();
  }
  await env.DB.prepare('DELETE FROM push_queue WHERE fire_at < ?')
    .bind(now() - 86400)
    .run(); // anything stuck for a day
}

// ---------- devices ----------
async function addDevice(req, user, env, ctx) {
  const b = await body(req),
    id = randomId(12);
  await env.DB.prepare('INSERT INTO devices (id, user_id, pubkey, label, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(id, user.id, str(b.pubkey, 200, 'pubkey'), String(b.label || '').slice(0, 60), now())
    .run();
  // If this person already has an approved device, nudge it so they can approve this one.
  const approved = await env.DB.prepare(
    'SELECT 1 FROM devices d WHERE d.user_id = ? AND EXISTS (SELECT 1 FROM keyring k WHERE k.device_id = d.id) LIMIT 1',
  )
    .bind(user.id)
    .first();
  if (approved) {
    const p = nudgeDevices(user, env);
    if (ctx?.waitUntil) ctx.waitUntil(p);
    else await p;
  }
  return json({ id }, 201);
}
// Sends a bare notification to every browser this person turned notifications on in.
async function nudgeDevices(user, env) {
  const { results } = await env.DB.prepare('SELECT * FROM push_subs WHERE user_id = ?').bind(user.id).all();
  let sent = 0;
  for (const sub of results) if ((await sendPush(env, sub, null)) < 300) sent++;
  return sent;
}
// A device waiting for approval asks again: other devices show the request afresh and get a notification.
async function askAgain(devId, user, env) {
  const d = await env.DB.prepare(
    `SELECT asked_at AS askedAt, EXISTS (SELECT 1 FROM keyring k WHERE k.device_id = devices.id) AS admitted
      FROM devices WHERE id = ? AND user_id = ?`,
  )
    .bind(devId, user.id)
    .first();
  if (!d) throw new HttpError(404, 'Device not found');
  if (d.admitted) return json({ admitted: true, sent: 0 });
  const t = now();
  // One ask every 20 seconds.
  if (d.askedAt && t - d.askedAt < 20) throw new HttpError(429, 'Wait a few seconds before asking again');
  await env.DB.prepare('UPDATE devices SET asked_at = ? WHERE id = ?').bind(t, devId).run();
  const notified = await nudgeDevices(user, env);
  return json({ admitted: false, notified, askedAt: t });
}
async function listDevices(user, env) {
  const { results } = await env.DB.prepare(
    `SELECT id, pubkey, label, created_at AS createdAt, asked_at AS askedAt,
      EXISTS (SELECT 1 FROM keyring k WHERE k.device_id = devices.id) AS admitted FROM devices WHERE user_id = ? ORDER BY created_at`,
  )
    .bind(user.id)
    .all();
  return json({ devices: results.map(d => ({ ...d, admitted: !!d.admitted })) });
}
async function removeDevice(devId, user, env) {
  // Everything this device could open gets a new key, so a lost or old phone can't read anything added later.
  const { results: held } = await env.DB.prepare(
    'SELECT k.circle_id AS c, GROUP_CONCAT(DISTINCT k.section) AS s FROM keyring k JOIN devices d ON d.id = k.device_id WHERE d.id = ? AND d.user_id = ? GROUP BY k.circle_id',
  )
    .bind(devId, user.id)
    .all();
  for (const h of held) await markRotation(env, h.c, h.s.split(','));
  await env.DB.batch([
    env.DB.prepare('DELETE FROM keyring WHERE device_id IN (SELECT id FROM devices WHERE id = ? AND user_id = ?)').bind(
      devId,
      user.id,
    ),
    env.DB.prepare('DELETE FROM devices WHERE id = ? AND user_id = ?').bind(devId, user.id),
  ]);
  return json({ removed: true });
}
async function saveCircle(req, id, user, env) {
  const role = await membership(env, id, user.id);
  if (!CAN_WRITE.has(role)) throw new HttpError(403, 'View-only members cannot make changes');
  const b = await body(req);
  await requireConsent(env, user);
  const { iv, ciphertext } = blob(b);
  const base = Number(b.baseVersion);
  if (!Number.isInteger(base)) throw new HttpError(400, 'baseVersion required');
  const r = await env.DB.prepare(
    'UPDATE circle_data SET version = version + 1, iv = ?, ciphertext = ?, updated_at = ?, updated_by = ? WHERE circle_id = ? AND version = ? RETURNING version',
  )
    .bind(iv, ciphertext, now(), user.id, id, base)
    .first();
  if (!r) {
    // someone else saved first: send their version back so the app can merge and retry
    const cur = await env.DB.prepare(
      'SELECT version, iv, ciphertext, updated_by AS updatedBy FROM circle_data WHERE circle_id = ?',
    )
      .bind(id)
      .first();
    return json({ error: 'conflict', current: cur }, 409);
  }
  return json({ version: r.version });
}
// ---------- document vault ----------
const docId = d => {
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(d)) throw new HttpError(400, 'Invalid document id');
  return d;
};
async function putDoc(req, id, d, user, env) {
  const { role, sections } = await memberRow(env, id, user.id);
  if (!sections.includes('docs')) throw new HttpError(403, 'You do not have access to documents');
  if (!CAN_WRITE.has(role)) throw new HttpError(403, 'View-only members cannot make changes');
  await requireConsent(env, user);
  const b = await body(req);
  const iv = str(b.iv, 64, 'iv'),
    ct = str(b.ciphertext, MAX_DOC, 'document (it may be too large)');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM docs WHERE circle_id = ? AND id != ?').bind(id, d).first();
  if (n.n >= MAX_DOCS) throw new HttpError(400, `A care circle can hold up to ${MAX_DOCS} documents`);
  await env.DB.prepare(
    'INSERT OR REPLACE INTO docs (circle_id, id, iv, ciphertext, size, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(id, d, iv, ct, ct.length, user.id, now())
    .run();
  return json({ ok: true, size: ct.length });
}
async function getDoc(id, d, user, env) {
  if (!(await memberRow(env, id, user.id)).sections.includes('docs'))
    throw new HttpError(403, 'You do not have access to documents');
  const r = await env.DB.prepare('SELECT iv, ciphertext FROM docs WHERE circle_id = ? AND id = ?').bind(id, d).first();
  if (!r) throw new HttpError(404, 'Document not found');
  return json(r);
}
async function delDoc(id, d, user, env) {
  const { role, sections } = await memberRow(env, id, user.id);
  if (!sections.includes('docs')) throw new HttpError(403, 'You do not have access to documents');
  if (!CAN_WRITE.has(role)) throw new HttpError(403, 'View-only members cannot make changes');
  await env.DB.prepare('DELETE FROM docs WHERE circle_id = ? AND id = ?').bind(id, d).run();
  return json({ deleted: true });
}

async function deleteCircle(id, user, env) {
  if ((await membership(env, id, user.id)) !== 'owner')
    throw new HttpError(403, 'Only the owner can delete this circle');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM circle_data WHERE circle_id = ?').bind(id),
    env.DB.prepare('DELETE FROM docs WHERE circle_id = ?').bind(id),
    env.DB.prepare('DELETE FROM keyring WHERE circle_id = ?').bind(id),
    env.DB.prepare('DELETE FROM push_queue WHERE circle_id = ?').bind(id),
    env.DB.prepare('DELETE FROM invites WHERE circle_id = ?').bind(id),
    env.DB.prepare('DELETE FROM members WHERE circle_id = ?').bind(id),
    env.DB.prepare('DELETE FROM circles WHERE id = ?').bind(id),
  ]);
  return json({ deleted: true });
}

// ---------- members ----------
async function changeMember(req, id, targetId, user, env) {
  const myRole = await membership(env, id, user.id),
    b = await body(req);
  if (b.sections !== undefined) {
    // what this person can see; their keys for removed sections are thrown away
    if (!CAN_INVITE.has(myRole)) throw new HttpError(403, 'Only the owner or a caregiver can change access');
    const t = await memberRow(env, id, targetId),
      next = parseSections(b.sections).split(',');
    const gone = t.sections.filter(s => !next.includes(s));
    await env.DB.batch([
      env.DB.prepare('UPDATE members SET sections = ? WHERE circle_id = ? AND user_id = ?').bind(
        next.join(','),
        id,
        targetId,
      ),
      ...gone.map(s =>
        env.DB.prepare(
          'DELETE FROM keyring WHERE circle_id = ? AND section = ? AND device_id IN (SELECT id FROM devices WHERE user_id = ?)',
        ).bind(id, s, targetId),
      ),
    ]);
    if (b.role === undefined) return json({ ok: true, sections: next, removed: gone });
  }
  if (myRole !== 'owner') throw new HttpError(403, 'Only the owner can change roles');
  const { role } = b;
  if (!ROLES.includes(role)) throw new HttpError(400, 'Unknown role');
  if (targetId === user.id && role !== 'owner') throw new HttpError(400, 'Make someone else owner first');
  const stmts = [
    env.DB.prepare('UPDATE members SET role = ? WHERE circle_id = ? AND user_id = ?').bind(role, id, targetId),
  ];
  if (role === 'owner')
    stmts.push(
      env.DB.prepare("UPDATE members SET role = 'caregiver' WHERE circle_id = ? AND user_id = ?").bind(id, user.id),
    ); // one owner at a time
  await env.DB.batch(stmts);
  return json({ ok: true });
}
// An owner or caregiver takes one of a member's devices out of this circle: its keys here are deleted and
// the sections it held get new keys. (The member can still approve it again from another of their devices.)
async function removeMemberDevice(id, targetId, devId, user, env) {
  const myRole = await membership(env, id, user.id);
  if (!CAN_INVITE.has(myRole) && targetId !== user.id)
    throw new HttpError(403, "Only the owner or a caregiver can remove someone's device");
  const d = await env.DB.prepare(
    'SELECT d.id FROM devices d JOIN members m ON m.user_id = d.user_id AND m.circle_id = ? WHERE d.id = ? AND d.user_id = ?',
  )
    .bind(id, devId, targetId)
    .first();
  if (!d) throw new HttpError(404, 'Device not found');
  const held = await env.DB.prepare(
    'SELECT GROUP_CONCAT(DISTINCT section) AS s FROM keyring WHERE circle_id = ? AND device_id = ?',
  )
    .bind(id, devId)
    .first();
  await env.DB.prepare('DELETE FROM keyring WHERE circle_id = ? AND device_id = ?').bind(id, devId).run();
  if (held?.s) await markRotation(env, id, held.s.split(','));
  return json({ removed: true });
}
async function removeMember(id, targetId, user, env) {
  const role = await membership(env, id, user.id);
  if (targetId === user.id && role !== 'owner')
    await markRotation(env, id, (await memberRow(env, id, user.id)).sections);
  if (targetId !== user.id && role !== 'owner') throw new HttpError(403, 'Only the owner can remove people');
  if (targetId === user.id && role === 'owner') throw new HttpError(400, 'Hand over ownership before leaving');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM members WHERE circle_id = ? AND user_id = ?').bind(id, targetId),
    env.DB.prepare(
      'DELETE FROM keyring WHERE circle_id = ? AND device_id IN (SELECT id FROM devices WHERE user_id = ?)',
    ).bind(id, targetId),
  ]);
  return json({ removed: true });
}

// ---------- invites ----------
async function createInvite(req, id, user, env) {
  const myRole = await membership(env, id, user.id);
  if (!CAN_INVITE.has(myRole)) throw new HttpError(403, 'You cannot invite people to this circle');
  const b = await body(req);
  if (!ROLES.includes(b.role) || b.role === 'owner')
    throw new HttpError(400, 'Invite as caregiver, aide, viewer or recipient');
  const days = Math.min(Math.max(Number(b.ttlDays) || 7, 1), 30);
  const inviteId = randomId(12),
    t = now();
  const sections = b.sections ? parseSections(b.sections) : secList(null, b.role).join(',');
  await env.DB.prepare(
    'INSERT INTO invites (id, circle_id, role, wrapped_key, wrap_iv, created_by, created_at, expires_at, sections) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(
      inviteId,
      id,
      b.role,
      str(b.wrappedKey, 4000, 'wrappedKey'),
      str(b.wrapIv, 64, 'wrapIv'),
      user.id,
      t,
      t + days * 86400,
      sections,
    )
    .run();
  return json({ id: inviteId, expiresAt: t + days * 86400 }, 201);
}
async function acceptInvite(req, inviteId, user, env) {
  const { displayName } = await body(req);
  await requireConsent(env, user);
  const inv = await env.DB.prepare('SELECT * FROM invites WHERE id = ?').bind(inviteId).first();
  if (!inv || inv.expires_at < now()) throw new HttpError(404, 'This invite has expired. Ask for a new one.');
  if (inv.used_by && inv.used_by !== user.id)
    throw new HttpError(410, 'This invite was already used. Ask for a new one.');
  const name = (typeof displayName === 'string' && displayName.trim()) || user.display_name || 'Helper';
  await env.DB.batch([
    env.DB.prepare(
      'INSERT OR IGNORE INTO members (circle_id, user_id, role, display_name, joined_at, sections) VALUES (?, ?, ?, ?, ?, ?)',
    ).bind(inv.circle_id, user.id, inv.role, name.slice(0, 80), now(), inv.sections || null),
    env.DB.prepare('UPDATE invites SET used_by = ?, used_at = ? WHERE id = ?').bind(user.id, now(), inviteId),
  ]);
  const role = await membership(env, inv.circle_id, user.id);
  return json({
    circleId: inv.circle_id,
    role,
    sections: (await memberRow(env, inv.circle_id, user.id)).sections,
    wrappedKey: inv.wrapped_key,
    wrapIv: inv.wrap_iv,
  });
}
async function listInvites(id, user, env) {
  if (!CAN_INVITE.has(await membership(env, id, user.id))) throw new HttpError(403, 'Not allowed');
  const { results } = await env.DB.prepare(
    'SELECT id, role, created_at AS createdAt, expires_at AS expiresAt, used_at AS usedAt FROM invites WHERE circle_id = ? ORDER BY created_at DESC LIMIT 50',
  )
    .bind(id)
    .all();
  return json({ invites: results });
}
async function revokeInvite(id, inviteId, user, env) {
  if (!CAN_INVITE.has(await membership(env, id, user.id))) throw new HttpError(403, 'Not allowed');
  await env.DB.prepare('DELETE FROM invites WHERE id = ? AND circle_id = ?').bind(inviteId, id).run();
  return json({ revoked: true });
}

// ---------- weather for the Footbridge scene ----------
// The app shows the weather in the town saved in a profile (never a device's location). This server looks
// the town up with Open-Meteo and keeps each answer for 30 minutes, so phones never contact Open-Meteo and
// many people in one town share one lookup. With OPEN_METEO_KEY set (a paid plan, needed once Footbridge is
// commercial), the same requests go to Open-Meteo's customer servers.
const US_STATES = {
  AL: 'Alabama',
  AK: 'Alaska',
  AZ: 'Arizona',
  AR: 'Arkansas',
  CA: 'California',
  CO: 'Colorado',
  CT: 'Connecticut',
  DE: 'Delaware',
  DC: 'District of Columbia',
  FL: 'Florida',
  GA: 'Georgia',
  HI: 'Hawaii',
  ID: 'Idaho',
  IL: 'Illinois',
  IN: 'Indiana',
  IA: 'Iowa',
  KS: 'Kansas',
  KY: 'Kentucky',
  LA: 'Louisiana',
  ME: 'Maine',
  MD: 'Maryland',
  MA: 'Massachusetts',
  MI: 'Michigan',
  MN: 'Minnesota',
  MS: 'Mississippi',
  MO: 'Missouri',
  MT: 'Montana',
  NE: 'Nebraska',
  NV: 'Nevada',
  NH: 'New Hampshire',
  NJ: 'New Jersey',
  NM: 'New Mexico',
  NY: 'New York',
  NC: 'North Carolina',
  ND: 'North Dakota',
  OH: 'Ohio',
  OK: 'Oklahoma',
  OR: 'Oregon',
  PA: 'Pennsylvania',
  PR: 'Puerto Rico',
  RI: 'Rhode Island',
  SC: 'South Carolina',
  SD: 'South Dakota',
  TN: 'Tennessee',
  TX: 'Texas',
  UT: 'Utah',
  VT: 'Vermont',
  VA: 'Virginia',
  WA: 'Washington',
  WV: 'West Virginia',
  WI: 'Wisconsin',
  WY: 'Wyoming',
};
const WX_SECONDS = 1800;
const wxMemo = new Map();
// Open-Meteo weather codes (WMO) to the scene's five looks.
function wxKind(c) {
  if (c === 45 || c === 48) return 'fog';
  if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95) return 'rain';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
  if (c === 3) return 'overcast';
  return 'clear';
}
const wxTown = t =>
  String(t || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 80);
// A made-up forecast for local testing (WEATHER_FAKE="true"): the town's name picks the weather.
function fakeWeather(town) {
  const l = town.toLowerCase(),
    wx = ['rain', 'snow', 'fog', 'overcast'].find(w => l.includes(w)) || 'clear',
    d = new Date().toISOString().slice(0, 10);
  const hours = Array.from({ length: 18 }, (_, i) => {
    const h = String(i + 6).padStart(2, '0');
    return {
      t: `${d}T${h}:00`,
      wx: wx === 'rain' && i >= 7 && i <= 10 ? 'rain' : wx === 'rain' ? 'overcast' : wx,
      pop: wx === 'rain' && i >= 7 && i <= 10 ? 80 : 5,
    };
  });
  return {
    town,
    now: { wx, code: 0, tempF: 41, isDay: true },
    sun: { rise: '07:05', set: '16:25' },
    hours,
    fake: true,
  };
}
async function openMeteo(path, params, env) {
  const key = env.OPEN_METEO_KEY,
    host = path === 'search' ? (key ? 'customer-geocoding-api' : 'geocoding-api') : key ? 'customer-api' : 'api';
  const u = new URL(`https://${host}.open-meteo.com/v1/${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  if (key) u.searchParams.set('apikey', key);
  const r = await fetch(u, { headers: { 'user-agent': 'Footbridge (footbridgecare.com)' } });
  if (!r.ok) throw new HttpError(502, 'Weather is not available right now');
  return r.json();
}
async function geocode(town, env) {
  const [name, ...rest] = town.split(','),
    region = rest.join(',').trim(),
    abbr = region.toUpperCase(),
    state = US_STATES[abbr] || Object.values(US_STATES).find(s => s.toLowerCase() === region.toLowerCase());
  const params = { name: name.trim(), count: '100', language: 'en', format: 'json' };
  if (state) params.countryCode = 'US';
  else if (/^[A-Z]{2}$/.test(abbr)) params.countryCode = abbr;
  const res = (await openMeteo('search', params, env)).results || [];
  const want = (state || region).toLowerCase();
  // A named state or country must match: better no weather than another town's.
  if (want)
    return res.find(x => (x.admin1 || '').toLowerCase() === want || (x.country || '').toLowerCase() === want) || null;
  return res[0] || null;
}
async function getWeather(url, env) {
  const town = wxTown(url.searchParams.get('town'));
  if (!/^[\p{L}\p{M}0-9 .,'’-]{2,80}$/u.test(town)) throw new HttpError(400, 'Enter a town name');
  if (env.WEATHER_FAKE === 'true') return json(fakeWeather(town), 200, { 'cache-control': 'no-store' });
  const k = town.toLowerCase(),
    memo = wxMemo.get(k);
  const out = { 'cache-control': `private, max-age=${WX_SECONDS}` };
  if (memo && Date.now() - memo.at < WX_SECONDS * 1000) return json(memo.data, 200, out);
  const cache = typeof caches !== 'undefined' ? caches.default : null,
    ck = new Request('https://weather.footbridge.internal/v2?town=' + encodeURIComponent(k));
  const hit = cache && (await cache.match(ck));
  if (hit) {
    const data = await hit.json();
    wxMemo.set(k, { at: Date.now(), data });
    return json(data, 200, out);
  }
  const place = await geocode(town, env);
  if (!place) throw new HttpError(404, "Couldn't find that town");
  const f = await openMeteo(
    'forecast',
    {
      latitude: String(place.latitude),
      longitude: String(place.longitude),
      current: 'weather_code,is_day,temperature_2m',
      hourly: 'weather_code,precipitation_probability',
      daily: 'sunrise,sunset',
      timezone: 'auto',
      forecast_days: '2',
      temperature_unit: 'fahrenheit',
    },
    env,
  );
  const nowT = f.current?.time || '',
    start = Math.max(
      0,
      (f.hourly?.time || []).findIndex(t => t >= nowT.slice(0, 13)),
    );
  const data = {
    town: [place.name, place.admin1].filter(Boolean).join(', '),
    now: {
      wx: wxKind(f.current?.weather_code),
      code: f.current?.weather_code,
      tempF: Math.round(f.current?.temperature_2m),
      isDay: !!f.current?.is_day,
    },
    sun: { rise: (f.daily?.sunrise?.[0] || '').slice(11, 16), set: (f.daily?.sunset?.[0] || '').slice(11, 16) },
    hours: (f.hourly?.time || []).slice(start, start + 18).map((t, i) => ({
      t,
      wx: wxKind(f.hourly.weather_code[start + i]),
      pop: f.hourly.precipitation_probability?.[start + i] ?? null,
    })),
  };
  wxMemo.set(k, { at: Date.now(), data });
  if (cache)
    await cache.put(ck, new Response(JSON.stringify(data), { headers: { 'cache-control': `max-age=${WX_SECONDS}` } }));
  return json(data, 200, out);
}

// ---------- MyChart (SMART on FHIR, Epic) ----------
// The browser talks to the health system directly: it signs in to MyChart, gets a short-lived token
// and reads the medicine list and allergies itself, so medical records never pass through this server.
// This server only helps find a health system and its public sign-in addresses.
const EPIC_SANDBOX = 'https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4/';
const DIR_SECONDS = 24 * 3600;
async function epicDirectory() {
  const cache = typeof caches !== 'undefined' ? caches.default : null,
    ck = new Request('https://directory.footbridge.internal/epic-r4-v1');
  const hit = cache && (await cache.match(ck));
  if (hit) return hit.json();
  const r = await fetch('https://open.epic.com/Endpoints/R4', { headers: { accept: 'application/json' } });
  if (!r.ok) throw new HttpError(502, "Couldn't load the list of health systems");
  const b = await r.json();
  const list = (b.entry || [])
    .map(e => e.resource || {})
    .filter(x => x.status === 'active' && /^https:\/\//.test(x.address || ''))
    .map(x => ({ name: x.name || x.contained?.[0]?.name || '', base: x.address.replace(/\/?$/, '/') }))
    .filter(x => x.name);
  if (cache)
    await cache.put(ck, new Response(JSON.stringify(list), { headers: { 'cache-control': `max-age=${DIR_SECONDS}` } }));
  return list;
}
const epicLive = env => env.EPIC_LIVE === 'true';
async function mychartOrgs(url, env) {
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  if (!epicLive(env) || q.length < 2) return json({ orgs: [] });
  const words = q.split(/\s+/);
  const orgs = (await epicDirectory(env)).filter(o => words.every(w => o.name.toLowerCase().includes(w))).slice(0, 20);
  return json({ orgs }, 200, { 'cache-control': 'public, max-age=3600' });
}
async function mychartAuth(url, env) {
  const base = (url.searchParams.get('base') || '').replace(/\/?$/, '/');
  const known = base === EPIC_SANDBOX || (epicLive(env) && (await epicDirectory(env)).some(o => o.base === base));
  if (!known) throw new HttpError(400, 'Unknown health system');
  const r = await fetch(base + '.well-known/smart-configuration', { headers: { accept: 'application/json' } });
  if (!r.ok) throw new HttpError(502, "Couldn't reach that health system");
  const c = await r.json();
  if (!/^https:\/\//.test(c.authorization_endpoint || '') || !/^https:\/\//.test(c.token_endpoint || ''))
    throw new HttpError(502, "That health system didn't give its sign-in addresses");
  return json(
    {
      base,
      sandbox: base === EPIC_SANDBOX,
      clientId: base === EPIC_SANDBOX ? env.EPIC_SANDBOX_CLIENT_ID : env.EPIC_CLIENT_ID,
      authorize: c.authorization_endpoint,
      token: c.token_endpoint,
    },
    200,
    { 'cache-control': 'public, max-age=3600' },
  );
}

// ---------- router ----------
async function route(req, env, ctx) {
  const url = new URL(req.url);
  const p = url.pathname.replace(/\/+$/, '').split('/').slice(2); // after /api
  const m = req.method;
  const at = (...parts) => parts.length === p.length && parts.every((x, i) => x === '*' || x === p[i]);

  if (m === 'GET' && at('health')) return json({ ok: true, app: env.APP_NAME });
  if (m === 'GET' && at('weather')) return getWeather(url, env);
  if (m === 'GET' && at('mychart', 'orgs')) return mychartOrgs(url, env);
  if (m === 'GET' && at('mychart', 'auth')) return mychartAuth(url, env);
  if (m === 'GET' && at('config'))
    return json({
      appName: env.APP_NAME,
      googleClientId: list(env.GOOGLE_CLIENT_IDS)[0] || null,
      appleClientId: list(env.APPLE_CLIENT_IDS)[0] || null,
      devLogin: env.ALLOW_DEV_LOGIN === 'true',
      emailLogin: emailReady(env),
      vapidPublic: (await vapid(env)).pub,
      mychart: { sandbox: !!env.EPIC_SANDBOX_CLIENT_ID, live: epicLive(env) },
    });
  if (m === 'POST' && at('auth', 'google')) return signInGoogle(req, env);
  if (m === 'POST' && at('auth', 'apple')) return signInApple(req, env);
  if (m === 'POST' && at('auth', 'email', 'start')) return emailStart(req, env);
  if (m === 'POST' && at('auth', 'email', 'verify')) return emailVerify(req, env);
  if (m === 'POST' && at('auth', 'dev')) return signInDev(req, env);
  if (m === 'POST' && at('auth', 'signout'))
    return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=; Path=/; Max-Age=0` });

  const user = await currentUser(req, env);
  // A device removed from this account is signed out: the app on it then deletes its keys.
  if (req.headers.get('x-device') && !(await myDevice(req, env, user)))
    throw new HttpError(401, 'This device was removed from your account', { code: 'device_removed' });
  if (m !== 'GET' && m !== 'DELETE' && !(req.headers.get('content-type') || '').includes('application/json'))
    throw new HttpError(415, 'Send JSON');

  if (at('me'))
    return m === 'GET'
      ? getMe(user, env)
      : m === 'PATCH'
        ? patchMe(req, user, env)
        : m === 'DELETE'
          ? deleteMe(user, env)
          : null;
  if (m === 'POST' && at('circles')) return createCircle(req, user, env);
  if (m === 'POST' && at('push', 'subscribe')) return subscribePush(req, user, env);
  if (m === 'DELETE' && at('push', 'subscribe', '*')) return unsubscribePush(p[2], user, env);
  if (at('devices')) return m === 'POST' ? addDevice(req, user, env, ctx) : m === 'GET' ? listDevices(user, env) : null;
  if (m === 'POST' && at('devices', '*', 'ask')) return askAgain(p[1], user, env);
  if (m === 'DELETE' && at('devices', '*')) return removeDevice(p[1], user, env);
  if (m === 'POST' && at('invites', '*', 'accept')) return acceptInvite(req, p[1], user, env);
  if (p[0] === 'circles' && p[1]) {
    const id = p[1];
    if (at('circles', '*'))
      return m === 'GET' ? getCircle(req, id, user, env, url) : m === 'DELETE' ? deleteCircle(id, user, env) : null;
    if (m === 'PUT' && at('circles', '*', 'keys')) return putKeys(req, id, user, env);
    if (m === 'GET' && at('circles', '*', 'recovery-keys')) return getRecoveryKeys(id, user, env);
    if (m === 'POST' && at('circles', '*', 'rotation')) return claimRotation(id, user, env);
    if (m === 'GET' && at('circles', '*', 'push-targets')) return pushTargets(id, user, env);
    if (m === 'POST' && at('circles', '*', 'push')) return pushNotify(req, id, user, env);
    if (m === 'PUT' && at('circles', '*', 'data')) return saveCircle(req, id, user, env);
    if (at('circles', '*', 'docs', '*')) {
      const d = docId(p[3]);
      return m === 'PUT'
        ? putDoc(req, id, d, user, env)
        : m === 'GET'
          ? getDoc(id, d, user, env)
          : m === 'DELETE'
            ? delDoc(id, d, user, env)
            : null;
    }
    if (m === 'DELETE' && at('circles', '*', 'members', '*', 'devices', '*'))
      return removeMemberDevice(id, p[3], p[5], user, env);
    if (m === 'POST' && at('circles', '*', 'link-members')) return addLinkMember(req, id, user, env);
    if (at('circles', '*', 'members', '*'))
      return m === 'PATCH'
        ? changeMember(req, id, p[3], user, env)
        : m === 'DELETE'
          ? removeMember(id, p[3], user, env)
          : null;
    if (at('circles', '*', 'invites'))
      return m === 'POST' ? createInvite(req, id, user, env) : m === 'GET' ? listInvites(id, user, env) : null;
    if (m === 'DELETE' && at('circles', '*', 'invites', '*')) return revokeInvite(id, p[3], user, env);
  }
  return null;
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(sendDue(env));
  },
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    // The app's earlier address, and www, move permanently to footbridgecare.com, keeping the page and query.
    // (One address keeps sign-ins and MyChart's return address simple.)
    if (/(^|\.)breadboxcare\.com$/.test(url.hostname) || url.hostname === 'www.footbridgecare.com')
      return Response.redirect('https://footbridgecare.com' + url.pathname + url.search, 301);
    // The front door: visitors see the home page, signed-in people go straight to the app.
    if (url.pathname === '/' && !(req.headers.get('cookie') || '').includes(COOKIE + '='))
      return env.ASSETS.fetch(new Request(new URL('/home', url), req));
    // Back from MyChart sign-in: this one page may also contact the health system's servers (any https
    // address), so the browser can trade the sign-in code for a token and read the records itself.
    if (url.pathname === '/mychart/callback') {
      const page = await env.ASSETS.fetch(new Request(new URL('/', url), req));
      const h = new Headers(page.headers);
      h.set(
        'content-security-policy',
        (h.get('content-security-policy') || '').replace("connect-src 'self'", "connect-src 'self' https:"),
      );
      h.set('cache-control', 'no-store');
      // The page's links are relative; this one lives a folder down, so point them back at the root.
      const html = (await page.text()).replace('<head>', '<head>\n<base href="/">');
      h.delete('content-length');
      return new Response(html, { status: page.status, headers: h });
    }
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      await ensureReady(env);
      return (await route(req, env, ctx)) || json({ error: 'Not found' }, 404);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, ...e.extra }, e.status);
      console.error(e);
      return json({ error: 'Something went wrong' }, 500);
    }
  },
};
