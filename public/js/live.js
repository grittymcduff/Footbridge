// Live mode: runs when the page is served by the Footbridge server.
// Handles sign-in, loads and decrypts each care circle, saves changes
// (merging with anyone else's), polls for updates, and manages invites.
import { createApi, Circle } from './api.js';
import { keyStore, parseInviteLink, newDeviceKeys, deviceCode } from './vault.js';
import { merge3, same, clone } from './merge.js';
import { createTeam, ROLE_LABEL } from './live/team.js';
import { createDocs } from './live/docs.js';
import { startDeviceApprovals } from './live/devices.js';
import { createPush } from './live/push.js';
import { deviceLabel } from './live/device-label.js';

const POLL_MS = 8000;

export async function start(PL) {
  const api = createApi();
  const cfg = (await api.raw('GET', '/config')).out;
  document.title = cfg.appName;
  const entries = new Map(); // circleId -> { circle, base, local }
  let user = null,
    consent = null,
    locked = [],
    step = 'signin',
    gateKey = '',
    note = '',
    devLink = '';
  try {
    if (sessionStorage.getItem('fb-removed')) {
      sessionStorage.removeItem('fb-removed');
      note = t(
        'This device was removed from your account, so Footbridge signed it out and deleted its keys here. Sign in again to use it.',
      );
    }
  } catch (e) {}
  // What the parts in ./live/ share with this file.
  const ctx = {
    api,
    cfg,
    entries,
    PL,
    get user() {
      return user;
    },
    dropCircle: id => dropCircle(id),
    deviceRemoved: () => deviceRemoved(),
  };
  let saveTimer = null,
    saving = false,
    needRender = false,
    recipientShown = new Set();

  // ---------- links that open the app ----------
  let pendingInvite = null;
  try {
    pendingInvite = JSON.parse(sessionStorage.getItem('fb-invite') || 'null');
  } catch {}
  if (location.pathname === '/join' && location.hash.length > 1) {
    try {
      pendingInvite = parseInviteLink(location.href);
      sessionStorage.setItem('fb-invite', JSON.stringify(pendingInvite));
    } catch (e) {
      note = e.message;
    }
  }
  const emailToken =
    location.pathname === '/signin' && location.hash.startsWith('#email-token=') ? location.hash.slice(13) : null;
  // keep secrets out of the address bar; stay on /signin until signed in so a refresh doesn't land on the home page
  if (location.pathname !== '/' || location.hash)
    history.replaceState(null, '', location.pathname === '/' ? '/' : '/signin');

  const esc = PL.esc;
  const gBox = document.getElementById('gBox'),
    gate = document.getElementById('gate');
  const S = () => PL.S;

  // ---------- data ----------
  function normalize(d, id) {
    // a family conversation between two people, not a person
    if (d.kind === 'link') return { ...d, id, msgs: d.msgs || [] };
    const p = Object.assign(PL.blankPerson(d.name || 'Someone', d.full || d.name || 'Someone', d.rel || ''), d);
    p.id = id;
    p.prefs ??= {};
    p.info ??= {};
    p.alerts ??= PL.defAlerts();
    if (p.kind === 'child') PL.kidDefaults(p); // chores, check-ins, goals, achievements, theme
    return p;
  }
  const isLink = e => e.local.kind === 'link';
  function setPeople() {
    const prev = S()?.cur;
    const people = [...entries.values()].filter(e => !isLink(e)).map(e => e.local);
    PL.S = {
      people,
      links: [...entries.values()].filter(isLink).map(e => e.local),
      cur: people.some(p => p.id === prev) ? prev : people[0]?.id,
      me: user?.displayName || 'Me',
      team: [],
      mine: {},
      signedIn: true,
    };
  }
  async function addEntry(circle) {
    const local = normalize(circle.data || {}, circle.id);
    entries.set(circle.id, { circle, base: clone(local), local });
  }
  // This device's own key pair, made once per person signed in on it. The private half can't leave the device.
  let myCode = '';
  async function ensureDevice() {
    if (api.device?.userId === user.id) return;
    let d = await keyStore.get('device:' + user.id).catch(() => null);
    if (d) {
      const mine = (await api.raw('GET', '/devices')).out.devices;
      if (!mine.some(x => x.id === d.id)) return deviceRemoved(); // removed from the account elsewhere
    }
    if (!d) {
      const keys = await newDeviceKeys(),
        reg = await api.registerDevice(keys, deviceLabel());
      d = { id: reg.id, keys, pub: reg.pub };
      await keyStore.put('device:' + user.id, d).catch(() => {});
    }
    api.device = { id: d.id, privateKey: d.keys.privateKey, publicKey: d.keys.publicKey, pub: d.pub, userId: user.id };
    myCode = await deviceCode(d.pub);
  }
  const upgraded = [];
  async function openCircle(id) {
    const c = new Circle(api, id);
    c.legacyKey = (await keyStore.get(id).catch(() => null)) || null; // the single key from version 1, if this device has it
    await c.load();
    if (c.v1 && c.manager && c.legacyKey) {
      const code = await c.upgrade().catch(() => null);
      if (code) upgraded.push({ id, code });
    }
    if (c.manager && !c.locked)
      c.finishPendingRotation()
        .then(() => c.fillKeys())
        .catch(() => {});
    return c;
  }
  // Signed in only as a person cared for (every circle, open or still locked, has them as "recipient"):
  // they get their own simple screen and never the caregiver side, its menus or its setup steps.
  const caredOnly = () => {
    const roles = [...[...entries.values()].map(e => e.circle.role), ...locked.map(c => c.role)];
    return roles.length > 0 && roles.every(r => r === 'recipient');
  };
  async function loadAll() {
    const me = await api.me();
    user = me.user;
    consent = me.consent;
    locked = [];
    if (user.displayName && consent?.health?.current) await ensureDevice();
    for (const c of me.circles) {
      if (entries.has(c.id)) continue;
      try {
        const circle = await openCircle(c.id);
        if (circle.locked) locked.push({ ...c, members: circle.members });
        else await addEntry(circle);
      } catch (e) {
        if (e.status === 404) await keyStore.remove(c.id).catch(() => {});
        else locked.push(c);
      }
    }
    setPeople();
  }
  // A locked circle opens by itself once another device approves this one.
  setInterval(async () => {
    if (!user || !locked.length || document.hidden) return;
    for (const c of [...locked]) {
      try {
        const circle = await openCircle(c.id);
        if (!circle.locked) {
          await addEntry(circle);
          locked = locked.filter(x => x.id !== c.id);
          setPeople();
          if (!isLink(entries.get(c.id)))
            PL.toast('Approved', `${entries.get(c.id).local.name}'s care info is available on this device.`);
          gateKey = '';
          PL.render();
        }
      } catch {}
    }
  }, 8000);

  // A family conversation someone sets up while this app is open shows up without a reload.
  async function findNewLinks() {
    if (!user || document.hidden || !entries.size) return;
    const me = await api.me().catch(() => null);
    if (!me) return;
    let added = false;
    for (const c of me.circles)
      if (c.kind === 'link' && !entries.has(c.id) && !locked.some(x => x.id === c.id)) {
        const circle = await openCircle(c.id).catch(() => null);
        if (circle && !circle.locked) {
          await addEntry(circle);
          added = true;
        }
      }
    if (added) {
      S().links = [...entries.values()].filter(isLink).map(e => e.local);
      PL.render();
    }
  }
  setInterval(findNewLinks, 30000);
  document.addEventListener('visibilitychange', () => document.hidden || findNewLinks());

  // ---------- saving ----------
  function changed() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 700);
    clearTimeout(remTimer);
    remTimer = setTimeout(() => {
      const C = PL.C;
      if (C) push.syncReminders(C);
    }, 6000);
  }
  let remTimer = null;
  async function flush() {
    if (saving) {
      changed();
      return;
    }
    saving = true;
    try {
      for (const e of entries.values()) {
        if (same(e.local, e.base)) continue;
        if (e.circle.role === 'viewer') {
          // view-only: quietly undo local edits
          replaceInPlace(e.local, clone(e.base));
          PL.toast('View only', 'Your changes are not saved in this circle.');
          needRender = true;
          continue;
        }
        const base = clone(e.base),
          mine = clone(e.local);
        try {
          await e.circle.save(theirs => merge3(base, mine, theirs));
        } catch (err) {
          PL.toast(
            'Not saved yet',
            err.status === 403 ? 'You no longer have access to change this.' : 'Will retry shortly.',
          );
          if (err.status !== 403) changed();
          continue;
        }
        const saved = normalize(e.circle.data, e.circle.id);
        // keep anything typed while the save was on its way
        const next = merge3(mine, clone(e.local), saved);
        e.base = saved;
        if (!same(next, e.local)) {
          replaceInPlace(e.local, next);
          needRender = true;
        }
        if (!same(e.local, e.base)) changed();
      }
    } finally {
      saving = false;
    }
    if (needRender) softRender();
  }
  function replaceInPlace(target, src) {
    for (const k of Object.keys(target)) if (!(k in src)) delete target[k];
    Object.assign(target, src);
  }
  // Avoid redrawing under someone's cursor while they type, or over anything typed and not yet
  // sent (a half-written message, a form filled in but not added yet), even once focus has moved
  // on to its button. Fields that save as you type don't count: they're already saved.
  const unsent = () =>
    [...document.querySelectorAll('#cgMain input, #cgMain textarea, #parent input, #parent textarea')].some(
      el =>
        !['checkbox', 'radio', 'hidden', 'range'].includes(el.type) &&
        !el.matches('[data-pf],[data-info],[data-set],[data-ach],[data-change],[data-a]') &&
        el.value !== el.defaultValue,
    );
  function softRender() {
    const a = document.activeElement;
    if (
      (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) ||
      document.getElementById('modal').classList.contains('on') ||
      unsent()
    ) {
      needRender = true;
      return;
    }
    needRender = false;
    PL.render();
  }
  document.addEventListener('focusout', () =>
    setTimeout(() => {
      if (needRender) softRender();
    }, 50),
  );

  // ---------- staying in sync ----------
  async function poll() {
    if (saving || !user || document.hidden) return;
    let any = false;
    for (const e of entries.values()) {
      const membersBefore = JSON.stringify(e.circle.members),
        roleBefore = e.circle.role;
      let got;
      try {
        got = await e.circle.refresh();
      } catch (err) {
        if (err.status === 404) {
          const wasLink = isLink(e);
          dropCircle(e.circle.id);
          if (wasLink) PL.toast(t('Family messages'), t('A family conversation was turned off.'));
          else PL.toast('Removed', 'You no longer have access to a care circle.');
          any = true;
        }
        continue;
      }
      if (got) {
        const theirs = normalize(e.circle.data, e.circle.id);
        const next = merge3(e.base, clone(e.local), theirs);
        e.base = theirs;
        replaceInPlace(e.local, next);
        if (!same(e.local, e.base)) changed();
        any = true;
      }
      if (JSON.stringify(e.circle.members) !== membersBefore || e.circle.role !== roleBefore) any = true;
    }
    if (any) softRender();
  }
  setInterval(poll, POLL_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) poll();
  });

  function dropCircle(id) {
    entries.delete(id);
    keyStore.remove(id).catch(() => {});
    const s = S();
    if (!s) return;
    s.people = s.people.filter(p => p.id !== id);
    s.links = (s.links || []).filter(l => l.id !== id);
    if (s.cur === id) s.cur = s.people[0]?.id;
    if (!s.people.length) step = 'home';
  }

  // ---------- sign-in screen ----------
  const logo = `<div class="brand">${esc(cfg.appName)}</div>`;
  const lockNote = `<div class="lock"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2" fill="var(--indt)"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="var(--ind)" stroke-width="2.5"/></svg><span>Care details are encrypted on your device before they're saved. ${esc(cfg.appName)}'s server can't read them.</span></div>`;
  const noteHtml = () =>
    note ? `<p class="fine" style="color:var(--coral);font-size:var(--fs-md)" role="alert">${esc(note)}</p>` : '';

  function gateHtml() {
    if (step === 'signin')
      return `${logo}<h1 id="gH">${pendingInvite ? '<span class="nb">You\'ve Been Invited</span> <span class="nb">to Help</span>' : '<span class="nb">Caring for Someone,</span> <span class="nb">Kept in One Place</span>'}</h1>
      <p class="lead">${pendingInvite ? 'Sign in to join the care team. It only takes a moment.' : "Medicines, appointments and notes for the person you look after, whether it's just you or a whole family."}</p>${noteHtml()}
      <div class="sso">${cfg.appleClientId ? '<button class="apl" data-l="apple">Continue with Apple</button>' : ''}${cfg.googleClientId ? '<div id="gGoogle" style="display:flex;justify-content:center;min-height:44px"></div>' : ''}</div>
      ${(cfg.appleClientId || cfg.googleClientId) && cfg.emailLogin ? '<div class="or">or</div>' : ''}
      ${!cfg.appleClientId && !cfg.googleClientId && !cfg.emailLogin && !cfg.devLogin ? `<p class="lock" style="display:block">Sign-in is still being set up. Check back soon.</p>` : ''}
      ${cfg.emailLogin ? `<form data-f="email"><label for="lEmail">Email</label><input id="lEmail" type="email" autocomplete="email" required placeholder="you@example.com"><div class="sso" style="margin-top:10px"><button class="pri">Email me a sign-in link</button></div></form>` : ''}
      ${cfg.devLogin ? `<form data-f="dev" style="margin-top:16px;padding-top:12px;border-top:1px dashed var(--line)"><label for="lDev">Local testing: sign in as</label><input id="lDev" required placeholder="Sarah"><div class="sso" style="margin-top:10px"><button class="pri">Sign in (dev only)</button></div></form>` : ''}
      <div class="sso" style="margin-top:14px"><a class="tryLink" href="/demo">See how it works</a></div>
      ${lockNote}`;
    if (step === 'emailSent')
      return `${logo}<h1 id="gH">Check Your Email</h1><p class="lead">We sent you a sign-in link. It works for 15 minutes.</p>
      ${devLink ? `<p class="fine">Local testing: <a href="${esc(devLink)}">open the sign-in link</a></p>` : ''}<div class="sso"><button class="ghost" data-l="back">Use a different way</button></div>`;
    if (step === 'name')
      return `${logo}<h1 id="gH">What Should We Call You?</h1><p class="lead">The care team sees this name next to your updates.</p>${noteHtml()}
      <form data-f="name"><label for="lName">Your name</label><input id="lName" required maxlength="80" autocomplete="name"><div class="sso" style="margin-top:12px"><button class="pri">Continue</button></div></form>`;
    if (step === 'consent')
      return `${logo}<h1 id="gH"><span class="nb">Before You Add</span> <span class="nb">Health Information</span></h1>
      <p class="lead">${esc(cfg.appName)} stores the care details you and your team enter, which can include health information.</p>${noteHtml()}
      <ul class="cons">
        <li><b>What:</b> medicines, appointments, conditions, notes, contacts and anything else you type in, about yourself or the person you help.</li>
        <li><b>Why:</b> only to show it to you and the people you invite, and to send the reminders you set up. Never sold, never used for ads.</li>
        <li><b>How:</b> it's encrypted on your device before it's saved, so ${esc(cfg.appName)}'s server can't read it.</li>
        <li><b>Your choice:</b> you can delete your account and its data at any time.</li>
      </ul>
      <form data-f="consent"><label class="agree"><input type="checkbox" required id="cHealth"> <span>I agree that ${esc(cfg.appName)} may store the health information I enter, as described in the <a href="/privacy#health" target="_blank" rel="noopener">privacy policy</a>. If I enter information about someone else, I have their permission or am authorized to manage their care.</span></label>
      <div class="sso" style="margin-top:14px"><button class="pri">Agree and continue</button><button type="button" class="ghost" data-l="signout">No thanks, sign out</button></div></form>`;
    // home: choose who to open, add someone, or unlock on this device
    const people = [...entries.values()].filter(e => !isLink(e)).map(e => e.local);
    if (caredOnly())
      return `${logo}<h1 id="gH">Welcome, ${esc(user.displayName)}</h1>${noteHtml()}
      ${people.length ? `<div class="sso">${people.map(p => `<button class="pri" data-l="open" data-id="${esc(p.id)}">${esc(t('Open my screen'))}</button>`).join('')}</div>` : ''}
      ${locked.length ? `<div class="lock" style="display:block"><b>${esc(t('This phone or tablet needs to be approved'))}</b><p style="margin:4px 0 0">${esc(t('If you use Footbridge on another phone or tablet, open it there and it will ask to approve this one. Check that it shows this code:'))}</p><p class="devcode" aria-label="${esc(t('Approval code'))}">${esc(myCode)}</p><p style="margin:0">${esc(t('Or ask someone who helps care for you to send a new invite link.'))}</p><div class="sso" style="margin-top:10px"><button class="ghost" data-l="ask">${esc(t('Send the request again'))}</button></div><p class="muted" id="askNote" role="status" style="margin:6px 0 0;font-size:var(--fs-sm)">${esc(t('Not seeing it? Open Footbridge on the other device and wait a few seconds. The request appears at the bottom of the screen. You also get a notification there if notifications are turned on.'))} <a href="/help#new-device">${esc(t('Step-by-step guide'))}</a></p></div>` : ''}
      <div class="sso" style="margin-top:14px"><button class="ghost" data-l="signout">Sign out</button></div>`;
    return `${logo}<h1 id="gH">Welcome, ${esc(user.displayName)}</h1>${noteHtml()}
      ${
        people.length
          ? `<p class="lead">Who would you like to open?</p><div class="sso">${people.map(p => `<button data-l="open" data-id="${esc(p.id)}">${esc(p.full)}</button>`).join('')}</div>`
          : locked.length
            ? `<p class="lead">${esc(t('You already use Footbridge. Unlock your care info on this device below.'))}</p>`
            : `<p class="lead">${esc(t('Who are you keeping track of? You can add more people any time.'))}</p>
      <div class="starts"><button class="start" data-l="new" data-k="self"><b>${esc(t('Just me'))}</b><span>${esc(t('My own medicines, appointments and MyChart, with reminders on my phone.'))}</span></button><button class="start" data-l="new" data-k="adult"><b>${esc(t('Someone I care for'))}</b><span>${esc(t('A parent, spouse or friend, with a big, simple screen of their own.'))}</span></button><button class="start" data-l="new" data-k="child"><b>${esc(t('My kids'))}</b><span>${esc(t('Schedules, chores and a locked-down screen for each child.'))}</span></button></div>`
      }
      ${
        locked.length
          ? `<div class="lock" style="display:block"><b>${esc(locked.length === 1 ? t('Care info for 1 person is locked on this new device') : t('Care info for {n} people is locked on this new device', { n: locked.length }))}</b>
      <p style="margin:6px 0 0"><b>${esc(t('Easiest: approve it from a device you already use.'))}</b> ${esc(t('Open Footbridge on that phone or computer. It will ask to approve this device, and one approval unlocks everyone you help care for. Check that it shows this code:'))}</p>
      <p class="devcode" aria-label="${esc(t('Approval code'))}">${esc(myCode)}</p><p class="muted" style="margin:0;font-size:var(--fs-sm)">${esc(t('This screen updates by itself once you approve it.'))}</p>${lockedList()}<div class="sso" style="margin-top:10px"><button class="ghost" data-l="ask">${esc(t('Send the request again'))}</button></div><p class="muted" id="askNote" role="status" style="margin:6px 0 0;font-size:var(--fs-sm)">${esc(t('Not seeing it? Open Footbridge on the other device and wait a few seconds. The request appears at the bottom of the screen. You also get a notification there if notifications are turned on.'))} <a href="/help#new-device">${esc(t('Step-by-step guide'))}</a></p></div>
      <form data-f="unlock" class="lock" style="display:block"><b>${esc(t('No other device? Use a recovery code.'))}</b>
      <p style="margin:6px 0 8px">${esc(t('Each person you care for has their own recovery code. Footbridge showed it when you added them, on a screen titled "Save (name)’s recovery code". Enter one here and Footbridge finds whose it is. Repeat for each person.'))}</p>
      <label for="recIn">${esc(t('Recovery code'))}</label><input id="recIn" data-code placeholder="XXXX-XXXX-XXXX-…" autocomplete="off"><div class="sso" style="margin-top:8px"><button class="ghost">${esc(t('Unlock'))}</button></div></form>
      <p class="muted" style="font-size:var(--fs-sm)">${esc(t("Don't have either? Ask someone on the care team to send you a new invite link."))}</p>`
          : ''
      }
      <div class="sso" style="margin-top:14px">${people.length || locked.length ? `<button class="ghost" data-l="new">+ ${esc(t('Add someone'))}</button>` : ''}<button class="ghost" data-l="signout">Sign out</button></div>`;
  }
  // Each locked person, with what the server can say about them (the name itself is encrypted):
  // when you joined, who else is on the team, and which devices can still unlock it.
  // One nobody can unlock anymore can be removed, so it stops asking.
  function lockedList() {
    const when = sec => new Date(sec < 1e12 ? sec * 1000 : sec).toLocaleDateString(LOC(), { dateStyle: 'medium' });
    return `<ul class="locklist">${locked
      .map(c => {
        const ms = c.members || [],
          mine = ms.find(m => m.userId === user.id),
          others = ms.filter(m => m.userId !== user.id).map(m => m.displayName || t('Helper')),
          can = ms.flatMap(m =>
            (m.devices || [])
              .filter(d => d.admitted && d.id !== api.device?.id)
              .map(
                d =>
                  `${d.label || t('a device')} (${m.userId === user.id ? t('yours') : m.displayName || t('Helper')})`,
              ),
          ),
          owner = c.role === 'owner';
        return `<li><b>${esc(c.kind === 'link' ? t('A family conversation') : mine?.joinedAt ? t('Someone you added on {date}', { date: when(mine.joinedAt) }) : t('Someone you help care for'))}</b>
        <span>${esc(others.length ? t('Also on this team: {names}', { names: others.join(', ') }) : t('Nobody else is on this team.'))}</span>
        <span>${esc(can.length ? t('Can unlock it: {list}', { list: can.join('; ') }) : t('No device can unlock it anymore. Without its recovery code, it can only be removed.'))}</span>
        <button type="button" class="ghost" data-l="lockRm" data-id="${esc(c.id)}" data-owner="${owner ? 1 : ''}">${esc(owner ? t('Delete it') : t('Leave this team'))}</button></li>`;
      })
      .join('')}</ul>`;
  }
  function renderGate() {
    const show = step !== 'app';
    gate.classList.toggle('on', show);
    if (!show) {
      gateKey = '';
      return;
    }
    const key = step + '|' + note + '|' + entries.size + '|' + locked.length + '|' + devLink;
    if (key === gateKey) return; // don't wipe what someone is typing
    gateKey = key;
    gBox.innerHTML =
      // signed out: a way back to the home page (with a session cookie, / opens the app instead)
      (step === 'signin' ? `<a class="gback" href="/">← ${esc(t('Back to home page'))}</a>` : '') +
      gateHtml() +
      `<p class="fine" style="text-align:center;margin-top:20px">${step === 'signin' ? `<a href="/" style="color:inherit">${esc(t('Home page'))}</a> · ` : ''}<a href="/help" style="color:inherit">${esc(t('How to use Footbridge'))}</a> · <a href="/privacy" style="color:inherit">Privacy policy</a> · <button type="button" class="linkb" data-l="lang" data-noi18n lang="${LANG === 'es' ? 'en' : 'es'}">${LANG === 'es' ? 'English' : 'Español'}</button></p>`;
    if (step === 'signin' && cfg.googleClientId) mountGoogle();
  }

  async function signedIn() {
    note = '';
    if (location.pathname !== '/') history.replaceState(null, '', '/');
    await loadAll();
    if (!user.displayName) {
      step = 'name';
      return PL.render();
    }
    if (!consent?.health?.current) {
      step = 'consent';
      return PL.render();
    }
    if (pendingInvite) await acceptPending();
    // anything locked on this device is unlocked from the welcome screen (sidebar button)
    step = S().people.length && !locked.length ? 'app' : S().people.length ? 'app' : 'home';
    PL.render();
    for (const u of upgraded.splice(0)) {
      const p = entries.get(u.id)?.local;
      if (p) showRecovery(p, u.code, true, true);
    }
  }
  async function acceptPending() {
    const inv = pendingInvite;
    pendingInvite = null;
    sessionStorage.removeItem('fb-invite');
    try {
      await ensureDevice();
      const circle = await api.acceptInvite(inv.inviteId, inv.secret, user.displayName);
      if (circle.legacyKey) await keyStore.put(circle.id, circle.legacyKey);
      if (!entries.has(circle.id)) await addEntry(circle);
      locked = locked.filter(c => c.id !== circle.id);
      setPeople();
      S().cur = circle.id;
      if (circle.role === 'recipient') PL.view = 'p';
      PL.toast('Welcome to the team', `You can now help care for ${entries.get(circle.id).local.name}.`);
    } catch (e) {
      note = e.message || 'That invite could not be opened.';
      step = 'home';
    }
  }
  async function post(path, data) {
    return (await api.raw('POST', path, data)).out;
  }

  gBox.addEventListener('submit', async ev => {
    const f = ev.target.closest('[data-f]');
    if (!f) return;
    ev.preventDefault();
    note = '';
    const btn = f.querySelector('button');
    if (btn) btn.disabled = true;
    try {
      if (f.dataset.f === 'dev') {
        await post('/auth/dev', { name: f.querySelector('input').value.trim() });
        await signedIn();
      }
      if (f.dataset.f === 'email') {
        const r = await post('/auth/email/start', { email: f.querySelector('input').value.trim(), lang: LANG });
        devLink = r.devLink || '';
        step = 'emailSent';
      }
      if (f.dataset.f === 'name') {
        const n = f.querySelector('input').value.trim();
        await api.raw('PATCH', '/me', { displayName: n });
        user.displayName = n;
        await signedIn();
        return;
      }
      if (f.dataset.f === 'consent') {
        await api.raw('PATCH', '/me', { consent: 'health:' + consent.version });
        consent = { ...consent, health: { version: consent.version, current: true } };
        await signedIn();
        return;
      }
      if (f.dataset.f === 'unlock') {
        // One box for every locked person: try the code on each until one opens.
        const code = f.querySelector('input').value.trim();
        let id = null,
          circle = null;
        for (const c of locked) {
          try {
            circle = await api.unlockWithRecovery(c.id, code);
            id = c.id;
            break;
          } catch (e) {}
        }
        if (!circle)
          throw new Error(t("That code didn't open anyone's care info here. Check it against the code you saved."));
        if (circle.legacyKey) await keyStore.put(id, circle.legacyKey);
        if (circle.v1 && circle.manager) {
          const code = await circle.upgrade().catch(() => null);
          if (code) upgraded.push({ id, code });
        }
        await addEntry(circle);
        locked = locked.filter(c => c.id !== id);
        setPeople();
        if (!isLink(entries.get(id)))
          PL.toast('Unlocked', `${entries.get(id).local.name}'s care info is available on this device.`);
      }
    } catch (e) {
      note = e.message || 'Something went wrong';
    } finally {
      if (btn) btn.disabled = false;
    }
    gateKey = '';
    PL.render();
  });
  gBox.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-l]');
    if (!b) return;
    const a = b.dataset.l;
    if (a === 'lang') return setLang(LANG === 'es' ? 'en' : 'es');
    if (a === 'back') {
      step = 'signin';
      devLink = '';
    }
    if (a === 'signout') return signOut();
    if (a === 'lockRm') {
      const c = locked.find(x => x.id === b.dataset.id);
      if (!c) return;
      const owner = !!b.dataset.owner;
      if (b.dataset.sure !== '1') {
        b.dataset.sure = '1';
        b.textContent = owner
          ? t('Tap again to delete it for everyone. This can’t be undone.')
          : t('Tap again to leave this team');
        return;
      }
      b.disabled = true;
      try {
        if (owner) await api.raw('DELETE', `/circles/${c.id}`);
        else await api.raw('DELETE', `/circles/${c.id}/members/${user.id}`);
        await keyStore.remove(c.id).catch(() => {});
        locked = locked.filter(x => x.id !== c.id);
        setPeople();
        PL.toast(owner ? t('Deleted') : t('Left the team'), t('It won’t ask to be unlocked anymore.'));
      } catch (e) {
        b.disabled = false;
        PL.toast(t('That did not work'), e.message);
      }
      gateKey = '';
      PL.render();
      return;
    }
    if (a === 'ask') {
      const out = document.getElementById('askNote');
      b.disabled = true;
      try {
        const r = (await api.raw('POST', `/devices/${api.device.id}/ask`, {})).out;
        if (out)
          out.textContent = r.notified
            ? t('Sent. A notification is on its way to your other devices. Open it there and approve this device.')
            : t(
                'Sent. Now open Footbridge on your other device. The request appears at the bottom of the screen within a few seconds.',
              );
      } catch (e) {
        if (out)
          out.textContent = e.status === 429 ? t('Already sent. Wait a few seconds, then try again.') : e.message;
      }
      setTimeout(() => (b.disabled = false), 20000);
      return;
    }
    if (a === 'new') {
      if (caredOnly()) return;
      PL.openPersonForm(b.dataset.k);
      return;
    }
    if (a === 'open') {
      S().cur = b.dataset.id;
      step = 'app';
    }
    if (a === 'apple') {
      try {
        await appleSignIn();
        return;
      } catch (e) {
        note = e.message || 'Apple sign-in did not finish';
      }
    }
    gateKey = '';
    PL.render();
  });

  // ---------- Apple and Google ----------
  const loadScript = src =>
    new Promise((ok, fail) => {
      if (document.querySelector(`script[src="${src}"]`)) return ok();
      const s = document.createElement('script');
      s.src = src;
      s.onload = ok;
      s.onerror = () => fail(new Error('Could not load sign-in'));
      document.head.append(s);
    });
  async function mountGoogle() {
    try {
      await loadScript('https://accounts.google.com/gsi/client');
      google.accounts.id.initialize({
        client_id: cfg.googleClientId,
        callback: async r => {
          try {
            await post('/auth/google', { idToken: r.credential });
            await signedIn();
          } catch (e) {
            note = e.message;
            gateKey = '';
            PL.render();
          }
        },
      });
      const el = document.getElementById('gGoogle');
      el?.setAttribute('data-noi18n', ''); // Google's own button: translated by Google (locale below)
      if (el)
        google.accounts.id.renderButton(el, {
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          locale: LANG === 'es' ? 'es' : 'en', // Google draws this button itself, in this language
          shape: 'rectangular',
          width: Math.max(200, Math.min(320, el.clientWidth || 320)), // fits narrow phones
        });
    } catch (e) {
      /* Google unavailable: email and Apple still work */
    }
  }
  async function appleSignIn() {
    await loadScript('https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js');
    AppleID.auth.init({
      clientId: cfg.appleClientId,
      scope: 'name email',
      redirectURI: location.origin + '/signin',
      usePopup: true,
    });
    const r = await AppleID.auth.signIn();
    const n = r.user?.name ? [r.user.name.firstName, r.user.name.lastName].filter(Boolean).join(' ') : '';
    await post('/auth/apple', { idToken: r.authorization.id_token, name: n });
    await signedIn();
  }

  // ---------- hooks used by the page ----------
  function beforeRender(C) {
    const e = entries.get(C.id);
    if (!e) return;
    const s = S();
    s.me = user.displayName;
    s.team = e.circle.members.map(m => ({
      name: m.displayName || 'Helper',
      role: ROLE_LABEL[m.role] || m.role,
      userId: m.userId,
    }));
    C.prefs ??= {};
    s.mine = C.prefs;
    document.getElementById('selMe').style.display = 'none';
    document.querySelector('label[for="selMe"]').style.display = 'none';
    if (e.circle.role === 'recipient' && !recipientShown.has(C.id)) {
      recipientShown.add(C.id);
      PL.view = 'p';
    }
    let lb = document.getElementById('lockedBtn');
    if (locked.length && !lb) {
      lb = document.createElement('button');
      lb.id = 'lockedBtn';
      lb.className = 'ghost addp lockb';
      lb.onclick = () => {
        step = 'home';
        gateKey = '';
        PL.render();
      };
      document.querySelector('.who').append(lb);
    }
    if (lb) {
      lb.textContent = `Unlock care info (${locked.length})`;
      lb.hidden = !locked.length;
    }
    if (!document.getElementById('acctLinks')) {
      const box = document.createElement('div');
      box.id = 'acctLinks';
      box.style.cssText = 'display:flex;flex-direction:column;gap:2px;font-size:var(--fs-sm)';
      box.innerHTML = `<button class="ghost" data-l="deleteMe" style="color:var(--mute);font-weight:400;text-align:start;min-height:36px">Delete my account</button><a href="/help" style="color:var(--mute);padding:4px 14px">${esc(t('How to use Footbridge'))}</a><a href="/privacy" style="color:var(--mute);padding:4px 14px">Privacy policy</a>`;
      document.querySelector('.signout').after(box);
    }
    document.querySelector('.top .demo')?.remove(); // the sample-data note is for the demo only
    // the person cared for gets just their simple screen
    document.querySelector('.top .sw').style.display = e.circle.role === 'recipient' ? 'none' : '';
    if (e.circle.role === 'recipient') PL.view = 'p';
  }

  const team = createTeam(ctx),
    { teamCard, showRecovery, devicesCard } = team;

  // Record that this adult gave a parent's consent for a child profile (who, which wording, when).
  const childConsent = () => api.raw('PATCH', '/me', { consent: 'child:' + CHILD_CONSENT_VERSION });
  async function createPerson(p) {
    try {
      p.prefs = {};
      if (p.kind === 'child') await childConsent();
      const circle = await api.createCircle(p);
      await addEntry(circle);
      setPeople();
      S().cur = circle.id;
      step = 'app';
      PL.tab = 'info';
      PL.render();
      showRecovery(entries.get(circle.id).local, circle.recoveryCode, true);
    } catch (e) {
      PL.toast('Could not add', e.message);
    }
  }
  function confirmRemove(C) {
    const owner = entries.get(C.id)?.circle.role === 'owner';
    PL.openM(
      owner
        ? `<h2>Delete ${esc(C.full)}'s care info?</h2><p>This deletes it for the whole care team and can't be undone.</p><div class="acts"><button data-a="close">Keep</button><button class="pri" data-l="removeOk">Delete for everyone</button></div>`
        : `<h2>Leave ${esc(C.full)}'s care team?</h2><p>You'll stop seeing their care info. Someone on the team can invite you back.</p><div class="acts"><button data-a="close">Stay</button><button class="pri" data-l="removeOk">Leave</button></div>`,
    );
  }
  // This device was removed from the account (on another device): forget its keys and sign out.
  async function deviceRemoved() {
    await keyStore.clear().catch(() => {});
    try {
      sessionStorage.setItem('fb-removed', '1');
    } catch (e) {}
    await api.raw('POST', '/auth/signout', {}).catch(() => {});
    location.href = '/signin';
    return new Promise(() => {}); // stop here while the page changes
  }
  api.onDeviceRemoved = () => deviceRemoved();
  async function signOut() {
    await flush().catch(() => {});
    await api.raw('POST', '/auth/signout', {}).catch(() => {});
    location.href = '/';
  }

  PL.openPersonForm = (kind = 'adult') => personForm(kind);

  // ---------- family conversations ----------
  // Two people someone cares for can message each other, when the person setting it up manages
  // both (owner or caregiver). An adult needs their own Footbridge screen (they're a 'recipient'
  // member). A child may have no account, with their screen running under a parent's account:
  // then the parent, who sets this up and is in the conversation, is how that screen reads it.
  const MANAGE = ['owner', 'caregiver'];
  const recipientOf = id => entries.get(id)?.circle.members?.find(m => m.role === 'recipient');
  const ownScreen = id => entries.get(id)?.local.kind === 'child' || !!recipientOf(id);
  function linkable(C) {
    const e = entries.get(C.id);
    if (!e || !MANAGE.includes(e.circle.role)) return { ok: false, why: 'manage' };
    if (!ownScreen(C.id)) return { ok: false, why: 'screen' };
    const taken = new Set(
      S()
        .links.filter(l => l.a?.circle === C.id || l.b?.circle === C.id)
        .map(l => (l.a.circle === C.id ? l.b.circle : l.a.circle)),
    );
    const others = S().people.filter(
      p => p.id !== C.id && !taken.has(p.id) && MANAGE.includes(entries.get(p.id)?.circle.role) && ownScreen(p.id),
    );
    return { ok: true, others };
  }
  async function connect(C, P) {
    const a = entries.get(C.id),
      b = entries.get(P.id);
    if (!a || !b || !ownScreen(C.id) || !ownScreen(P.id))
      throw new Error(t('Both people need their own Footbridge screen first.'));
    const link = await api.createLink({
      kind: 'link',
      a: { circle: C.id, name: C.name },
      b: { circle: P.id, name: P.name },
      msgs: [],
      by: user.displayName,
      at: Date.now(),
    });
    for (const [e, id] of [
      [a, C.id],
      [b, P.id],
    ]) {
      const r = recipientOf(id); // a child may have their own account too, or use a parent's
      if (r) await api.addLinkMember(link, r.userId, e.circle);
    }
    await addEntry(link);
    S().links = [...entries.values()].filter(isLink).map(e => e.local);
  }
  async function disconnect(id) {
    await api.raw('DELETE', `/circles/${id}`);
    entries.delete(id);
    S().links = S().links.filter(l => l.id !== id);
  }

  const docs = createDocs(ctx);
  startDeviceApprovals(ctx, POLL_MS);
  const push = createPush(ctx);

  const live = {
    docs,
    push,
    can: (C, s) => entries.get(C.id)?.circle.can(s) ?? true,
    role: C => entries.get(C.id)?.circle.role,
    caredOnly,
    gate: renderGate,
    beforeRender,
    teamCard,
    devicesCard,
    createPerson,
    linkable,
    connect,
    disconnect,
    childConsent: () => childConsent().catch(() => {}),
    confirmRemove,
    signOut,
    changed,
    _merge: merge3,
    _entries: entries,
  };

  // ---------- start ----------
  PL.S = { people: [], cur: null, me: '', team: [], mine: {}, signedIn: false };
  setTimeout(async () => {
    try {
      if (emailToken)
        await post('/auth/email/verify', { token: emailToken }).catch(e => {
          note = e.message;
        });
      await api.me();
      await signedIn();
    } catch (e) {
      step = 'signin';
      PL.render();
    }
  });
  return live;
}
