// Caregiver handoff: when one caregiver's shift ends, they pass along how things went to the
// next person, who reads it and taps Accept. Footbridge fills in the medicines since the last
// handoff, the next doses, open team to-dos and the coming week's appointments; the person
// handing over adds their own notes. Lives on the Team plan tab, with a card on Overview for
// the person it was sent to. Only the caregiver side ever shows it.
// Plain script: shares top-level names with the other files in js/ui, loaded in order by index.html.

const HO_KEEP = 20, // handoffs kept per person cared for
  HO_WINDOW = 24 * 3600e3; // medicines look back at most this far
const hoList = () => (C.handoffs ??= []);
const hoOpen = h => !h.acceptedAt && !h.cancelledAt;
const hoFind = id => hoList().find(h => h.id === id);
const hoName = n => (n === S.me ? t('You') : n);

// Where the medicine summary starts: the last handoff, but never more than a day back.
function hoSince() {
  const last = hoList()
    .filter(h => !h.cancelledAt)
    .reduce((m, h) => Math.max(m, h.ts), 0);
  return Math.max(last, Date.now() - HO_WINDOW);
}
const hoMeds = () => C.meds.length && (!isKid() || !!C.useMeds);

// What Footbridge fills in. Saved with the handoff, so it reads the same later.
function hoSnap(since) {
  const now = Date.now(),
    out = { meds: [], next: [], tasks: [], appts: [] };
  if (hoMeds()) {
    for (let k = ds(new Date(since)); k <= today; k = ds(addD(parseD(k), 1)))
      doses(k).forEach(x => {
        if (x.dueAt >= since && x.dueAt <= now && x.st !== 'up')
          out.meds.push({ name: x.m.name, dose: x.m.dose, dueAt: x.dueAt, st: x.st, at: x.at || 0, note: x.note });
      });
    for (const k of [today, ds(addD(T, 1))])
      doses(k).forEach(x => {
        if (x.dueAt > now && (x.st === 'up' || x.st === 'due'))
          out.next.push({ name: x.m.name, dose: x.m.dose, dueAt: x.dueAt });
      });
    out.meds.sort((a, b) => a.dueAt - b.dueAt);
    out.next = out.next.sort((a, b) => a.dueAt - b.dueAt).slice(0, 4);
  }
  out.tasks = C.tasks
    .filter(x => !x.done)
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'))
    .map(x => ({ title: x.title, due: x.due || '', claimedBy: x.claimedBy || '' }));
  const end = ds(addD(T, 7));
  out.appts = C.appts
    .filter(a => a.date >= today && a.date <= end)
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))
    .map(a => ({ title: a.title, date: a.date, time: a.time || '', place: a.place || '' }));
  return out;
}

