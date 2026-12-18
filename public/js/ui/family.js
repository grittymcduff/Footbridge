// Family mode: themes, avatars, check-ins, goals, achievements, deals, and the sample data.
// Plain script: shares top-level names with the other files in js/ui, loaded in order by index.html.
// ---- themes, check-ins, goals, achievements (Family mode) ----
const KTHEMES = {
  ocean: ['Ocean', '#1f6fb5'],
  lagoon: ['Lagoon', '#0c7280'],
  forest: ['Forest', '#2e7d4f'],
  sunshine: ['Sunshine', '#946200'],
  sunset: ['Sunset', '#b8461f'],
  rose: ['Rose', '#c23b6a'],
  berry: ['Berry', '#8a3fa0'],
  night: ['Night sky', '#3b4aa8'],
  coral: ['Coral', '#c2452d'],
  grape: ['Grape', '#6a3fb5'],
  mint: ['Mint', '#1d7a62'],
};
// 12 original cartoon avatars, drawn in a 64x64 box
const E = (x, y, r = 3.4) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="#1e2233"/><circle cx="${x + 1}" cy="${y - 1}" r="${r / 3}" fill="#fff"/>`;
const AVATARS = {
  fox: [
    'Fox',
    '#ffe2c7',
    `<path d="M14 14l9 14-8 4zM50 14l-9 14 8 4z" fill="#e8742a"/><path d="M12 30c0-10 9-16 20-16s20 6 20 16c0 12-9 20-20 20S12 42 12 30z" fill="#f08a3a"/><path d="M14 34c6 2 10 6 12 12-8-2-12-6-12-12zM50 34c-6 2-10 6-12 12 8-2 12-6 12-12z" fill="#fff"/>${E(25, 32)}${E(39, 32)}<path d="M29 41h6l-3 3z" fill="#1e2233"/>`,
  ],
  cat: [
    'Cat',
    '#e4ecff',
    `<path d="M14 12l12 10-11 6zM50 12L38 22l11 6z" fill="#9aa4bd"/><circle cx="32" cy="35" r="19" fill="#b5bdd3"/>${E(25, 32)}${E(39, 32)}<path d="M30 39h4l-2 2.5z" fill="#e56b8a"/><path d="M14 38h10M14 42l10-2M50 38H40M50 42l-10-2" stroke="#6b7390" stroke-width="1.4" stroke-linecap="round"/>`,
  ],
  dog: [
    'Puppy',
    '#fff1d6',
    `<ellipse cx="13" cy="30" rx="7" ry="13" fill="#8a5a3b"/><ellipse cx="51" cy="30" rx="7" ry="13" fill="#8a5a3b"/><circle cx="32" cy="33" r="18" fill="#c48a5a"/><ellipse cx="32" cy="41" rx="9" ry="7" fill="#f2d3b4"/>${E(25, 30)}${E(39, 30)}<ellipse cx="32" cy="38" rx="3.5" ry="2.6" fill="#1e2233"/>`,
  ],
  bear: [
    'Bear',
    '#f2e6da',
    `<circle cx="16" cy="17" r="7" fill="#7a4f33"/><circle cx="48" cy="17" r="7" fill="#7a4f33"/><circle cx="32" cy="34" r="19" fill="#9a6640"/><ellipse cx="32" cy="41" rx="9" ry="7" fill="#d9b38c"/>${E(25, 31)}${E(39, 31)}<ellipse cx="32" cy="38" rx="3.4" ry="2.4" fill="#1e2233"/>`,
  ],
  panda: [
    'Panda',
    '#e3f3e8',
    `<circle cx="16" cy="17" r="7" fill="#1e2233"/><circle cx="48" cy="17" r="7" fill="#1e2233"/><circle cx="32" cy="34" r="19" fill="#fff"/><ellipse cx="25" cy="32" rx="5" ry="6" fill="#1e2233" transform="rotate(-20 25 32)"/><ellipse cx="39" cy="32" rx="5" ry="6" fill="#1e2233" transform="rotate(20 39 32)"/><circle cx="25.5" cy="31" r="1.6" fill="#fff"/><circle cx="38.5" cy="31" r="1.6" fill="#fff"/><ellipse cx="32" cy="40" rx="3" ry="2.2" fill="#1e2233"/>`,
  ],
  owl: [
    'Owl',
    '#efe7ff',
    `<path d="M14 16l8 8M50 16l-8 8" stroke="#6b4e3a" stroke-width="4" stroke-linecap="round"/><ellipse cx="32" cy="35" rx="19" ry="20" fill="#8a6a52"/><circle cx="24" cy="31" r="8" fill="#fff"/><circle cx="40" cy="31" r="8" fill="#fff"/>${E(24, 31, 3.8)}${E(40, 31, 3.8)}<path d="M29 39h6l-3 5z" fill="#f2a516"/>`,
  ],
  frog: [
    'Frog',
    '#e2f6dd',
    `<circle cx="21" cy="20" r="8" fill="#4caf50"/><circle cx="43" cy="20" r="8" fill="#4caf50"/><ellipse cx="32" cy="37" rx="21" ry="16" fill="#5cc062"/><circle cx="21" cy="20" r="5" fill="#fff"/><circle cx="43" cy="20" r="5" fill="#fff"/>${E(21, 20, 2.8)}${E(43, 20, 2.8)}<path d="M20 40q12 9 24 0" fill="none" stroke="#1e5e22" stroke-width="2.4" stroke-linecap="round"/><circle cx="18" cy="38" r="2.6" fill="#ff9db0" opacity=".7"/><circle cx="46" cy="38" r="2.6" fill="#ff9db0" opacity=".7"/>`,
  ],
  bunny: [
    'Bunny',
    '#ffe6ef',
    `<ellipse cx="24" cy="14" rx="5" ry="13" fill="#e9e3ee"/><ellipse cx="40" cy="14" rx="5" ry="13" fill="#e9e3ee"/><ellipse cx="24" cy="15" rx="2.4" ry="9" fill="#ffb3c7"/><ellipse cx="40" cy="15" rx="2.4" ry="9" fill="#ffb3c7"/><circle cx="32" cy="38" r="17" fill="#f3eff6"/>${E(25, 36)}${E(39, 36)}<path d="M30 42h4l-2 2.5z" fill="#ff7fa0"/>`,
  ],
  penguin: [
    'Penguin',
    '#ddf1ff',
    `<ellipse cx="32" cy="34" rx="20" ry="21" fill="#253048"/><path d="M32 22c9 0 14 6 14 14s-6 15-14 15-14-7-14-15 5-14 14-14z" fill="#fff"/>${E(26, 32)}${E(38, 32)}<path d="M28 39h8l-4 4z" fill="#f2a516"/>`,
  ],
  lion: [
    'Lion',
    '#fff3cc',
    `<circle cx="32" cy="33" r="24" fill="#c9701f"/><circle cx="32" cy="34" r="16" fill="#f4b545"/>${E(26, 31)}${E(38, 31)}<path d="M29 38h6l-3 3z" fill="#7a3d12"/><path d="M28 43q4 3 8 0" fill="none" stroke="#7a3d12" stroke-width="1.6" stroke-linecap="round"/>`,
  ],
  robot: [
    'Robot',
    '#e3eef6',
    `<path d="M32 8v8" stroke="#6b7a90" stroke-width="2.4"/><circle cx="32" cy="8" r="3" fill="#ff6b6b"/><rect x="14" y="16" width="36" height="34" rx="8" fill="#9fb2c7"/><rect x="19" y="24" width="10" height="9" rx="2" fill="#1e2233"/><rect x="35" y="24" width="10" height="9" rx="2" fill="#1e2233"/><circle cx="24" cy="28.5" r="2" fill="#6ff3ff"/><circle cx="40" cy="28.5" r="2" fill="#6ff3ff"/><rect x="22" y="39" width="20" height="5" rx="2.5" fill="#56667f"/><rect x="8" y="27" width="6" height="10" rx="2" fill="#7f93aa"/><rect x="50" y="27" width="6" height="10" rx="2" fill="#7f93aa"/>`,
  ],
  dino: [
    'Dino',
    '#e6f7ee',
    `<path d="M20 18l4-7 4 7 4-8 4 8 4-7 4 7" fill="#2f9e6a"/><ellipse cx="32" cy="36" rx="20" ry="18" fill="#3fbf82"/>${E(25, 31)}${E(39, 31)}<path d="M22 42q10 7 20 0" fill="none" stroke="#1d6a45" stroke-width="2.4" stroke-linecap="round"/><path d="M27 43l1.5 3 1.5-3M34 43l1.5 3 1.5-3" fill="#fff"/>`,
  ],
};
const avatar = (id, sz = 56) => {
  const a = AVATARS[id];
  return a
    ? `<svg class="av" width="${sz}" height="${sz}" viewBox="0 0 64 64" role="img" aria-label="${a[0]}"><circle cx="32" cy="32" r="32" fill="${a[1]}"/>${a[2]}</svg>`
    : '';
};
// Big themes for the kids' screen: each one changes fonts, colors, shapes and background
// (styles under "Kids' big themes" in app.css). [name, one line, preview background, preview accent, preview text]
const KSKINS = {
  pixel: ['Pixel Arcade', 'A retro handheld gadget', '#0d1b3d', '#7be07b', '#ffb59e'],
  pink: ['Dream Pink', 'Hot pink and sparkles', '#ffe3f1', '#c8177a', '#a8105f'],
  space: ['Outer Space', 'Stars and neon', '#0b0920', '#7ef0ff', '#c9b8ff'],
  jungle: ['Jungle', 'Leaves and sunshine', '#e3f0cf', '#2f6d1f', '#2f5d1f'],
  // Secret: shown only after it's unlocked (tap the bridge logo 5 times on a child's screen)
  hero: ['Hero HQ', 'Your secret hero gadget', '#0a1424', '#ff9a3c', '#3fe0cf'],
};
const KSKIN_SECRET = ['hero'];
// Hero HQ's mascot, an original hero: teal suit, orange cape, round helmet with a visor,
// and a hexagon badge with a flame.
const HERO_SVG = (size = 64) =>
  `<svg class="heroav" width="${size}" height="${size}" viewBox="0 0 64 64" role="img" aria-label="Hero">
  <path d="M14 34c-4 10-6 18-4 26h44c2-8 0-16-4-26z" fill="#ff9a3c"/>
  <path d="M20 36h24l4 24H16z" fill="#1fb3a4"/>
  <path d="M28 41l4-2.4 4 2.4v4.8L32 48l-4-2.2z" fill="#0a1424" stroke="#ffd36e" stroke-width="1.2"/>
  <path d="M32 41.2c1.4 1.4 1.8 2.6 0 4.4-1.8-1.8-1.4-3 0-4.4z" fill="#ff9a3c"/>
  <circle cx="32" cy="22" r="15" fill="#1fb3a4"/>
  <path d="M32 7v-3" stroke="#3fe0cf" stroke-width="2" stroke-linecap="round"/><circle class="heroant" cx="32" cy="3.2" r="2.4" fill="#ffd36e"/>
  <rect x="19" y="18" width="26" height="9" rx="4.5" fill="#0a1424" stroke="#ff9a3c" stroke-width="2"/>
  <circle cx="26" cy="22.5" r="2.2" fill="#3fe0cf"/><circle cx="38" cy="22.5" r="2.2" fill="#3fe0cf"/>
  <path d="M27 31c3 2 7 2 10 0" stroke="#0a1424" stroke-width="2" fill="none" stroke-linecap="round"/>
