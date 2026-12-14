// Sharing the work and peace of mind: the "since you last looked" card, the Team plan tab
// (who's covering which day, team to-dos, shared expenses), the printable emergency sheet
// and doctor-visit summary, and the encrypted document vault.
// Plain script: shares top-level names with the other files in js/ui, loaded in order by index.html.

/* ---------- shared data ---------- */
const INFO_ORDER = ['Date of birth', 'Allergies', 'Conditions', 'Doctors', 'Insurance', 'Preferred hospital', 'Notes'];
function ensureShared(p) {
  p.tasks ??= [];
  p.cover ??= {};
  p.claims ??= {};
  p.handoffs ??= [];
  p.expenses ??= [];
  p.docs ??= [];
  p.activity ??= [];
  const info = p.info || {},
    o = {};
  for (const k of INFO_ORDER)
    if (k in info || k === 'Date of birth' || k === 'Preferred hospital') o[k] = info[k] ?? '';
  for (const k in info) if (!(k in o)) o[k] = info[k];
  if (JSON.stringify(Object.keys(o)) !== JSON.stringify(Object.keys(info))) p.info = o;
  if (!LIVE && p.id === 'p1' && !p.docsSampled) {
    p.docsSampled = true;
    p.docs.push(
      {
        id: 'sample-ins',
        title: 'Insurance card (front)',
        mime: 'image/png',
        size: 0,
        by: 'Sarah',
        ts: Date.now() - 864e5 * 20,
        sample: true,
      },
      {
        id: 'sample-ad',
        title: 'Advance directive / living will',
        mime: 'image/png',
        size: 0,
        by: 'Linda',
        ts: Date.now() - 864e5 * 45,
        sample: true,
      },
    );
  }
  if (!LIVE && p.id === 'p2' && !p.overlapSampled) {
    p.overlapSampled = true;
    p.appts.push({
      id: uid(),
      title: 'Physical therapy',
      date: ds(addD(T, 1)),
      time: '11:00',
      place: 'Bristol PT',
      notes: '',
      remind: 60,
    });
  }
  if (!LIVE && p.id === 'p1' && !p.hoSampled && p === C) hoSample(p);
  if (!LIVE && p.id === 'p1' && !p.teamSampled) {
    p.teamSampled = true;
    p.info['Date of birth'] ||= t('March 14, 1944');
    p.info['Preferred hospital'] ||= 'Bristol Hospital, 41 Brewster Rd';
    const dr = p.appts.find(a => /Patel/.test(a.title));
    if (dr) {
      (p.claims ??= {})[`a:${dr.id}@${dr.date}`] = ['James'];
    }
    if (dr && !dr.questions)
      dr.questions =
        t('Should the blood pressure dose change?') + '\n' + t('Are the new eye drops safe with her other medicines?');
    p.cover[ds(addD(T, 1))] = ['James'];
    p.cover[ds(addD(T, 3))] = ['Linda'];
    p.tasks.push(
      {
        id: uid(),
        title: 'Pick up Metformin refill at CVS',
        due: ds(addD(T, 2)),
        by: 'Sarah',
        ts: Date.now() - 36e5 * 20,
      },
      {
        id: uid(),
        title: 'Call Medicare about the new plan',
        due: '',
        by: 'Linda',
        claimedBy: 'Linda',
        ts: Date.now() - 36e5 * 50,
      },
      {
        id: uid(),
        title: 'Replace smoke detector batteries',
        due: ds(addD(T, -2)),
        by: 'James',
        claimedBy: 'James',
        done: Date.now() - 36e5 * 30,
        doneBy: 'James',
        ts: Date.now() - 864e5 * 4,
      },
    );
    p.expenses.push(
      {
        id: uid(),
        what: 'Pharmacy copays',
        cents: 4250,
        paidBy: 'Sarah',
        date: ds(addD(T, -6)),
        split: ['Sarah', 'James', 'Linda'],
      },
      {
        id: uid(),
        what: 'Grocery delivery',
        cents: 8640,
        paidBy: 'James',
        date: ds(addD(T, -3)),
        split: ['Sarah', 'James', 'Linda'],
      },
      {
        id: uid(),
        what: 'Lawn service',
        cents: 6000,
        paidBy: 'Linda',
        date: ds(addD(T, -1)),
        split: ['Sarah', 'James', 'Linda'],
      },
    );
  }
}
// People who share the work: everyone except view-only members and the person cared for.
const helpers = () => {
  // Only people who help: never the person cared for (an adult or a child) or view-only members.
  const h = S.team.filter(t => !/view|cared|recipient/i.test(t.role || '') && t.name !== C?.name).map(t => t.name);
  return h.includes(S.me) ? h : [S.me, ...h];
};
const money = c => (c / 100).toLocaleString(LOC(), { style: 'currency', currency: 'USD' });
const who = a =>
  a.by ||
  [...S.team.map(t => t.name), C.name].find(n => a.text.startsWith(n + ' ') || a.text.startsWith(n + ':')) ||
  '';

/* ---------- sections this person can open ---------- */
// In the live app each section has its own key; without it, the section is hidden.
const canSee = s => !LIVE || !LIVE.can || LIVE.can(C, s);
const noAccess = what =>
  `<div class="noacc"><p style="margin:0"><b>${esc(t("You don't have access to {what}.", { what: t(what) }))}</b></p><p class="muted" style="margin:4px 0 0;font-size:var(--fs-sm)">${esc(t('An owner or caregiver can turn it on for you under Care team.'))}</p></div>`;

/* ---------- since you last looked ---------- */
// Kept per device and per person signed in: the first time you open someone in a session,
// what happened since your previous visit is shown, until you tap "Got it".
const SEEN_KEY = 'fb-seen',
  seenBase = {};
