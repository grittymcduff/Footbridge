// Notifications on this device, Simple/Standard/Advanced layouts, requests from the
// person cared for (add an event, ask to move one), and the combined calendar.
// Plain script: shares top-level names with the other files in js/ui, loaded in order by index.html.

/* ---------- notifications ---------- */
// Things the team should hear about right away, sent from the device where they happened.
const TEAM_NEWS =
  / is covering | can't cover | is taking "| let go of "| finished "| added the task "| logged an expense| added the document "| asked to move "| added "| marked .* as (not taken|refused|not sure)| isn't sure about /;
function onAct(e) {
  if (!LIVE?.push || !TEAM_NEWS.test(e.text)) return;
  LIVE.push.notify(C, 'team', { title: C.full || C.name, body: e.text, tag: 'act:' + e.ts });
}

let pushNote = '';
function notifCard() {
  if (!LIVE)
    return `<section class="card" style="margin-bottom:18px"><h2>Notifications on this device</h2><p class="muted" style="margin:0">In the real app, each person turns on notifications on their own phone, tablet or computer, here.</p></section>`;
  const p = LIVE.push,
    on = p.on(),
    ok = p.supported();
  return `<section class="card notif" aria-labelledby="ntH" style="margin-bottom:18px"><div class="sinceh"><h2 id="ntH">Notifications on this device</h2><span class="st ${on ? 's-ok' : 's-up'}">${on ? 'On' : 'Off'}</span></div>
  <p class="muted" style="margin-top:4px">${isKid(C) ? '' : `${esc(C.name)}'s own device gets medicine and appointment reminders. `}Caregivers get missed-dose alerts, messages, requests and Team plan changes. Each notification is encrypted for this device, so Footbridge's server can't read it.</p>
  ${pushNote ? `<p role="alert" style="color:var(--coral);font-weight:700">${esc(pushNote)}</p>` : ''}
  ${
    !ok
      ? `<p class="muted">${esc(t("This browser can't get notifications. On an iPhone or iPad, add Footbridge to your Home Screen first (Share → Add to Home Screen), then open it from there."))}</p>`
      : p.blocked()
        ? `<p class="muted">${esc(t('Notifications are turned off for Footbridge in this browser’s settings.'))}</p>`
        : `<div class="acts" style="margin-top:6px">${on ? `<button data-a="pushOff">Turn off on this device</button><button data-a="pushTest">Send a test</button>` : `<button class="pri" data-a="pushOn">Turn on notifications</button>`}</div>`
  }
  </section>`;
}
Object.assign(TX, {
  pushOn: async b => {
    b.disabled = true;
    pushNote = '';
    try {
      await LIVE.push.enable();
      toast(t('Notifications on'), t('This device will get Footbridge notifications.'));
    } catch (e) {
      pushNote = t(e.message);
    }
    render();
  },
  pushOff: async () => {
    await LIVE.push.disable();
    render();
  },
  pushTest: async () => {
    try {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification('Footbridge', {
        body: t('Notifications are working on this device.'),
        icon: '/img/icon-192.png',
      });
    } catch (e) {
      toast(t('That did not work'), e.message);
    }
  },
});

/* ---------- layouts: Simple, Standard, Advanced, or your own choice and order ---------- */
const TAB_LIST = () => [...document.querySelectorAll('.nav [data-tab]')].map(b => b.dataset.tab);
const LAYOUTS = {
  simple: ['overview', 'calendar', 'meds', 'chores', 'goals', 'msgs', 'info'],
  standard: null,
  advanced: null,
};
const layout = () => dispGet().layout || 'standard';
const medDays = () => (layout() === 'advanced' ? 30 : 7);
const actCount = () => (layout() === 'advanced' ? 20 : 8);
function applyNav() {
  const nav = document.querySelector('.nav');
  if (!nav) return;
  const btns = [...nav.querySelectorAll('[data-tab]')];
  if (!btns.length) return;
  const d = dispGet(),
    custom = Array.isArray(d.tabs) ? d.tabs : null,
    allow = LAYOUTS[layout()];
  const order = custom
    ? [...custom.map(x => x.id), ...btns.map(b => b.dataset.tab).filter(id => !custom.some(x => x.id === id))]
    : btns.map(b => b.dataset.tab);
  // reorder: put tab buttons back in the chosen order, where the first one was
  const first = nav.querySelector('[data-tab]'),
    marker = document.createComment('tabs');
  first.before(marker);
  for (const id of order) {
    const b = btns.find(x => x.dataset.tab === id);
    if (b) marker.before(b);
  }
  marker.remove();
  for (const b of btns) {
    const off =
      (custom && custom.find(x => x.id === b.dataset.tab)?.on === false) ||
      (!custom && allow && !allow.includes(b.dataset.tab));
    b.classList.toggle('lay-off', !!off && b.dataset.tab !== 'overview');
  }
  // Phones: the first four tabs sit in the bottom bar; the rest, Display and Sign out are under More.
  const vis = [...nav.querySelectorAll('[data-tab]')].filter(b => !b.hidden && !b.classList.contains('lay-off'));
  vis.forEach((b, i) => b.classList.toggle('ovf', i >= 4));
  nav.querySelector('.more')?.setAttribute(
    'aria-current',
    vis.slice(4).some(b => b.dataset.tab === tab),
  );
  const cur = nav.querySelector(`[data-tab="${tab}"]`);
  if (cur && cur.classList.contains('lay-off')) {
    tab = 'overview';
    setTimeout(render);
  }
}
// Added to the top of the Display & language form (displayForm in forms.js).
function addLayoutChoice() {
  const f = document.getElementById('fDisp');
  if (!f) return;
  const l = layout(),
    r = (v, lab, desc) =>
      `<label><input type="radio" name="layout" value="${v}" ${l === v ? 'checked' : ''}><span>${lab}<br><small class="muted" style="font-weight:400">${desc}</small></span></label>`;
  f.insertAdjacentHTML(
    'afterbegin',
    `<fieldset><legend>Layout</legend><div class="seg seg3">${r('simple', 'Simple', 'Just the essentials')}${r('standard', 'Standard', 'Everything, the usual way')}${r('advanced', 'Advanced', 'More history and detail')}</div>
  <p style="margin:8px 0 0"><button type="button" class="ghost" data-a="tabOrder">Choose which tabs show, and their order</button></p></fieldset>`,
  );
  f.addEventListener('change', e => {
    if (e.target.name === 'layout') {
      dispSet('tabs', null);
      render();
    }
  });
}
function tabOrderForm() {
  const names = Object.fromEntries(
    [...document.querySelectorAll('.nav [data-tab]')].map(b => [
      b.dataset.tab,
      b.textContent.replace(/\s*\d+\s*$/, '').trim(),
    ]),
  );
  const d = dispGet(),
    cur = Array.isArray(d.tabs)
      ? d.tabs
      : TAB_LIST().map(id => ({
          id,
          on: !document.querySelector(`.nav [data-tab="${id}"]`).classList.contains('lay-off'),
        }));
  const list = cur.filter(x => names[x.id] && !document.querySelector(`.nav [data-tab="${x.id}"]`).hidden);
  openM(`<h2>Tabs on this device</h2><p class="muted" style="margin-top:-4px">Turn tabs off or move them. Overview always stays.</p><ol class="taborder" id="tabOrd">${list
    .map(
      (
        x,
        i,
      ) => `<li data-id="${x.id}"><label class="chk"><input type="checkbox" ${x.on !== false ? 'checked' : ''} ${x.id === 'overview' ? 'disabled' : ''}>${esc(names[x.id])}</label>
    <span><button type="button" class="ghost sm" data-a="tabUp" aria-label="${esc(t('Move {x} up', { x: names[x.id] }))}" ${i === 0 ? 'disabled' : ''}>↑</button><button type="button" class="ghost sm" data-a="tabDown" aria-label="${esc(t('Move {x} down', { x: names[x.id] }))}" ${i === list.length - 1 ? 'disabled' : ''}>↓</button></span></li>`,
    )
    .join('')}</ol>
  <div class="acts"><button type="button" data-a="tabReset">Back to the layout</button><button class="pri" type="button" data-a="tabSave">Save</button></div>`);
}
Object.assign(TX, {
  tabMore: () =>
    openM(`<h2>More</h2><div class="morelist">${[...document.querySelectorAll('.nav [data-tab].ovf')]
      .filter(b => !b.hidden && !b.classList.contains('lay-off'))
      .map(
        b =>
          `<button data-a="tabGo" data-t="${b.dataset.tab}" aria-current="${b.dataset.tab === tab}">${b.innerHTML}</button>`,
      )
      .join('')}
    <button data-a="newPerson">+ Add someone</button><button data-a="display">Display &amp; language</button><button data-a="tabOrder">Choose which tabs show, and their order</button><button data-a="signOut">Sign out</button></div><div class="acts"><button type="button" data-a="close">Close</button></div>`),
  tabGo: b => {
    tab = b.dataset.t;
    closeM();
    render();
    toTabTop();
    document.getElementById('cgMain')?.focus();
  },
  tabOrder: () => tabOrderForm(),
  tabUp: b => {
    const li = b.closest('li');
    li.previousElementSibling?.before(li);
    fixArrows();
    b.focus();
  },
  tabDown: b => {
    const li = b.closest('li');
    li.nextElementSibling?.after(li);
    fixArrows();
    b.focus();
  },
  tabReset: () => {
    dispSet('tabs', null);
    closeM();
    render();
  },
  tabSave: () => {
    dispSet(
      'tabs',
      [...document.querySelectorAll('#tabOrd li')].map(li => ({
        id: li.dataset.id,
        on: li.querySelector('input').checked,
      })),
    );
    closeM();
    render();
  },
});
function fixArrows() {
  const lis = [...document.querySelectorAll('#tabOrd li')];
  lis.forEach((li, i) => {
    const [u, d] = li.querySelectorAll('button');
    u.disabled = i === 0;
    d.disabled = i === lis.length - 1;
  });
}

/* ---------- the person cared for: add to the calendar, ask to move something ---------- */
const KINDS = {
  doctor: { label: 'A doctor or health visit', title: 'Dr. ', remind: 60 },
  visit: { label: 'Someone visiting me', title: 'Visit from ', remind: 60 },
  other: { label: 'Something else', title: '', remind: 60 },
};
function recipientPlans() {
  if (isKid(C)) return '';
  const up = upcoming().slice(0, 3);
  return `<section class="pcard" aria-labelledby="rpH"><h2 id="rpH">Plans</h2>
  <button class="pbig" data-a="rAdd">+ Add something to my calendar</button>
  ${up.length ? `<p style="margin:14px 0 6px">Need to change one of these?</p>${up.map(a => `<div class="prow"><span><b>${esc(a.title)}</b><br>${esc(dayLbl(a.date))}, ${fmtT(a.time)}</span><button data-a="rMove" data-id="${a.id}">Ask to change</button></div>`).join('')}` : ''}
  ${(C.requests || [])
    .filter(r => r.status === 'open')
    .map(
      r =>
        `<p class="muted" style="margin:8px 0 0">${esc(t('You asked to move "{x}". Waiting for an answer.', { x: (C.appts.find(a => a.id === r.apptId) || {}).title || '' }))}</p>`,
    )
    .join('')}
  </section>`;
}
function rAddForm(kind) {
  if (!kind)
    return openM(
      `<h2>What would you like to add?</h2><div class="pchoices">${Object.entries(KINDS)
        .map(([k, v]) => `<button class="pbig" data-a="rAddKind" data-k="${k}">${v.label}</button>`)
        .join('')}</div><div class="acts"><button type="button" data-a="close">Cancel</button></div>`,
    );
  const K = KINDS[kind];
  openM(`<h2>${K.label}</h2><form id="fRA" class="pform"><label for="raT">${kind === 'doctor' ? 'Which doctor or place?' : kind === 'visit' ? 'Who is coming?' : 'What is it?'}</label><input id="raT" required maxlength="80" value="${esc(K.title)}">
  <div class="two"><div><label for="raD">Day</label><input id="raD" type="date" required value="${ds(addD(T, 1))}" min="${today}"></div><div><label for="raH">Time</label><input id="raH" type="time" required value="10:00"></div></div>
  <label for="raN">Anything else? (optional)</label><input id="raN" maxlength="120" placeholder="${kind === 'doctor' ? 'Bring my glasses' : ''}">
  <div class="acts"><button type="button" data-a="close">Cancel</button><button class="pri">Add it</button></div></form>`);
  document.getElementById('fRA').onsubmit = e => {
    e.preventDefault();
    const v = id => document.getElementById(id).value.trim();
    const a = {
      id: uid(),
      title: v('raT'),
      date: v('raD'),
      time: v('raH'),
      place: '',
      notes: v('raN'),
      remind: K.remind,
      by: C.name,
    };
    C.appts.push(a);
    act(`${C.name} added "${a.title}" on ${dayEn(a.date)} at ${fmtT(a.time)}`);
    closeM();
    render();
    toast(t('Added'), t('Your family will see it.'));
  };
}
function rMoveForm(id) {
  const a = C.appts.find(x => x.id === id);
  if (!a) return;
  openM(`<h2>${esc(t('Change "{x}"', { x: a.title }))}</h2><p>${esc(t('It is now {when}.', { when: `${dayLbl(a.date)}, ${fmtT(a.time)}` }))} ${esc(t('Your family will see your request and let you know.'))}</p>
  <form id="fRM" class="pform"><div class="two"><div><label for="rmD">Better day</label><input id="rmD" type="date" required value="${a.date}" min="${today}"></div><div><label for="rmH">Better time</label><input id="rmH" type="time" required value="${a.time}"></div></div>
  <label for="rmN">Why? (optional)</label><input id="rmN" maxlength="120" placeholder="I have my hair appointment then">
  <div class="acts"><button type="button" data-a="close">Cancel</button><button class="pri">Send request</button></div></form>`);
  document.getElementById('fRM').onsubmit = e => {
    e.preventDefault();
    const v = id => document.getElementById(id).value.trim();
    (C.requests ??= []).push({
      id: uid(),
      type: 'move',
      apptId: a.id,
      date: v('rmD'),
      time: v('rmH'),
      note: v('rmN'),
      by: C.name,
      ts: Date.now(),
      status: 'open',
    });
    act(`${C.name} asked to move "${a.title}" to ${dayEn(v('rmD'))} at ${fmtT(v('rmH'))}`);
    closeM();
    render();
    toast(t('Request sent'), t('Your family will see it.'));
  };
}
// Caregivers see open requests at the top of the Overview.
function requestsCard() {
  const rs = (C.requests || []).filter(r => r.status === 'open');
  if (!rs.length) return '';
  return `<section class="card since" aria-labelledby="rqH" style="margin-bottom:18px"><h2 id="rqH">${esc(t('{name} is asking', { name: C.name }))}</h2>${rs
    .map(r => {
      const a = C.appts.find(x => x.id === r.apptId);
      if (!a) return '';
      return `<div class="task"><div>${esc(t('Move "{x}"', { x: a.title }))}: <b>${esc(dayLbl(a.date))}, ${fmtT(a.time)}</b> → <b>${esc(dayLbl(r.date))}, ${fmtT(r.time)}</b>${r.note ? `<br><span class="muted">"${esc(r.note)}"</span>` : ''}</div>
    <div class="acts"><button data-a="rqNo" data-id="${r.id}">Can't</button><button class="pri" data-a="rqYes" data-id="${r.id}">Move it</button></div></div>`;
    })
    .join('')}</section>`;
}
Object.assign(TX, {
  guardian: () => guardianForm(),
  // Caregivers choose how much the person cared for sees (see homeLevelBar in recipient.js)
  homeLevel: b => {
    C.homeLevel = b.dataset.v;
    act(`${S.me} set ${C.name}'s screen to ${b.dataset.v}`);
    render();
  },
  rAdd: () => rAddForm(),
  rAddKind: b => rAddForm(b.dataset.k),
  rMove: b => rMoveForm(b.dataset.id),
  rqYes: b => {
    const r = (C.requests || []).find(x => x.id === b.dataset.id),
      a = r && C.appts.find(x => x.id === r.apptId);
    if (!a) return;
    a.date = r.date;
    a.time = r.time;
    r.status = 'done';
    r.by2 = S.me;
    act(`${S.me} moved "${a.title}" to ${dayEn(a.date)} at ${fmtT(a.time)}`);
    LIVE?.push?.notify(C, 'recipient', {
      title: t('Your plans changed'),
      body: `"${a.title}" is now ${dayEn(a.date)} at ${fmtT(a.time)}.`,
    });
    render();
  },
  rqNo: b => {
    const r = (C.requests || []).find(x => x.id === b.dataset.id);
    if (!r) return;
    openM(
      `<h2>Let ${esc(C.name)} know</h2><label for="rqN">Message (optional)</label><input id="rqN" maxlength="140" placeholder="The doctor has no other times that week. I'll drive you."><div class="acts"><button type="button" data-a="close">Cancel</button><button class="pri" data-a="rqNoOk" data-id="${r.id}">Send</button></div>`,
    );
  },
  rqNoOk: b => {
    const r = (C.requests || []).find(x => x.id === b.dataset.id);
    if (!r) return;
    const n = document.getElementById('rqN').value.trim(),
      a = C.appts.find(x => x.id === r.apptId);
    r.status = 'declined';
    if (n) sendMsg(n);
    act(`${S.me} couldn't move "${a?.title || ''}"`);
    closeM();
    render();
  },
});