</svg>`;
const KBG = {
  none: ['Plain', ''],
  sky: ['Sky', '#6fb7ff'],
  mint: ['Mint', '#5fd3a1'],
  peach: ['Peach', '#ffab7a'],
  lavender: ['Lavender', '#b392ff'],
  sunny: ['Sunny', '#ffd24d'],
  bubblegum: ['Bubblegum', '#ff86c0'],
};
const nextDay = k => ds(addD(parseD(k), 1));
function runs(keys) {
  let best = 0,
    run = 0,
    prev = null;
  for (const k of keys) {
    run = prev && nextDay(prev) === k ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  return best;
}
function streakInfo(p = C) {
  const ci = p.checkins || {};
  let cur = 0,
    d = new Date(T);
  if (!ci[ds(d)]) d = addD(d, -1);
  while (ci[ds(d)]) {
    cur++;
    d = addD(d, -1);
  }
  return { cur, best: runs(Object.keys(ci).sort()), today: !!ci[today] };
}
const choreTotal = (p = C) => Object.values(p.choreLog || {}).reduce((n, o) => n + Object.keys(o || {}).length, 0);
const perfectDays = (p = C) =>
  Object.keys(p.choreLog || {})
    .sort()
    .filter(d => {
      const ch = choresOn(d, p);
      return ch.length && ch.every(c => p.choreLog[d]?.[c.id]);
    });
const ACH = [
  { id: 'first_chore', t: 'First chore', d: 'Finish your first chore', k: 'chore', n: 1, v: p => choreTotal(p) },
  { id: 'chores_10', t: 'Helping hand', d: 'Finish 10 chores', k: 'chore', n: 10, v: p => choreTotal(p) },
  { id: 'chores_25', t: 'Chore champion', d: 'Finish 25 chores', k: 'chore', n: 25, v: p => choreTotal(p) },
  { id: 'chores_50', t: 'Super helper', d: 'Finish 50 chores', k: 'chore', n: 50, v: p => choreTotal(p) },
  { id: 'chores_100', t: 'Chore legend', d: 'Finish 100 chores', k: 'chore', n: 100, v: p => choreTotal(p) },
  { id: 'streak_3', t: 'Warming up', d: 'Check in 3 days in a row', k: 'fire', n: 3, v: p => streakInfo(p).best },
  { id: 'streak_7', t: 'On fire', d: 'Check in 7 days in a row', k: 'fire', n: 7, v: p => streakInfo(p).best },
  { id: 'streak_30', t: 'Unstoppable', d: 'Check in 30 days in a row', k: 'fire', n: 30, v: p => streakInfo(p).best },
  {
    id: 'perfect_day',
    t: 'Perfect day',
    d: 'Finish every chore in one day',
    k: 'star',
    n: 1,
    v: p => perfectDays(p).length,
  },
  {
    id: 'perfect_week',
    t: 'Perfect week',
    d: 'Seven perfect days in a row',
    k: 'star',
    n: 7,
    v: p => runs(perfectDays(p)),
  },
  {
    id: 'goal_1',
    t: 'Goal getter',
    d: 'Reach a goal',
    k: 'trophy',
    n: 1,
    v: p => Object.keys(p.goalHits || {}).length,
  },
  {
    id: 'goal_5',
    t: 'Goal crusher',
    d: 'Reach 5 goals',
    k: 'trophy',
    n: 5,
    v: p => Object.keys(p.goalHits || {}).length,
  },
  {
    id: 'deal_1',
    t: 'Deal maker',
    d: 'Agree on a deal with your family',
    k: 'trophy',
    n: 1,
    v: p => (p.proposals || []).filter(x => x.status === 'accepted').length,
  },
];
const unitOf = g => (g.chores && g.checkins ? 'chores and check-ins' : g.checkins ? 'check-ins' : 'chores');
const recent = t => t && Date.now() - t < 3 * 86400e3;
function applyDeal(pr, target, reward) {
  if (pr.goalId) {
    const g = (C.goals || []).find(x => x.id === pr.goalId);
    if (g) {
      g.target = target;
      g.reward = reward;
    }
  } else
    (C.goals ??= []).push({
      id: uid(),
      title: pr.title,
      reward,
      target,
      chores: pr.chores !== false,
      checkins: !!pr.checkins,
      choreIds: [],
      period: pr.period || 'week',
      start: today,
    });
  pr.status = 'accepted';
  pr.final = { target, reward };
  pr.decidedAt = Date.now();
  act(
    `Deal! "${pr.title}": ${target} ${pr.goalId ? '' : 'to reach it'}${reward ? ' for ' + reward : ''}`.replace(
      '  ',
      ' ',
    ),
  );
}
const PERIOD = { week: 'This week', month: 'This month', once: 'No time limit' };
function periodStart(g) {
  if (g.period === 'week') {
    const off = (T.getDay() + 6) % 7;
    return ds(addD(T, -off));
  }
  if (g.period === 'month') return ds(new Date(T.getFullYear(), T.getMonth(), 1));
  return g.start || today;
}
function goalProgress(g, p = C) {
  const st = periodStart(g);
  let n = 0;
  if (g.chores)
    for (const [d, o] of Object.entries(p.choreLog || {}))
      if (d >= st) for (const id of Object.keys(o || {})) if (!g.choreIds?.length || g.choreIds.includes(id)) n++;
  if (g.checkins) for (const d of Object.keys(p.checkins || {})) if (d >= st) n++;
  return {
    n,
    st,
    pct: Math.min(100, Math.round((n / Math.max(1, g.target)) * 100)),
    done: n >= g.target,
    key: g.id + ':' + (g.period === 'once' ? 'once' : st),
  };
}
const synced = new Set();
// Records goals reached and achievements earned the first time they happen.
function syncAwards(p) {
  if (!isKid(p)) return;
  const quiet = !synced.has(p.id);
  synced.add(p.id);
  for (const g of p.goals || []) {
    const pr = goalProgress(g, p);
    if (pr.done && !p.goalHits[pr.key]) {
      p.goalHits[pr.key] = Date.now();
      // A deal to change a goal that's now reached no longer needs an answer.
      for (const d of p.proposals || [])
        if (d.goalId === g.id && (d.status === 'pending' || d.status === 'countered')) {
          d.status = 'closed';
          d.decidedAt = Date.now();
        }
      act2(p, `${p.name} reached the goal "${g.title}"`);
      if (!quiet && view === 'p') toast('Goal reached!', g.reward ? `${g.title}: ${g.reward}` : g.title);
    }
  }
  for (const a of ACH) {
    if (!p.achEarned[a.id] && a.v(p) >= a.n) {
      p.achEarned[a.id] = Date.now();
      act2(p, `${p.name} earned "${a.t}"`);
      if (!quiet && view === 'p') toast('New achievement!', a.t);
    }
  }
}
function act2(p, t) {
  p.activity.unshift({ ts: Date.now(), text: t });
  p.activity = p.activity.slice(0, 30);
}
function pendingRewards(p = C) {
  const out = [];
  for (const [key, ts] of Object.entries(p.goalHits || {})) {
    const g = (p.goals || []).find(x => x.id === key.split(':')[0]);
    if (g?.reward && !p.paid?.[key]) out.push({ key, what: `Goal: ${g.title}`, reward: g.reward, ts });
  }
  for (const [id, ts] of Object.entries(p.achEarned || {})) {
    const r = p.achRewards?.[id],
      a = ACH.find(x => x.id === id);
    if (r && a && !p.paid?.['ach:' + id]) out.push({ key: 'ach:' + id, what: `Achievement: ${a.t}`, reward: r, ts });
  }
  return out.sort((a, b) => b.ts - a.ts);
}
const dollars = t => {
  const m = String(t).match(/\$\s*(\d+(?:\.\d{1,2})?)/);
  return m ? +m[1] : 0;
};
const ICONS = {
  chore:
    '<path d="M7 12.5l3.2 3.2L17.5 8.4" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  fire: '<path d="M12 5c.6 2.4 3.6 3.6 3.6 7.2A3.6 3.6 0 0 1 12 15.8a3.6 3.6 0 0 1-3.6-3.6c0-1.5.8-2.4 1.6-3.2.1 1 .6 1.7 1.3 2 .2-2.2.3-3.9.7-6z" fill="#fff"/>',
  star: '<path d="M12 5.2l2 4.2 4.6.6-3.4 3.2.9 4.5-4.1-2.3-4.1 2.3.9-4.5-3.4-3.2 4.6-.6z" fill="#fff"/>',
  trophy:
    '<path d="M8.5 6h7v3.2a3.5 3.5 0 0 1-7 0zM8.5 7.2H6.6a2 2 0 0 0 2 2.6M15.5 7.2h1.9a2 2 0 0 1-2 2.6M12 12.7v2.2M9.5 16.8h5" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>',
};
const medal = (k, on) =>
  `<svg width="56" height="56" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="11" r="9.5" fill="${on ? 'var(--ka,#23408e)' : '#9aa3b8'}"/><circle cx="12" cy="11" r="7.6" fill="none" stroke="#fff" stroke-opacity=".35"/>${ICONS[k]}</svg>`;
const FLAME =
  '<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-2.5 1.3-4 2.7-5.3.2 1.7 1 2.8 2.2 3.3.4-3.6.5-6.5 1.1-10z" fill="#f2a516"/><path d="M12 13c.5 1.3 2.4 2 2.4 4a2.4 2.4 0 0 1-4.8 0c0-1.1.7-1.8 1.3-2.4.2.7.6 1 1.1 1.2-.1-1.2-.1-2 0-2.8z" fill="#ffd56b"/></svg>';
const blankPerson = (name, full, rel) => ({
  id: uid(),
  name,
  full,
  rel,
  alerts: defAlerts(),
  portals: [],
  vitals: [],
  meds: [],
  log: {},
  appts: [],
  events: [],
  msgs: [],
  contacts: [],
  info: blankInfo(),
  activity: [],
});
const EV = {
  birthday: {
    label: 'Birthday',
    repeat: 'yearly',
    lead: 10,
    task: 'Pick out a card and mail it so it arrives on time.',
    mail: true,
  },
  anniversary: { label: 'Anniversary', repeat: 'yearly', lead: 10, task: 'Send a card or plan a call.', mail: true },
  holiday: {
    label: 'Holiday',
    repeat: 'yearly',
    lead: 21,
    task: 'Plan gifts, cards and who is visiting.',
    mail: false,
  },
  vacation: {
    label: 'Vacation or trip',
    repeat: 'none',
    lead: 7,
    task: 'Refill medicines, arrange mail and pet care, pack.',
    mail: false,
  },
  visit: { label: 'Visit', repeat: 'none', lead: 3, task: 'Tidy up and get groceries.', mail: false },
  practice: {
    label: 'Practice',
    repeat: 'weekly',
    lead: 1,
    task: 'Pack gear and a water bottle.',
    mail: false,
    kid: true,
  },
  game: {
    label: 'Game or meet',
    repeat: 'none',
    lead: 2,
    task: 'Uniform clean, snacks ready, check the location.',
    mail: false,
    kid: true,
  },
  school: {
    label: 'School event',
    repeat: 'none',
    lead: 3,
    task: 'Sign any forms and check what to bring.',
    mail: false,
    kid: true,
  },
  other: { label: 'Other', repeat: 'none', lead: 3, task: '', mail: false },
};
const REP = { none: 'Does not repeat', weekly: 'Every week', monthly: 'Every month', yearly: 'Every year' };
function sample() {
  const y = ds(addD(T, -1)),
    h = 3600e3;
  const a = {
    id: 'p1',
    name: 'Margaret',
    full: 'Margaret Doyle',
    rel: 'Mother',
    town: 'Long Island, NY',
    meds: [
      {
        id: 'm1',
        name: 'Lisinopril',
        dose: '10 mg tablet',
        times: ['08:00'],
        purpose: 'Blood pressure',
        note: 'With breakfast',
        left: 24,
        perDay: 1,
      },
      {
        id: 'm2',
        name: 'Metformin',
        dose: '500 mg tablet',
        times: ['08:00', '18:00'],
        purpose: 'Blood sugar',
        note: 'With food',
        left: 9,
        perDay: 2,
      },
      {
        id: 'm3',
        name: 'Atorvastatin',
        dose: '20 mg tablet',
        times: ['21:00'],
        purpose: 'Cholesterol',
        note: 'At bedtime',
        left: 41,
        perDay: 1,
      },
      {
        id: 'm4',
        name: 'Vitamin D3',
        dose: '1000 IU softgel',
        times: ['12:00'],
        purpose: 'Supplement',
        note: 'With lunch',
        left: 60,
        perDay: 1,
      },
    ],
    log: {},
    appts: [
      {
        id: 'a1',
        title: 'Dr. Patel, cardiology check-up',
        date: ds(addD(T, 1)),
        time: '10:30',
        place: 'Bristol Heart Center, 2nd floor',
        notes: 'Bring blood pressure log. James is driving.',
        remind: 120,
      },
      {
        id: 'a2',
        title: 'Hair appointment',
        date: ds(addD(T, 3)),
        time: '14:00',
        place: 'Main Street Salon',
        notes: '',
        remind: 60,
      },
      {
        id: 'a3',
        title: 'Lab work (fasting)',
        date: ds(addD(T, 6)),
        time: '08:15',
        place: 'Quest Diagnostics',
        notes: 'No breakfast before. Take morning pills after.',
        remind: 720,
      },
      { id: 'a4', title: 'Lunch with Sarah', date: today, time: '12:30', place: 'Home', notes: '', remind: 60 },
    ],
    msgs: [
      {
        id: 'g1',
        from: 'Sarah',
        text: 'Hi! James will pick you up at 10:00 tomorrow for Dr. Patel.',
        ts: Date.now() - h * 3,
        ack: false,
      },
      { id: 'g2', from: 'James', text: 'Great talking to you last night.', ts: Date.now() - h * 20, ack: true },
    ],
    // A couple of weeks of readings, as a family managing blood pressure and diabetes might log them.
    vitals: [
      ...[138, 134, 141, 131, 136, 129, 133, 127, 135, 130].map((a, i) => ({
        id: 'vb' + i,
        kind: 'bp',
        a,
        b: [86, 84, 88, 80, 85, 79, 83, 78, 84, 81][i],
        ts: Date.now() - (i * 1.4 + 0.6) * 24 * h,
        by: i % 3 ? 'Margaret' : 'Sarah',
      })),
      ...[124, 131, 118, 127, 122, 135, 119].map((a, i) => ({
        id: 'vs' + i,
        kind: 'sugar',
        a,
        when: 'Fasting',
        ts: Date.now() - (i * 2 + 0.7) * 24 * h,
        by: 'Margaret',
      })),
      ...[161.2, 161.8, 162.4].map((a, i) => ({
        id: 'vw' + i,
        kind: 'weight',
        a,
        ts: Date.now() - (i * 7 + 1) * 24 * h,
        by: 'Sarah',
      })),
    ],
    portals: [
      {
        id: 'pt1',
        name: 'Bristol Health MyChart',
        url: 'https://mychart.example.org/bristolhealth',
        note: 'Sarah has proxy access',
      },
    ],
    contacts: [
      { name: 'Sarah', role: 'Daughter', phone: '(555) 201-4432' },
      { name: 'James', role: 'Son', phone: '(555) 318-9020' },
      { name: 'Dr. Anita Patel', role: 'Cardiologist', phone: '(555) 440-1200' },
      { name: 'CVS Pharmacy', role: 'Pharmacy', phone: '(555) 440-7781' },
    ],
    info: {
      Allergies: 'Penicillin (rash), shellfish',
      Conditions: 'High blood pressure, type 2 diabetes',
      Insurance: 'Medicare + supplemental plan; cards in kitchen drawer',
      Doctors: 'Primary: Dr. Lee. Cardiology: Dr. Patel.',
      Notes: 'Prefers morning appointments. Hard of hearing on left side.',
    },
    events: [
      {
        id: 'e1',
        type: 'birthday',
        title: "Sarah's birthday",
        date: ds(addD(new Date(T.getFullYear() - 1, T.getMonth(), T.getDate()), 6)),
        repeat: 'yearly',
        lead: 10,
        task: EV.birthday.task,
        done: {},
      },
      {
        id: 'e2',
        type: 'holiday',
        title: 'Christmas',
        date: '2020-12-25',
        repeat: 'yearly',
        lead: 21,
        task: EV.holiday.task,
        done: {},
      },
      {
        id: 'e3',
        type: 'visit',
        title: 'Grandkids visiting for the weekend',
        date: ds(addD(T, 8)),
        repeat: 'none',
        lead: 3,
        task: 'Make up the guest room and pick up groceries.',
        done: {},
      },
      {
        id: 'e4',
        type: 'anniversary',
        title: 'James & Kate anniversary',
        date: ds(addD(new Date(T.getFullYear() - 6, T.getMonth(), T.getDate()), 17)),
        repeat: 'yearly',
        lead: 10,
        task: EV.anniversary.task,
        done: {},
      },
    ],
    activity: [
      { ts: Date.now() - h * 3, text: 'Sarah sent a message to Margaret' },
      { ts: Date.now() - h * 26, text: 'James added "Hair appointment"' },
    ],
  };
  a.log[y] = {
    'm1@08:00': Date.now() - 86400e3,
    'm2@08:00': Date.now() - 86400e3,
    'm2@18:00': Date.now() - 80000e3,
    'm4@12:00': Date.now() - 84000e3,
  };
  const b = {
    id: 'p2',
    name: 'Walt',
    full: 'Walter Brooks',
    rel: 'Neighbor',
    town: 'Canton, CT',
    meds: [
      {
        id: 'w1',
        name: 'Donepezil',
        dose: '5 mg tablet',
        times: ['20:00'],
        purpose: 'Memory',
        note: 'Before bed',
        left: 5,
        perDay: 1,
      },
      {
        id: 'w2',
        name: 'Eye drops',
        dose: '1 drop each eye',
        times: ['09:00', '21:00'],
        purpose: 'Glaucoma',
        note: 'Both eyes',
        left: 40,
        perDay: 2,
      },
    ],
    log: {},
    appts: [
      {
        id: 'b1',
        title: 'Eye doctor',
        date: ds(addD(T, 2)),
        time: '09:30',
        place: 'Clearview Eye Care',
        notes: 'Sarah will drive. Bring current drops.',
        remind: 720,
      },
      { id: 'b2', title: 'Grocery delivery', date: today, time: '16:00', place: 'Home', notes: '', remind: 30 },
    ],
    msgs: [],
    contacts: [
      { name: 'Sarah', role: 'Neighbor and helper', phone: '(555) 201-4432' },
      { name: 'Linda Brooks', role: 'Daughter (lives out of state)', phone: '(555) 662-0198' },
    ],
    info: { ...blankInfo(), Allergies: 'None known', Notes: 'Linda is the primary contact. Spare key with Sarah.' },
    events: [
      {
        id: 'f1',
        type: 'visit',
        title: 'Linda visiting from Ohio',
        date: ds(addD(T, 12)),
        repeat: 'none',
        lead: 4,
        task: 'Spare key for Linda; tidy the spare room.',
        done: {},
      },
      {
        id: 'f2',
        type: 'birthday',
        title: "Linda's birthday",
        date: ds(addD(new Date(T.getFullYear() - 1, T.getMonth(), T.getDate()), 4)),
        repeat: 'yearly',
        lead: 10,
        task: EV.birthday.task,
        done: {},
      },
    ],
    activity: [{ ts: Date.now() - h * 30, text: 'Linda added "Eye doctor"' }],
  };
  const wd = T.getDay(),
    wk = [1, 2, 3, 4, 5];
  const c = {
    id: 'p3',
    name: 'Ava',
    full: 'Ava Doyle',
    rel: 'Daughter',
    kind: 'child',
    portals: [],
    meds: [],
    log: {},
    appts: [
      {
        id: 'c1',
        title: 'Dentist check-up',
        date: ds(addD(T, 5)),
        time: '15:30',
        place: 'Bright Smiles Pediatric Dental',
        notes: 'Mom is picking you up from school.',
        remind: 120,
      },
    ],
    events: [
      {
        id: 'k1',
        type: 'practice',
        title: 'Soccer practice',
        date: ds(addD(T, (2 - wd + 7) % 7 || 7)),
        time: '17:30',
        repeat: 'weekly',
        lead: 1,
        task: EV.practice.task,
        done: {},
      },
      {
        id: 'k2',
        type: 'practice',
        title: 'Piano lesson',
        date: ds(addD(T, (4 - wd + 7) % 7 || 7)),
        time: '16:00',
        repeat: 'weekly',
        lead: 1,
        task: 'Bring your music book.',
        done: {},
      },
      {
        id: 'k3',
        type: 'school',
        title: 'Spring recital',
        date: ds(addD(T, 9)),
        time: '18:00',
        repeat: 'none',
        lead: 3,
        task: 'Concert clothes washed; arrive by 5:30.',
        done: {},
      },
      {
        id: 'k4',
        type: 'birthday',
        title: "Grandma Margaret's birthday",
        date: ds(addD(new Date(T.getFullYear() - 1, T.getMonth(), T.getDate()), 12)),
        repeat: 'yearly',
        lead: 10,
        task: 'Make Grandma a card.',
        done: {},
      },
    ],
    msgs: [
      { id: 'u1', from: 'Ava', text: 'Just got home from school', ts: Date.now() - h * 1.5, ack: false, dir: 'up' },
      { id: 'u2', from: 'Sarah', text: 'Dinner at 6! Homework first, then screens.', ts: Date.now() - h, ack: false },
    ],
    contacts: [
      { name: 'Sarah', role: 'Mom', phone: '(555) 201-4432' },
      { name: 'Mike', role: 'Dad', phone: '(555) 410-2280' },
      { name: 'Grandma Margaret', role: 'Grandma', phone: '(555) 610-2234' },
    ],
    info: {
      School: 'Lincoln Elementary, 4th grade',
      Teacher: 'Ms. Rivera',
      Allergies: 'None known',
      Doctor: 'Dr. Shah, pediatrics',
      Notes: 'Bus 14 drops off around 3:35.',
    },
    chores: [
      { id: 'h1', title: 'Make your bed', days: [] },
      { id: 'h2', title: 'Feed Biscuit', days: [] },
      { id: 'h3', title: 'Practice piano 20 minutes', days: wk },
      { id: 'h4', title: 'Take out the recycling', days: [2] },
    ],
    choreLog: Object.fromEntries(
      [...Array(9)]
        .map((_, i) => {
          const d = addD(T, -i - 1),
            k = ds(d),
            o = { h1: +d + 8 * h, h2: +d + 16 * h };
          if (d.getDay() % 6) o.h3 = +d + 17 * h;
          if (i % 4 === 3) delete o.h2;
          return [k, o];
        })
        .concat([[today, { h1: Date.now() - h * 7 }]]),
    ),
    canned: [...CANNED],
    theme: 'ocean',
    look: { avatar: 'fox', bg: 'none', mode: 'auto' },
    proposals: [
      {
        id: 'd1',
        goalId: 'g3', // a goal that's still in progress, so the deal stays open in the demo
        title: 'New bike fund',
        target: 45,
        reward: '$20 toward the new bike',
        note: 'I do the dishes too, so 45 is fair!',
        ts: Date.now() - h * 2,
        status: 'pending',
      },
    ],
    checkins: Object.fromEntries([...Array(5)].map((_, i) => [ds(addD(T, -i - 1)), Date.now() - (i + 1) * 86400e3])),
    goals: [
      {
        id: 'g1',
        title: 'Earn 1 hour of video game time',
        reward: '1 hour of video games on Saturday',
        target: 12,
        chores: true,
        choreIds: [],
        checkins: false,
        period: 'week',
      },
      {
        id: 'g2',
        title: 'Movie night pick',
        reward: 'You choose the Friday movie',
        target: 5,
        chores: false,
        checkins: true,
        period: 'week',
      },
      {
        id: 'g3',
        title: 'New bike fund',
        reward: '$20 toward the new bike',
        target: 60,
        chores: true,
        choreIds: [],
        checkins: true,
        period: 'once',
        start: ds(addD(T, -9)),
      },
    ],
    goalHits: {},
    achEarned: {},
    achRewards: { chores_25: '$5 allowance', streak_7: 'Pick Friday dinner', perfect_week: '$10 allowance' },
    paid: {},
    activity: [
      { ts: Date.now() - h * 1.5, text: 'Ava: Just got home from school' },
      { ts: Date.now() - h * 7, text: 'Ava finished "Make your bed"' },
    ],
  };
  // Margaret and her granddaughter Ava can message each other; Sarah set it up and can read it.
  const links = [
    {
      id: 'L1',
      kind: 'link',
      a: { circle: 'p1', name: 'Margaret' },
      b: { circle: 'p3', name: 'Ava' },
      by: 'Sarah',
      at: Date.now() - 864e5 * 9,
      msgs: [
        {
          id: 'lm2',
          side: 'b',
          from: 'Ava',
          text: 'I got an A on my spelling test!',
          ts: Date.now() - h * 2,
          seen: false,
        },
        {
          id: 'lm1',
          side: 'a',
          from: 'Margaret',
          text: 'Good luck on your spelling test today, sweetheart!',
          ts: Date.now() - h * 27,
          seen: true,
        },
      ],
    },
  ];
  return {
    people: [a, b, c],
    links,
    cur: 'p1',
    me: 'Sarah',
    team: [
      { name: 'Sarah', role: 'Caregiver' },
      { name: 'James', role: 'Caregiver' },
      { name: 'Linda', role: 'Caregiver' },
    ],
  };
}
