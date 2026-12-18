// App state, saving, and medication and calendar scheduling math.
// Plain script: shares top-level names with the other files in js/ui, loaded in order by index.html.
// LIVE is set when this page is served by the Footbridge server (see js/live.js);
// otherwise the page runs as a self-contained demo on sample data.
let LOCK = null;
try {
  LOCK = JSON.parse(localStorage.getItem('fb-lock'));
} catch (e) {}
let S,
  LIVE = null,
  TRY = false; // TRY: the /demo walkthrough, sample data that is never saved
function demoState() {
  let s;
  try {
    s = JSON.parse(localStorage.getItem('fb-v2'));
  } catch (e) {}
  s = s && s.people && s.people.length ? s : sample();
  s.links ??= []; // family conversations between people cared for
  return s;
}
const defAlerts = () => ({
  med: { push: true, text: false, call: false },
  retry: 60,
  retryBy: 'text',
  second: 30,
  secondBy: 'call',
  esc: 30,
  escTo: [S.me],
  appt: { push: true, text: true, call: false },
  msg: { push: true, text: false },
  phone: '',
  consent: false,
});
const defMine = () => ({
  missed: { push: true, text: true, email: false },
  heads: { push: true, email: true },
  msgSeen: { push: false },
  summary: { on: true, time: '19:00' },
  phone: '',
  consent: false,
});
function normalizeDemo() {
  S.people.forEach(p => {
    p.alerts ??= defAlerts();
  });
  S.mine ??= {};
  S.team.forEach(t => {
    S.mine[t.name] ??= defMine();
  });
  if (S.people[0]?.id === 'p1' && !S.people[0].alerts.phone) {
    S.people[0].alerts.phone = '(555) 610-2234';
    S.people[0].alerts.consent = true;
    S.people[0].alerts.med.text = true;
  }
  // Sample weather towns (demos saved before towns existed get them too).
  if (S.people[0]?.id === 'p1') {
    S.people[0].busy = sampleBusy();
    S.people[0].town ??= 'Long Island, NY';
    if (S.mine.Sarah) S.mine.Sarah.town ??= 'Canton, CT';
  }
  S.signedIn ??= false;
}
let C;
const P = () => S.people.find(p => p.id === S.cur) || S.people[0];
const save = () => {
  if (LIVE) {
    LIVE.changed();
    return;
  }
  if (TRY) return;
  try {
    localStorage.setItem('fb-v2', JSON.stringify(S));
  } catch (e) {}
};
// Children's messages are kept for 90 days, then removed automatically (see the
// children's privacy notice and docs/data-retention.md).
const KID_MSG_DAYS = 90;
function pruneKidMsgs(p) {
  if (!isKid(p) || !p.msgs?.length) return;
  const cut = Date.now() - KID_MSG_DAYS * 864e5;
  if (p.msgs.some(m => m.ts < cut)) p.msgs = p.msgs.filter(m => m.ts >= cut);
}
// Activity log; "by" records who did it so others see it in "Since you last looked".
const act = t => {
  const by = t.startsWith(C.name + ' ') || t.startsWith(C.name + ':') ? C.name : S.me,
    e = { ts: Date.now(), text: t, by };
  C.activity.unshift(e);
  C.activity = C.activity.slice(0, 40);
  if (typeof onAct === 'function') onAct(e);
};

let view = 'c',
  tab = 'overview',
  calM = new Date(T.getFullYear(), T.getMonth(), 1),
  selD = today,
  zoom = 1;
try {
  zoom = +localStorage.getItem('fb-z') || 1;
} catch (e) {}