function sinceBase() {
  const k = S.me + '|' + C.id;
  if (!(k in seenBase)) {
    let st = {};
    try {
      st = JSON.parse(localStorage.getItem(SEEN_KEY)) || {};
    } catch (e) {}
    seenBase[k] = st[k] ?? null;
    st[k] = Date.now();
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(st));
    } catch (e) {}
  }
  return seenBase[k];
}
function sinceItems() {
  const b = sinceBase();
  return b == null ? [] : C.activity.filter(a => a.ts > b && who(a) !== S.me);
}
// What the team needs a hand with. money: true (default) includes who owes whom; 'only' gives just that.
function teamFlags(money = true) {
  const f = [],
    soon = ds(addD(T, 3));
  if (money !== 'only')
    C.tasks
      .filter(t => !t.done && !t.claimedBy && t.due && t.due <= soon)
      .forEach(x => f.push(t('"{title}" is due {day} and nobody has it yet', { title: x.title, day: dayIn(x.due) })));
  if (money !== 'only' && (Object.keys(C.cover).length || Object.keys(C.claims || {}).length))
    [0, 1, 2]
      .map(i => ds(addD(T, i)))
      .filter(k => !dayCovered(k) && dayItems(k).length)
      .forEach(k => f.push(t('Nobody is covering {day} yet', { day: dayIn(k) })));
  if (money && canSee('money'))
    balances()
      .filter(x => x.from === S.me)
      .forEach(x => f.push(oweTxt(x, s => s)));
  return f;
}
function sinceCard(withFlags = true) {
  const items = sinceItems(),
    flags = withFlags ? teamFlags() : [];
  if (!items.length && !flags.length) return '';
  const b = sinceBase();
  return `<section class="card since" aria-labelledby="sinceH"><div class="sinceh"><h2 id="sinceH">${items.length ? 'Since you last looked' : 'Needs a hand'}</h2>${items.length ? `<span class="muted">${fmtStamp(b)}</span>` : ''}</div>
  ${
    items.length
      ? `<ul class="feed">${items
          .slice(0, 10)
          .map(a => `<li><span>${esc(a.text)}</span><time>${fmtStamp(a.ts)}</time></li>`)
          .join(
            '',
          )}</ul>${items.length > 10 ? `<p class="muted" style="margin:6px 0 0">+ ${items.length - 10} more in Recent activity</p>` : ''}`
      : ''
  }
  ${flags.length ? `${items.length ? '<h3 class="sinceh3">Needs a hand</h3>' : ''}<ul class="flags">${flags.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
  <div class="acts" style="margin-top:10px">${flags.length ? '<button class="ghost" data-a="openTeam">Open Team plan</button>' : ''}${items.length ? '<button data-a="seenOk">Got it</button>' : ''}</div></section>`;
}
function navBadges() {
  const n = sinceItems().length,
    b = document.querySelector('.nav [data-tab="overview"]');
  if (b)
    b.innerHTML = t('Overview') + (n ? ` <span class="pill" aria-label="${esc(t('{n} new', { n }))}">${n}</span>` : '');
  applyNav();
}

/* ---------- team plan ---------- */
function balances() {
  const net = {};
  const add = (n, c) => (net[n] = (net[n] || 0) + c);
  C.expenses.forEach(e => {
    if (e.settle) {
      add(e.from, e.cents);
      add(e.to, -e.cents);
      return;
    }
    const sh = e.split.length ? Math.floor(e.cents / e.split.length) : 0;
    let rem = e.cents - sh * e.split.length;
    add(e.paidBy, e.cents);
    e.split.forEach(n => {
      add(n, -sh - (rem > 0 ? 1 : 0));
      rem--;
    });
  });
  const cr = Object.entries(net)
      .filter(([, c]) => c > 0)
      .sort((a, b) => b[1] - a[1]),
    db = Object.entries(net)
      .filter(([, c]) => c < 0)
      .sort((a, b) => a[1] - b[1]),
    out = [];
  let i = 0,
    j = 0;
  while (i < db.length && j < cr.length) {
    const c = Math.min(-db[i][1], cr[j][1]);
    if (c > 0) out.push({ from: db[i][0], to: cr[j][0], cents: c });
    db[i][1] += c;
    cr[j][1] -= c;
    if (!db[i][1]) i++;
    if (!cr[j][1]) j++;
  }
  return out;
}
function rTeam() {
  const hs = helpers(),
    days = [...Array(7)].map((_, i) => ds(addD(T, i)));
  const open = C.tasks.filter(x => !x.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')),
    done = C.tasks
      .filter(x => x.done)
      .sort((a, b) => b.done - a.done)
      .slice(0, 5);
  const owe = balances(),
    month = today.slice(0, 7),
    spent = C.expenses.filter(e => !e.settle && e.date?.startsWith(month)).reduce((s, e) => s + e.cents, 0);
  const onDay = k => [...C.appts.filter(a => a.date === k).map(a => a.title), ...eventsOn(k).map(e => e.title)];
  return `<div class="hd"><div><h1>Team plan</h1><p class="sub">Share the load: who's covering each day, who's doing what, and what's been spent.</p></div></div>
  <div class="cols"><div>
  ${handoffCard()}
  <section class="card" aria-labelledby="covH" style="margin-bottom:18px"><h2 id="covH">Who's covering this week</h2><p class="muted" style="margin-top:-6px;font-size:var(--fs-sm)">Claim a day so everyone knows it's handled: a visit, a drive, a meal or just a check-in call.</p>
   ${days
     .map(k => {
       const c = C.cover[k] || [],
         mine = c.includes(S.me),
         items = dayItems(k);
       return `<div class="covday"><div class="cov"><div><b>${esc(dayLbl(k))}</b><br><span class="muted" style="font-size:var(--fs-sm)">${items.length ? t('The whole day') : t('Nothing scheduled')}</span></div>
    <div class="covw">${c.length ? c.map(n => `<span class="namechip">${esc(n === S.me ? t('You') : n)}</span>`).join('') : `<span class="muted">Nobody yet</span>`}</div>
    <button class="${mine ? 'ghost' : ''}" data-a="${mine ? 'tmUncover' : 'tmCover'}" data-d="${k}" aria-label="${esc((mine ? t('Not me after all') : t("I'll take it")) + ': ' + dayLbl(k))}">${mine ? 'Not me after all' : "I'll take it"}</button></div>
    ${items
      .map(it => {
        const cl = claimers(it.key),
          me = cl.includes(S.me);
        return `<div class="cov covi"><div><span class="t">${it.time ? fmtT(it.time) : t('All day')}</span> ${esc(t(it.title))}</div>
     <div class="covw">${cl.length ? cl.map(n => `<span class="namechip">${esc(n === S.me ? t('You') : n)}</span>`).join('') : `<span class="muted">Nobody yet</span>`}</div>
     <button class="${me ? 'ghost' : ''} sm" data-a="${me ? 'tmUnclaimItem' : 'tmClaimItem'}" data-c="${esc(it.key)}" data-l="${esc(it.title)}" aria-label="${esc((me ? t('Not me after all') : t("I'll take it")) + ': ' + t(it.title))}">${me ? 'Not me after all' : "I'll take it"}</button></div>`;
      })
      .join('')}</div>`;
     })
     .join('')}
  </section>
  <section class="card" aria-labelledby="tkH"><h2 id="tkH">Team to-do</h2><p class="muted" style="margin-top:-6px;font-size:var(--fs-sm)">Errands and calls anyone can pick up. Claim one so nobody doubles up.</p>
   ${
     open
       .map(
         x => `<div class="task"><div><b>${esc(x.title)}</b><br><span class="muted" style="font-size:var(--fs-sm)">${x.due ? `${t('Due')} ${esc(dayLbl(x.due))} · ` : ''}${x.claimedBy ? (x.claimedBy === S.me ? t("You're on it") : `${esc(x.claimedBy)} ${t('is on it')}`) : t('Nobody yet')}</span></div>
    <div class="acts">${!x.claimedBy ? `<button data-a="tmClaim" data-id="${x.id}">I'll do it</button>` : x.claimedBy === S.me ? `<button class="ghost" data-a="tmUnclaim" data-id="${x.id}">Let it go</button>` : ''}<button class="pri" data-a="tmDone" data-id="${x.id}">Done</button><button class="ghost" data-a="tmDelTask" data-id="${x.id}" aria-label="${esc(t('Remove') + ': ' + x.title)}">Remove</button></div></div>`,
       )
       .join('') || '<p class="muted">Nothing on the list. Add the next errand below.</p>'
   }
   <form class="tform" id="fTask"><div class="two"><div><label for="tkT">What needs doing?</label><input id="tkT" required maxlength="120" placeholder="Pick up prescriptions at CVS"></div><div><label for="tkD">By when (optional)</label><input id="tkD" type="date"></div></div>
   <div class="acts" style="margin-top:10px"><button class="pri">Add to the list</button></div></form>
   ${done.length ? `<h3 class="sinceh3">Recently done</h3><ul class="feed">${done.map(x => `<li><span>✓ ${esc(x.title)} · ${esc(x.doneBy || '')}</span><time>${fmtStamp(x.done)}</time></li>`).join('')}</ul>` : ''}
  </section></div>
  ${
    !canSee('money')
      ? `<section class="card"><h2>Shared expenses</h2>${noAccess('Expenses')}</section>`
      : `<section class="card" aria-labelledby="exH"><h2 id="exH">Shared expenses</h2><p class="muted" style="margin-top:-6px;font-size:var(--fs-sm)">Optional. Log what you spend on their care and Footbridge works out who owes whom.</p>
   <div class="grid" style="margin-bottom:12px"><div class="card kpi"><b>${money(spent)}</b><span>spent this month</span></div></div>
   <h3 class="sinceh3" style="margin-top:0">Settling up</h3>
   ${owe.length ? owe.map(x => `<div class="task"><div>${oweTxt(x)}</div><div class="acts"><button data-a="tmSettle" data-f="${esc(x.from)}" data-t="${esc(x.to)}" data-c="${x.cents}">Mark paid</button></div></div>`).join('') : '<p class="muted">Everyone is even.</p>'}
   <form class="tform" id="fExp"><div class="two"><div><label for="exW">What for</label><input id="exW" required maxlength="80" placeholder="Pharmacy copay"></div><div><label for="exA">Amount ($)</label><input id="exA" required inputmode="decimal" placeholder="35.00"></div></div>
   <div class="two"><div><label for="exB">Paid by</label><select id="exB">${hs.map(n => `<option ${n === S.me ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div><div><label for="exD">Date</label><input id="exD" type="date" value="${today}"></div></div>
   <fieldset class="split"><legend>Split between</legend><div class="chs">${hs.map(n => `<label class="chk"><input type="checkbox" name="exS" value="${esc(n)}" checked>${esc(n)}</label>`).join('')}</div></fieldset>
   <div class="acts" style="margin-top:10px"><button class="pri">Add expense</button></div></form>
   ${
     C.expenses.length
       ? `<h3 class="sinceh3">Recent</h3><ul class="feed">${C.expenses
           .slice()
           .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
           .slice(0, 10)
           .map(
             e =>
               `<li><span>${e.settle ? `${esc(e.from)} ${t('paid')} ${esc(e.to)} ${money(e.cents)}` : `<b>${esc(e.what)}</b> · ${money(e.cents)} · ${t('paid by')} ${esc(e.paidBy)}${e.split.length > 1 ? ` · ${t('split {n} ways', { n: e.split.length })}` : ''}`}</span><span class="feedr"><time>${esc(dayLbl(e.date))}</time><button class="ghost sm" data-a="tmDelExp" data-id="${e.id}" aria-label="${esc(t('Remove') + ': ' + (e.what || t('payment')))}">Remove</button></span></li>`,
           )
           .join('')}</ul>`
       : ''
   }
  </section>`
  }</div>`;
}
const findTask = id => C.tasks.find(x => x.id === id);
// Team to-dos with a date also show on the caregiver calendar (drawn from the task itself, so they never drift apart).
const tasksOn = k => (C.tasks || []).filter(x => !x.done && x.due === k);
const taskRow = x =>
  `<div class="msg"><span class="etag tdt">${t('Team to-do')}</span><b>${esc(x.title)}</b><br><span class="muted">${x.claimedBy ? (x.claimedBy === S.me ? t("You're on it") : esc(x.claimedBy) + ' ' + t('is on it')) : t('Nobody yet')}</span><div class="acts" style="margin-top:8px">${x.claimedBy ? '' : `<button data-a="tmClaim" data-id="${x.id}">${t("I'll do it")}</button>`}<button class="ghost" data-a="openTeam">${t('Open Team plan')}</button></div></div>`;
// What's happening on a day, each claimable on its own: appointments and events, with times.
function dayItems(k) {
  return [
    ...C.appts.filter(a => a.date === k).map(a => ({ key: `a:${a.id}@${k}`, time: a.time, title: a.title })),
    ...eventsOn(k).map(e => ({ key: `e:${e.id}@${k}`, time: e.time || '', title: e.title })),
  ].sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
}
const claimers = key => (C.claims || {})[key] || [];
const dayCovered = k =>
  (C.cover[k] || []).length > 0 || (dayItems(k).length > 0 && dayItems(k).every(i => claimers(i.key).length));
// Asks for an optional note when someone backs out, so the team knows why.
function unclaimForm(what, go) {
  openM(`<h2>${esc(t('Step back from {x}?', { x: what }))}</h2><p>The team will see that it needs someone.</p><label for="ucN">Note to the team (optional)</label><textarea id="ucN" rows="2" maxlength="200" placeholder="Something came up at work. Can anyone swap with me?"></textarea>
  <div class="acts"><button type="button" data-a="close">Cancel</button><button class="pri" id="ucGo">Let the team know</button></div>`);
  document.getElementById('ucGo').onclick = () => {
    const n = document.getElementById('ucN').value.trim();
    closeM();
    go(n);
  };
}
const withNote = (s, n) => (n ? `${s}: "${n}"` : s);
// The Overview card: who has claimed what over the next week.
function claimsCard() {
  return requestsCard() + coverCard();
}
function coverCard() {
  const rows = [];
  for (let i = 0; i < 7; i++) {
    const k = ds(addD(T, i));
    (C.cover[k] || []).forEach(n => rows.push({ k, time: '', what: t('The whole day'), who: n }));
    dayItems(k).forEach(it => claimers(it.key).forEach(n => rows.push({ k, time: it.time, what: it.title, who: n })));
  }
  C.tasks
    .filter(x => !x.done && x.claimedBy)
    .forEach(x => rows.push({ k: x.due || '', time: '', what: x.title, who: x.claimedBy, task: true }));
  if (!rows.length) return '';
  rows.sort(
    (a, b) =>
      (b.who === S.me) - (a.who === S.me) ||
      (a.k || '9').localeCompare(b.k || '9') ||
      (a.time || '').localeCompare(b.time || ''),
  );
  return `<section class="card" aria-labelledby="clH" style="margin-bottom:18px"><h2 id="clH">Who's on what</h2>
  <ul class="clist">${rows
    .slice(0, 8)
    .map(
      r =>
        `<li><span class="namechip">${esc(r.who === S.me ? t('You') : r.who)}</span><span class="clw"><span>${esc(t(r.what))}</span><time>${r.k ? esc(dayLbl(r.k)) : t('No date')}${r.time ? ' · ' + fmtT(r.time) : ''}</time></span></li>`,
    )
    .join('')}</ul>${
    /* the "Needs a hand" card above already has this button; don't show it twice */
    teamFlags(false).length
      ? ''
      : '<div class="acts"><button class="ghost" data-a="openTeam">Open Team plan</button></div>'
  }</section>`;
}
// "Today"/"Tomorrow" read better in lower case inside a sentence.
const dayIn = k => (k === today ? t('today') : k === ds(addD(T, 1)) ? t('tomorrow') : dayLbl(k));
// Activity entries are stored in English (everyone on the team may read a different language).
const dayEn = k =>
  k === today
    ? 'today'
    : k === ds(addD(T, 1))
      ? 'tomorrow'
      : parseD(k).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const oweTxt = (x, b = s => `<b>${esc(s)}</b>`) =>
  x.from === S.me
    ? t('You owe {to} {amt}', { to: b(x.to), amt: money(x.cents) })
    : x.to === S.me
      ? t('{from} owes you {amt}', { from: b(x.from), amt: money(x.cents) })
      : t('{from} owes {to} {amt}', { from: b(x.from), to: b(x.to), amt: money(x.cents) });
const MEDICAL =
  /\b(dr|doctor|clinic|check-?up|lab|dent|eye|physical|cardio|pediatric|therap|hospital|appointment|visit)/i;

/* ---------- printable sheets ---------- */
const infoOf = (k, p = C) => (p.info?.[k] || '').trim();
function sheetHead(title, p = C) {
  return `<div class="shtop"><div><div class="shkind">${title}</div><div class="shname">${esc(p.full)}</div>${infoOf('Date of birth', p) ? `<div>${t('Date of birth')}: <b>${esc(infoOf('Date of birth', p))}</b></div>` : ''}</div><div class="shmeta">${t('Updated')} ${esc(T.toLocaleDateString(LOC(), { month: 'long', day: 'numeric', year: 'numeric' }))}<br>Footbridge</div></div>`;
}
const medRows = (p = C, extra) =>
  p.meds.length
    ? `<table class="shtab"><thead><tr><th scope="col">${t('Medicine')}</th><th scope="col">${t('Dose')}</th><th scope="col">${t('When')}</th><th scope="col">${t('For')}</th>${extra ? `<th scope="col">${t('Last 2 weeks')}</th>` : ''}</tr></thead><tbody>${p.meds.map(m => `<tr><td><b>${esc(m.name)}</b></td><td>${esc(m.dose)}</td><td>${m.times.map(fmtT).join(', ')}${m.note ? ` · ${esc(m.note)}` : ''}</td><td>${esc(m.purpose)}</td>${extra ? `<td>${extra(m)}</td>` : ''}</tr>`).join('')}</tbody></table>`
    : `<p>${t('No medications listed.')}</p>`;
const shSec = (h, body, cls = '') => (body ? `<section class="shsec ${cls}"><h3>${h}</h3>${body}</section>` : '');
const lines = s => esc(s).replace(/\n/g, '<br>');
function emergencyHTML(p = C) {
  const contacts = p.contacts.filter(c => c.phone),
    docs = p.docs.map(d => d.title);
  return `<div class="sheet">${sheetHead(t('Emergency information'), p)}
  <div class="shrow"><section class="shsec shalert"><h3>${t('Allergies')}</h3><p><b>${lines(infoOf('Allergies', p) || t('None known'))}</b></p></section>
  ${shSec(t('Conditions'), infoOf('Conditions', p) ? `<p>${lines(infoOf('Conditions', p))}</p>` : '')}</div>
  ${shSec(t('Current medicines'), medRows(p))}
  <div class="shrow">${shSec(
    t('Who to call'),
    contacts.length
      ? `<ul>${contacts
          .slice(0, 6)
          .map(c => `<li><b>${esc(c.name)}</b>${c.role ? ` (${esc(t(c.role))})` : ''}: ${esc(c.phone)}</li>`)
          .join('')}</ul>`
      : '',
  )}
  ${shSec(t('Doctors'), infoOf('Doctors', p) ? `<p>${lines(infoOf('Doctors', p))}</p>` : '')}</div>
  <div class="shrow">${shSec(t('Insurance'), infoOf('Insurance', p) ? `<p>${lines(infoOf('Insurance', p))}</p>` : '')}${shSec(t('Preferred hospital'), infoOf('Preferred hospital', p) ? `<p>${lines(infoOf('Preferred hospital', p))}</p>` : '')}</div>
  ${shSec(t('Documents on file'), docs.length ? `<p>${docs.map(x => esc(t(x))).join(' · ')}</p><p class="shsmall">${t('Copies are kept in the Footbridge app. Ask anyone on the call list above.')}</p>` : '')}
  ${shSec(t('Important notes'), infoOf('Notes', p) ? `<p>${lines(infoOf('Notes', p))}</p>` : '')}
  <p class="shfoot">${t('Keep one on the fridge and one in the glove box or wallet. Print a fresh copy whenever medicines change.')}</p></div>`;
}
function adherence(m, p = C, days = 14) {
  const ks = Object.keys(p.log || {}).sort(),
    first = ks.find(d => Object.keys(p.log[d]).some(k => k.startsWith(m.id + '@')));
  if (!first) return null;
  let due = 0,
    ok = 0;
  for (let i = 1; i <= days; i++) {
    const d = ds(addD(T, -i));
    if (d < first) break;
    m.times.forEach(x => {
      due++;
      if (p.log[d]?.[m.id + '@' + x]) ok++;
    });
  }
  return due ? { ok, due } : null;
}
function visitHTML(a, p = C) {
  const recent = p.activity
    .filter(x => x.ts > Date.now() - 30 * 864e5 && !/ (took|undid|read a message|checked in)\b/.test(x.text))
    .slice(0, 8);
  const qs = (a?.questions || '')
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean);
  return `<div class="sheet">${sheetHead(t('Doctor visit summary'), p)}
  ${a ? `<section class="shsec shappt"><h3>${t('Appointment')}</h3><p><b>${esc(a.title)}</b> · ${esc(parseD(a.date).toLocaleDateString(LOC(), { weekday: 'long', month: 'long', day: 'numeric' }))}, ${fmtT(a.time)}${a.place ? ` · ${esc(a.place)}` : ''}</p>${a.notes ? `<p>${lines(a.notes)}</p>` : ''}</section>` : ''}
  <div class="shrow"><section class="shsec shalert"><h3>${t('Allergies')}</h3><p><b>${lines(infoOf('Allergies', p) || t('None known'))}</b></p></section>${shSec(t('Conditions'), infoOf('Conditions', p) ? `<p>${lines(infoOf('Conditions', p))}</p>` : '')}</div>
  ${shSec(
    t('Current medicines'),
    medRows(p, m => {
      const r = adherence(m, p);
      return r ? t('{ok} of {due} doses marked taken', r) : '—';
    }),
  )}
  ${shSec(t('Recent readings'), readingsHTML(p))}
  ${shSec(t('Questions to ask'), qs.length ? `<ol>${qs.map(q => `<li>${esc(q)}</li>`).join('')}</ol>` : `<p class="shsmall">${t('Add questions in the appointment before you print.')}</p>`)}
  ${shSec(t('Recent updates from the care team'), recent.length ? `<ul>${recent.map(x => `<li>${esc(x.text)} <span class="shsmall">(${fmtStamp(x.ts)})</span></li>`).join('')}</ul>` : '')}
  ${shSec(t('Notes from the visit'), '<div class="shlines"></div>')}
  </div>`;
}
function openSheet(kind, apptId) {
  const up = upcoming(),
    a = apptId ? C.appts.find(x => x.id === apptId) : up.find(x => MEDICAL.test(x.title)) || up[0];
  const er = kind === 'er',
    ml = kind === 'meds',
    html = er ? emergencyHTML() : ml ? medListHTML() : visitHTML(a);
  openM(`<h2>${er ? 'Emergency sheet' : ml ? 'Medicine and allergy list' : 'Doctor visit summary'}</h2><p class="muted" style="margin-top:-4px">${er ? 'A one-page summary for the fridge, glove box or wallet, or to hand to paramedics.' : ml ? 'For appointments, the pharmacy and hospital visits. Fold it into a wallet or bag.' : 'Bring it to the appointment, or show it on your phone.'} Made on this device; nothing is uploaded.</p>
  ${!er && !ml && a ? `<label for="shQ">Questions to ask (one per line)</label><textarea id="shQ" rows="3" data-appt="${a.id}" placeholder="Is the new dose working?">${esc(a.questions || '')}</textarea>` : ''}
  <div class="sheetprev" id="shPrev" tabindex="0" role="region" aria-label="${esc(t('Preview'))}">${html}</div>
  <div class="acts"><button type="button" data-a="close">Close</button><button class="pri" data-a="shPrint" data-k="${kind}" data-id="${a?.id || ''}">Print or save as PDF</button></div>`);
}
function printSheet(html) {
  let pa = document.getElementById('printArea');
  if (!pa) {
    pa = document.createElement('div');
    pa.id = 'printArea';
    document.body.append(pa);
  }
  pa.innerHTML = html;
  window.print();
}
addEventListener('afterprint', () => {
  const pa = document.getElementById('printArea');
  if (pa) pa.innerHTML = '';
});
document.addEventListener('input', e => {
  const id = e.target.dataset?.appt;
  if (!id || e.target.id !== 'shQ') return;
  const a = C.appts.find(x => x.id === id);
  if (!a) return;
  a.questions = e.target.value;
  save();
  document.getElementById('shPrev').innerHTML = visitHTML(a);
});

/* ---------- document vault ---------- */
const DOC_TYPES = [
  'Insurance card (front)',
  'Insurance card (back)',
  'Medicare card',
  'Photo ID',
  'Health care power of attorney',
  'Financial power of attorney',
  'Advance directive / living will',
  'DNR / POLST',
  'HIPAA release',
  'Medication list',
  'Other',
];
const DEMO_DOCS = new Map(); // demo only: files live in memory and disappear on reload
const MAX_PDF = 1_300_000;
const canEditDocs = () => !LIVE || LIVE.docs.canWrite(C);
function docsCard() {
  if (!canSee('docs'))
    return `<section class="card" style="margin-bottom:18px"><h2>Documents</h2>${noAccess('Documents')}</section>`;
  const w = canEditDocs();
  return `<section class="card" aria-labelledby="dvH" style="margin-bottom:18px"><h2 id="dvH">Documents</h2><p class="muted" style="margin-top:-6px;font-size:var(--fs-sm)">Insurance cards, power of attorney, advance directive: the papers an ER asks for first. Encrypted on this device before they're saved, so only the care team can open them.</p>
  ${C.docs.map(d => `<div class="ctc"><span><b>${esc(d.title)}</b><br><span class="muted" style="font-size:var(--fs-sm)">${d.mime === 'application/pdf' ? 'PDF' : t('Photo')} · ${esc(d.by || '')} · ${fmtStamp(d.ts)}</span></span><span class="acts" style="margin:0"><button data-a="docView" data-id="${esc(d.id)}">View</button>${w ? `<button class="ghost" data-a="docDel" data-id="${esc(d.id)}" aria-label="${esc(t('Remove') + ': ' + d.title)}">Remove</button>` : ''}</span></div>`).join('') || '<p class="muted">No documents yet.</p>'}
  ${
    w
      ? `<form id="fDoc" class="tform"><div class="two"><div><label for="dvT">What is it?</label><select id="dvT">${DOC_TYPES.map(x => `<option value="${x}">${x}</option>`).join('')}</select></div><div><label for="dvO">Name (optional)</label><input id="dvO" maxlength="80" placeholder="Blue Cross card"></div></div>
  <label for="dvF">Photo or PDF</label><input id="dvF" type="file" accept="image/*,application/pdf" required>
  <p class="muted" style="font-size:var(--fs-xs);margin:6px 0 0">${LIVE ? 'Photos are shrunk to keep them small. PDFs can be up to 1.3 MB.' : 'In this demo, files stay in this browser tab and disappear when you leave.'}</p>
  <div class="acts" style="margin-top:10px"><button class="pri" id="dvGo">Add document</button></div></form>`
      : ''
  }</section>`;
}
async function fileBytes(f) {
  if (f.type === 'application/pdf') {
    if (f.size > MAX_PDF)
      throw new Error(t('That PDF is too large (limit 1.3 MB). Try scanning it as a photo instead.'));
    return { bytes: new Uint8Array(await f.arrayBuffer()), mime: 'application/pdf' };
  }
  if (!f.type.startsWith('image/')) throw new Error(t('Choose a photo or a PDF.'));
  const bmp = await createImageBitmap(f),
    sc = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * sc);
  cv.height = Math.round(bmp.height * sc);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  for (const q of [0.85, 0.7, 0.55]) {
    const b = await new Promise(r => cv.toBlob(r, 'image/jpeg', q));
    if (b.size <= MAX_PDF) return { bytes: new Uint8Array(await b.arrayBuffer()), mime: 'image/jpeg' };
  }
  throw new Error(t('That photo is too large even after shrinking it.'));
}
function sampleDocImage(title) {
  // a stand-in picture for the demo's sample documents
  const cv = document.createElement('canvas');
  cv.width = 900;
  cv.height = 560;
  const g = cv.getContext('2d');
  g.fillStyle = '#f4f6fb';
  g.fillRect(0, 0, 900, 560);
  g.fillStyle = '#23408e';
  g.fillRect(0, 0, 900, 90);
  g.fillStyle = '#fff';
  g.font = 'bold 38px sans-serif';
  g.fillText(t('SAMPLE DOCUMENT'), 36, 60);
  g.fillStyle = '#1a2033';
  g.font = 'bold 40px sans-serif';
  g.fillText(t(title), 36, 170);
  g.font = '30px sans-serif';
  g.fillStyle = '#5a6278';
  [t('Not a real document'), 'Margaret Doyle'].forEach((s, i) => g.fillText(s, 36, 240 + i * 50));
  return new Promise(r => cv.toBlob(b => b.arrayBuffer().then(a => r(new Uint8Array(a))), 'image/png'));
}
async function docBytes(d) {
  if (LIVE) return LIVE.docs.get(C, d);
  if (DEMO_DOCS.has(d.id)) return DEMO_DOCS.get(d.id);
  if (d.sample) return sampleDocImage(d.title);
  throw new Error(t('This demo file is gone. Files in the demo are not saved.'));
}
let docUrl = null;
async function viewDoc(d) {
  openM(`<h2>${esc(d.title)}</h2><p class="muted" role="status">Opening…</p>`);
  try {
    const bytes = await docBytes(d);
    if (docUrl) URL.revokeObjectURL(docUrl);
    docUrl = URL.createObjectURL(new Blob([bytes], { type: d.mime }));
    const ext = d.mime === 'application/pdf' ? 'pdf' : d.mime === 'image/png' ? 'png' : 'jpg',
      fn = (d.title.replace(/[^\w -]+/g, '').trim() || 'document') + '.' + ext;
    openM(`<h2>${esc(d.title)}</h2>${d.mime.startsWith('image/') ? `<img class="docimg" src="${docUrl}" alt="${esc(d.title)}">` : `<p>${t('This is a PDF. Open it to view or print.')}</p>`}
    <div class="acts">${d.mime === 'application/pdf' ? `<a class="btn pri" href="${docUrl}" target="_blank" rel="noopener">Open PDF</a>` : ''}<a class="btn" href="${docUrl}" download="${esc(fn)}">Download</a><button type="button" class="pri" data-a="close">Close</button></div>`);
  } catch (e) {
    openM(
      `<h2>${esc(d.title)}</h2><p role="alert">${esc(t('Could not open it.'))} ${esc(t(e.message || ''))}</p><div class="acts"><button type="button" class="pri" data-a="close">Close</button></div>`,
    );
  }
}
document.addEventListener('submit', async e => {
  const f = e.target;
  if (f.id === 'fMt') {
    e.preventDefault();
    return medSave(f.querySelector('[data-a=medSave]'));
  }
  if (f.id === 'fTask') {
    e.preventDefault();
    const title = document.getElementById('tkT').value.trim();
    if (!title) return;
    C.tasks.push({ id: uid(), title, due: document.getElementById('tkD').value || '', by: S.me, ts: Date.now() });
    act(`${S.me} added the task "${title}"`);
    render();
    document.getElementById('tkT')?.focus();
    return;
  }
  if (f.id === 'fExp') {
    e.preventDefault();
    const a = document.getElementById('exA'),
      c = Math.round(parseFloat(a.value.replace(/[$,\s]/g, '')) * 100);
    if (!(c > 0)) {
      a.setCustomValidity(t('Enter an amount like 35.00'));
      a.reportValidity();
      a.setCustomValidity('');
      return;
    }
    const split = [...f.querySelectorAll('[name=exS]:checked')].map(x => x.value);
    if (!split.length) {
      toast(t('Pick who splits it'), t('Choose at least one person.'));
      return;
    }
    const what = document.getElementById('exW').value.trim(),
      paidBy = document.getElementById('exB').value;
    C.expenses.push({
      id: uid(),
      what,
      cents: c,
      paidBy,
      date: document.getElementById('exD').value || today,
      split,
      by: S.me,
    });
    act(`${S.me} logged an expense: ${what} (${money(c)})`);
    render();
    return;
  }
  if (f.id === 'fDoc') {
    e.preventDefault();
    const file = document.getElementById('dvF').files[0],
      btn = document.getElementById('dvGo');
    if (!file) return;
    const ty = document.getElementById('dvT').value,
      nm = document.getElementById('dvO').value.trim(),
      title = nm ? (ty === 'Other' ? nm : `${ty}: ${nm}`) : ty;
    btn.disabled = true;
    btn.textContent = t('Encrypting and saving…');
    try {
      const { bytes, mime } = await fileBytes(file),
        id = crypto.getRandomValues(new Uint32Array(4)).join('').slice(0, 24);
      let fk;
      if (LIVE) fk = await LIVE.docs.put(C, id, bytes);
      else DEMO_DOCS.set(id, bytes);
      C.docs.push({ id, title, mime, size: bytes.length, by: S.me, ts: Date.now(), ...(fk ? { fk } : {}) });
      act(`${S.me} added the document "${title}"`);
      toast(t('Saved'), t(title));
      render();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = t('Add document');
      toast(t('Not saved'), t(err.message || 'Something went wrong'));
    }
  }
});

/* ---------- clicks ---------- */
/* ---------- remove with undo ---------- */
// Removing something takes effect right away but can be undone for 10 seconds.
// Anything that has to be purged elsewhere (like an uploaded document) waits until the window closes.
let undoState = null;
function finishUndo() {
  if (!undoState) return;
  clearTimeout(undoState.timer);
  const s = undoState;
  undoState = null;
  s.after?.();
  const bar = document.getElementById('undoBar');
  if (bar) bar.hidden = true;
}
function removeWithUndo(arrName, match, label, after) {
  const pid = C.id,
    arr = C[arrName] || [],
    i = arr.findIndex(match);
  if (i < 0) return;
  const item = arr.splice(i, 1)[0];
  render();
  finishUndo();
  let bar = document.getElementById('undoBar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'undoBar';
    bar.className = 'undobar';
    bar.setAttribute('role', 'status');
    document.body.append(bar);
  }
  bar.innerHTML = `<span>${esc(t('Removed "{x}"', { x: t(label) }))}</span><button type="button" data-a="undoNow">${t('Undo')}</button>`;
  bar.hidden = false;
  undoState = {
    after,
    timer: setTimeout(finishUndo, 10000),
    undo: () => {
      const p = S.people.find(p => p.id === pid);
      if (p) {
        p[arrName] ??= [];
        if (!p[arrName].includes(item)) p[arrName].splice(Math.min(i, p[arrName].length), 0, item);
      }
      clearTimeout(undoState.timer);
      undoState = null;
      bar.hidden = true;
      render();
      toast(t('Restored'), t(label));
    },
  };
}
addEventListener('pagehide', finishUndo);

/* ---------- caregivers correct doses ---------- */
// One dialog for every dose: what happened, when it was taken, and an optional note.
// A dose recorded more than an hour before it's due, or one someone else already
// recorded, asks for a second tap first.
const hhmm = ms => {
  const x = new Date(ms);
  return pad(x.getHours()) + ':' + pad(x.getMinutes());
};
// hard: a problem that can't be saved past (a time that hasn't happened), so no "Save anyway".
function medMarkForm(d, k, warn = '', hard = false) {
  const [mid, tm] = k.split('@'),
    m = C.meds.find(x => x.id === mid);
  if (!m) return;
  const x = doses(d).find(y => y.k === k) || { st: 'up', how: '', note: '' },
    future = d > today,
    cur =
      x.st === 'ok'
        ? 'ok'
        : x.st === 'skip'
          ? 'skip'
          : x.st === 'refused'
            ? 'refused'
            : x.st === 'unsure'
              ? 'unsure'
              : 'ok',
    // today: now (a time already past), so marking a later dose early asks about it rather than
    // offering a time that hasn't happened yet; another day: its scheduled time
    defAt = x.at ? hhmm(x.at) : d === today ? hhmm(Date.now()) : tm,
    opt = (v, l) =>
      `<label class="chk"><input type="radio" name="mtSt" value="${v}"${cur === v ? ' checked' : ''}${future && v === 'ok' ? ' disabled' : ''}> ${esc(t(l))}</label>`;
  const recorded =
    x.at || ['skip', 'refused', 'unsure'].includes(x.st)
      ? `<p class="muted" style="margin:0 0 10px">${esc(t(stLbl[x.st]))} · ${t('Marked by {who}', { who: esc(x.by || C.name) })}${x.at ? ` · ${x.how === 'late' ? esc(t('checked off {when}', { when: fmtStamp(x.at) })) : fmtStamp(x.at)}` : ''}${x.note ? `<br>“${esc(x.note)}”` : ''}</p>`
      : '';
  openM(`<h2>${esc(m.name)}, ${fmtT(tm)}</h2><p>${esc(parseD(d).toLocaleDateString(LOC(), { weekday: 'long', month: 'long', day: 'numeric' }))} · ${esc(m.dose)}</p>
  ${recorded}<form id="fMt" data-d="${d}" data-k="${k}">
  <fieldset class="split"><legend>${esc(t('What happened?'))}</legend><div class="chs">${opt('ok', 'Taken')}${opt('skip', 'Not taken')}${opt('refused', 'Refused')}${opt('unsure', 'Not sure')}</div></fieldset>
  <div id="mtAtRow"><label for="mtAt">${esc(t('Time taken'))}</label><input id="mtAt" type="time" value="${defAt}"></div>
  <label for="mtNote">${esc(t('Note (optional)'))}</label><input id="mtNote" maxlength="200" value="${esc(x.note || '')}" placeholder="${esc(t('For example: took it with lunch instead'))}">
  ${future ? `<p class="muted">${esc(t("This day hasn't come yet, so it can't be marked taken."))}</p>` : ''}
  <p class="warnbox" id="mtWarn" role="alert"${warn ? '' : ' hidden'}>${esc(warn)}</p>
  <div class="acts"><button type="button" data-a="close">Cancel</button>${x.at || ['skip', 'refused', 'unsure'].includes(x.st) ? `<button type="button" data-a="medSet" data-d="${d}" data-k="${k}" data-v="clear">Clear</button>` : ''}<button type="button" class="pri" data-a="medSave"${warn && !hard ? ' data-sure="1"' : ''}>${esc(warn && !hard ? t('Save anyway') : t('Save'))}</button></div></form>`);
  const sync = () => {
    const v = document.querySelector('#fMt [name=mtSt]:checked')?.value;
    document.getElementById('mtAtRow').hidden = v !== 'ok';
  };
  document.querySelectorAll('#fMt [name=mtSt]').forEach(r => r.addEventListener('change', sync));
  sync();
}
function medSave(b) {
  const f = document.getElementById('fMt');
  if (!f) return;
  const d = f.dataset.d,
    k = f.dataset.k,
    v = f.querySelector('[name=mtSt]:checked')?.value || 'ok',
    note = document.getElementById('mtNote').value.trim().slice(0, 200),
    x = doses(d).find(y => y.k === k);
  if (!x) return closeM();
  let at = 0;
  if (v === 'ok') {
    const [h, mi] = (document.getElementById('mtAt').value || x.t).split(':').map(Number),
      when = parseD(d);
    when.setHours(h, mi, 0, 0);
    at = +when;
    if (at > Date.now() + 60e3)
      return medMarkForm(d, k, t("That time hasn't happened yet. Enter when it was actually taken."), true);
    if (b.dataset.sure !== '1') {
      if (x.dueAt - at > EARLY_MS)
        return medMarkForm(
          d,
          k,
          t(
            'This dose is scheduled for {due}, but you entered {at}, more than an hour early. Is that when it was really taken?',
            {
              due: fmtT(x.t),
              at: fmtT(hhmm(at)),
            },
          ),
        );
      if (x.st === 'ok' && x.by && x.by !== S.me)
        return medMarkForm(
          d,
          k,
          t('{who} already recorded this dose as taken. Save only if you are correcting it.', { who: x.by }),
        );
    }
  }
  medSet(d, k, v, { at, note });
}
// v: 'ok' (or '1') taken, 'skip' (or '0') not taken, 'refused', 'unsure', 'clear'.
function medSet(d, k, v, o = {}) {
  const m = C.meds.find(x => x.id === k.split('@')[0]);
  if (!m) return;
  if (v === '1') v = 'ok';
  if (v === '0') v = 'skip';
  // The one-tap "Mark taken" goes through the dialog when it's early.
  const x0 = doses(d).find(y => y.k === k);
  if (v === 'ok' && !o.at && x0 && x0.dueAt - Date.now() > EARLY_MS)
    return medMarkForm(
      d,
      k,
      t('This dose is scheduled for {due}, and it is {now} now. Record it as taken now?', {
        due: fmtT(x0.t),
        now: fmtT(hhmm(Date.now())),
      }),
    );
  const lg = (C.log[d] ??= {}),
    by = ((C.logBy ??= {})[d] ??= {}),
    sx = ((C.logSt ??= {})[d] ??= {}),
    nt = ((C.logNote ??= {})[d] ??= {}),
    was = !!lg[k];
  delete sx[k];
  if (v === 'clear') {
    delete lg[k];
    delete by[k];
    delete nt[k];
  } else {
    by[k] = S.me;
    if (o.note) nt[k] = o.note;
    else delete nt[k];
    if (v === 'ok') lg[k] = o.at || lg[k] || Date.now();
    else if (v === 'unsure') {
      delete lg[k];
      sx[k] = 'unsure';
    } else {
      lg[k] = 0;
      if (v === 'refused') sx[k] = 'refused';
    }
  }
  const now = !!lg[k];
  if (was && !now) m.left++;
  if (!was && now) m.left = Math.max(0, m.left - 1);
  const when = `${fmtT(k.split('@')[1])}${d === today ? '' : ' on ' + dayEn(d)}`,
    what = {
      ok: `as taken${lg[k] ? ' at ' + fmtT(hhmm(lg[k])) : ''}`,
      skip: 'as not taken',
      refused: 'as refused',
      unsure: 'as not sure',
    }[v];
  act(
    v === 'clear'
      ? `${S.me} cleared ${m.name} (${when})`
      : `${S.me} marked ${m.name} (${when}) ${what}${o.note ? ` · “${o.note}”` : ''}`,
  );
  closeM();
  render();
}

const TX = {
  undoNow: () => undoState?.undo(),
  delMed: b => {
    const m = C.meds.find(x => x.id === b.dataset.id);
    if (!m) return;
    openM(
      `<h2>${t('Remove {x}?', { x: esc(m.name) })}</h2><p>It will disappear from ${esc(C.name)}'s screen and reminders. You can undo for a few seconds afterwards.</p><div class="acts"><button type="button" data-a="close">Keep it</button><button class="pri danger" data-a="delMedOk" data-id="${m.id}">Remove</button></div>`,
    );
  },
  delMedOk: b => {
    const m = C.meds.find(x => x.id === b.dataset.id);
    if (!m) return closeM();
    closeM();
    removeWithUndo(
      'meds',
      x => x.id === m.id,
      m.name,
      () => act(`${S.me} removed the medicine ${m.name}`),
    );
  },
  delEventOk: b => {
    const x = C.events.find(y => y.id === b.dataset.id);
    if (!x) return closeM();
    closeM();
    removeWithUndo(
      'events',
      y => y.id === x.id,
      x.title,
      () => act(`${S.me} deleted "${x.title}"`),
    );
  },
  delApptOk: b => {
    const x = C.appts.find(y => y.id === b.dataset.id);
    if (!x) return closeM();
    closeM();
    removeWithUndo(
      'appts',
      y => y.id === x.id,
      x.title,
      () => act(`${S.me} deleted "${x.title}"`),
    );
  },
  delPortal: b => {
    const x = (C.portals || []).find(y => y.id === b.dataset.id);
    if (x) removeWithUndo('portals', y => y.id === x.id, x.name || 'Patient portal');
  },
  delChore: b => {
    const x = C.chores.find(y => y.id === b.dataset.id);
    if (x) removeWithUndo('chores', y => y.id === x.id, x.title);
  },
  delGoal: b => {
    const x = C.goals.find(y => y.id === b.dataset.id);
    if (x) removeWithUndo('goals', y => y.id === x.id, x.title);
  },
  delC: b => {
    const x = C.contacts[+b.dataset.i];
    if (x) removeWithUndo('contacts', y => y === x, x.name || 'Contact');
  },
  delCanned: b => {
    const x = C.canned[+b.dataset.i];
    if (x != null)
      removeWithUndo('canned', (y, i) => i === +b.dataset.i, typeof x === 'string' ? x : x.text || 'Message');
  },
  medMark: b => medMarkForm(b.dataset.d, b.dataset.k),
  medSet: b => medSet(b.dataset.d, b.dataset.k, b.dataset.v),
  medSave: b => medSave(b),
  seenOk: () => {
    seenBase[S.me + '|' + C.id] = Date.now();
    render();
  },
  openTeam: () => {
    tab = 'team';
    render();
    scrollTo(0, 0);
  },
  tmCover: b => {
    const k = b.dataset.d;
    (C.cover[k] ??= []).includes(S.me) || C.cover[k].push(S.me);
    act(`${S.me} is covering ${dayEn(k)}`);
    render();
  },
  tmUncover: b => {
    const k = b.dataset.d;
    unclaimForm(dayLbl(k), n => {
      C.cover[k] = (C.cover[k] || []).filter(x => x !== S.me);
      if (!C.cover[k].length) delete C.cover[k];
      act(withNote(`${S.me} can't cover ${dayEn(k)} after all`, n));
      render();
    });
  },
  tmClaimItem: b => {
    const key = b.dataset.c,
      cl = ((C.claims ??= {})[key] ??= []);
    if (!cl.includes(S.me)) cl.push(S.me);
    act(`${S.me} is taking "${b.dataset.l}"`);
    render();
  },
  tmUnclaimItem: b => {
    const key = b.dataset.c,
      l = b.dataset.l;
    unclaimForm(t(l), n => {
      C.claims[key] = claimers(key).filter(x => x !== S.me);
      if (!C.claims[key].length) delete C.claims[key];
      act(withNote(`${S.me} let go of "${l}"`, n));
      render();
    });
  },
  tmClaim: b => {
    const x = findTask(b.dataset.id);
    if (!x) return;
    x.claimedBy = S.me;
    act(`${S.me} is taking "${x.title}"`);
    render();
  },
  tmUnclaim: b => {
    const x = findTask(b.dataset.id);
    if (!x) return;
    unclaimForm(t(x.title), n => {
      delete x.claimedBy;
      act(withNote(`${S.me} let go of "${x.title}"`, n));
      render();
    });
  },
  tmDone: b => {
    const x = findTask(b.dataset.id);
    if (!x) return;
    x.done = Date.now();
    x.doneBy = S.me;
    act(`${S.me} finished "${x.title}"`);
    toast(t('Done'), x.title);
    render();
  },
  tmDelTask: b => {
    const x = findTask(b.dataset.id);
    if (x) removeWithUndo('tasks', y => y.id === x.id, x.title);
  },
  tmDelExp: b => {
    const x = C.expenses.find(y => y.id === b.dataset.id);
    if (x) removeWithUndo('expenses', y => y.id === x.id, x.what || 'payment');
  },
  tmSettle: b => {
    const c = +b.dataset.c;
    C.expenses.push({
      id: uid(),
      settle: true,
      from: b.dataset.f,
      to: b.dataset.t,
      cents: c,
      date: today,
      split: [],
      by: S.me,
    });
    act(`${b.dataset.f} paid ${b.dataset.t} back ${money(c)}`);
    render();
  },
  shER: () => openSheet('er'),
  shVisit: b => openSheet('visit', b.dataset.id),
  shPrint: b => {
    const a = b.dataset.id && C.appts.find(x => x.id === b.dataset.id);
    printSheet(b.dataset.k === 'er' ? emergencyHTML() : b.dataset.k === 'meds' ? medListHTML() : visitHTML(a || null));
  },
  docView: b => {
    const d = C.docs.find(x => x.id === b.dataset.id);
    if (d) viewDoc(d);
  },
  docDel: b => {
    const d = C.docs.find(x => x.id === b.dataset.id);
    if (!d) return;
    openM(
      `<h2>Remove "${esc(d.title)}"?</h2><p>This deletes it for the whole care team and can't be undone.</p><div class="acts"><button type="button" data-a="close">Keep it</button><button class="pri danger" data-a="docDelOk" data-id="${esc(d.id)}">Delete for everyone</button></div>`,
    );
  },
  docDelOk: async b => {
    const d = C.docs.find(x => x.id === b.dataset.id);
    if (!d) return closeM();
    const circle = C;
    closeM();
    removeWithUndo(
      'docs',
      x => x.id === d.id,
      d.title,
      async () => {
        // the encrypted file is deleted only after the undo window
        try {
          if (LIVE && !d.sample) await LIVE.docs.del(circle, d.id);
          DEMO_DOCS.delete(d.id);
          act(`${S.me} removed the document "${d.title}"`);
        } catch (e) {
          toast(t('Not deleted'), t(e.message || ''));
        }
      },
    );
  },
};
// Capture phase so these take over from the older handlers in app.js with the same names.
document.addEventListener(
  'click',
  e => {
    const b = e.target.closest('[data-a]');
    if (b && TX[b.dataset.a]) {
      e.preventDefault();
      e.stopImmediatePropagation();
      TX[b.dataset.a](b);
    }
  },
  true,
);
