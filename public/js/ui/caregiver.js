// Caregiver screens: overview, calendar, medications, messages, alerts, care info.
// Plain script: shares top-level names with the other files in js/ui, loaded in order by index.html.
/* ---------- caregiver ---------- */
const calDayLabel = (d, n, ne) =>
  d.toLocaleDateString(LOC(), { weekday: 'long', month: 'long', day: 'numeric' }) +
  (n ? ', ' + t(n === 1 ? '1 appointment' : '{n} appointments', { n }) : '') +
  (ne ? ', ' + t(ne === 1 ? '1 event' : '{n} events', { n: ne }) : '');
// The one thing most worth knowing about someone right now, for their card at the top:
// a dose to check, then what's later today, tomorrow and this week, then medicines and chores.
function glanceNext(p) {
  const now = new Date(),
    hm = pad(now.getHours()) + ':' + pad(now.getMinutes()),
    d = doses(today, p),
    miss = d.filter(needsLook).length;
  if (miss) return { warn: true, text: t(miss === 1 ? '1 dose to check' : '{n} doses to check', { n: miss }) };
  const on = k => [
    ...p.appts.filter(a => a.date === k).map(a => ({ title: t(a.title), time: a.time || '' })),
    ...eventsOn(k, p).map(e => ({ title: t(e.title), time: e.time || '' })),
  ];
  const later = on(today)
    .filter(x => !x.time || x.time >= hm)
    .sort((a, b) => (a.time || '99').localeCompare(b.time || '99'))[0];
  if (later)
    return {
      text: later.time
        ? t('{title} at {time}', { title: later.title, time: fmtT(later.time) })
        : t('{title} today', { title: later.title }),
    };
  const tmr = on(ds(addD(T, 1)))[0];
  if (tmr) return { text: t('{title} tomorrow', { title: tmr.title }) };
  const wk = ds(addD(T, 7)),
    soon = [
      ...p.appts
        .filter(a => a.date > today && a.date <= wk)
        .map(a => ({ title: t(a.title), date: a.date, due: false })),
      ...p.events
        .map(e => ({ e, n: nextOcc(e, ds(addD(T, 2))) }))
        .filter(x => x.n && x.n <= wk)
        .map(x => ({ title: t(x.e.title), date: x.n, due: x.e.type === 'school' })),
    ].sort((a, b) => a.date.localeCompare(b.date))[0];
  if (soon) {
    const day = parseD(soon.date).toLocaleDateString(LOC(), { weekday: 'long' });
    return { text: t(soon.due ? '{title} due {day}' : '{title} on {day}', { title: soon.title, day }) };
  }
  if (d.length) {
    const tk = d.filter(x => x.st === 'ok');
    if (tk.length === d.length) return { text: t('All medicines taken today') };
    const last = tk.at(-1);
    if (last) {
      const h = +last.t.slice(0, 2);
      return {
        text: t(h < 12 ? 'Morning medicine taken' : h < 17 ? 'Afternoon medicine taken' : 'Evening medicine taken'),
      };
    }
    const nx = d.find(x => x.st === 'up' || x.st === 'due');
    if (nx) return { text: t('Next medicine at {time}', { time: fmtT(nx.t) }) };
  }
  if (isKid(p)) {
    const left = choresOn(today, p).filter(c => !choreDone(today, c.id, p)).length;
    if (left) return { text: t(left === 1 ? '1 chore left today' : '{n} chores left today', { n: left }) };
  }
  return { text: t('Nothing planned today') };
}
function glance() {
  if (S.people.length < 2) return '';
  return `<div class="glance" aria-label="Everyone you care for">${S.people
    .map(p => {
      const d = doses(today, p),
        tk = d.filter(x => x.st === 'ok').length,
        low = p.meds.filter(m => daysLeft(m) <= 7).length;
      if (isKid(p)) {
        const ch = choresOn(today, p),
          dn = ch.filter(c => choreDone(today, c.id, p)).length,
          nu = p.msgs.filter(m => fromKid(m) && !m.ack).length;
        const nx = glanceNext(p);
        return `<button data-a="pickP" data-id="${p.id}" aria-current="${p.id === C.id}"><b class="gav">${avatar(p.look?.avatar, 24)}${esc(p.name)}</b><span class="gnext${nx.warn ? ' warn' : ''}">${esc(nx.text)}</span><span>${dn} of ${ch.length} chores done${nu ? ` · <span class="warn">${nu} new message${nu > 1 ? 's' : ''}</span>` : ''}</span></button>`;
      }
      const nm = p.msgs.filter(m => fromKid(m) && !m.ack).length,
        gn = glanceNext(p),
        bits = [
          d.length ? esc(t('{n} of {total} doses taken', { n: tk, total: d.length })) : '',
          low ? `<span class="warn">${low} refill${low > 1 ? 's' : ''} due</span>` : '',
          nm ? `<span class="warn">${nm} new message${nm > 1 ? 's' : ''}</span>` : '',
        ].filter(Boolean);
      return `<button data-a="pickP" data-id="${p.id}" aria-current="${p.id === C.id}"><b>${esc(isSelf(p) ? t('Me') : p.name)}</b><span class="gnext${gn.warn ? ' warn' : ''}">${esc(gn.text)}</span>${bits.length ? `<span>${bits.join(' · ')}</span>` : ''}</button>`;
    })
    .join('')}</div>`;
}

