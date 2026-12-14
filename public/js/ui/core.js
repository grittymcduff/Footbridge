// Shared helpers: dates, escaping, ids and the basic shape of a person.
// Plain script: shares top-level names with the other files in js/ui, loaded in order by index.html.
const pad = n => String(n).padStart(2, '0');
const ds = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const addD = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const parseD = s => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const fmtT = t => {
  const [h, m] = t.split(':').map(Number);
  return (h % 12 || 12) + ':' + pad(m) + (LANG === 'es' ? (h < 12 ? ' a. m.' : ' p. m.') : h < 12 ? ' am' : ' pm');
};
const fmtStamp = ts => {
  const d = new Date(ts);
  return (
    d.toLocaleDateString(LOC(), { month: 'short', day: 'numeric' }) +
    ', ' +
    fmtT(pad(d.getHours()) + ':' + pad(d.getMinutes()))
  );
};
const uid = () => Math.random().toString(36).slice(2, 9);
const T = new Date(),
  today = ds(T);

const blankInfo = () => ({ Allergies: '', Conditions: '', Insurance: '', Doctors: '', Notes: '' });
// Family mode: a person can be an adult being cared for, or a child (kind:'child').
const isKid = p => (p || C)?.kind === 'child';
// The caregiver's own profile (kind:'self'): their own medicines and appointments, private to them.
const isSelf = p => (p || C)?.kind === 'self';
const selfProfile = () => S?.people?.find(p => p.kind === 'self');
// Which children's privacy wording a parent agreed to (matches CHILD_CONSENT_VERSION in src/worker.js).
const CHILD_CONSENT_VERSION = '2026-12-13';
const kidInfo = () => ({ School: '', Teacher: '', Allergies: '', Doctor: '', Notes: '' });
const CANNED = [
  'Just got home from school',
  "I'm at practice",
  'Can you pick me up?',
  "I'm OK",
  'Running a little late',
  'Please call me',
];
function kidDefaults(p) {
  p.kind = 'child';
  p.chores ??= [];
  p.choreLog ??= {};
  p.canned ??= [...CANNED];
  p.theme ??= 'ocean';
  p.look ??= {};
  p.proposals ??= [];
  p.checkins ??= {};
  p.goals ??= [];
  p.goalHits ??= {};
  p.achEarned ??= {};
  p.achRewards ??= {};
  p.paid ??= {};
  if (
    !p.info ||
    (Object.keys(p.info).join() === Object.keys(blankInfo()).join() && !Object.values(p.info).some(Boolean))
  )
    p.info = kidInfo();
  return p;
}
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const choresOn = (date, p = C) =>
  (p.chores || []).filter(c => !c.days?.length || c.days.includes(parseD(date).getDay()));
const choreDone = (date, id, p = C) => p.choreLog?.[date]?.[id];
const fromKid = m => m.dir === 'up';
