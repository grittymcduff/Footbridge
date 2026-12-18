// End-to-end check against a running local server (npm run dev).
// Two people: Sarah creates a circle for Margaret, invites James, both edit.
import { createApi } from '../public/js/api.js';
import { parseInviteLink, newDeviceKeys, newFileKey, encryptFile, decryptFile } from '../public/js/vault.js';

const BASE = process.env.BASE || 'http://127.0.0.1:8787';
let failures = 0;
const ok = (cond, msg) => {
  console.log((cond ? 'PASS ' : 'FAIL ') + msg);
  if (!cond) failures++;
};

async function signIn(name) {
  const r = await fetch(BASE + '/api/auth/dev', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  const { token } = await r.json();
  const hdr = { authorization: 'Bearer ' + token };
  const api = createApi({ base: BASE, headers: hdr });
  api.headersForTest = hdr;
  api.device = await api.registerDevice(await newDeviceKeys(), 'test');
  return api;
}
// The same account on another device (same sign-in, its own device key pair).
async function newDevice(api) {
  const other = createApi({ base: BASE, headers: api.headersForTest });
  other.device = await other.registerDevice(await newDeviceKeys(), 'second device');
  return other;
}
const expectError = async (p, status) => {
  try {
    await p;
    return false;
  } catch (e) {
    return e.status === status;
  }
};

const sarah = await signIn('Sarah'),
  james = await signIn('James'),
  linda = await signIn('Linda');
ok((await sarah.me()).user.displayName === 'Sarah', 'Sarah signs in');

// Nobody can store health information before agreeing to it
const fresh = await signIn('Fresh ' + Date.now());
const meFresh = await fresh.me();
ok(meFresh.consent.health === null && !!meFresh.consent.version, 'New account starts without health-data consent');
ok(await expectError(fresh.createCircle({ name: 'X', log: {} }), 403), 'Creating a circle without consent is refused');
ok(
  await expectError(fresh.raw('PATCH', '/me', { consent: 'health:1999-01-01' }), 400),
  'Outdated consent wording is rejected',
);
const agree = async a => {
  const v = (await a.me()).consent.version;
  await a.raw('PATCH', '/me', { consent: 'health:' + v });
};
await agree(fresh);
ok((await fresh.me()).consent.health?.current === true, 'Consent is recorded with its wording version and time');
{
  const cv = (await fresh.me()).consent.childVersion;
  ok(
    await expectError(fresh.raw('PATCH', '/me', { consent: 'child:1999-01-01' }), 400),
    "Outdated children's notice wording is rejected",
  );
  await fresh.raw('PATCH', '/me', { consent: 'child:' + cv });
  ok(!!cv, "A parent's consent for a child profile is recorded with its notice version");
}
await fresh.raw('DELETE', '/me');
for (const a of [sarah, james, linda]) await agree(a);

const circle = await sarah.createCircle({
  name: 'Margaret',
  meds: [{ name: 'Lisinopril', times: ['08:00'] }],
  log: {},
  info: { Allergies: 'Penicillin' },
  vitals: [{ id: 'v1', kind: 'bp', a: 132, b: 84, ts: 1 }],
  expenses: [{ what: 'Copay', cents: 3000 }],
  docs: [],
});
ok(circle.version === 1, 'Sarah creates a circle and saves the first version');

// What the server actually holds
const raw = (await sarah.raw('GET', `/circles/${circle.id}`)).out;
ok(
  !JSON.stringify(raw).includes('Lisinopril') && !JSON.stringify(raw).includes('Margaret'),
  'Server copy contains no readable care details',
);

// Invite James as a caregiver
const { link } = await sarah.invite(circle, 'caregiver', 'https://app.example');
ok(link.startsWith('https://app.example/join#'), 'Invite link made, secret is after the #');
const { inviteId, secret } = parseInviteLink(link);
const jc = await james.acceptInvite(inviteId, secret, 'James');
ok(jc.data.meds[0].name === 'Lisinopril' && jc.role === 'caregiver', 'James joins and can read the data');

ok(
  await expectError(linda.acceptInvite(inviteId, secret, 'Linda'), 410),
  'A used invite cannot be reused by someone else',
);
ok(await expectError(linda.raw('GET', `/circles/${circle.id}`), 404), 'A non-member cannot see the circle');

// Wrong secret: server hands over the wrapped key but it cannot be opened
const inv2 = parseInviteLink((await sarah.invite(circle, 'viewer', 'https://x')).link);
let opened = true;
try {
  await linda.acceptInvite(inv2.inviteId, 'A'.repeat(43), 'Linda');
} catch {
  opened = false;
}
ok(!opened, 'An invite without the right secret cannot unlock the data');

// Both edit at once: James saves first, Sarah's save is replayed on top of his
await jc.save(d => {
  d.meds.push({ name: 'Metformin', times: ['08:00', '18:00'] });
});
await circle.save(d => {
  d.log['2026-12-04'] = { 'm1@08:00': 1 };
});
await jc.refresh();
ok(jc.data.meds.length === 2 && jc.data.log['2026-12-04'], 'Simultaneous edits are merged, nothing lost');
ok(jc.version === 3 && circle.version === 3, 'Versions agree after the merge');

// Polling is cheap when nothing changed
ok((await jc.refresh()) === false, 'Refresh with no changes downloads nothing');

// View-only members cannot save
const v = parseInviteLink((await sarah.invite(circle, 'viewer', 'https://x')).link);
const lc = await linda.acceptInvite(v.inviteId, v.secret, 'Linda');
ok(
  await expectError(
    lc.save(d => {
      d.meds = [];
    }),
    403,
  ),
  'A viewer cannot change anything',
);
ok(
  !(await linda.raw('POST', `/circles/${circle.id}/invites`, { role: 'caregiver', wrappedKey: 'x', wrapIv: 'y' }).then(
    () => true,
    () => false,
  )),
  'A viewer cannot invite people',
);

// Each section has its own key: a viewer sees everyday care but not health details, documents or expenses
ok(
  lc.data.meds?.length === 2 &&
    lc.data.info === undefined &&
    lc.data.vitals === undefined &&
    lc.data.expenses === undefined &&
    !lc.can('care'),
  'A viewer gets everyday care only, not care info, health readings or expenses',
);
const lindaId = lc.members.find(m => m.displayName === 'Linda').userId,
  jamesId0 = lc.members.find(m => m.displayName === 'James').userId;
ok(
  await expectError(linda.raw('GET', `/circles/${circle.id}/docs/doc_anything1`), 403),
  'Without document access the server refuses documents',
);

// Giving access later: no new key, the section key is simply handed over
await sarah.raw('PATCH', `/circles/${circle.id}/members/${lindaId}`, { sections: ['core', 'care'] });
await circle.load();
const handed = await circle.fillKeys();
await lc.load();
ok(handed > 0 && lc.data.info?.Allergies === 'Penicillin', 'Turning on Care info for Linda hands her the key');

// Taking access away: a new key for that section, which James never receives
await sarah.raw('PATCH', `/circles/${circle.id}/members/${jamesId0}`, { sections: ['core', 'care', 'docs'] });
const oldMoney = jc.all['money:1'];
await circle.rotate(['money']);
await jc.load();
ok(
  !jc.keys.money && jc.data.expenses === undefined && circle.keys.money.e === 2,
  'Turning off Expenses for James gives Expenses a new key he does not get',
);
const box = JSON.parse((await james.raw('GET', `/circles/${circle.id}`)).out.data.ciphertext);
let stillOpens = true;
try {
  const { decryptSection } = await import('../public/js/vault.js');
  await decryptSection(oldMoney, box.s.money, circle.id, 'money');
} catch {
  stillOpens = false;
}
ok(!stillOpens, 'A copy of the old Expenses key no longer opens the new data');
await jc.save(d => {
  d.meds.push({ name: 'Vitamin D3', times: ['12:00'] });
});
await circle.load();
ok(
  circle.data.expenses?.[0]?.what === 'Copay' && circle.data.meds.length === 3,
  "James's edits don't disturb the Expenses section he can't open",
);

// A second device for Sarah starts locked, then gets in with the recovery code
const sarah2 = await newDevice(sarah);
const locked = await (
  await import('../public/js/api.js')
).Circle.prototype.load.call(new (await import('../public/js/api.js')).Circle(sarah2, circle.id));
ok(locked.locked && locked.data.meds === undefined, "A new device can't read anything until it's let in");
const viaCode = await sarah2.unlockWithRecovery(circle.id, circle.recoveryCode.toLowerCase());
ok(
  viaCode.data.info?.Allergies === 'Penicillin' && viaCode.data.expenses?.[0]?.cents === 3000,
  `The recovery code lets a device back in (${circle.recoveryCode.slice(0, 9)}...)`,
);
const swap = circle.recoveryCode[10] === '7' ? '8' : '7';
ok(
  await sarah2
    .unlockWithRecovery(circle.id, circle.recoveryCode.slice(0, 10) + swap + circle.recoveryCode.slice(11))
    .then(
      () => false,
      () => true,
    ),
  'A typo in the recovery code is caught',
);
ok(
  await expectError(linda.raw('GET', `/circles/${circle.id}/recovery-keys`), 403),
  'Only owners and caregivers can use the recovery code',
);

// Approving a new device from one you already use
const sarah3 = await newDevice(sarah);
const myDevs = (await sarah.raw('GET', '/devices')).out.devices,
  pending = myDevs.find(d => d.id === sarah3.device.id);
ok(pending && !pending.admitted, 'A new device shows up as waiting for approval');
const asked = (await sarah3.raw('POST', `/devices/${sarah3.device.id}/ask`, {})).out;
ok(asked.admitted === false && asked.askedAt >= pending.createdAt, 'A waiting device can send its request again');
ok(
  await expectError(sarah3.raw('POST', `/devices/${sarah3.device.id}/ask`, {}), 429),
  'Asking again right away is held off for a few seconds',
);
ok(
  await expectError(linda.raw('POST', `/devices/${sarah3.device.id}/ask`, {}), 404),
  "Nobody can send a request for someone else's device",
);
await circle.approveDevice(pending);
const s3 = await new (await import('../public/js/api.js')).Circle(sarah3, circle.id).load();
ok(s3.data.meds.length === 3, 'A device approved from another one can read everything its owner can');
ok(
  (await sarah3.raw('POST', `/devices/${sarah3.device.id}/ask`, {})).out.admitted === true,
  'An approved device has nothing left to ask for',
);
ok(
  await expectError(
    linda.raw('PUT', `/circles/${circle.id}/keys`, {
      entries: [{ deviceId: sarah3.device.id, section: 'core', epoch: 1, wrapped: 'x' }],
    }),
    403,
  ),
  "A viewer can't hand keys to someone else's device",
);
ok(
  await expectError(
    linda.raw('PUT', `/circles/${circle.id}/keys`, {
      entries: [{ deviceId: linda.device.id, section: 'money', epoch: 2, wrapped: 'x' }],
    }),
    403,
  ),
  "Nobody can hand themselves a section they're not allowed",
);

// Document vault: each file has its own key, kept inside the encrypted Documents section
const photo = new TextEncoder().encode('pretend this is a photo of the insurance card: MEMBER ID 12345');
const fk = await newFileKey();
await sarah.raw(
  'PUT',
  `/circles/${circle.id}/docs/doc_insurance1`,
  await encryptFile(fk, photo, circle.id, 'doc_insurance1'),
);
await circle.save(d => {
  d.docs = [{ id: 'doc_insurance1', title: 'Insurance card', fk }];
});
await jc.load();
const stored = (await james.raw('GET', `/circles/${circle.id}/docs/doc_insurance1`)).out;
ok(
  !JSON.stringify(stored).includes('12345') && !JSON.stringify(stored).includes('MEMBER'),
  'The server copy of a document is unreadable',
);
ok(
  new TextDecoder()
    .decode(await decryptFile(jc.data.docs[0].fk, stored, circle.id, 'doc_insurance1'))
    .includes('MEMBER ID 12345'),
  'Another caregiver with document access can open it',
);
let swapped = true;
try {
  await decryptFile(fk, stored, circle.id, 'doc_other0001');
} catch {
  swapped = false;
}
ok(!swapped, 'A document cannot be passed off under another id');
ok(
  await expectError(linda.raw('PUT', `/circles/${circle.id}/docs/doc_linda001`, { iv: 'a', ciphertext: 'b' }), 403),
  'A viewer cannot add documents',
);
ok(
  await expectError(
    sarah.raw('PUT', `/circles/${circle.id}/docs/doc_big00001`, { iv: 'a', ciphertext: 'x'.repeat(1_900_000) }),
    400,
  ),
  'Oversized documents are refused',
);
ok(await expectError(sarah.raw('GET', `/circles/${circle.id}/docs/..%2Fetc`), 400), 'Bad document ids are refused');
await james.raw('DELETE', `/circles/${circle.id}/docs/doc_insurance1`);
ok(await expectError(sarah.raw('GET', `/circles/${circle.id}/docs/doc_insurance1`), 404), 'A deleted document is gone');

const members = (await sarah.raw('GET', `/circles/${circle.id}`)).out.members;
ok(
  members.map(m => m.role).join() === 'owner,caregiver,viewer' && members[2].sections.join() === 'core,care',
  'Member list shows roles and what each person can see',
);
const jamesId = members.find(m => m.displayName === 'James').userId;
ok(await expectError(james.raw('DELETE', `/circles/${circle.id}`), 403), 'Only the owner can delete the circle');
await sarah.raw('DELETE', `/circles/${circle.id}/members/${lindaId}`);
await circle.rotate(['core', 'care']);
ok(
  (await expectError(linda.raw('GET', `/circles/${circle.id}`), 404)) && circle.keys.core.e === 2,
  'Removing someone locks them out and gives what they could see new keys',
);
await jc.load();
ok(
  jc.data.meds.length === 3 && jc.data.info?.Allergies === 'Penicillin',
  'Everyone else gets the new keys automatically',
);

// Push notifications: the app encrypts for each browser; the server only forwards ciphertext
{
  const http = await import('node:http'),
    nodeCrypto = await import('node:crypto'),
    { jwtVerify, importJWK } = await import('jose');
  const ece = (await import('/tmp/ece/node_modules/http_ece/ece.js').catch(() => null))?.default;
  const got = [];
  const srv = http.createServer((rq, rs) => {
    const ch = [];
    rq.on('data', c => ch.push(c));
    rq.on('end', () => {
      got.push({ h: rq.headers, b: Buffer.concat(ch) });
      rs.writeHead(201);
      rs.end();
    });
  });
  await new Promise(r => srv.listen(8799, '127.0.0.1', r));
  const ua = nodeCrypto.createECDH('prime256v1');
  ua.generateKeys();
  const auth = nodeCrypto.randomBytes(16);
  const sub = (
    await james.raw('POST', '/push/subscribe', {
      endpoint: 'http://127.0.0.1:8799/push/abc',
      p256dh: ua.getPublicKey().toString('base64url'),
      auth: auth.toString('base64url'),
    })
  ).out;
  const targets = (await sarah.raw('GET', `/circles/${circle.id}/push-targets`)).out.targets;
  const tj = targets.find(x => x.subId === sub.id);
  ok(!!tj, "Sarah's app can see James's notification key to encrypt for him");
  const { encryptPush } = await import('../public/js/vault.js');
  const body = await encryptPush(tj.p256dh, tj.auth, { title: 'Footbridge', body: 'Sarah is covering Tuesday' });
  await sarah.raw('POST', `/circles/${circle.id}/push`, { items: [{ subId: sub.id, body }] });
  await new Promise(r => setTimeout(r, 300));
  const msg = got[0];
  ok(
    msg && msg.h['content-encoding'] === 'aes128gcm' && !msg.b.toString('latin1').includes('Tuesday'),
    'The push service receives only ciphertext',
  );
  const cfg = (await sarah.raw('GET', '/config')).out,
    [, t, k] = msg.h.authorization.match(/^vapid t=([^,]+), k=(.+)$/);
  const pubRaw = Buffer.from(cfg.vapidPublic, 'base64url'),
    vk = await importJWK(
      {
        kty: 'EC',
        crv: 'P-256',
        x: pubRaw.subarray(1, 33).toString('base64url'),
        y: pubRaw.subarray(33).toString('base64url'),
      },
      'ES256',
    );
  const v = await jwtVerify(t, vk).then(
    r => r.payload,
    () => null,
  );
  ok(v && v.aud === 'http://127.0.0.1:8799' && k === cfg.vapidPublic, 'The server signs each push with its VAPID key');
  if (ece)
    ok(
      ece
        .decrypt(msg.b, { version: 'aes128gcm', privateKey: ua, authSecret: auth })
        .toString()
        .includes('Sarah is covering Tuesday'),
      "James's browser can decrypt it",
    );
  // Reminders queued for later, replaced or cancelled by tag
  const later = Math.floor(Date.now() / 1000) + 3600;
  await sarah.raw('POST', `/circles/${circle.id}/push`, {
    items: [{ subId: sub.id, body, fireAt: later, tag: 'miss:2026-12-08:m1@08:00' }],
  });
  const q = (await sarah.raw('POST', `/circles/${circle.id}/push`, { items: [], cancel: ['miss:2026-12-08'] })).out;
  ok(got.length === 1 && q.sent === 0, 'Reminders can be scheduled and cancelled without being sent');
  // A week of reminders for a bigger family is well over the old 300-item cap
  const week = Array.from({ length: 900 }, (_, i) => ({
    subId: sub.id,
    body,
    fireAt: later + i * 60,
    tag: `r:wk:${i}`,
  }));
  const wq = (await sarah.raw('POST', `/circles/${circle.id}/push`, { items: week })).out;
  const wc = (await sarah.raw('POST', `/circles/${circle.id}/push`, { items: [], cancel: ['r:wk:'] })).out;
  ok(
    wq.queued === 900 && wq.sent === 0 && wc.sent === 0 && got.length === 1,
    'A week of reminders (900 here) is queued in one go, and cancelled by tag',
  );
  ok(
    await expectError(
      sarah.raw('POST', '/push/subscribe', { endpoint: 'http://evil.example/x', p256dh: 'a', auth: 'b' }),
      400,
    ),
    'Only real push services are accepted',
  );
  srv.close();
}

// Upgrading a version 1 circle (one shared key) the first time an owner opens it
{
  const { newCircleKey, encryptJSON, encryptBytes, makeInvite, decryptBytes, importKey } =
    await import('../public/js/vault.js');
  const { Circle } = await import('../public/js/api.js');
  const K = await newCircleKey();
  const id = (await sarah.raw('POST', '/circles', {})).out.id;
  await sarah.raw(
    'PUT',
    `/circles/${id}/docs/olddoc0001`,
    await encryptBytes(K, new TextEncoder().encode('OLD CARD'), id, 'olddoc0001'),
  );
  await sarah.raw('PUT', `/circles/${id}/data`, {
    baseVersion: 0,
    ...(await encryptJSON(
      K,
      {
        name: 'Walt',
        meds: [{ name: 'Metformin' }],
        info: { Allergies: 'None' },
        docs: [{ id: 'olddoc0001', title: 'Old card' }],
      },
      id,
    )),
  });
  const inv = await makeInvite(K); // an invite link made before the upgrade
  const oldInvite = (
    await sarah.raw('POST', `/circles/${id}/invites`, {
      role: 'caregiver',
      wrappedKey: inv.wrappedKey,
      wrapIv: inv.wrapIv,
    })
  ).out.id;
  const w = new Circle(sarah, id);
  w.legacyKey = K;
  await w.load();
  ok(w.v1 && w.data.name === 'Walt', 'A version 1 circle still opens with its old key');
  const newCode = await w.upgrade();
  ok(
    newCode && !w.v1 && w.keys.core && w.data.meds[0].name === 'Metformin',
    'Opening it as the owner upgrades it to a key per section, nothing lost',
  );
  const box = JSON.parse((await sarah.raw('GET', `/circles/${id}`)).out.data.ciphertext);
  ok(
    Object.keys(box.s).sort().join() === 'care,core,docs,money' && !JSON.stringify(box).includes('Walt'),
    'The upgraded data is stored by section, still unreadable to the server',
  );
  const cardBlob = (await sarah.raw('GET', `/circles/${id}/docs/olddoc0001`)).out;
  ok(
    new TextDecoder().decode(await decryptBytes(await importKey(w.data.docs[0].lk), cardBlob, id, 'olddoc0001')) ===
      'OLD CARD',
    'Documents uploaded before the upgrade still open',
  );
  const jw = await james.acceptInvite(oldInvite, inv.secret, 'James');
  ok(
    jw.data.info?.Allergies === 'None' && jw.keys.core,
    'An invite link from before the upgrade still works, and that device gets its own keys',
  );
  const viaNew = await (await newDevice(sarah)).unlockWithRecovery(id, newCode);
  ok(viaNew.data.name === 'Walt', 'The new recovery code works');

  // Someone leaving on their own: the next owner or caregiver to open it finishes the job
  const before = w.keys.core.e,
    jamesW = jw.members.find(m => m.displayName === 'James').userId;
  await james.raw('DELETE', `/circles/${id}/members/${jamesW}`);
  await w.load();
  ok(w.rotatePending, 'Leaving marks the sections they could see for new keys');
  await w.finishPendingRotation();
  await w.load();
  ok(w.keys.core.e === before + 1 && !w.rotatePending, 'The owner gives them new keys the next time they open it');

  // Two people changing access at the same moment don't end up with different keys
  const w2 = await new Circle(sarah, id).load();
  await Promise.all([w.rotate(['care']), w2.rotate(['care'])]);
  await w.load();
  await w2.load();
  ok(
    w.keys.care.e === w2.keys.care.e && w.data.info?.Allergies === 'None' && w2.data.info?.Allergies === 'None',
    'Simultaneous key changes settle on one key everyone can use',
  );
}

// Family messages: two people Sarah cares for (Grandma and Grandpa, each with their own screen)
// can message each other once Sarah connects them. Only someone who manages both can.
{
  const gma = await signIn('Gma ' + Date.now()),
    gpa = await signIn('Gpa ' + Date.now()),
    stranger = await signIn('Stranger ' + Date.now());
  for (const a of [gma, gpa, stranger]) await agree(a);
  const mk = async (who, name) => {
    const c = await sarah.createCircle({ name, meds: [] });
    const inv = parseInviteLink((await sarah.invite(c, 'recipient', 'https://x')).link);
    await who.acceptInvite(inv.inviteId, inv.secret, name);
    await c.load();
    return c;
  };
  const cg = await mk(gma, 'Grandma'),
    cp = await mk(gpa, 'Grandpa'),
    gmaId = (await gma.me()).user.id,
    gpaId = (await gpa.me()).user.id;
  const link = await sarah.createLink({ kind: 'link', a: { circle: cg.id }, b: { circle: cp.id }, msgs: [] });
  ok(
    link.kind === 'link' || (await sarah.me()).circles.find(c => c.id === link.id)?.kind === 'link',
    'A family conversation is its own kind of space',
  );
  ok(
    await expectError(stranger.raw('POST', `/circles/${link.id}/link-members`, { userId: gmaId, via: cg.id }), 404),
    "Someone outside it can't add people to it",
  );
  ok(
    await expectError(sarah.raw('POST', `/circles/${link.id}/link-members`, { userId: gmaId, via: cp.id }), 400),
    'Only the person cared for in that circle can be added from it',
  );
  ok(
    await expectError(sarah.raw('POST', `/circles/${circle.id}/link-members`, { userId: gmaId, via: cg.id }), 400),
    "People can't be added this way to an ordinary care circle",
  );
  await sarah.addLinkMember(link, gmaId, cg);
  await sarah.addLinkMember(link, gpaId, cp);
  ok(link.members.filter(m => m.role === 'recipient').length === 2, 'Both people are in the conversation');
  ok(
    await expectError(sarah.raw('POST', `/circles/${link.id}/link-members`, { userId: jamesId, via: circle.id }), 400),
    'A family conversation is between two people only',
  );
  // Grandma's own device can read it and write to it straight away, with no approval step.
  const gl = new link.constructor(gma, link.id);
  await gl.load();
  ok(!gl.locked && gl.data?.kind === 'link', "Grandma's device can open the conversation right away");
  await gl.save(d => ({ ...d, msgs: [{ id: 'm1', side: 'a', from: 'Grandma', text: 'Hello!', ts: Date.now() }] }));
  const pl = new link.constructor(gpa, link.id);
  await pl.load();
  ok(pl.data?.msgs?.[0]?.text === 'Hello!', "Grandpa's device reads Grandma's message");
  ok(
    await expectError(gma.raw('DELETE', `/circles/${link.id}`), 403),
    'Only the person who set it up can delete the conversation',
  );
  await sarah.raw('DELETE', `/circles/${link.id}`);
  ok(await expectError(gma.raw('GET', `/circles/${link.id}`), 404), 'Turning it off deletes it for both');
}

// Account deletion hands the circle to the next caregiver
await sarah.raw('DELETE', '/me');
const after = (await james.raw('GET', `/circles/${circle.id}`)).out;
ok(
  after.members.find(m => m.userId === jamesId).role === 'owner',
  'Deleting the owner account passes the circle to a caregiver',
);
ok(await expectError(sarah.me(), 401), 'Deleted account is signed out');

// Email sign-in: at most 3 live links per address; extra requests get no new link.
{
  const start = email =>
    fetch(BASE + '/api/auth/email/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, lang: 'es' }),
    }).then(r => r.json());
  const addr = 'flood-' + Date.now() + '@example.com';
  const a = [await start(addr), await start(addr), await start(addr), await start(addr)];
  ok(
    a.slice(0, 3).every(r => r.devLink) && !a[3].devLink && a[3].sent,
    'Email sign-in stops after 3 links per address',
  );
  ok(!!(await start('other-' + addr)).devLink, 'Another address still gets its link');
  ok(a[0].devLink.startsWith(BASE + '/signin#email-token='), 'The link points back at this site');
}