// A dose's record: log[date][key] is when it was taken (0 = not taken). logSt adds what kind:
// 'refused' (with 0), 'unsure' (no record yet: someone isn't sure), 'late' (checked off over an hour
// after it was due, so the time is when it was confirmed, not when it was taken). logNote is optional.
const EARLY_MS = 3600e3; // more than an hour before it's due counts as early
function doses(date, p = C) {
  const out = [],
    lg = p.log[date] || {},
    sx = p.logSt?.[date] || {},
    nt = p.logNote?.[date] || {},
    now = new Date();
  p.meds.forEach(m =>
    m.times.forEach(t => {
      const k = m.id + '@' + t,
        [h, mi] = t.split(':').map(Number),
        due = parseD(date);
      due.setHours(h, mi);
      let st = 'up';
      if (lg[k] === 0) st = sx[k] === 'refused' ? 'refused' : 'skip';
      else if (lg[k]) st = 'ok';
      else if (sx[k] === 'unsure') st = 'unsure';
      else if (now - due > 3600e3) st = 'bad';
      else if (now >= due - 1800e3) st = 'due';
      out.push({
        m,
        t,
        k,
        st,
        at: lg[k] || null,
        by: p.logBy?.[date]?.[k],
        how: sx[k] || '',
        note: nt[k] || '',
        dueAt: +due,
        early: !lg[k] && due - now > EARLY_MS,
      });
    }),
  );
  return out.sort((a, b) => a.t.localeCompare(b.t));
}
const stLbl = {
  ok: 'Taken',
  bad: 'Missed',
  due: 'Due now',
  up: 'Later',
  skip: 'Not taken',
  refused: 'Refused',
  unsure: 'Not sure',
};
const stIcon = { ok: '✓', bad: '✕', skip: '✕', refused: '✕', unsure: '?', due: '!', up: '·' };
// Doses someone should look at: missed, or someone wasn't sure.
const needsLook = x => x.st === 'bad' || x.st === 'unsure';
const daysLeft = m => Math.floor(m.left / m.perDay);
const upcoming = () =>
  C.appts.filter(a => a.date >= today).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
function occOn(e, d) {
  if (d < e.date) return false;
  if (d === e.date) return true;
  const a = parseD(e.date),
    b = parseD(d);
  if (e.repeat === 'yearly') return a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (e.repeat === 'monthly') return a.getDate() === b.getDate();
  if (e.repeat === 'weekly') return Math.round((b - a) / 864e5) % 7 === 0;
  return false;
}
function nextOcc(e, from = today) {
  if (e.repeat === 'none') return e.date >= from ? e.date : null;
  let d = parseD(from);
  for (let i = 0; i < 400; i++) {
    const k = ds(d);
    if (occOn(e, k)) return k;
    d = addD(d, 1);
  }
  return null;
}
const daysTo = k => Math.round((parseD(k) - parseD(today)) / 864e5);
const mailBy = k => ds(addD(parseD(k), -4));
function headsUps(p = C) {
  return p.events
    .map(e => {
      const n = nextOcc(e);
      if (!n) return null;
      const dt = daysTo(n);
      return dt > 0 && dt <= e.lead && !e.done?.[n] ? { e, n, dt } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.dt - b.dt);
}
const inTxt = dt => (dt === 1 ? 'tomorrow' : 'in ' + dt + ' days');
const eventsOn = (k, p = C) => p.events.filter(e => occOn(e, k));
const dayLbl = s =>
  s === today
    ? t('Today')
    : s === ds(addD(T, 1))
      ? t('Tomorrow')
      : parseD(s).toLocaleDateString(LOC(), { weekday: 'short', month: 'short', day: 'numeric' });

// Sample busy times for the demo team (fresh each load): James works weekdays 9 to 5,
// Linda has something Tuesday and Thursday mornings. Sarah (you, in the demo) hasn't shared.
function sampleBusy() {
  const out = { James: [], Linda: [] },
    base = new Date();
  base.setHours(0, 0, 0, 0);
  for (let i = 0; i < 60; i++) {
    const d = new Date(base.getTime() + i * 864e5),
      w = d.getDay(),
      at = (h, m = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).toISOString();
    if (w > 0 && w < 6) out.James.push([at(9), at(17)]);
    if (w === 2 || w === 4) out.Linda.push([at(10), at(12)]);
  }
  const at = Date.now() - 3 * 3600e3,
    to = base.getTime() + 60 * 864e5;
  return { James: { at, to, blocks: out.James }, Linda: { at, to, blocks: out.Linda } };
}