/* ---------- one calendar for everyone you care for ---------- */
let calAll = false;
const PCOL = ['#23408e', '#7d3c8f', '#a34700', '#0b6b55', '#8a1c4a', '#5a5f00'];
function itemsFor(p, k) {
  return [
    ...(p.appts || []).filter(a => a.date === k).map(a => ({ p, k, time: a.time, title: a.title, kind: 'appt' })),
    ...eventsOn(k, p).map(e => ({ p, k, time: e.time || '', title: e.title, kind: 'event' })),
  ];
}
// Two people's plans within 90 minutes of each other on the same day are flagged.
function overlaps(list) {
  const timed = list.filter(x => x.time),
    mins = x => {
      const [h, m] = x.time.split(':').map(Number);
      return h * 60 + m;
    };
  for (const x of timed) x.clash = timed.filter(y => y.p !== x.p && Math.abs(mins(y) - mins(x)) < 90);
  return list;
}
function rCalendarAll() {
  S.people.forEach(ensureShared); // fill in defaults for people not opened yet
  const people = S.people,
    y = calM.getFullYear(),
    mo = calM.getMonth(),
    first = new Date(y, mo, 1),
    start = addD(first, -first.getDay());
  let cells = '';
  for (let i = 0; i < 42; i++) {
    const d = addD(start, i),
      k = ds(d),
      its = people.flatMap(p => itemsFor(p, k));
    cells += `<button data-a="selDay" data-d="${k}" class="${d.getMonth() !== mo ? 'out' : ''} ${k === today ? 'today' : ''} ${k === selD ? 'sel' : ''}" aria-label="${esc(d.toLocaleDateString(LOC(), { weekday: 'long', month: 'long', day: 'numeric' }) + (its.length ? ', ' + t(its.length === 1 ? '1 plan' : '{n} plans', { n: its.length }) : ''))}" aria-pressed="${k === selD}">${d.getDate()}<span>${[
      ...new Set(its.map(x => x.p)),
    ]
      .slice(0, 4)
      .map(p => `<i class="dot" style="background:${PCOL[people.indexOf(p) % PCOL.length]}"></i>`)
      .join('')}</span></button>`;
  }
  const day = overlaps(people.flatMap(p => itemsFor(p, selD))).sort((a, b) =>
    (a.time || '99').localeCompare(b.time || '99'),
  );
  const soon = [];
  for (let i = 0; i < 14; i++) {
    const k = ds(addD(T, i));
    soon.push(...overlaps(people.flatMap(p => itemsFor(p, k))).filter(x => x.clash?.length));
  }
  const row = x =>
    `<div class="row"><span class="t">${x.time ? fmtT(x.time) : t('All day')}</span><span><span class="namechip" style="background:${PCOL[people.indexOf(x.p) % PCOL.length]};color:#fff">${esc(x.p.name)}</span> <b>${esc(x.title)}</b>${x.clash?.length ? `<br><span class="clash">⚠ ${esc(t('Overlaps with {list}', { list: x.clash.map(c => `${c.p.name}: ${c.title} ${c.time ? fmtT(c.time) : ''}`).join(', ') }))}</span>` : ''}</span><button class="ghost sm" data-a="calOpen" data-p="${x.p.id}" data-d="${x.k}">Open</button></div>`;
  return `<div class="hd"><div><h1>Everyone's calendar</h1><p class="sub">Plans for everyone you care for, so you can spot overlaps before they happen.</p></div>${calToggle()}</div>
  <div class="cols"><div class="card"><div class="mh"><button data-a="mon" data-n="-1" aria-label="Previous month">‹</button><h2>${calM.toLocaleDateString(LOC(), { month: 'long', year: 'numeric' })}</h2><button data-a="mon" data-n="1" aria-label="Next month">›</button></div>
  <div class="cal">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => `<span class="dn">${d}</span>`).join('')}${cells}</div>
  <div class="key">${people.map((p, i) => `<span><i class="dot" style="background:${PCOL[i % PCOL.length]}"></i>${esc(p.name)}</span>`).join('')}</div></div>
  <div class="card"><h2>${esc(dayLbl(selD))}</h2>${day.map(row).join('') || '<p class="muted">Nothing scheduled.</p>'}
  <h2 style="margin-top:22px">Overlaps in the next 2 weeks</h2>${soon.length ? soon.map(x => `<div class="row"><span class="t">${esc(dayLbl(x.k))}</span><span><b>${esc(x.p.name)}</b>: ${esc(x.title)} ${x.time ? fmtT(x.time) : ''}<br><span class="clash">⚠ ${esc(t('Overlaps with {list}', { list: x.clash.map(c => `${c.p.name}: ${c.title}`).join(', ') }))}</span></span><span></span></div>`).join('') : `<p class="muted">${esc(t('No overlaps. Nice.'))}</p>`}</div></div>`;
}
const calToggle = () =>
  S.people.length > 1
    ? `<div class="seg" role="group" aria-label="${esc(t('Whose calendar'))}"><button class="${calAll ? '' : 'on'}" aria-pressed="${!calAll}" data-a="calOne">${esc(t('Just {name}', { name: C.name }))}</button><button class="${calAll ? 'on' : ''}" aria-pressed="${calAll}" data-a="calAll">Everyone</button></div>`
    : '';
Object.assign(TX, {
  calAll: () => {
    calAll = true;
    render();
  },
  calOne: () => {
    calAll = false;
    render();
  },
  calOpen: b => {
    calAll = false;
    S.cur = b.dataset.p;
    selD = b.dataset.d;
    view = 'c';
    render();
  },
});