// Weather for the scene: looked up by town name, no sign-in needed, odd input refused.
{
  const wx = town => fetch(BASE + '/api/weather?town=' + encodeURIComponent(town));
  const r = await wx('Rainville, CT'),
    w = await r.json();
  ok(
    r.ok && w.now?.wx === 'rain' && /^\d\d:\d\d$/.test(w.sun?.rise) && w.hours?.length > 0,
    'Weather comes back for a town',
  );
  ok((await wx('<script>')).status === 400 && (await wx('')).status === 400, 'Weather refuses an odd town name');
}

// Removing a device: requests from it are refused with a code the app understands, and the app is told.
{
  const a = await signIn('Device test ' + Date.now());
  const old = await newDevice(a);
  let told = false;
  old.onDeviceRemoved = () => (told = true);
  ok(!!(await old.me()), 'A second device can use the account');
  await a.removeDevice(old.device.id);
  ok((await expectError(old.me(), 401)) && told, 'A removed device is signed out, and the app on it is told');
  ok(!!(await a.me()), 'The device that removed it keeps working');
}

// MyChart: the server only looks up sign-in addresses for known health systems.
{
  const r = await fetch(BASE + '/api/mychart/auth?base=' + encodeURIComponent('https://evil.example/fhir/'));
  ok(r.status === 400, 'MyChart lookup refuses an unknown health system');
  const cfg = await (await fetch(BASE + '/api/config')).json();
  ok(cfg.mychart?.sandbox === true && cfg.mychart?.live === false, 'MyChart starts in sandbox-only mode');
}

console.log(failures ? `\n${failures} failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
