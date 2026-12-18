// Talks to the Footbridge server and keeps one circle's decrypted data in sync.
//
// Each person cared for ("circle") has sections, each with its own key:
//   core  - calendar, medicines, messages, team plan (everyone on the team)
//   care  - care info: health details, contacts, patient portals, health readings
//   docs  - the document vault
//   money - shared expenses
// Each device has its own key pair. Section keys reach a device wrapped for that
// device's public key, so access can be given or taken away per person. When
// someone loses access, the section gets a new key ("epoch") they never receive.
import {
  encryptJSON,
  decryptJSON,
  openInvite,
  inviteLink,
  exportKey,
  importKey,
  SECTIONS,
  exportPublic,
  newSectionKey,
  newRecoveryKeys,
  recoveryPrivateKey,
  keyFromRecoveryCode,
  wrapFor,
  unwrapWith,
  encryptSection,
  decryptSection,
  sealKeys,
  openKeys,
  inviteSecretKey,
  newSecret,
} from './vault.js';

export class ApiError extends Error {
  constructor(status, msg, body) {
    super(msg);
    this.status = status;
    this.body = body;
  }
}

// Which fields of a person's data live in which section. Everything else is core.
export const SECTION_FIELDS = { care: ['info', 'contacts', 'portals', 'vitals'], docs: ['docs'], money: ['expenses'] };
export const sectionOf = f => Object.keys(SECTION_FIELDS).find(s => SECTION_FIELDS[s].includes(f)) || 'core';
export const DEFAULT_SECTIONS = {
  owner: SECTIONS,
  caregiver: SECTIONS,
  aide: ['core', 'care', 'docs'],
  viewer: ['core'],
  recipient: ['core', 'care'],
};
const MANAGERS = new Set(['owner', 'caregiver']);

