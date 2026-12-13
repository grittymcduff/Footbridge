// "Who's free?": each person can share when they're busy, from their Google Calendar, so the team can
// see who could make an appointment. Only busy blocks are read (Google's calendar.freebusy permission):
// never what the events are. The browser asks Google directly with a short-lived permission that stays
// in this page's memory; the busy blocks are then saved with the care info, encrypted like everything else.
// Plain script: shares top-level names with the other files in js/ui, loaded in order by index.html.
const BUSY_SCOPE = 'https://www.googleapis.com/auth/calendar.freebusy',
  BUSY_DAYS = 60,
  BUSY_STALE = 12 * 3600e3;
let gcalToken = null; // { token, until } in memory only

// Busy blocks someone shared, as [startMs, endMs] pairs, or null if they haven't shared.
function busyOf(name, p = C) {
  const b = p?.busy?.[name];
  return b?.blocks ? { at: b.at, to: b.to, blocks: b.blocks.map(([s, e]) => [Date.parse(s), Date.parse(e)]) } : null;
}
// Free, busy (with the blocks that overlap) or unknown, for each person who helps, at a date and time.
function whoFree(date, time, mins = 60) {
  if (!date || !time) return [];
  const start = parseD(date).setHours(...time.split(':').map(Number)),
    end = start + mins * 60e3;
  // Your own appointments (on your "Me" profile) count as busy for you, with or without Google Calendar.
  const mine = (selfProfile()?.appts || [])
    .filter(a => a.date && a.time)
    .map(a => {
      const s = parseD(a.date).setHours(...a.time.split(':').map(Number));
      return [s, s + 60 * 60e3];
    });
  return helpers().map(name => {
    const b = busyOf(name),
      own = name === S.me ? mine.filter(([s, e]) => s < end && e > start) : [];
    if (!b || end > b.to) return own.length ? { name, state: 'busy', hits: own } : { name, state: 'unknown' };
    const hits = [...b.blocks.filter(([s, e]) => s < end && e > start), ...own];
    return { name, state: hits.length ? 'busy' : 'free', hits };
  });
}
const busyTime = ms => new Date(ms).toLocaleTimeString(LOC(), { hour: 'numeric', minute: '2-digit' });
function whoFreeHtml(date, time) {
  const rows = whoFree(date, time);
  if (!rows.length || rows.every(r => r.state === 'unknown'))
    return `<p class="muted" style="font-size:var(--fs-sm);margin:6px 0 0">${esc(t('Nobody has shared their calendar yet. Connect yours on the Calendar tab to see who is free.'))}</p>`;
  return `<p style="margin:8px 0 4px;font-weight:700">${esc(t("Who's free then?"))}</p><ul class="whofree">${rows
    .map(
      r =>
        `<li class="${r.state}"><b>${esc(r.name)}</b> ${
          r.state === 'free'
            ? esc(t('free'))
            : r.state === 'busy'
              ? esc(t('busy {when}', { when: r.hits.map(([s, e]) => `${busyTime(s)}–${busyTime(e)}`).join(', ') }))
              : `<span class="muted">${esc(t("hasn't shared a calendar"))}</span>`
        }</li>`,
    )
    .join('')}</ul>`;
}

