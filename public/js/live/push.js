// Push notifications. Each one is encrypted on this device for each receiving browser's
// own keys; the server only forwards it. Scheduled reminders are encrypted ahead of time.
// Part of the signed-in app: ../live.js passes in what it shares.
import { encryptPush, fromB64 } from '../vault.js';
import { deviceLabel } from './device-label.js';

export function createPush(ctx) {
  const { api, cfg, entries, PL } = ctx;
  const targetsCache = new Map(),
    HELPERS = ['owner', 'caregiver', 'aide'];
  async function targetsFor(C) {
    const c = targetsCache.get(C.id);
    if (c && Date.now() - c.at < (c.list.length ? 120000 : 10000)) return c.list; // check again soon if nobody had notifications on
    const list = (await api.raw('GET', `/circles/${C.id}/push-targets`)).out.targets;
    targetsCache.set(C.id, { at: Date.now(), list });
    return list;
  }
  // to: 'team' (every helper but me), 'recipient', or one helper as { userId } or { name }.
  const pickTargets = (list, to) =>
    list.filter(x =>
      to === 'other' // in a family conversation: the other person in it
        ? x.role === 'recipient' && x.userId !== ctx.user.id
        : to === 'recipient'
          ? x.role === 'recipient'
          : x.userId !== ctx.user.id &&
            HELPERS.includes(x.role) &&
            (to?.userId ? x.userId === to.userId : to?.name ? x.name === to.name : true),
    );
  async function notify(C, to, payload) {
    const e = entries.get(C.id);
    if (!e || e.circle.role === 'viewer') return;
    const ts = pickTargets(await targetsFor(C), to);
    if (!ts.length) return;
    const items = [];
    for (const x of ts)
      items.push({ subId: x.subId, body: await encryptPush(x.p256dh, x.auth, { url: '/', ...payload }) });
    await api.raw('POST', `/circles/${C.id}/push`, { items });
  }
  // Reminders for the next week, encrypted now and sent by the server at the right time (the
  // server can't read the medicine list, so it can't schedule them itself). Any team member's
  // device that can write keeps them up to date; each one replaces the whole set. A week means
  // reminders keep coming even if nobody opens Footbridge for days, and a day before they'd
  // run out the team gets a nudge to open it.
  const HORIZON_DAYS = 7,
    RESYNC_MS = 6 * 3600e3, // resend at least this often, even with nothing changed
    lastSync = new Map(); // circle id -> { key, at }
  async function syncReminders(C, force = false) {
    if (C.kind === 'link') return; // a family conversation has no reminders
    const e = entries.get(C.id);
    if (!e || e.circle.role === 'viewer' || !e.circle.can('core')) return;
    const ts = await targetsFor(C);
    if (!ts.length) return;
    const P = e.local,
      al = P.alerts || {},
      now = Date.now(),
      until = now + HORIZON_DAYS * 864e5,
      items = [];
    // Skip the work when nothing that affects reminders changed since the last send.
    const key = JSON.stringify([
      PL.ds(new Date()),
      P.name,
      P.meds,
      P.log,
      P.logSt,
      P.appts,
      P.alerts,
      P.prefs,
      ts.map(x => x.subId + x.role + x.name),
    ]);
    const last = lastSync.get(C.id);
    if (!force && last && last.key === key && now - last.at < RESYNC_MS) return;
    // On your own profile ("Myself"), you are the one reminded: your own devices get "Time for
    // your ..." and, if it isn't marked, a gentle "Did you take ...?" Anyone you added as a
    // backup gets the missed-dose alert instead of you.
    const self = P.kind === 'self',
      rec = self ? ts.filter(x => x.role === 'owner') : pickTargets(ts, 'recipient'),
      // The missed-dose alert goes to the people picked in Alerts (everyone if nobody is),
      // minus anyone who turned it off for themselves.
      picked = al.escTo?.length ? al.escTo : null,
      team = ts.filter(
        x =>
          HELPERS.includes(x.role) &&
          !(self && x.role === 'owner') &&
          (!picked || picked.includes(x.name)) &&
          P.prefs?.[x.name]?.missed?.push !== false,
      );
    const add = (list, at, tag, payload) => {
      if (at > now && at < until) for (const x of list) items.push({ x, at, tag, payload: { ...payload, tag } });
    };
    for (let d = 0; d <= HORIZON_DAYS; d++) {
      const date = PL.ds(PL.addD(new Date(), d));
      for (const x of PL.doses(date, P)) {
        if (x.st === 'ok' || x.st === 'skip' || x.st === 'refused' || x.st === 'unsure') continue;
        const [h, m] = x.t.split(':').map(Number),
          due = PL.parseD(date);
        due.setHours(h, m);
        if (al.med?.push !== false)
          add(rec, +due, `r:${date}:${x.k}`, {
            title: `Time for your ${x.m.name}`,
            body: [x.m.dose, x.m.note].filter(Boolean).join(' · '),
          });
        add(team, +due + (al.retry || 60) * 60e3, `miss:${date}:${x.k}`, {
          title: `${P.name}: ${x.m.name} not taken yet`,
          body: `The ${PL.fmtT(x.t)} dose isn't marked taken. Open Footbridge to check in or mark it.`,
        });
        if (self && al.med?.push !== false)
          add(rec, +due + (al.retry || 60) * 60e3, `miss:self:${date}:${x.k}`, {
            title: `Did you take your ${x.m.name}?`,
            body: `Your ${PL.fmtT(x.t)} dose isn't marked taken yet. Tap to open Footbridge and mark it.`,
          });
      }
    }
    if (al.appt?.push !== false)
      for (const a of P.appts || []) {
        if (!a.time) continue;
        const at = PL.parseD(a.date);
        const [h, m] = a.time.split(':').map(Number);
        at.setHours(h, m);
        add(rec, +at - (a.remind || 60) * 60e3, `a:${a.id}`, {
          title: `Coming up: ${a.title}`,
          body: `${PL.fmtT(a.time)}${a.place ? ' · ' + a.place : ''}`,
        });
      }
    // The nudge before they run out, to the whole team.
    if (items.length) {
      const helpers = ts.filter(x => HELPERS.includes(x.role)),
        endDay = new Date(until).toLocaleDateString('en-US', { weekday: 'long' });
      add(helpers, until - 864e5, 'keep:', {
        title: self ? `Your reminders end ${endDay}` : `${P.name}: reminders end ${endDay}`,
        body: self
          ? `Your medicine and appointment reminders are set through ${endDay}. Open Footbridge to keep them going.`
          : `Medicine and appointment reminders are set through ${endDay}. Open Footbridge on any team device to keep them going.`,
      });
    }
    const out = [];
    for (const it of items)
      out.push({
        subId: it.x.subId,
        fireAt: Math.floor(it.at / 1000),
        tag: it.tag,
        body: await encryptPush(it.x.p256dh, it.x.auth, { url: '/', ...it.payload }),
      });
    await api.raw('POST', `/circles/${C.id}/push`, { items: out, cancel: ['r:', 'miss:', 'a:', 'keep:'] });
    lastSync.set(C.id, { key, at: now });
  }
  setInterval(() => {
    for (const e of entries.values()) syncReminders(e.local).catch(() => {});
  }, 15 * 60e3);
  const PUSH_KEY = 'fb-push';
  const push = {
    supported: () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
    on: () => {
      try {
        return !!localStorage.getItem(PUSH_KEY) && Notification.permission === 'granted';
      } catch {
        return false;
      }
    },
    blocked: () => 'Notification' in window && Notification.permission === 'denied',
    async enable() {
      if (!push.supported())
        throw new Error(
          t(
            "This browser can't get notifications. On an iPhone or iPad, add Footbridge to your Home Screen first, then open it from there.",
          ),
        );
      if ((await Notification.requestPermission()) !== 'granted')
        throw new Error(t('Notifications are turned off for Footbridge in this browser’s settings.'));
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ||
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64(cfg.vapidPublic) }));
      const j = sub.toJSON(),
        r = (
          await api.raw('POST', '/push/subscribe', {
            endpoint: j.endpoint,
            p256dh: j.keys.p256dh,
            auth: j.keys.auth,
            label: deviceLabel(),
          })
        ).out;
      localStorage.setItem(PUSH_KEY, r.id);
      targetsCache.clear();
      for (const e of entries.values()) syncReminders(e.local).catch(() => {});
    },
    async disable() {
      const id = localStorage.getItem(PUSH_KEY);
      localStorage.removeItem(PUSH_KEY);
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      await sub?.unsubscribe();
      if (id) await api.raw('DELETE', `/push/subscribe/${id}`).catch(() => {});
      targetsCache.clear();
    },
    notify: (C, to, payload) => notify(C, to, payload).catch(() => {}),
    syncReminders: (C, force) => syncReminders(C, force).catch(() => {}),
  };
  return push;
}