export function createApi({ base = '', fetchFn = globalThis.fetch.bind(globalThis), headers = {} } = {}) {
  async function call(method, path, data) {
    const res = await fetchFn(base + '/api' + path, {
      method,
      credentials: 'include',
      headers: {
        ...(data !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(api.device ? { 'x-device': api.device.id } : {}),
        ...headers,
      },
      body: data !== undefined ? JSON.stringify(data) : undefined,
    });
    const out = await res.json().catch(() => ({}));
    if (res.status === 401 && out.code === 'device_removed') api.onDeviceRemoved?.();
    if (!res.ok) throw new ApiError(res.status, out.error || res.statusText, out);
    return { out, res };
  }
  const api = {
    raw: call,
    device: null, // { id, privateKey, pub } for this device, set by the app
    me: async () => (await call('GET', '/me')).out,
    onDeviceRemoved: null, // set by the app: this device was removed from the account
    listDevices: async () => (await call('GET', '/devices')).out.devices,
    removeDevice: id => call('DELETE', `/devices/${encodeURIComponent(id)}`),
    removeMemberDevice: (circleId, userId, deviceId) =>
      call(
        'DELETE',
        `/circles/${circleId}/members/${encodeURIComponent(userId)}/devices/${encodeURIComponent(deviceId)}`,
      ),

    // Registers this device's public key with the server.
    async registerDevice(keys, label) {
      const pub = await exportPublic(keys.publicKey);
      const { out } = await call('POST', '/devices', { pubkey: pub, label });
      return { id: out.id, privateKey: keys.privateKey, publicKey: keys.publicKey, pub };
    },

    // A new person cared for: fresh section keys, a recovery key pair, and the
    // keys handed to this device and to the recovery key. Returns the circle;
    // circle.recoveryCode is shown once for the owner to keep.
    async createCircle(initialData) {
      const rec = await newRecoveryKeys();
      const { out } = await call('POST', '/circles', { recoveryPub: rec.pub });
      const c = new Circle(api, out.id);
      c.role = 'owner';
      c.sections = [...SECTIONS];
      c.version = out.version;
      c.data = {};
      c.recoveryPub = rec.pub;
      for (const s of SECTIONS) c.setKey(s, 1, await newSectionKey());
      await c.putKeys([
        ...SECTIONS.map(s => ({ deviceId: api.device.id, pub: api.device.pub, section: s })),
        ...SECTIONS.map(s => ({ deviceId: 'recovery', pub: rec.pub, section: s })),
      ]);
      await c.save(() => initialData);
      c.recoveryCode = rec.code;
      return c;
    },

    // A family conversation between two people this person cares for. It has one key (core) and
    // no recovery code: anyone in it on a new device gets it by approving that device as usual.
    async createLink(initialData) {
      const { out } = await call('POST', '/circles', { kind: 'link' });
      const c = new Circle(api, out.id);
      c.role = 'owner';
      c.sections = [...SECTIONS];
      c.version = out.version;
      c.data = {};
      c.kind = 'link';
      c.setKey('core', 1, await newSectionKey());
      await c.putKeys([{ deviceId: api.device.id, pub: api.device.pub, section: 'core' }]);
      await c.save(() => initialData);
      return c;
    },
    // Add one of the two people, then hand the conversation's key to the devices they already
    // use in their own care circle (the ones that circle has let in).
    async addLinkMember(link, userId, viaCircle) {
      await call('POST', `/circles/${link.id}/link-members`, { userId, via: viaCircle.id });
      await link.load();
      const devs = (viaCircle.members.find(m => m.userId === userId)?.devices || []).filter(d => d.admitted);
      if (devs.length) await link.putKeys(devs.map(d => ({ deviceId: d.id, pub: d.pubkey, section: 'core' })));
      await link.load();
    },

    // An invite link carries the keys for the sections the new person may see,
    // sealed with a secret that stays after the # in the link.
    async invite(circle, role, origin, sections = DEFAULT_SECTIONS[role] || ['core'], ttlDays = 7) {
      const secret = newSecret(),
        give = {};
      for (const s of sections) if (circle.keys[s]) give[s] = circle.keys[s];
      const sealed = await sealKeys(await inviteSecretKey(secret), give);
      const { out } = await call('POST', `/circles/${circle.id}/invites`, {
        role,
        sections,
        ttlDays,
        wrappedKey: JSON.stringify(sealed),
        wrapIv: 'v2',
      });
      return { link: inviteLink(origin, out.id, secret), expiresAt: out.expiresAt };
    },

    async acceptInvite(inviteId, secret, displayName) {
      const { out } = await call('POST', `/invites/${inviteId}/accept`, { displayName });
      const c = new Circle(api, out.circleId);
      if (out.wrapIv === 'v2') {
        const keys = await openKeys(await inviteSecretKey(secret), JSON.parse(out.wrappedKey));
        for (const [s, k] of Object.entries(keys)) if (out.sections.includes(s)) c.setKey(s, k.e, k.key);
        await c.putKeys(
          Object.keys(keys)
            .filter(s => out.sections.includes(s))
            .map(s => ({ deviceId: api.device.id, pub: api.device.pub, section: s })),
        );
      } else c.legacyKey = await openInvite(secret, out.wrappedKey, out.wrapIv); // an invite made before version 2
      await c.load();
      return c;
    },

    // The team recovery code (owners and caregivers only) lets this device back in.
    async unlockWithRecovery(circleId, code) {
      const c = new Circle(api, circleId);
      const { out } = await call('GET', `/circles/${circleId}/recovery-keys`);
      if (!out.recoveryPub) {
        c.legacyKey = await keyFromRecoveryCode(code);
        await c.load();
        return c;
      } // a version 1 circle
      const priv = await recoveryPrivateKey(code, out.recoveryPub);
      for (const r of out.keys)
        c.setKey(
          r.section,
          r.epoch,
          await unwrapWith(priv, r.wrapped, circleId, r.section, r.epoch, 'recovery').catch(() => {
            throw new Error("That code doesn't match this care circle");
          }),
        );
      await c.load({ keepKeys: true });
      await c.putKeys(
        c.sections.filter(s => c.keys[s]).map(s => ({ deviceId: api.device.id, pub: api.device.pub, section: s })),
      );
      return c;
    },
  };
  return api;
}

export class Circle {
  constructor(api, id) {
    Object.assign(this, {
      api,
      id,
      version: 0,
      data: null,
      role: null,
      sections: [],
      members: [],
      recoveryPub: null,
      keys: {},
      all: {},
      opaque: {},
      legacyKey: null,
      v1: false,
      missing: [],
    });
  }
  setKey(section, epoch, key) {
    this.all[`${section}:${epoch}`] = key;
    if (!this.keys[section] || this.keys[section].e <= epoch) this.keys[section] = { e: epoch, key };
  }
  get manager() {
    return MANAGERS.has(this.role);
  }
  get locked() {
    return !this.keys.core && !this.v1;
  }
  can(section) {
    return !!this.keys[section] || (this.v1 && !!this.legacyKey);
  }

  // Hand the current key of a section to devices: [{deviceId, pub, section}].
  async putKeys(list, extra = {}) {
    const entries = [];
    for (const { deviceId, pub, section } of list) {
      const k = this.keys[section];
      if (!k) continue;
      entries.push({
        deviceId,
        section,
        epoch: k.e,
        wrapped: await wrapFor(pub, k.key, this.id, section, k.e, deviceId),
      });
    }
    if (entries.length || Object.keys(extra).length)
      await this.api.raw('PUT', `/circles/${this.id}/keys`, { entries, ...extra });
  }

  async absorb(out) {
    this.role = out.role;
    this.members = out.members;
    this.sections = out.sections || ['core'];
    this.recoveryPub = out.recoveryPub;
    this.rotatePending = !!out.rotatePending;
    this.kind = out.kind || null;
    const dev = this.api.device;
    for (const r of out.keys || []) {
      if (!dev || r.deviceId !== dev.id || this.all[`${r.section}:${r.epoch}`]) continue;
      const k = await unwrapWith(dev.privateKey, r.wrapped, this.id, r.section, r.epoch, dev.id).catch(() => null);
      if (k) this.setKey(r.section, r.epoch, k);
    }
    // A device that only has the old version 1 key picks up its section keys from the upgrade bundle.
    const legacy = (out.keys || []).find(r => r.deviceId === 'legacy');
    if (legacy && this.legacyKey && dev && !this.keys.core) {
      const keys = await openKeys(this.legacyKey, JSON.parse(legacy.wrapped)).catch(() => null);
      if (keys) {
        for (const [s, k] of Object.entries(keys)) if (this.sections.includes(s)) this.setKey(s, k.e, k.key);
        await this.putKeys(
          this.sections.filter(s => this.keys[s]).map(s => ({ deviceId: dev.id, pub: dev.pub, section: s })),
        ).catch(() => {});
      }
    }
  }

  async decode(blob) {
    this.missing = [];
    if (!blob || !blob.version) {
      this.v1 = false;
      return {};
    }
    if (blob.iv !== 'v2') {
      // version 1: one key for everything
      this.v1 = true;
      if (!this.legacyKey) {
        this.missing = ['core'];
        return {};
      }
      return decryptJSON(this.legacyKey, blob, this.id);
    }
    this.v1 = false;
    this.opaque = {};
    const box = JSON.parse(blob.ciphertext),
      data = {};
    for (const [s, part] of Object.entries(box.s || {})) {
      const key = this.all[`${s}:${part.e}`];
      if (!key) {
        this.opaque[s] = part;
        if (this.sections.includes(s)) this.missing.push(s);
        // The section has moved on to a newer key. An older key must never be used to write it again.
        if (this.keys[s] && this.keys[s].e < part.e) delete this.keys[s];
        continue;
      }
      Object.assign(data, await decryptSection(key, part, this.id, s));
    }
    return data;
  }
  async encode(data) {
    if (this.v1) return encryptJSON(this.legacyKey, data, this.id);
    const parts = {};
    for (const [f, v] of Object.entries(data || {})) (parts[sectionOf(f)] ??= {})[f] = v;
    const s = {};
    for (const sec of SECTIONS) {
      if (this.keys[sec])
        s[sec] = await encryptSection(this.keys[sec].key, parts[sec] || {}, this.id, sec, this.keys[sec].e);
      else if (this.opaque[sec]) s[sec] = this.opaque[sec]; // a section this person can't open is passed along untouched
    }
    return { iv: 'v2', ciphertext: JSON.stringify({ v: 2, s }) };
  }

  async load(opts = {}) {
    const { out } = await this.api.raw('GET', `/circles/${this.id}`);
    await this.absorb(out);
    this.data = await this.decode(out.data);
    this.version = out.data.version;
    return this;
  }

  // Cheap check for changes other people made. Returns true if data changed.
  async refresh() {
    const { out } = await this.api.raw('GET', `/circles/${this.id}?since=${this.version}`);
    const before = Object.keys(this.all).length;
    await this.absorb(out);
    if (!out.changed && Object.keys(this.all).length === before) return false;
    if (!out.changed) return this.load().then(() => true);
    this.data = await this.decode(out.data);
    this.version = out.data.version;
    return true;
  }

  // Saves a change. The change is a function applied to the data, so if
  // someone else saved first it is simply applied again to their version.
  async save(change, tries = 4) {
    for (let i = 0; i < tries; i++) {
      const draft = structuredClone(this.data);
      const next = change(draft) ?? draft; // a change may edit the draft in place or return new data
      const blob = await this.encode(next);
      try {
        const { out } = await this.api.raw('PUT', `/circles/${this.id}/data`, { baseVersion: this.version, ...blob });
        this.data = next;
        this.version = out.version;
        return this;
      } catch (e) {
        if (e.status !== 409) throw e;
        const cur = e.body.current;
        this.data = await this.decode(cur);
        if (this.missing.length) {
          await this.load();
        } // someone gave a section a new key; pick it up
        else this.version = cur.version;
      }
    }
    throw new Error('Could not save: too many people editing at once. Try again.');
  }

  // Devices that should hold a section: every let-in device of members allowed to see it.
  targets(section) {
    const out = [];
    for (const m of this.members)
      if (m.sections.includes(section))
        for (const d of m.devices || []) if (d.admitted) out.push({ deviceId: d.id, pub: d.pubkey, section });
    return out;
  }

  // Owners and caregivers top up keys: anyone allowed a section whose devices lack its current key.
  async fillKeys() {
    if (!this.manager) return 0;
    const list = [];
    for (const s of SECTIONS) {
      const k = this.keys[s];
      if (!k) continue;
      for (const t of this.targets(s)) {
        const d = this.members.flatMap(m => m.devices || []).find(x => x.id === t.deviceId);
        if (!d.held.includes(`${s}:${k.e}`)) list.push(t);
      }
    }
    if (list.length) {
      await this.putKeys(list);
      await this.load();
    }
    return list.length;
  }

  // New keys for sections someone just lost: hand them to everyone who still has
  // access and to the recovery key, re-encrypt, then throw the old keys away.
  async rotate(sections, tries = 3) {
    sections = sections.filter(s => this.keys[s]);
    if (!sections.length) return;
    await this.load();
    const fresh = {};
    for (const s of sections) fresh[s] = { e: this.keys[s].e + 1, key: await newSectionKey() };
    for (const [s, k] of Object.entries(fresh)) this.setKey(s, k.e, k.key);
    const list = sections.flatMap(s => this.targets(s));
    if (this.recoveryPub)
      list.push(...sections.map(s => ({ deviceId: 'recovery', pub: this.recoveryPub, section: s })));
    // Our own device must keep the new key even if the member list hasn't caught up.
    for (const s of sections)
      if (!list.some(x => x.deviceId === this.api.device.id && x.section === s))
        list.push({ deviceId: this.api.device.id, pub: this.api.device.pub, section: s });
    try {
      await this.putKeys(list, { claim: Object.fromEntries(Object.entries(fresh).map(([s, k]) => [s, k.e])) });
    } catch (e) {
      // someone else made a new key at the same moment: start over from theirs
      for (const [s, k] of Object.entries(fresh)) {
        delete this.all[`${s}:${k.e}`];
        delete this.keys[s];
      }
      if (e.status === 409 && tries > 1) {
        await this.load();
        return this.rotate(sections, tries - 1);
      }
      throw e;
    }
    await this.save(d => d);
    await this.api.raw('PUT', `/circles/${this.id}/keys`, {
      entries: [],
      prune: Object.fromEntries(Object.entries(fresh).map(([s, k]) => [s, k.e])),
      dropLegacy: true,
    });
  }

  // Someone left on their own: the first owner or caregiver to notice gives their sections new keys.
  async finishPendingRotation() {
    if (!this.manager || !this.rotatePending) return;
    const { out } = await this.api.raw('POST', `/circles/${this.id}/rotation`, {});
    if (out.sections.length) await this.rotate(out.sections);
  }

  // Version 1 circles (one shared key) are upgraded the first time an owner or
  // caregiver opens them. Other members' devices pick up their keys from a bundle
  // sealed with the old key, until the first time anyone loses access.
  async upgrade() {
    if (!this.v1 || !this.manager || !this.legacyKey) return null;
    const rec = await newRecoveryKeys(),
      old = this.legacyKey,
      docs = this.data.docs || [];
    for (const d of docs) if (!d.fk && !d.lk) d.lk = await exportKey(old); // older documents stay readable with their original key
    for (const s of SECTIONS) this.setKey(s, 1, await newSectionKey());
    this.recoveryPub = rec.pub;
    await this.putKeys(
      [
        ...this.sections.map(s => ({ deviceId: this.api.device.id, pub: this.api.device.pub, section: s })),
        ...SECTIONS.map(s => ({ deviceId: 'recovery', pub: rec.pub, section: s })),
      ],
      { recoveryPub: rec.pub },
    );
    const bundle = await sealKeys(old, this.keys);
    await this.api.raw('PUT', `/circles/${this.id}/keys`, {
      entries: [{ deviceId: 'legacy', section: 'core', epoch: 1, wrapped: JSON.stringify(bundle) }],
    });
    this.v1 = false;
    await this.save(d => {
      d.docs = docs;
      return d;
    });
    await this.fillKeys();
    return rec.code;
  }

  // Approve another device that belongs to the same person (they compared the code).
  async approveDevice(dev) {
    await this.putKeys(
      this.sections.filter(s => this.keys[s]).map(s => ({ deviceId: dev.id, pub: dev.pubkey, section: s })),
    );
  }
}