// The card on the Calendar tab.
function busyCard() {
  const mine = busyOf(S.me),
    others = helpers().filter(n => n !== S.me);
  const ago = at => {
    const h = Math.round((Date.now() - at) / 3600e3);
    return h < 1 ? t('just now') : h < 24 ? t('{n} hr ago', { n: h }) : t('{n} days ago', { n: Math.round(h / 24) });
  };
  const status = n => {
    const b = busyOf(n);
    return b ? t('sharing busy times · updated {ago}', { ago: ago(b.at) }) : t('not sharing');
  };
  const me = LIVE
    ? mine
      ? `<p style="margin:0 0 8px">${esc(t('You share your busy times from Google Calendar, updated {ago}.', { ago: ago(mine.at) }))}</p><div class="acts" style="justify-content:flex-start;margin:0"><button class="${Date.now() - mine.at > BUSY_STALE ? 'pri' : ''}" data-a="gcalUpdate">${esc(t('Update now'))}</button><button class="ghost" data-a="gcalStop">${esc(t('Stop sharing'))}</button></div>`
      : `<p style="margin:0 0 8px">${esc(t('Share when you are busy, from your Google Calendar, so the team can see who could make an appointment. Only busy times are shared, never what your events are.'))}</p><button class="pri" data-a="gcalConnect">${esc(t('Connect Google Calendar'))}</button>`
    : `<p class="muted" style="margin:0;font-size:var(--fs-sm)">${esc(t('In the real app, each person can connect their Google Calendar. This demo shows sample busy times.'))}</p>`;
  return `<div class="card busycard" style="margin-top:18px"><h2>${esc(t('Team availability'))}</h2>${me}
  ${others.length ? `<ul class="feed" style="margin-top:12px">${others.map(n => `<li><span><b>${esc(n)}</b> <span class="muted">${esc(status(n))}</span></span></li>`).join('')}</ul>` : ''}</div>`;
}

// ---- reading busy times from Google (signed-in app only) ----
function gcalScript() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = ok;
    s.onerror = () => fail(new Error(t("Couldn't reach Google. Try again in a minute.")));
    document.head.append(s);
  });
}
async function gcalPermission(first) {
  if (gcalToken && gcalToken.until > Date.now() + 60e3) return gcalToken.token;
  const cfg = await (await fetch('/api/config')).json();
  if (!cfg.googleClientId) throw new Error(t('Google Calendar is not set up here yet.'));
  await gcalScript();
  return new Promise((ok, fail) => {
    const tc = google.accounts.oauth2.initTokenClient({
      client_id: cfg.googleClientId,
      scope: BUSY_SCOPE,
      callback: r => {
        if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, BUSY_SCOPE))
          return fail(new Error(t('Google Calendar was not connected.')));
        gcalToken = { token: r.access_token, until: Date.now() + (r.expires_in || 3000) * 1000 };
        ok(gcalToken.token);
      },
      error_callback: () => fail(new Error(t('Google Calendar was not connected.'))),
    });
    tc.requestAccessToken({ prompt: first ? 'consent' : '' });
  });
}
async function gcalSync(first) {
  try {
    const token = await gcalPermission(first),
      from = Date.now(),
      to = from + BUSY_DAYS * 864e5;
    const r = await fetch('https://www.googleapis.com/calendar/v3/freeBusy', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({
        timeMin: new Date(from).toISOString(),
        timeMax: new Date(to).toISOString(),
        items: [{ id: 'primary' }],
      }),
    });
    if (!r.ok) throw new Error(t("Google didn't share your busy times. Try again in a minute."));
    const busy = (await r.json()).calendars?.primary?.busy || [];
    const share = { at: Date.now(), to, blocks: busy.map(b => [b.start, b.end]) };
    // Shared with every person you help care for, so each team sees it.
    for (const p of S.people) (p.busy ??= {})[S.me] = share;
    act(`${S.me} updated their busy times from Google Calendar`);
    save();
    render();
    toast(
      t('Busy times shared'),
      t('{n} busy times in the next {d} days. Only the times are shared.', { n: busy.length, d: BUSY_DAYS }),
    );
  } catch (e) {
    toast(t('Calendar not updated'), e.message);
  }
}
function gcalStop() {
  for (const p of S.people) if (p.busy) delete p.busy[S.me];
  if (gcalToken) google.accounts.oauth2.revoke?.(gcalToken.token, () => {});
  gcalToken = null;
  save();
  render();
  toast(t('Stopped sharing'), t('Your busy times were removed from Footbridge.'));
}