const HO_ST = { ok: 's-ok', bad: 's-bad', skip: 's-bad', refused: 's-bad', unsure: 's-due', due: 's-due' };
const hoClock = ts => {
  const d = new Date(ts);
  return fmtT(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'));
};
const hoWhen = ts => `${dayLbl(ds(new Date(ts)))} · ${hoClock(ts)}`;
const hoTitle = h =>
  h.to === S.me
    ? t('Handoff from {name} to you', { name: h.from })
    : h.from === S.me
      ? t('Your handoff to {name}', { name: h.to })
      : t('Handoff from {from} to {to}', { from: h.from, to: h.to });
const hoSec = (h, body, empty) =>
  `<h3 class="sinceh3">${esc(h)}</h3>${body || `<p class="muted" style="margin:0">${esc(t(empty))}</p>`}`;

// The summary itself, from a saved (or freshly made) snapshot.
function hoBody(s, note, since) {
  const meds =
    s.meds.length || s.next.length || hoMeds()
      ? hoSec(
          ds(new Date(since)) === today
            ? t('Medicines since {time}', { time: hoClock(since) })
            : t('Medicines since {when}', { when: fmtStamp(since) }),
          s.meds.length
            ? `<ul class="feed hofeed">${s.meds
                .map(
                  m =>
                    `<li><span><b>${esc(m.name)}</b> <span class="muted">${esc(m.dose)}</span>${m.note ? `<br><span class="muted">“${esc(m.note)}”</span>` : ''}</span><span class="feedr"><time>${esc(hoWhen(m.dueAt))}</time><span class="st ${HO_ST[m.st] || 's-up'}"><span aria-hidden="true">${stIcon[m.st]}</span> ${esc(t(stLbl[m.st]))}</span></span></li>`,
                )
                .join('')}</ul>`
            : '',
          'No doses were due.',
        ) +
        hoSec(
          t('Next doses'),
          s.next.length
            ? `<ul class="feed hofeed">${s.next.map(m => `<li><span><b>${esc(m.name)}</b> <span class="muted">${esc(m.dose)}</span></span><time>${esc(hoWhen(m.dueAt))}</time></li>`).join('')}</ul>`
            : '',
          'Nothing more due in the next day.',
        )
      : '';
  return `${note ? `<blockquote class="honote">${lines(note)}</blockquote>` : ''}${meds}
  ${hoSec(
    t('Open to-dos'),
    s.tasks.length
      ? `<ul class="feed hofeed">${s.tasks.map(x => `<li><span><b>${esc(x.title)}</b>${x.claimedBy ? `<br><span class="muted">${esc(x.claimedBy === S.me ? t("You're on it") : t('{name} is on it', { name: x.claimedBy }))}</span>` : ''}</span><time>${x.due ? esc(t('Due') + ' ' + dayLbl(x.due)) : ''}</time></li>`).join('')}</ul>`
      : '',
    'Nothing open on the team to-do list.',
  )}
  ${hoSec(
    t('Appointments this week'),
    s.appts.length
      ? `<ul class="feed hofeed">${s.appts.map(a => `<li><span><b>${esc(a.title)}</b>${a.place ? `<br><span class="muted">${esc(a.place)}</span>` : ''}</span><time>${esc(dayLbl(a.date))}${a.time ? ' · ' + fmtT(a.time) : ''}</time></li>`).join('')}</ul>`
      : '',
    'No appointments in the next 7 days.',
  )}`;
}

// The form for handing off.
function hoForm() {
  const others = helpers().filter(n => n !== S.me);
  if (!others.length)
    return openM(
      `<h2>Hand off to the next caregiver</h2><p>${esc(t('Invite someone to the team first, then you can hand off to them.'))}</p><div class="acts"><button type="button" class="pri" data-a="close">OK</button></div>`,
    );
  const since = hoSince(),
    snap = hoSnap(since);
  openM(`<h2>Hand off to the next caregiver</h2>
  <label for="hoTo">Who's taking over?</label><select id="hoTo">${others.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select>
  <label for="hoN">Your notes for them</label><textarea id="hoN" rows="4" maxlength="2000" placeholder="How the day went, anything to watch for, what still needs doing"></textarea>
  <p class="muted" style="margin:14px 0 0;font-size:var(--fs-sm)">${esc(t('Footbridge adds this for you:'))}</p>
  <div class="hoprev" tabindex="0" role="region" aria-label="${esc(t('Footbridge adds this for you:'))}">${hoBody(snap, '', since)}</div>
  <div class="acts"><button type="button" data-a="close">Cancel</button><button type="button" class="pri" id="hoGo">Send handoff</button></div>`);
  document.getElementById('hoGo').onclick = () => {
    const to = document.getElementById('hoTo').value,
      note = document.getElementById('hoN').value.trim(),
      now = Date.now();
    // A newer handoff from you replaces one still waiting.
    hoList().forEach(h => {
      if (h.from === S.me && hoOpen(h)) h.cancelledAt = now;
    });
    const h = { id: uid(), from: S.me, to, ts: now, since, note, snap: hoSnap(since) },
      m = S.team.find(x => x.name === to);
    if (m?.userId) h.toId = m.userId;
    hoList().unshift(h);
    C.handoffs = hoList().slice(0, HO_KEEP);
    act(`${S.me} handed off to ${to}`);
    LIVE?.push?.notify(C, h.toId ? { userId: h.toId } : { name: to }, {
      title: C.full || C.name,
      body: `${S.me} handed off to you. Open Footbridge to read it and accept.`,
      tag: 'ho:' + h.id,
    });
    closeM();
    render();
  };
}

function hoView(id) {
  const h = hoFind(id);
  if (!h) return;
  const mine = h.to === S.me && hoOpen(h);
  openM(`<h2>${esc(hoTitle(h))}</h2>
  <p class="muted" style="margin-top:-4px">${esc(hoStatus(h))}</p>
  ${hoBody(h.snap, h.note, h.since)}
  <div class="acts"><button type="button" data-a="close">Close</button>${mine ? `<button type="button" class="pri" data-a="hoAccept" data-id="${esc(h.id)}">Accept</button>` : ''}</div>`);
}
function hoStatus(h) {
  if (h.acceptedAt) return t('Sent {sent} · accepted {when}', { sent: fmtStamp(h.ts), when: fmtStamp(h.acceptedAt) });
  if (h.cancelledAt) return t('Sent {sent} · called back', { sent: fmtStamp(h.ts) });
  return t('Sent {sent} · waiting to be accepted', { sent: fmtStamp(h.ts) });
}

// On Overview, for the person a handoff was sent to.
function handoffWaiting() {
  const mine = hoList().filter(h => h.to === S.me && hoOpen(h));
  return mine
    .map(
      h => `<section class="card since hocard" aria-labelledby="hoW${esc(h.id)}"><div class="sinceh"><h2 id="hoW${esc(h.id)}">${esc(t('{name} handed off to you', { name: h.from }))}</h2><span class="muted">${fmtStamp(h.ts)}</span></div>
  ${h.note ? `<p class="honote1">${esc(h.note.length > 160 ? h.note.slice(0, 157).trimEnd() + '…' : h.note)}</p>` : ''}
  <div class="acts" style="margin-top:10px"><button data-a="hoView" data-id="${esc(h.id)}">Read the handoff</button><button data-a="hoAccept" data-id="${esc(h.id)}">Accept</button></div></section>`,
    )
    .join('');
}

// The demo: James handed the evening over to Sarah (the demo's "you"), not yet accepted,
// and Sarah handed the morning to James yesterday.
const HO_SAMPLE_NOTE =
  'Good day overall. She ate most of her lunch and we walked to the mailbox. She was tired after 3, so she napped. Please make sure she drinks some water tonight.';
function hoSample(p) {
  p.hoSampled = true;
  const now = Date.now(),
    y = now - 30 * 3600e3,
    seven = parseD(today).setHours(7, 0, 0, 0),
    since = now - seven > 3600e3 ? seven : now - 6 * 3600e3;
  p.handoffs.push(
    {
      id: 'sample-ho2',
      from: 'James',
      to: 'Sarah',
      ts: now - 20 * 60e3,
      since,
      note: HO_SAMPLE_NOTE,
      snap: hoSnap(since),
    },
    {
      id: 'sample-ho1',
      from: 'Sarah',
      to: 'James',
      ts: y,
      since: y - 8 * 3600e3,
      note: 'Quiet morning. Her next appointment is in the calendar.',
      snap: { meds: [], next: [], tasks: [], appts: [] },
      acceptedAt: y + 25 * 60e3,
    },
  );
}

// On Team plan.
function handoffCard() {
  if (isSelf()) return '';
  const all = hoList().filter(h => !h.cancelledAt),
    toMe = all.filter(h => h.to === S.me && hoOpen(h)),
    fromMe = all.filter(h => h.from === S.me && hoOpen(h)),
    others = all.filter(h => hoOpen(h) && h.to !== S.me && h.from !== S.me),
    past = all.filter(h => h.acceptedAt).slice(0, 5);
  const row = (h, txt, btns) =>
    `<div class="task"><div><b>${esc(txt)}</b><br><span class="muted" style="font-size:var(--fs-sm)">${esc(hoStatus(h))}</span></div><div class="acts">${btns}</div></div>`;
  const view = h =>
    `<button class="ghost" data-a="hoView" data-id="${esc(h.id)}" aria-label="${esc(t('Read the handoff') + ': ' + t('{from} to {to}', { from: hoName(h.from), to: hoName(h.to) }))}">${esc(t('Read'))}</button>`;
  return `<section class="card" aria-labelledby="hoH" style="margin-bottom:18px"><h2 id="hoH">Caregiver handoff</h2><p class="muted" style="margin-top:-6px;font-size:var(--fs-sm)">When your shift ends, pass along how it went. Footbridge adds the medicines, open to-dos and this week's appointments.</p>
  ${toMe.map(h => row(h, t('From {name}, for you', { name: h.from }), `${view(h)}<button class="pri" data-a="hoAccept" data-id="${esc(h.id)}">${esc(t('Accept'))}</button>`)).join('')}
  ${fromMe.map(h => row(h, t('You handed off to {name}', { name: h.to }), `${view(h)}<button class="ghost" data-a="hoCancel" data-id="${esc(h.id)}">${esc(t('Call it back'))}</button>`)).join('')}
  ${others.map(h => row(h, t('{from} to {to}', { from: h.from, to: h.to }), view(h))).join('')}
  <div class="acts" style="margin-top:10px"><button class="pri" data-a="hoNew">Hand off to someone</button></div>
  ${past.length ? `<h3 class="sinceh3">Recent handoffs</h3><ul class="feed">${past.map(h => `<li><span>${esc(t('{from} to {to}', { from: hoName(h.from), to: hoName(h.to) }))}</span><span class="feedr"><time>${fmtStamp(h.acceptedAt)}</time>${view(h)}</span></li>`).join('')}</ul>` : ''}
  </section>`;
}

Object.assign(TX, {
  hoNew: () => hoForm(),
  hoView: b => hoView(b.dataset.id),
  hoAccept: b => {
    const h = hoFind(b.dataset.id);
    if (!h || h.to !== S.me || !hoOpen(h)) return;
    h.acceptedAt = Date.now();
    act(`${S.me} took over from ${h.from}`);
    const m = S.team.find(x => x.name === h.from);
    LIVE?.push?.notify(C, m?.userId ? { userId: m.userId } : { name: h.from }, {
      title: C.full || C.name,
      body: `${S.me} accepted your handoff.`,
      tag: 'hoa:' + h.id,
    });
    closeM();
    render();
  },
  hoCancel: b => {
    const h = hoFind(b.dataset.id);
    if (!h || h.from !== S.me || !hoOpen(h)) return;
    h.cancelledAt = Date.now();
    act(`${S.me} called back the handoff to ${h.to}`);
    render();
  },
});