function todayPlans(p = C) {
  const ev = eventsOn(today, p).map(e => ({ t: e.time || '', title: e.title, sub: EV[e.type]?.label || 'Event' }));
  const ap = p.appts.filter(a => a.date === today).map(a => ({ t: a.time, title: a.title, sub: a.place }));
  return [...ev, ...ap].sort((a, b) => (a.t || '99').localeCompare(b.t || '99'));
}
function upMsgCards() {
  return C.msgs
    .filter(m => fromKid(m) && !m.ack)
    .map(
      m =>
        `<div class="heads kidmsg"><span><span class="etag">${isKid() ? avatar(C.look?.avatar, 20) : ''}From ${esc(C.name)}</span><b>"${esc(m.text)}"</b> <span class="muted">${fmtStamp(m.ts)}</span>${m.re ? ` <span class="muted">(reply to "${esc(m.re)}")</span>` : ''}</span><button class="ghost" data-a="ackUp" data-id="${esc(m.id)}">Seen</button></div>`,
    )
    .join('');
}
function rOverviewKid() {
  const ch = choresOn(today),
    dn = ch.filter(c => choreDone(today, c.id)).length,
    plans = todayPlans(),
    unseen = C.msgs.filter(m => !fromKid(m) && !m.ack).length;
  const nextEv = C.events
    .map(e => ({ e, n: nextOcc(e, ds(addD(T, 1))) }))
    .filter(x => x.n)
    .sort((a, b) => a.n.localeCompare(b.n))[0];
  return `${glance()}${LIVE && !C.guardianConsent ? `<div class="alert" style="background:var(--warnbg);color:var(--ink)"><b>${esc(t('Please confirm you’re {name}’s parent or guardian.', { name: C.name }))}</b> ${esc(t('Footbridge keeps information about children only with a parent or guardian’s consent.'))} <button class="pri" data-a="guardian">${esc(t('Confirm'))}</button></div>` : ''}${handoffWaiting()}${sinceCard()}${claimsCard()}<div class="hd"><div><h1>${esc(isSelf() ? t('Your day') : t('{name} today', { name: C.name }))}</h1><p class="sub">${T.toLocaleDateString(LOC(), { weekday: 'long', month: 'long', day: 'numeric' })}</p></div>
  <div class="hdacts"><button class="evb" data-a="newEvent">Add event</button><button class="pri" data-a="newChore">Add chore</button></div></div>
  ${upMsgCards()}
  ${dealCards()}
  ${pendingRewards()
    .map(
      r =>
        `<div class="heads rew"><span><span class="etag">Reward to give</span><b>${esc(r.reward)}</b> for ${esc(r.what)}</span><button class="ghost" data-a="payReward" data-k="${esc(r.key)}">Mark given</button></div>`,
    )
    .join('')}
  ${headsUps()
    .map(
      ({ e, n, dt }) =>
        `<div class="heads"><span><span class="etag">${esc(EV[e.type]?.label || 'Event')}</span><b>${esc(e.title)}</b> is ${inTxt(dt)} (${esc(dayLbl(n))}). ${esc(e.task)}</span><button class="ghost" data-a="evDone" data-id="${e.id}" data-n="${n}">Mark handled</button></div>`,
    )
    .join('')}
  <div class="grid">
   <div class="card kpi"><b>${dn} of ${ch.length}</b><span>chores done today</span></div>
   <div class="card kpi"><b>${streakInfo().cur} day${streakInfo().cur === 1 ? '' : 's'}</b><span>check-in streak${streakInfo().today ? ' (checked in today)' : ' (not yet today)'}</span></div>
   <div class="card kpi"><b>${nextEv ? esc(dayLbl(nextEv.n)) : 'None'}</b><span>${nextEv ? esc(nextEv.e.title) : 'nothing coming up'}</span></div>
   <div class="card kpi"><b>${unseen}</b><span>messages ${esc(C.name)} hasn't seen yet</span></div>
  </div>
  <div class="cols"><div class="card"><h2>Today's chores</h2>${ch.length ? '' : `<p class="muted">No chores for today.</p>`}
   ${ch
     .map(c => {
       const at = choreDone(today, c.id);
       return `<div class="row"><span class="t">${at ? '✓' : ''}</span><span><b>${esc(c.title)}</b>${at ? `<br><span class="muted" style="font-size:var(--fs-sm)">Done at ${fmtStamp(at)}</span>` : ''}</span><span class="st ${at ? 's-ok' : 's-up'}">${at ? 'Done' : 'Not yet'}</span></div>`;
     })
     .join('')}
   <h2 style="margin-top:20px">Today's schedule</h2>${plans.length ? plans.map(x => `<div class="row"><span class="t">${x.t ? fmtT(x.t) : 'All day'}</span><span><b>${esc(x.title)}</b><br><span class="muted">${esc(x.sub || '')}</span></span><span></span></div>`).join('') : '<p class="muted">Nothing scheduled today.</p>'}
  </div><div class="card"><h2>Recent activity</h2>${C.activity.length ? '' : '<p class="muted">Nothing yet.</p>'}<ul class="feed">${C.activity
    .slice(0, actCount())
    .map(a => `<li>${esc(a.text)}<time>${fmtStamp(a.ts)}</time></li>`)
    .join('')}</ul></div></div>`;
}
function rChores() {
  const days = [...Array(7)].map((_, i) => ds(addD(T, i - 6)));
  return `<div class="hd"><div><h1>${esc(C.name)}'s chores</h1><p class="sub">${esc(C.name)} checks them off on their own screen. You'll see when each one is done.</p></div><button class="pri" data-a="newChore">Add chore</button></div>
  ${C.chores.length ? '' : '<div class="card"><p class="muted" style="margin:0">No chores yet. Add a few, like "Make your bed" or "Feed the dog".</p></div>'}
  <div class="grid">${C.chores
    .map(c => {
      const at = choreDone(today, c.id),
        on = choresOn(today).some(x => x.id === c.id);
      return `<div class="card"><h2 style="font-size:var(--fs-lg)">${esc(c.title)}</h2>
   <span class="muted">${c.days?.length ? c.days.map(d => new Date(2026, 0, 4 + d).toLocaleDateString(LOC(), { weekday: 'short' })).join(', ') : 'Every day'}</span>
   <div style="margin-top:8px"><span class="st ${!on ? 's-up' : at ? 's-ok' : 's-due'}">${!on ? 'Not today' : at ? 'Done today at ' + fmtT(pad(new Date(at).getHours()) + ':' + pad(new Date(at).getMinutes())) : 'Not done yet today'}</span></div>
   <div class="chwk" aria-label="Last 7 days">${days
     .map(d => {
       const due = choresOn(d).some(x => x.id === c.id),
         dn = choreDone(d, c.id);
       return `<span title="${esc(dayLbl(d))}" class="${!due ? 'na' : dn ? 'dn' : d === today ? 'td' : 'ms'}">${DOW[parseD(d).getDay()][0]}</span>`;
     })
     .join('')}</div>
   <div class="acts" style="margin-top:10px"><button data-a="editChore" data-id="${esc(c.id)}">Edit</button><button class="ghost" data-a="delChore" data-id="${esc(c.id)}">Remove</button></div></div>`;
    })
    .join('')}</div>`;
}
function rGoals() {
  const pend = pendingRewards(),
    paidList = Object.entries(C.paid || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);
  const monthStart = ds(new Date(T.getFullYear(), T.getMonth(), 1)),
    rewardOf = k =>
      k.startsWith('ach:') ? C.achRewards?.[k.slice(4)] : (C.goals || []).find(g => g.id === k.split(':')[0])?.reward;
  const paidMonth = Object.entries(C.paid || {})
      .filter(([k, t]) => ds(new Date(t)) >= monthStart)
      .reduce((n, [k]) => n + dollars(rewardOf(k)), 0),
    owed = pend.reduce((n, r) => n + dollars(r.reward), 0);
  return `<div class="hd"><div><h1>Goals &amp; rewards</h1><p class="sub">Set goals ${esc(C.name)} can work toward, and link rewards like allowance or game time to goals and achievements.</p></div><button class="pri" data-a="newGoal">Add goal</button></div>
  <div class="grid"><div class="card kpi"><b>${pend.length}</b><span>reward${pend.length === 1 ? '' : 's'} to give</span></div><div class="card kpi"><b>$${owed.toFixed(owed % 1 ? 2 : 0)}</b><span>allowance earned, not yet given</span></div><div class="card kpi"><b>$${paidMonth.toFixed(paidMonth % 1 ? 2 : 0)}</b><span>allowance given this month</span></div></div>
  ${dealCards()}
  ${pend.length ? `<div class="card" style="margin-bottom:18px"><h2>Rewards to give</h2>${pend.map(r => `<div class="ctc"><span><b>${esc(r.reward)}</b><br><span class="muted" style="font-size:var(--fs-sm)">${esc(r.what)} · earned ${fmtStamp(r.ts)}</span></span><button class="pri" data-a="payReward" data-k="${esc(r.key)}">Mark given</button></div>`).join('')}</div>` : ''}
  <div class="cols"><div><h2>Goals</h2>${(C.goals || []).length ? '' : '<div class="card"><p class="muted" style="margin:0">No goals yet. Try "Earn 1 hour of video game time" for 10 chores this week.</p></div>'}
   ${(C.goals || [])
     .map(g => {
       const pr = goalProgress(g);
       return `<div class="card" style="margin-bottom:12px"><div class="kgh"><b style="font-size:var(--fs-lg)">${esc(g.title)}</b><span class="st ${pr.done ? 's-ok' : 's-up'}">${pr.done ? 'Reached' : Math.min(pr.n, g.target) + ' of ' + g.target}</span></div>
     <div class="kbar" style="--ka:var(--ind)"><i style="width:${pr.pct}%"></i></div>
     <p class="muted" style="font-size:var(--fs-sm);margin:8px 0 0">${esc(PERIOD[g.period])} · counts ${[
       g.chores
         ? g.choreIds?.length
           ? g.choreIds
               .map(id => C.chores.find(c => c.id === id)?.title)
               .filter(Boolean)
               .map(esc)
               .join(', ')
           : 'all chores'
         : '',
       g.checkins ? 'daily check-ins' : '',
     ]
       .filter(Boolean)
       .join(' + ')}${g.reward ? `<br>Reward: <b>${esc(g.reward)}</b>` : ''}</p>
     <div class="acts" style="margin-top:10px"><button data-a="editGoal" data-id="${esc(g.id)}">Edit</button><button class="ghost" data-a="delGoal" data-id="${esc(g.id)}">Remove</button></div></div>`;
     })
     .join('')}</div>
  <div><div class="card"><h2>Achievements</h2><p class="muted" style="margin-top:-6px;font-size:var(--fs-sm)">${esc(C.name)} earns these automatically. Add a reward to any of them, like "$5 allowance".</p>
   ${ACH.map(a => {
     const on = C.achEarned?.[a.id],
       v = a.v(C);
     return `<div class="achrow"><span class="achm">${medal(a.k, !!on).replace('width="56" height="56"', 'width="34" height="34"')}</span><span><b>${esc(a.t)}</b><br><span class="muted" style="font-size:var(--fs-xs)">${esc(a.d)} · ${on ? 'Earned ' + esc(dayLbl(ds(new Date(on)))) : Math.min(v, a.n) + ' of ' + a.n}</span></span>
     <input data-ach="${a.id}" value="${esc(C.achRewards?.[a.id] || '')}" placeholder="Reward (optional)" aria-label="Reward for ${esc(a.t)}"></div>`;
   }).join('')}</div>
   ${paidList.length ? `<div class="card" style="margin-top:18px"><h2>Given</h2>${paidList.map(([k, t]) => `<div class="row" style="grid-template-columns:minmax(0,1fr) auto"><span>${esc(rewardOf(k) || 'Reward')}<br><span class="muted" style="font-size:var(--fs-xs)">${esc(k.startsWith('ach:') ? ACH.find(a => a.id === k.slice(4))?.t || '' : (C.goals || []).find(g => g.id === k.split(':')[0])?.title || '')}</span></span><span class="muted" style="font-size:var(--fs-sm)">${fmtStamp(t)}</span></div>`).join('')}</div>` : ''}
  </div></div>`;
}
function goalForm(g = {}) {
  const per = g.period || 'week';
  openM(`<h2>${g.id ? 'Edit' : 'Add'} goal</h2><form id="fG">
<label for="gT">Goal</label><input id="gT" required maxlength="70" value="${esc(g.title)}" placeholder="Earn 1 hour of video game time">
<label for="gR">Reward (optional)</label><input id="gR" maxlength="70" value="${esc(g.reward)}" placeholder="1 hour of video games, $5 allowance">
<label for="gP">Time frame</label><select id="gP">${Object.entries({
    week: 'Short: this week (resets Monday)',
    month: 'Short: this month',
    once: 'Long-term: no time limit',
  })
    .map(([k, l]) => `<option value="${k}" ${k === per ? 'selected' : ''}>${l}</option>`)
    .join('')}</select>
<p class="muted" style="font-size:var(--fs-sm);margin:14px 0 6px">What counts toward it?</p>
<div class="chs"><label class="chk"><input type="checkbox" id="gC" ${g.chores !== false ? 'checked' : ''}>Chores done</label><label class="chk"><input type="checkbox" id="gK" ${g.checkins ? 'checked' : ''}>Daily check-ins</label></div>
${C.chores.length ? `<p class="muted" style="font-size:var(--fs-sm);margin:12px 0 6px">Only certain chores? (Leave all off to count every chore.)</p><div class="chs">${C.chores.map(c => `<label class="chk"><input type="checkbox" name="gI" value="${esc(c.id)}" ${g.choreIds?.includes(c.id) ? 'checked' : ''}>${esc(c.title)}</label>`).join('')}</div>` : ''}
<label for="gN">How many to earn the reward</label><input id="gN" type="number" min="1" max="999" required value="${g.target || 10}" aria-describedby="gNd" style="max-width:160px">
<p class="muted" id="gNd" style="font-size:var(--fs-sm);margin:6px 0 0">Each chore or check-in that counts adds 1. For example, 10 means 10 chores this week.</p>
<div class="acts"><button type="button" data-a="close">Cancel</button><button class="pri">Save</button></div></form>`);
  document.getElementById('fG').onsubmit = e => {
    e.preventDefault();
    const v = id => document.getElementById(id).value.trim(),
      ch = document.getElementById('gC').checked,
      ck = document.getElementById('gK').checked;
    if (!ch && !ck) {
      toast('Pick what counts', 'Choose chores, check-ins, or both.');
      return;
    }
    const o = {
      id: g.id || uid(),
      title: v('gT'),
      reward: v('gR'),
      period: v('gP'),
      target: Math.max(1, +v('gN') || 1),
      chores: ch,
      checkins: ck,
      choreIds: [...document.querySelectorAll('#fG [name=gI]:checked')].map(x => x.value),
      start: g.start || today,
    };
    if (o.period === 'once' && g.period !== 'once') o.start = today;
    C.goals ??= [];
    if (g.id) C.goals[C.goals.findIndex(x => x.id === g.id)] = o;
    else C.goals.push(o);
    act(`${S.me} ${g.id ? 'updated' : 'added'} the goal "${o.title}"`);
    closeM();
    render();
  };
}
// Missed doses, heads-ups and refills each sit in one grouped card, so a busy
// day reads as three short lists instead of a wall of separate alerts.
function missCard(miss) {
  if (!miss.length) return '';
  const why = x => (x.st === 'unsure' ? t('{who} isn’t sure', { who: x.by || C.name }) : t('not marked taken'));
  if (miss.length === 1) {
    const x = miss[0];
    return `<div class="alert"><b>${esc(x.m.name)} ${fmtT(x.t)}: ${esc(why(x))}.</b><div class="acts"><button data-a="medMark" data-d="${today}" data-k="${x.k}">${esc(t('Record what happened'))}</button>${x.st === 'bad' && !isSelf() ? `<button class="ghost" data-a="nudge" data-k="${x.k}">Send ${esc(C.name)} a reminder</button>` : ''}</div></div>`;
  }
  return `<section class="alert grp" aria-labelledby="missH"><h2 id="missH">${t('{n} doses to check', { n: miss.length })}</h2>
  <ul class="glist">${miss.map(x => `<li><span>${esc(x.m.name)} <span class="muted">· ${esc(why(x))}</span></span><time><button class="linkb" data-a="medMark" data-d="${today}" data-k="${x.k}" aria-label="${esc(t('{med} at {time}: record what happened', { med: x.m.name, time: fmtT(x.t) }))}">${fmtT(x.t)}</button></time></li>`).join('')}</ul>
  ${isSelf() ? '' : `<div class="acts"><button class="ghost" data-a="nudge" data-k="all">Send ${esc(C.name)} one reminder</button></div>`}</section>`;
}
// The first thing on the Overview answers "does anything need me?": doses to check,
// requests, and gaps in coverage. When there's nothing, it says so.
function attentionCard(miss) {
  const flags = teamFlags(false),
    body = missCard(miss) + requestsCard();
  if (!body && !flags.length)
    return `<p class="allclear" role="status"><span aria-hidden="true">✓</span> ${esc(t('Nothing needs your attention right now.'))}</p>`;
  return `<section class="attn" aria-labelledby="attnH"><h2 id="attnH">${esc(t('Needs attention'))}</h2>${body}${
    flags.length
      ? `<div class="card since"><ul class="flags">${flags.map(x => `<li>${esc(x)}</li>`).join('')}</ul><div class="acts" style="margin-top:10px"><button class="ghost" data-a="openTeam">Open Team plan</button></div></div>`
      : ''
  }</section>`;
}
function headsCard() {
  const hs = headsUps();
  if (!hs.length) return '';
  return `<section class="heads grp" aria-labelledby="headsH"><h2 id="headsH">${t('Coming up')}</h2>${hs
    .map(
      ({ e, n, dt }) =>
        `<div class="hitem"><p><span class="etag">${esc(EV[e.type]?.label || 'Event')}</span><b>${esc(e.title)}</b> is ${inTxt(dt)} (${esc(dayLbl(n))}). ${esc(e.task)}${EV[e.type]?.mail ? ` <b>Mail by ${esc(dayLbl(mailBy(n)))}.</b>` : ''}</p><button class="ghost" data-a="evDone" data-id="${e.id}" data-n="${n}">Mark handled</button></div>`,
    )
    .join('')}</section>`;
}
function lowCard(low) {
  if (!low.length) return '';
  return `<section class="alert grp low" aria-labelledby="lowH"><h2 id="lowH">${t('Time to request a refill')}</h2>
  <ul class="glist">${low.map(m => `<li><span>${esc(m.name)}</span><time>${t('about {n} days left', { n: daysLeft(m) })}</time></li>`).join('')}</ul></section>`;
}
function rOverview() {
  if (isKid()) return rOverviewKid();
  const d = doses(today),
    tk = d.filter(x => x.st === 'ok').length,
    miss = d.filter(needsLook);
  if (layout() === 'simple') return rOverviewSimple(d, miss);
  const low = C.meds.filter(m => daysLeft(m) <= 7),
    up = upcoming(),
    unread = C.msgs.filter(m => !fromKid(m) && !m.ack).length;
  return `${glance()}<div class="hd"><div><h1>${esc(isSelf() ? t('Your day') : t('{name} today', { name: C.name }))}</h1><p class="sub">${T.toLocaleDateString(LOC(), { weekday: 'long', month: 'long', day: 'numeric' })}</p></div>
  <div class="hdacts"><button class="evb" data-a="newEvent">Add event</button><button class="pri" data-a="newAppt">Add appointment</button></div></div>
  ${handoffWaiting()}${upMsgCards()}${soloCards()}${attentionCard(miss)}
  ${nextCard(d)}${sinceCard(false)}
  <div class="cols"><div class="card"><h2>Today's medicines${d.length ? ` <span class="muted h2sub">${esc(t('{n} of {total} taken', { n: tk, total: d.length }))}</span>` : ''}</h2>${d.length ? '' : `<p class="muted">No medications yet.</p><button data-a="newMed">Add a medication</button>`}
   ${d.map(x => `<div class="row"><span class="t">${fmtT(x.t)}</span><span><b>${esc(x.m.name)}</b> <span class="muted">${esc(x.m.dose)}</span>${x.at || ['skip', 'refused', 'unsure'].includes(x.st) ? `<br><span class="muted" style="font-size:var(--fs-sm)">${t('Marked by {who}', { who: esc(x.by || C.name) })}${x.at ? ` · ${x.how === 'late' ? esc(t('checked off {when}', { when: fmtStamp(x.at) })) : fmtStamp(x.at)}` : ''}${x.note ? ` · “${esc(x.note)}”` : ''}</span>` : ''}</span><button class="st s-${x.st} stb" data-a="medMark" data-d="${today}" data-k="${x.k}" aria-label="${esc(t('{med} at {time}: {status}. Change', { med: x.m.name, time: fmtT(x.t), status: t(stLbl[x.st]) }))}"><span aria-hidden="true">${stIcon[x.st]}</span> ${stLbl[x.st]}</button></div>`).join('')}
  </div><div class="card"><h2>Recent activity</h2>${C.activity.length ? '' : '<p class="muted">Nothing yet.</p>'}<ul class="feed">${C.activity
    .slice(0, actCount())
    .map(a => `<li>${esc(a.text)}<time>${fmtStamp(a.ts)}</time></li>`)
    .join('')}</ul></div></div>
  ${headsCard()}${lowCard(low)}${coverCard()}
  <h2 class="othh">${esc(t('Other updates'))}</h2>
  <div class="grid">
   <div class="card kpi"><b>${up[0] ? esc(dayLbl(up[0].date)) : 'None'}</b><span>${up[0] ? esc(up[0].title) + ' · ' + fmtT(up[0].time) : 'no upcoming appointments'}</span></div>
   <div class="card kpi"><b>${low.length}</b><span>refills due within 7 days</span></div>
   ${isSelf() ? '' : `<div class="card kpi"><b>${unread}</b><span>messages ${esc(C.name)} hasn't seen yet</span></div>`}
  </div>${
    teamFlags('only').length
      ? `<ul class="flags moneyline">${teamFlags('only')
          .map(x => `<li>${esc(x)}</li>`)
          .join('')}</ul>`
      : ''
  }${layout() === 'advanced' ? doseWeek() : ''}`;
}
// Simple layout: only what needs doing today, in one list, plus the single most
// pressing thing the team needs help with.
function rOverviewSimple(d, miss) {
  const items = [
    ...d.map(x => ({ time: x.t, x })),
    ...C.appts.filter(a => a.date === today).map(a => ({ time: a.time, a })),
  ].sort((p, q) => p.time.localeCompare(q.time));
  const ask = teamFlags()[0];
  return `<div class="hd"><div><h1>${esc(isSelf() ? t('Your day') : t('{name} today', { name: C.name }))}</h1><p class="sub">${T.toLocaleDateString(LOC(), { weekday: 'long', month: 'long', day: 'numeric' })}</p></div></div>
  ${handoffWaiting()}${upMsgCards()}${soloCards()}${nextCard(d)}${requestsCard()}
  ${missCard(miss)}
  <section class="card" aria-labelledby="tdH" style="margin-bottom:18px"><h2 id="tdH">Today</h2>${items.length ? '' : `<p class="muted">${esc(t('Nothing planned today.'))}</p>`}
  ${items
    .map(({ time, x, a }) =>
      x
        ? `<div class="row"><span class="t">${fmtT(time)}</span><span><b>${esc(x.m.name)}</b> <span class="muted">${esc(x.m.dose)}</span></span><button class="st s-${x.st} stb" data-a="medMark" data-d="${today}" data-k="${x.k}" aria-label="${esc(t('{med} at {time}: {status}. Change', { med: x.m.name, time: fmtT(x.t), status: t(stLbl[x.st]) }))}"><span aria-hidden="true">${stIcon[x.st]}</span> ${stLbl[x.st]}</button></div>`
        : `<div class="row"><span class="t">${fmtT(time)}</span><span><b>${esc(a.title)}</b>${a.place ? ` <span class="muted">${esc(a.place)}</span>` : ''}</span><span></span></div>`,
    )
    .join('')}</section>
  ${ask ? `<section class="card since" aria-labelledby="nhH"><h2 id="nhH">Needs a hand</h2><p style="margin:0 0 10px">${esc(ask)}</p><button class="ghost" data-a="openTeam">Open Team plan</button></section>` : ''}`;
}
// Advanced layout: the last 7 days of every dose, so patterns stand out.
function doseWeek() {
  const days = [...Array(7)].map((_, i) => ds(addD(T, i - 6)));
  const rows = new Map();
  days.forEach(k =>
    doses(k).forEach(x => {
      const id = x.m.id + '@' + x.t;
      if (!rows.has(id)) rows.set(id, { m: x.m, t: x.t, by: {} });
      rows.get(id).by[k] = x;
    }),
  );
  if (!rows.size) return '';
  const dn = k => parseD(k).toLocaleDateString(LOC(), { weekday: 'narrow' });
  return `<section class="card doseweek" aria-labelledby="dwH" style="margin-top:18px"><h2 id="dwH">${esc(t('The last 7 days'))}</h2><div class="scroll"><table>
  <thead><tr><th scope="col">${esc(t('Medicine'))}</th>${days.map(k => `<th scope="col" title="${esc(dayLbl(k))}">${esc(dn(k))}</th>`).join('')}</tr></thead>
  <tbody>${[...rows.values()]
    .sort((p, q) => p.t.localeCompare(q.t))
    .map(
      r =>
        `<tr><th scope="row">${esc(r.m.name)} <span class="muted">${fmtT(r.t)}</span></th>${days
          .map(k => {
            const x = r.by[k];
            return x
              ? `<td><button class="dw s-${x.st}" data-a="medMark" data-d="${k}" data-k="${x.k}" aria-label="${esc(t('{med} at {time}: {status}. Change', { med: r.m.name, time: dayLbl(k) + ' ' + fmtT(r.t), status: t(stLbl[x.st]) }))}">${stIcon[x.st]}</button></td>`
              : '<td></td>';
          })
          .join('')}</tr>`,
    )
    .join('')}</tbody></table></div></section>`;
}
// The next medicine still to come today, first on the Overview so the most likely
// action is one tap away.
function nextCard(d) {
  const x = d.find(y => y.st === 'due') || d.find(y => y.st === 'up');
  if (!x) return '';
  return `<section class="nextup" aria-labelledby="nuH"><div class="nuh"><span id="nuH">${esc(t('Next up'))}</span><span>${fmtT(x.t)}</span></div>
  <div class="nut">${esc(x.m.name)}<span>${esc(x.m.dose)}</span></div>
  <div class="acts"><button class="pri" data-a="medSet" data-d="${today}" data-k="${x.k}" data-v="1">${esc(t('Mark taken'))}</button><button data-a="medMark" data-d="${today}" data-k="${x.k}">${esc(t('Other choices'))}</button></div></section>`;
}
function rCalendar() {
  const y = calM.getFullYear(),
    mo = calM.getMonth(),
    first = new Date(y, mo, 1),
    start = addD(first, -first.getDay());
  let cells = '';
  for (let i = 0; i < 42; i++) {
    const d = addD(start, i),
      k = ds(d),
      n = C.appts.filter(a => a.date === k).length,
      ne = eventsOn(k).length,
      nt = tasksOn(k).length;
    cells += `<button data-a="selDay" data-d="${k}" class="${d.getMonth() !== mo ? 'out' : ''} ${k === today ? 'today' : ''} ${k === selD ? 'sel' : ''}" aria-label="${calDayLabel(d, n, ne)}${nt ? ', ' + esc(t(nt === 1 ? '1 team to-do' : '{n} team to-dos', { n: nt })) : ''}" ${k === today ? 'aria-current="date"' : ''} aria-pressed="${k === selD}">${d.getDate()}<span>${'<i class="dot ev"></i> '.repeat(Math.min(ne, 2))}${'<i class="dot"></i> '.repeat(Math.min(n, 3))}${nt ? '<i class="dot td"></i>' : ''}</span></button>`;
  }
  const evs = eventsOn(selD);
  const soon = [
    ...upcoming()
      .slice(0, 6)
      .map(a => ({
        k: a.date + a.time,
        h: `<span class="t">${fmtT(a.time)}</span><span><b>${esc(a.title)}</b><br><span class="muted">${esc(dayLbl(a.date))}</span></span>`,
      })),
    ...C.events
      .map(e => ({ e, n: nextOcc(e) }))
      .filter(x => x.n && daysTo(x.n) <= 45)
      .map(({ e, n }) => ({
        k: n + '00:00',
        h: `<span class="t">All day</span><span><span class="etag">${esc(EV[e.type]?.label || 'Event')}</span><b>${esc(e.title)}</b><br><span class="muted">${esc(dayLbl(n))}</span></span>`,
      })),
  ]
    .sort((a, b) => a.k.localeCompare(b.k))
    .slice(0, 7);
  const list = C.appts.filter(a => a.date === selD).sort((a, b) => a.time.localeCompare(b.time));
  return `<div class="hd"><div><h1>Calendar</h1><p class="sub">Appointments and events appear on ${esc(C.name)}'s screen, with reminders before each one.</p></div>${calToggle()}<div class="hdacts"><button class="evb" data-a="newEvent">Add event</button><button class="pri" data-a="newAppt">Add appointment</button></div></div>
  <div class="cols"><div class="card"><div class="mh"><button data-a="mon" data-n="-1" aria-label="Previous month">‹</button><h2>${calM.toLocaleDateString(LOC(), { month: 'long', year: 'numeric' })}</h2><button data-a="mon" data-n="1" aria-label="Next month">›</button></div>
  <div class="cal">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => `<span class="dn">${d}</span>`).join('')}${cells}</div><div class="key"><span><i class="dot ev"></i>Event</span><span><i class="dot"></i>Appointment</span><span><i class="dot td"></i>Team to-do</span></div></div>
  <div class="card"><h2>${esc(dayLbl(selD))}</h2>${evs.map(evRow).join('')}${list.map(apptRow).join('')}${tasksOn(selD).map(taskRow).join('')}${list.length || evs.length || tasksOn(selD).length ? '' : '<p class="muted">Nothing scheduled.</p>'}
  <div class="hdacts" style="margin-top:10px"><button data-a="newEvent" data-d="${selD}" style="color:var(--ev);font-weight:700">Add event this day</button><button data-a="newAppt" data-d="${selD}" style="color:var(--indt);font-weight:700">Add appointment this day</button></div>
  <h2 style="margin-top:22px">Coming up</h2>${soon.map(x => `<div class="row">${x.h}<span></span></div>`).join('') || '<p class="muted">Nothing in the next few weeks.</p>'}</div></div>${busyCard()}`;
}
const remTxt = m => (m >= 1440 ? m / 1440 + ' day before' : m >= 60 ? m / 60 + ' hr before' : m + ' min before');
const evRow =
  e => `<div class="msg"><span class="etag">${esc(EV[e.type]?.label || 'Event')}</span><b>${esc(e.title)}</b><br><span class="muted">${esc(REP[e.repeat])}${e.time ? ' · ' + fmtT(e.time) : ' · All day'}</span>${e.task ? `<br>${esc(e.task)}` : ''}<div class="tags"><span class="tag">Heads-up ${e.lead} days before</span>${EV[e.type]?.mail ? `<span class="tag">Shows a mail-by date</span>` : ''}</div>
