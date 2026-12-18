// The simple screen for the person being cared for.
// Plain script: shares top-level names with the other files in js/ui, loaded in order by index.html.
/* ---------- parent ---------- */
function rParent() {
  const now = new Date(),
    d = doses(today),
    pend = C.msgs.filter(m => !fromKid(m) && !m.ack),
    sched = C.appts.filter(a => a.date === today).sort((a, b) => a.time.localeCompare(b.time));
  const nx = upcoming().find(a => parseD(a.date).setHours(...a.time.split(':').map(Number)) > now);
  const h = now.getHours(),
    greet = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const lv = homeLevel(),
    simple = lv === 'simple',
    adv = lv === 'advanced';
  const nd = d.find(x => x.st === 'due' || x.st === 'bad') || d.find(x => x.st === 'up');
  return `${homeLevelBar()}<div class="phead"><div class="pscene" data-fbscene data-calm data-town="${esc(C.town || '')}"></div><div class="pgreet"><h1>${greet}, ${esc(C.name)}</h1><div style="font-size:1.1em">${now.toLocaleDateString(LOC(), { weekday: 'long', month: 'long', day: 'numeric' })}</div></div>
  <div style="text-align:end"><div class="clock">${fmtT(pad(h) + ':' + pad(now.getMinutes()))}</div><div class="size" role="group" aria-label="Text size">${[
    [1, 'A'],
    [1.2, 'A+'],
    [1.4, 'A++'],
  ]
    .map(([z, l]) => `<button data-a="zoom" data-z="${z}" aria-pressed="${zoom === z}">${l}</button>`)
    .join('')}</div></div></div>
  <p class="wxnote" id="wxNote"${wxNoteText() ? '' : ' hidden'}>${esc(wxNoteText())}</p>
  ${pend
    .map(m => {
      const ph = IS_PHONE ? telNum(phoneFor(m.from)) : '';
      return `<div class="note"><b>Message from ${esc(m.from)}</b><p>${esc(m.text)}</p>
    <div class="nacts">${ph ? `<a class="big callb" href="tel:${esc(ph)}"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6.6 10.8a15.2 15.2 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.1.37 2.3.57 3.6.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.3.2 2.5.57 3.6a1 1 0 0 1-.25 1z"/></svg>Call ${esc(m.from)}</a><a class="big callb" href="sms:${esc(ph)}"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2z"/></svg>Text ${esc(m.from)}</a>` : ''}<button class="big pri" data-a="ack" data-id="${m.id}">Got it</button></div>${replyBox(m)}</div>`;
    })
    .join('')}
  ${simple ? simpleNext(nd, nx) : ''}
  ${familyCards()}<div class="pcard upcard"><h2>Send a message</h2><p class="muted" style="margin:-4px 0 12px">${esc(t('Type a note and your care team will see it.'))}</p>${upBox()}${sentList()}</div>
  ${(() => {
    if (simple) return '';
    const tev = eventsOn(today),
      hu = headsUps();
    if (!tev.length && !hu.length) return '';
    return `<div class="soon"><h2>Coming up soon</h2>${tev.map(e => `<div class="it"><span class="today-ev">Today: ${esc(e.title)}</span></div>`).join('')}
    ${hu.map(({ e, n, dt }) => `<div class="it"><b>${esc(e.title)}</b><span class="when muted">${esc(dayLbl(n))}, ${inTxt(dt)}</span><p>${esc(e.task)}${EV[e.type]?.mail ? ` <b>Mail by ${esc(dayLbl(mailBy(n)))}.</b>` : ''}</p><button class="big evb" data-a="evDone" data-id="${e.id}" data-n="${n}">Done</button></div>`).join('')}</div>`;
  })()}
  ${!simple && nx ? `<div class="next"><small>Next appointment</small><h2>${esc(nx.title)}</h2><div>${esc(dayLbl(nx.date))} at ${fmtT(nx.time)}</div><div style="opacity:.9">${esc(nx.place)}</div>${nx.notes ? `<div style="margin-top:.5em;font-weight:700">${esc(nx.notes)}</div>` : ''}</div>` : ''}
  <div class="pcard"${d.length && !simple ? '' : ' hidden'}><h2>Your medicines today</h2>${d
    .map(
      x => `<div class="dose"><div><b>${esc(x.m.name)}</b><span class="when">${fmtT(x.t)} · ${esc(x.m.note || x.m.dose)}</span></div>
  ${doseAction(x)}</div>`,
    )
    .join('')}</div>
  ${simple ? '' : `<div class="pcard"><h2>Today's plans</h2>${sched.length ? sched.map(a => `<div class="sch"><span class="t">${fmtT(a.time)}</span><span><b>${esc(a.title)}</b><br><span class="muted">${esc(a.place)}</span></span></div>`).join('') : '<p class="muted">Nothing planned. Enjoy your day.</p>'}</div>`}
  ${adv ? tomorrowCard() + lowMedsCard() : ''}
  <div${C.contacts.some(c => c.phone) ? '' : ' hidden'}><h2 style="font-size:1.25em;margin-bottom:12px">Call someone</h2><div class="calls">${C.contacts
    .filter(c => c.phone)
    .slice(0, simple ? 2 : 4)
    .map(
      c =>
        `<a href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}"><b>${esc(c.name)}</b><span>${esc(c.role)}</span><span style="display:block;white-space:nowrap;color:var(--ink);font-weight:700">${esc(c.phone)}</span></a>`,
    )
    .join('')}</div></div>
  ${simple ? '' : recipientPlans()}${lockLine()}`;
}

// What the person can do with one dose. Nothing to tap until an hour before it's due, so a
// stray tap can't record the evening pill in the morning. A dose past its time asks
// whether they took it, without assuming either way.
function doseAction(x) {
  const at = x.at ? fmtT(pad(new Date(x.at).getHours()) + ':' + pad(new Date(x.at).getMinutes())) : '';
  if (x.st === 'ok')
    return `<div class="done">✓ ${esc(x.how === 'late' ? t('You checked it off at {time}', { time: at }) : t('Taken at {time}', { time: at }))}<br><button class="ghost" data-a="untake" data-k="${x.k}">${esc(t('Undo'))}</button></div>`;
  if (x.st === 'skip' || x.st === 'refused') return `<div class="done muted">${esc(t('Marked not taken'))}</div>`;
  if (x.early) return `<div class="done muted">${esc(t('Take at {time}', { time: fmtT(x.t) }))}</div>`;
  if (x.st === 'unsure')
    return `<div class="askdose"><p>${esc(t('Your care team will check with you.'))}</p><button class="big took" data-a="take" data-k="${x.k}">${esc(t('I took it'))}</button></div>`;
  if (x.st === 'bad')
    return `<div class="askdose"><p>${esc(t("Did you take it? We haven't heard yet."))}</p><button class="big took" data-a="take" data-k="${x.k}">${esc(t('Yes, I took it'))}</button><button class="big ghost" data-a="notSure" data-k="${x.k}">${esc(t("I'm not sure"))}</button></div>`;
  return `<button class="big took" data-a="take" data-k="${x.k}">${esc(t('I took it'))}</button>`;
}

/* ---------- how much the person cared for sees: Simple, Standard, Advanced ---------- */
// A caregiver picks it for the whole team (saved with their care info, so it reaches
// Margaret's own device). On her device, a layout chosen in Display wins.
const LEVELS = ['simple', 'standard', 'advanced'];
const onTheirDevice = () => (LOCK && LOCK.cur === C.id) || LIVE?.role?.(C) === 'recipient';
function homeLevel() {
  const own = dispGet().layout;
  if (onTheirDevice() && LEVELS.includes(own)) return own;
  return LEVELS.includes(C.homeLevel) ? C.homeLevel : 'standard';
}
// Shown above the preview of their screen, only to caregivers.
function homeLevelBar() {
  if (onTheirDevice()) return '';
  const cur = LEVELS.includes(C.homeLevel) ? C.homeLevel : 'standard',
    lbl = { simple: 'Simple', standard: 'Standard', advanced: 'Advanced' };
  return `<div class="levelbar"><span>${esc(t("{name}'s screen", { name: C.name }))}</span><div class="seg" role="group" aria-label="${esc(t('How much {name} sees', { name: C.name }))}">${LEVELS.map(v => `<button data-a="homeLevel" data-v="${v}" aria-pressed="${cur === v}" class="${cur === v ? 'on' : ''}">${lbl[v]}</button>`).join('')}</div></div>`;
}
// Simple: just the one next thing, big.
function simpleNext(nd, nx) {
  const later = C.appts
    .filter(a => a.date === today && (!nd || a.time > nd.t))
    .sort((a, b) => a.time.localeCompare(b.time))[0];
  if (nd)
    return `<div class="pcard nextone"><small>${nd.st === 'bad' ? esc(t('Scheduled for {time}', { time: fmtT(nd.t) })) : `${esc(t('Next'))} · ${fmtT(nd.t)}`}</small><h2>${esc(nd.m.name)}</h2><div class="when">${esc(nd.m.note || nd.m.dose)}</div>
    ${doseAction(nd)}${later ? `<p class="muted" style="margin:12px 0 0">${esc(t('Then at {time}: {what}', { time: fmtT(later.time), what: later.title }))}</p>` : ''}</div>`;
  if (nx)
    return `<div class="next"><small>Next appointment</small><h2>${esc(nx.title)}</h2><div>${esc(dayLbl(nx.date))} at ${fmtT(nx.time)}</div><div style="opacity:.9">${esc(nx.place)}</div></div>`;
  return `<div class="pcard"><p style="margin:0">${esc(t('All done for today.'))}</p></div>`;
}
// Advanced: tomorrow at a glance, and medicines running low.
function tomorrowCard() {
  const k = ds(addD(T, 1)),
    md = doses(k),
    ap = C.appts.filter(a => a.date === k);
  const byTime = {};
  md.forEach(x => (byTime[x.t] ??= []).push(x.m.name));
  const rows = [
    ...Object.entries(byTime).map(([tm, names]) => ({ tm, txt: names.join(', ') })),
    ...ap.map(a => ({ tm: a.time, txt: a.title + (a.place ? ' · ' + a.place : ''), a })),
  ].sort((p, q) => p.tm.localeCompare(q.tm));
  if (!rows.length) return '';
  return `<div class="pcard"><h2>${esc(t('Tomorrow'))}</h2>${rows.map(r => `<div class="sch"><span class="t">${fmtT(r.tm)}</span><span><b>${esc(r.txt)}</b>${r.a ? `<br><button data-a="rMove" data-id="${r.a.id}">${esc(t('Ask to change'))}</button>` : ''}</span></div>`).join('')}</div>`;
}
function lowMedsCard() {
  const low = C.meds.filter(m => daysLeft(m) <= 7);
  if (!low.length) return '';
  return `<div class="pcard"><h2>${esc(t('Running low'))}</h2>${low.map(m => `<p style="margin:0 0 6px">${esc(t('{med}: about {n} days left. Your family can see this too.', { med: m.name, n: daysLeft(m) }))}</p>`).join('')}</div>`;
}
// (The homeLevel button is handled in more.js, which loads after the TX table exists.)

/* ---------- the Footbridge scene and the weather note (js/scene.js) ---------- */
// The top bar shows the weather where the person looking lives: the caregiver's own town on the
// caregiver side, the cared-for person's town on their screen. No town: plain day or night.
function sceneAfterRender() {
  if (typeof FBScene === 'undefined') return;
  const top = document.getElementById('topScene');
  if (top) top.dataset.town = (view === 'p' ? C?.town : S.mine?.[S.me]?.town) || '';
  mychartResume();
  FBScene.paint().then(() => {
    const el = document.getElementById('wxNote'),
      txt = wxNoteText();
    if (el && el.textContent !== txt) {
      el.textContent = txt;
      el.hidden = !txt;
    }
  });
}
// One calm line about rain or snow later today, tied to today's next appointment when they overlap.
// Nothing is said when the day looks dry.
function wxNoteText() {
  if (typeof FBScene === 'undefined' || !C?.town || isKid()) return '';
  const w = FBScene.data(C.town);
  if (!w?.hours?.length) return '';
  const now = new Date(),
    day = today,
    wet = h => (h.wx === 'rain' || h.wx === 'snow') && (h.pop == null || h.pop >= 40);
  const hours = w.hours.filter(
    h => h.t.slice(0, 10) === day && +h.t.slice(11, 13) >= now.getHours() && +h.t.slice(11, 13) <= 21,
  );
  const first = hours.find(wet);
  if (!first) return '';
  const hr = +first.t.slice(11, 13),
    kind = first.wx === 'snow' ? 'Snow' : 'Rain';
  const when =
    hr === now.getHours() ? 'right now' : hr < 12 ? 'this morning' : hr < 17 ? 'this afternoon' : 'this evening';
  const lead = t(`${kind} ${when}.`);
  const appt = C.appts
    .filter(a => a.date === day && a.time >= pad(now.getHours()) + ':' + pad(now.getMinutes()))
    .sort((a, b) => a.time.localeCompare(b.time))
    .find(a => hours.some(h => wet(h) && Math.abs(+h.t.slice(11, 13) - +a.time.slice(0, 2)) <= 1));
  if (!appt) return lead;
  const tip =
    kind === 'Snow'
      ? t('Dress warmly and leave extra time for your {time} appointment.', { time: fmtT(appt.time) })
      : t('Take an umbrella to your {time} appointment.', { time: fmtT(appt.time) });
  return (lead + ' ' + tip).replace(/\.\.$/, '.'); // "p. m." already ends with a period
}