<div class="acts" style="margin-top:8px"><button data-a="editEvent" data-id="${e.id}">Edit</button><button class="ghost" data-a="delEvent" data-id="${e.id}">Delete</button></div></div>`;
const apptRow =
  a => `<div class="msg"><b>${fmtT(a.time)} · ${esc(a.title)}</b><br><span class="muted">${esc(a.place)}</span>${a.notes ? `<br>${esc(a.notes)}` : ''}<div class="tags"><span class="tag">Reminder ${remTxt(a.remind)}</span></div>
<div class="acts" style="margin-top:8px"><button data-a="editAppt" data-id="${a.id}">Edit</button><button data-a="remindNow" data-id="${a.id}">Remind ${esc(C.name)} now</button><button data-a="shVisit" data-id="${a.id}">Visit summary</button><button class="ghost" data-a="delAppt" data-id="${a.id}">Delete</button></div></div>`;
function rMeds() {
  return `<div class="hd"><div><h1>Medications</h1><p class="sub">${isSelf() ? 'Your own medicines, with their schedule and refills.' : `Schedules show on ${esc(C.name)}'s screen as simple "I took it" buttons.`}</p></div><div class="hdacts">${canSee('care') ? '<button data-a="shMeds">Print medicine list</button>' : ''}<button class="pri" data-a="newMed">Add medication</button></div></div>
  ${allergyCard()}
  ${C.meds.length ? '' : `<div class="card" style="margin-bottom:18px"><p class="muted" style="margin:0">${isSelf() ? 'No medications yet.' : 'No medications yet. Add one and it shows up on their screen right away.'}</p></div>`}<div class="grid">${C.meds
    .map(m => {
      const dl = daysLeft(m),
        pct = Math.min(100, (dl / 30) * 100);
      return `<div class="card med"><div><h2>${esc(m.name)}</h2><span class="muted">${esc(m.dose)} · ${esc(m.purpose)}</span>
  <div class="tags">${m.times.length ? m.times.map(t => `<span class="tag">${fmtT(t)}</span>`).join('') : `<span class="tag warn">${esc(t('No reminder times yet'))}</span>`}${m.src === 'mychart' ? `<span class="tag">${esc(t('From MyChart'))}</span>` : ''}${m.note ? `<span class="tag">${esc(m.note)}</span>` : ''}</div>
  <div class="meter ${dl <= 7 ? 'low' : ''}"><i style="width:${pct}%"></i></div><span class="muted" style="font-size:var(--fs-sm)">${m.left} left · about ${dl} days</span>
  <div class="acts" style="margin-top:10px"><button data-a="editMed" data-id="${m.id}">Edit</button><button data-a="refill" data-id="${m.id}">Refilled (+30 days)</button><button class="ghost" data-a="delMed" data-id="${m.id}">Remove</button></div></div></div>`;
    })
    .join('')}</div>
  <div class="card"><h2>${t('Last {n} days', { n: medDays() })}</h2><div class="scroll"><table style="border-collapse:collapse;width:100%;font-size:var(--fs-md)"><tr><th style="text-align:start">Day</th>${C.meds.map(m => `<th>${esc(m.name)}</th>`).join('')}</tr>
  ${[...Array(medDays())]
    .map((_, i) => {
      const d = ds(addD(T, -i)),
        dd = doses(d);
      return `<tr style="border-top:1px solid var(--line)"><td style="padding:8px 0;white-space:nowrap">${esc(dayLbl(d))}</td>${C.meds
        .map(
          m =>
            `<td style="text-align:center">${dd
              .filter(x => x.m.id === m.id)
              .map(
                x =>
                  `<button class="st s-${x.st} stb" data-a="medMark" data-d="${d}" data-k="${x.k}" title="${fmtT(x.t)}" aria-label="${esc(t('{med} at {time}, {day}: {status}. Change', { med: m.name, time: fmtT(x.t), day: dayLbl(d), status: t(stLbl[x.st]) }))}">${stIcon[x.st]}</button>`,
              )
              .join(' ')}</td>`,
        )
        .join('')}</tr>`;
    })
    .join('')}</table></div>
  <div class="key" aria-label="${esc(t('Key'))}"><span><span class="st s-ok" aria-hidden="true">✓</span> Taken</span><span><span class="st s-bad" aria-hidden="true">✕</span> Missed, not taken or refused</span><span><span class="st s-unsure" aria-hidden="true">?</span> Not sure</span><span><span class="st s-due" aria-hidden="true">!</span> Due now</span><span><span class="st s-up" aria-hidden="true">·</span> Later</span></div>
  <p class="muted" style="font-size:var(--fs-sm);margin-bottom:0">${isSelf() ? 'Tap any dose to mark it taken or not taken.' : `Tap any dose to mark it taken or not taken, for example if ${esc(C.name)} took it but forgot to tap the button.`}${LIVE ? '' : ' Earlier days in this sample have no records, so they show as missed.'}</p></div>
  <div style="margin-top:18px">${healthCard()}</div>`;
}
function rMsgs() {
  const kid = isKid(),
    qs = kid
      ? ['Dinner at 6!', 'Homework first, then screens.', "I'll pick you up at 3:30.", 'Love you! Have a great day.']
      : [
          'Remember to drink some water today.',
          "I'll call you tonight after dinner.",
          "Don't forget your pills with lunch.",
          'Love you! See you this weekend.',
        ];
  return `<div class="hd"><div><h1>Messages with ${esc(C.name)}</h1><p class="sub">They stay on ${esc(C.name)}'s screen until they tap "Got it".</p><p class="sub">${esc(t('{name} can write back or send you a message from their screen.', { name: C.name }))}</p></div></div>
  <div class="cols"><div class="card"><h2>New message</h2><div class="quick">${qs.map(q => `<button data-a="quick">${esc(q)}</button>`).join('')}</div>
  <textarea id="mTxt" rows="3" placeholder="Write a short, simple note"></textarea>
  ${
    phoneFor(S.me)
      ? `<p class="muted" style="font-size:var(--fs-sm);margin:8px 0 0">On their phone, ${esc(C.name)} gets Call and Text buttons to reach you at ${esc(phoneFor(S.me))}.</p>`
      : `<label for="myPh">Your phone number (optional)</label><input id="myPh" data-set="m.phone" inputmode="tel" autocomplete="tel" placeholder="So ${esc(C.name)} can call or text you back">`
  }
  <div class="acts" style="margin-top:10px"><button class="pri" data-a="send">Send to ${esc(C.name)}</button></div></div>
  ${
    kid
      ? `<div class="card" style="margin-top:18px"><h2>${esc(C.name)}'s quick messages</h2><p class="muted" style="margin-top:-6px;font-size:var(--fs-sm)">One-tap messages ${esc(C.name)} can send you from their screen.</p>
    ${C.canned.map((q, i) => `<div class="ctc"><span>${esc(q)}</span><button class="ghost" data-a="delCanned" data-i="${i}">Remove</button></div>`).join('')}
    <label for="cnN">Add one</label><input id="cnN" maxlength="60" placeholder="I'm at Jake's house"><div class="acts" style="margin-top:10px"><button data-a="addCanned">Add</button></div>
    <h3 class="sinceh3">${esc(t('Typing their own messages'))}</h3>${
      C.kidTyping
        ? `<p class="muted" style="margin:0 0 8px;font-size:var(--fs-sm)">${esc(t('On. {name} can type messages and replies to the care team. Turned on by {who}, {when}.', { name: C.name, who: C.kidTyping.by, when: fmtStamp(C.kidTyping.at) }))}</p><button class="ghost" data-a="kidTypeOff">${esc(t('Turn off'))}</button>`
        : `<p class="muted" style="margin:0 0 8px;font-size:var(--fs-sm)">${esc(t('Off. {name} can send only the quick messages above and quick replies. Turn this on to let them type their own messages to the care team.', { name: C.name }))}</p><button data-a="kidTypeOn">${esc(t('Turn on typing'))}</button>`
    }</div>`
      : ''
  }</div>
  <div class="card"><h2>Conversation</h2>${C.msgs.length ? '' : '<p class="muted">No messages yet.</p>'}${C.msgs
    .map(m =>
      fromKid(m)
        ? `<div class="msg kidline"><b>${esc(m.from)}:</b> ${esc(m.text)}${m.re ? ` <span class="muted">(reply to "${esc(m.re)}")</span>` : ''}<br><span class="muted" style="font-size:var(--fs-sm)">${fmtStamp(m.ts)} · </span>${m.ack ? '<span class="st s-ok">Seen by you</span>' : `<button class="ghost" data-a="ackUp" data-id="${esc(m.id)}" style="min-height:32px;padding:2px 10px">Mark seen</button>`}</div>`
        : `<div class="msg">${esc(m.text)}<br><span class="muted" style="font-size:var(--fs-sm)">${esc(m.from)} · ${fmtStamp(m.ts)} · </span><span class="st ${m.ack ? 's-ok' : 's-due'}">${m.ack ? 'Seen' : 'Not seen yet'}</span></div>`,
    )
    .join('')}</div>${famReadCards()}</div>`;
}
// Caregivers can read a family conversation that someone they care for is in.
function famReadCards() {
  return linksFor()
    .map(l => {
      const me = sideIn(l),
        o = otherIn(l);
      return `<div class="card"><h2>${esc(t('{a} and {b}', { a: C.name, b: o.name }))}</h2><p class="muted" style="margin-top:-6px;font-size:var(--fs-sm)">${esc(t('Messages between them. You can read these because you help care for {name}.', { name: C.name }))}</p>
      ${(l.msgs || []).length ? '' : `<p class="muted">${esc(t('No messages yet.'))}</p>`}${(l.msgs || [])
        .slice(0, 30)
        .map(
          m =>
            `<div class="msg${m.side === me ? '' : ' kidline'}"><b>${esc(m.from)}:</b> ${esc(m.text)}<br><span class="muted" style="font-size:var(--fs-sm)">${fmtStamp(m.ts)}${m.seen ? ` · ${esc(t('Seen'))}` : ''}</span></div>`,
        )
        .join('')}</div>`;
    })
    .join('');
}
// Care info: let this person and another person you care for message each other.
let famPick = '';
function famSetupCard() {
  const mine = linksFor(),
    live = LIVE?.linkable ? LIVE.linkable(C) : null,
    others = live
      ? live.others || []
      : S.people.filter(p => p.id !== C.id && !mine.some(l => otherIn(l).circle === p.id) && !isSelf(p));
  const list = mine
    .map(l => {
      const o = otherIn(l);
      return `<div class="ctc"><span><b>${esc(t('{a} and {b}', { a: C.name, b: o.name }))}</b><br><span class="muted" style="font-size:var(--fs-sm)">${esc(t('Set up by {who}, {when}', { who: l.by || '', when: fmtStamp(l.at) }))}</span></span>
      <span class="acts" style="margin:0"><button class="ghost" data-a="famRead">${esc(t('Read'))}</button><button class="ghost" data-a="famOff" data-l="${esc(l.id)}">${esc(t('Turn off'))}</button></span></div>`;
    })
    .join('');
  let add = '';
  if (live && !live.ok)
    add = `<p class="muted" style="font-size:var(--fs-sm)">${esc(
      live.why === 'screen'
        ? t('{name} needs their own Footbridge screen first. Invite them in Care team as the person cared for.', {
            name: C.name,
          })
        : t('Only an owner or caregiver can set this up.'),
    )}</p>`;
  else if (others.length)
    add = `<div class="two"><div><label for="famWho">${esc(t('Let {name} message', { name: C.name }))}</label><select id="famWho">${others.map(p => `<option value="${esc(p.id)}"${famPick === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div></div>
    <div class="acts" style="margin-top:10px"><button class="pri" data-a="famOn">${esc(t('Connect them'))}</button></div>`;
  else if (!mine.length)
    add = `<p class="muted" style="font-size:var(--fs-sm)">${esc(t('Add someone else you care for, with their own Footbridge screen, to connect them.'))}</p>`;
  return `<div class="card"><h2>${esc(t('Family messages'))}</h2><p class="muted" style="margin-top:-6px;font-size:var(--fs-sm)">${esc(t('Two people you care for, like a grandparent and a grandchild, can send each other messages in Footbridge. Caregivers of either one can read them.'))}</p>${list}${add}</div>`;
}
function rInfo() {
  const kid = isKid();
  return `<div class="hd"><div><h1>${isSelf() ? esc(t('Your care info')) : `${kid ? 'Info' : 'Care info'} for ${esc(C.full)}`}</h1><p class="sub">${kid ? `School, health and family details in one place, plus who ${esc(C.name)} can call. Saves as you type.` : 'Everything the care team or a new helper needs in one place. Saves as you type.'}</p></div>${canSee('care') ? `<div class="hdacts"><button data-a="shER">Emergency sheet</button>${kid ? '' : '<button data-a="shVisit">Doctor visit summary</button>'}</div>` : ''}</div>
  <div class="cols"><div class="card"><div class="two"><div><label for="pN">${isSelf() ? 'Your name' : 'Name shown on their screen'}</label><input id="pN" data-pf="name" value="${esc(C.name)}"></div><div><label for="pF">Full name</label><input id="pF" data-pf="full" value="${esc(C.full)}"></div></div>
  ${isSelf() ? '' : `<label for="pR">How you're connected (optional)</label><input id="pR" data-pf="rel" value="${esc(C.rel)}" placeholder="${kid ? 'Son, daughter, grandchild…' : 'Parent, spouse, client, neighbor…'}">`}
  ${kid ? '' : `<label for="pT">Town (optional)</label><input id="pT" data-pf="town" value="${esc(C.town || '')}" placeholder="Canton, CT" autocomplete="off"><p class="muted" style="font-size:var(--fs-xs);margin:4px 0 0">${isSelf() ? "Shows your town's weather in the Footbridge picture. Only the town name is used, never a phone's location." : `Shows the weather where ${esc(C.name)} lives in the picture on their screen. Only the town name is used, never a phone's location.`}</p>`}
  ${kid ? `<label class="chk" style="margin-top:12px;border-radius:var(--r-md)"><input type="checkbox" data-a="toggleMeds" ${C.useMeds ? 'checked' : ''}>Track medicines for ${esc(C.name)} (shows the Medications tab)</label>` : ''}
  ${
    canSee('care')
      ? Object.entries(C.info)
          .map(
            ([k, v]) =>
              `<label for="i-${esc(k)}">${esc(k)}</label><textarea id="i-${esc(k)}" data-info="${esc(k)}" rows="2">${esc(v)}</textarea>`,
          )
          .join('')
      : noAccess('Care info')
  }
  <div class="acts" style="margin-top:16px"><button class="ghost" data-a="delPerson" style="color:var(--coral)">${isSelf() ? 'Remove my profile' : `Remove ${esc(C.name)} from Footbridge`}</button></div></div>
  <div>${docsCard()}${
    (kid && !C.useMeds) || !canSee('care')
      ? ''
      : `<div class="card" style="margin-bottom:18px"><h2>Patient portals</h2><p class="muted" style="margin-top:-6px;font-size:var(--fs-sm)">Links to ${esc(C.name)}'s MyChart or other health portals. Each health system usually has its own.</p>
  <div class="mcbox"><p style="margin:0 0 8px"><b>MyChart.</b> ${esc(t("Bring in {name}'s medicine list and allergies from MyChart. You review everything before it's added.", { name: C.name }))}</p>${
    LIVE
      ? `<button data-a="mychart">Connect MyChart</button>${C.mychart ? `<p class="muted" style="font-size:var(--fs-sm);margin:8px 0 0">${esc(t('Last brought in from {org} on {date}.', { org: C.mychart.org, date: new Date(C.mychart.at).toLocaleDateString(LOC(), { dateStyle: 'medium' }) }))}</p>` : ''}`
      : `<p class="muted" style="font-size:var(--fs-sm);margin:0">${esc(t('Works once you sign in. The demo has no MyChart to connect.'))}</p>`
  }</div>
  ${(C.portals ??= []).map(p => `<div class="ctc"><span><b>${esc(p.name)}</b>${p.note ? `<br><span class="muted" style="font-size:var(--fs-sm)">${esc(p.note)}</span>` : ''}<br><a href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener noreferrer" style="color:var(--indt);font-weight:700;overflow-wrap:anywhere">Open ${esc(hostOf(p.url))} ↗</a></span><button class="ghost" data-a="delPortal" data-id="${esc(p.id)}" style="align-self:start">Remove</button></div>`).join('') || '<p class="muted" style="margin:0 0 6px">None added yet.</p>'}
  <div class="two"><div><label for="ptN">Name</label><input id="ptN" placeholder="Hartford HealthCare MyChart"></div><div><label for="ptU">Web address</label><input id="ptU" inputmode="url" placeholder="https://mychart..."></div></div>
  <label for="ptO">Note (optional)</label><input id="ptO" placeholder="Who has proxy access, which doctors use it">
  <p class="muted" style="font-size:var(--fs-xs);margin:8px 0 0">Don't save passwords here. Tip: most health systems offer caregiver "proxy access" so you can sign in to MyChart as yourself.</p>
  <div class="acts" style="margin-top:10px"><button class="pri" data-a="addPortal">Add portal</button></div></div>`
  }
  ${
    canSee('care')
      ? `<div class="card" style="margin-bottom:18px"><h2>${kid ? `Who ${esc(C.name)} can call` : 'Contacts'}</h2><p class="muted" style="margin-top:-6px;font-size:var(--fs-sm)">${kid ? `Everyone here with a phone number gets Call and Text buttons on ${esc(C.name)}'s screen. Only these people show up there.` : `The first four show as call buttons on ${esc(C.name)}'s screen.`}</p>${C.contacts.map((c, i) => `<div class="ctc"><span><b>${esc(c.name)}</b> <span class="muted">${esc(c.role)}</span><br>${esc(c.phone)}</span><button class="ghost" data-a="delC" data-i="${i}">Remove</button></div>`).join('')}
  <div class="two"><div><label for="cN">Name</label><input id="cN"></div><div><label for="cR">Role</label><input id="cR"></div></div><label for="cP">Phone</label><input id="cP" inputmode="tel"><div class="acts" style="margin-top:10px"><button class="pri" data-a="addC">Add contact</button></div></div>`
      : ''
  }
  ${isSelf() ? '' : famSetupCard()}
  ${
    LIVE
      ? LIVE.teamCard(C) + LIVE.devicesCard()
      : `<div class="card"><h2>Care team</h2><p class="muted" style="margin-top:-6px;font-size:var(--fs-sm)">Family, friends or paid caregivers who share the work. In the real app each gets an invite and their own sign-in.</p>${S.team.map((t, i) => `<div class="ctc"><span><b>${esc(t.name)}</b> <span class="muted">${esc(t.role)}</span></span>${t.name === S.me ? '<span class="muted">You</span>' : `<button class="ghost" data-a="delT" data-i="${i}">Remove</button>`}</div>`).join('')}
  <div class="two"><div><label for="tN">Name</label><input id="tN"></div><div><label for="tR">Role</label><select id="tR"><option>Caregiver</option><option>Can view only</option><option>Professional aide</option></select></div></div><div class="acts" style="margin-top:10px"><button class="pri" data-a="addT">Add to team</button></div></div>`
  }</div></div>`;
}
// Call/Text buttons only make sense where the device can place calls or texts.
const IS_PHONE =
  /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
  (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent) && matchMedia('(pointer:coarse)').matches);
const telNum = p => String(p || '').replace(/[^\d+]/g, '');
function phoneFor(name) {
  const n = String(name || '')
    .trim()
    .toLowerCase();
  if (!n) return '';
  const c = (C.contacts || []).find(
    c =>
      telNum(c.phone) &&
      String(c.name || '')
        .trim()
        .toLowerCase() === n,
  );
  if (c) return c.phone;
  const mine = (S.mine || {})[name];
  return mine && telNum(mine.phone) ? mine.phone : '';
}
const safeUrl = u => {
  try {
    const x = new URL(String(u).trim());
    return /^https?:$/.test(x.protocol) ? x.href : '#';
  } catch (e) {
    return '#';
  }
};
const hostOf = u => {
  try {
    return new URL(String(u).trim()).hostname.replace(/^www\./, '');
  } catch (e) {
    return 'link';
  }
};
const CHL = { push: 'App notification', text: 'Text message', call: 'Phone call', email: 'Email' };
// Text, phone and email alerts are on the way. They're shown, switched off, with a "Coming soon"
// tag, so nobody counts on one that isn't sent yet. App notifications work today.
const SOON = ['text', 'call', 'email', 'summary'];
const soonTag = () => `<span class="tag soon">${esc(t('Coming soon'))}</span>`;
const chk = (path, on, lbl) =>
  SOON.some(k => path.split('.').includes(k))
    ? `<label class="chk off"><input type="checkbox" disabled>${lbl} ${soonTag()}</label>`
    : `<label class="chk"><input type="checkbox" data-set="${path}" ${on ? 'checked' : ''}>${lbl}</label>`;
const SEL_LBL = {
    'p.retry': 'Remind again after',
    'p.retryBy': 'Remind again by',
    'p.second': 'Second reminder after',
    'p.secondBy': 'Second reminder by',
    'p.esc': 'Alert the team after',
  },
  sel = (path, val, opts) =>
    `<select data-set="${path}" aria-label="${esc(SEL_LBL[path] || path)}">${opts.map(([v, l]) => `<option value="${v}" ${String(v) === String(val) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
const mins = [
  [15, '15 min'],
  [30, '30 min'],
  [45, '45 min'],
  [60, '1 hour'],
  [90, '1.5 hours'],
  [120, '2 hours'],
];
function chainFor() {
  const a = C.alerts,
    m = C.meds.filter(x => x.times.length).sort((p, q) => p.times[0].localeCompare(q.times[0]))[0],
    tm = m ? m.times[0] : '08:00',
    [h, mi] = tm.split(':').map(Number),
    retry = a.retry || 60;
  const at = n => {
    const d = new Date(2000, 0, 1, h, mi + n);
    return fmtT(pad(d.getHours()) + ':' + pad(d.getMinutes()));
  };
  const who = a.escTo?.length ? a.escTo.join(', ') : t('everyone on the care team');
  const st = [
    `<li><i></i><span class="t">${at(0)}</span>${a.med.push ? esc(t('App notification to {name}', { name: C.name })) : esc(t('No reminder (turned off)'))}<span>${m ? esc(t('{med} is due', { med: m.name })) : esc(t('Medicine is due'))}</span></li>`,
    `<li class="es"><i></i><span class="t">${at(retry)}</span>${esc(t('App notification to {who}', { who }))}<span>${esc(t('If it still isn’t marked taken'))}</span></li>`,
    `<li class="soonstep"><i></i><span class="t"></span>${esc(t('Text or phone call to {name}', { name: C.name }))} ${soonTag()}<span>${esc(t('A second reminder before the team is told'))}</span></li>`,
  ];
  return `<ol class="chain">${st.join('')}</ol>`;
}
function rAlerts() {
  const a = C.alerts,
    me = (S.mine[S.me] ??= defMine());
  return `<div class="hd"><div><h1>Alerts</h1><p class="sub">Who gets told what, and how. App notifications work today, on each device where they're turned on. Texts, phone calls and email are coming soon.</p></div><button data-a="testAlert">Send a test</button></div>
  <div class="cols"><div class="card"><h2>For ${esc(C.name)}</h2>
   <div class="arow"><b>Medicine reminders</b><div class="chs">${chk('p.med.push', a.med.push, 'App notification')}${chk('p.med.text', a.med.text, 'Text message')}${chk('p.med.call', a.med.call, 'Phone call')}</div></div>
   <div class="arow"><b>If a dose isn't marked taken</b><div class="inl">${esc(t('After'))} ${sel('p.retry', a.retry || 60, mins)} ${esc(t('let these people know'))}</div><div class="chs" style="margin-top:8px">${S.team
     .filter(x => x.name !== C.name)
     .map(x => chk('esc.' + x.name, a.escTo.includes(x.name), esc(x.name)))
     .join(
       '',
     )}</div><p class="muted" style="font-size:var(--fs-sm);margin:6px 0 0">${esc(t('If nobody is picked, everyone on the care team is told.'))}</p></div>
   <div class="arow"><b>Appointment and event reminders</b><div class="chs">${chk('p.appt.push', a.appt.push, 'App notification')}${chk('p.appt.text', a.appt.text, 'Text message')}${chk('p.appt.call', a.appt.call, 'Phone call')}</div></div>
   <div class="arow"><b>New messages from the care team</b><div class="chs">${chk('p.msg.push', a.msg.push, 'App notification')}${chk('p.msg.text', a.msg.text, 'Text message')}</div></div>
   <div class="arow" hidden><b>${esc(C.name)}'s phone for texts and calls</b><input data-set="p.phone" inputmode="tel" value="${esc(a.phone)}" placeholder="Mobile or landline">
    <label class="chk" style="margin-top:8px;border-radius:var(--r-md)"><input type="checkbox" data-set="p.consent" ${a.consent ? 'checked' : ''}>${esc(C.name)} agreed to automated texts and calls (they can reply STOP any time)</label>
    ${a.phone && !a.consent ? '<p style="color:var(--coral);font-size:var(--fs-sm);margin:6px 0 0">Texts and calls stay off until consent is recorded.</p>' : ''}</div>
  </div>
  <div><div class="card" style="margin-bottom:18px"><h2>How a missed dose plays out</h2>${chainFor()}</div>
  <div class="card"><h2>For you (${esc(S.me)})</h2>
   <div class="arow"><b>Missed medicine alerts</b><div class="chs">${chk('m.missed.push', me.missed.push, 'App notification')}${chk('m.missed.text', me.missed.text, 'Text message')}${chk('m.missed.email', me.missed.email, 'Email')}</div></div>
   <div class="arow"><b>Event heads-ups (cards, trips, visits)</b><div class="chs"><label class="chk off"><input type="checkbox" disabled>App notification ${soonTag()}</label>${chk('m.heads.email', me.heads.email, 'Email')}</div></div>
   <div class="arow"><b>When ${esc(C.name)} reads a message</b><div class="chs"><label class="chk off"><input type="checkbox" disabled>App notification ${soonTag()}</label></div></div>
   <div class="arow"><b>Daily summary email</b><div class="chs">${chk('m.summary.on', false, 'Send it')}</div></div>
   <div class="arow" hidden><b>Your mobile number</b><input data-set="m.phone" inputmode="tel" value="${esc(me.phone)}" placeholder="For text alerts"></div>
  </div></div></div>`;
}
// Alerts on your own profile: you're the one reminded, and a backup person is optional.
function rAlertsSelf() {
  const a = C.alerts,
    others = S.team.filter(x => x.name !== S.me && !/view|cared|recipient/i.test(x.role || ''));
  return `<div class="hd"><div><h1>Alerts</h1><p class="sub">${esc(t('Reminders for your own medicines and appointments, on each phone or computer where notifications are turned on.'))}</p></div><button data-a="testAlert">Send a test</button></div>
  <div class="cols"><div class="card"><h2>${esc(t('Your reminders'))}</h2>
   <div class="arow"><b>Medicine reminders</b><div class="chs">${chk('p.med.push', a.med.push, 'App notification')}</div></div>
   <div class="arow"><b>${esc(t("If you haven't marked a dose"))}</b><div class="inl">${esc(t('After'))} ${sel('p.retry', a.retry || 60, mins)} ${esc(t('remind me again'))}</div></div>
   <div class="arow"><b>Appointment and event reminders</b><div class="chs">${chk('p.appt.push', a.appt.push, 'App notification')}</div></div>
  </div>
  <div class="card"><h2>${esc(t('A backup person (optional)'))}</h2>${
    others.length
      ? `<p class="muted" style="margin-top:-6px;font-size:var(--fs-sm)">${esc(t("If you haven't marked a dose, these people are told at the same time you're reminded again."))}</p><div class="chs">${others.map(x => chk('esc.' + x.name, a.escTo.includes(x.name), esc(x.name))).join('')}</div><p class="muted" style="font-size:var(--fs-sm);margin:6px 0 0">${esc(t('If nobody is picked, everyone you invited is told.'))}</p>`
      : `<p class="muted" style="margin-top:-6px">${esc(t("Want someone to know if you miss a dose? Invite a family member or friend. They're told only when a dose isn't marked, and see only what you choose."))}</p><div class="acts"><button data-a="backupInvite">${esc(t('Invite a backup person'))}</button></div>`
  }</div></div>`;
}
// On your own Overview: get reminders on this phone, and (once you have medicines) a backup person.
function soloCards() {
  if (!isSelf()) return '';
  const push = LIVE?.push,
    needPush = push?.supported?.() && !push.on() && !push.blocked(),
    others = S.team.some(x => x.name !== S.me && !/view|cared|recipient/i.test(x.role || ''));
  return `${
    needPush
      ? `<section class="card since" aria-labelledby="soloP"><h2 id="soloP">${esc(t('Get your reminders on this phone'))}</h2><p style="margin:4px 0 10px">${esc(t("Turn on notifications and Footbridge reminds you when it's time for each medicine and appointment."))}</p><div class="acts"><button class="pri" data-a="pushOn">${esc(t('Turn on reminders'))}</button></div></section>`
      : ''
  }${
    C.meds.length && !others && !C.soloBackupSeen
      ? `<section class="card" aria-labelledby="soloB" style="margin-bottom:18px"><h2 id="soloB">${esc(t('Want someone to know if you miss a dose?'))}</h2><p style="margin:4px 0 10px">${esc(t("Invite a family member or friend as a backup. They're told only when a dose isn't marked, and see only what you choose."))}</p><div class="acts"><button data-a="backupInvite">${esc(t('Invite a backup person'))}</button><button class="ghost" data-a="soloBackupNo">${esc(t('Not now'))}</button></div></section>`
      : ''
  }`;
}
// Each tab's screen. Some live in later files (Team plan in together.js; notifications and
// everyone's calendar in more.js); arrows look them up when the tab is opened.
const R = {
  overview: rOverview,
  calendar: () => (calAll && S.people.length > 1 ? rCalendarAll() : rCalendar()),
  chores: rChores,
  goals: rGoals,
  meds: rMeds,
  msgs: rMsgs,
  alerts: () => notifCard() + (isSelf() ? rAlertsSelf() : rAlerts()),
  info: rInfo,
  team: () => rTeam(),
};
