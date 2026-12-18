// The child's own screen (Family mode).
// Plain script: shares top-level names with the other files in js/ui, loaded in order by index.html.
/* ---------- child's screen ---------- */
const ICON_CALL =
  '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6.6 10.8a15.2 15.2 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.1.37 2.3.57 3.6.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.3.2 2.5.57 3.6a1 1 0 0 1-.25 1z"/></svg>';
const ICON_TEXT =
  '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2z"/></svg>';
const QUICK_REPLIES = ['OK!', 'On my way', "Can't right now", 'Please call me'];
// When locked, say who set the PIN so the person knows who to ask (with a call button on phones).
function lockLine() {
  const kid = isKid(C),
    by = LOCK?.by,
    ph = by && IS_PHONE ? phoneFor(by) : '';
  return LOCK
    ? `<div class="lockwho"><p style="margin:0">${by ? t('{who} locked this screen.', { who: `<b>${esc(by)}</b>` }) + ' ' + t('Ask {who} to unlock it.', { who: esc(by) }) : t('A caregiver locked this screen.')}</p>
  <p style="margin:8px 0 0">${ph ? `<a class="btn" href="tel:${esc(telNum(ph))}">${esc(t('Call {who}', { who: by }))}</a> ` : ''}<button class="ghost lockb" data-a="unlock">${kid ? 'Parent: unlock' : 'Caregiver: unlock'}</button></p></div>`
    : LIVE?.role?.(C) === 'recipient' // their own device: there's no caregiver side to lock away
      ? ''
      : `<p style="text-align:center;margin:8px 0 0"><button class="ghost lockb" data-a="lockSetup">Lock this screen</button></p>`;
}
function rKid() {
  const now = new Date(),
    h = now.getHours(),
    pend = C.msgs.filter(m => !fromKid(m) && !m.ack),
    ch = choresOn(today),
    plans = todayPlans(),
    ppl = C.contacts.filter(c => telNum(c.phone));
  const st = streakInfo(),
    th = KTHEMES[C.theme] || KTHEMES.ocean;
  const goals = (C.goals || []).map(g => ({ g, pr: goalProgress(g) }));
  const ach = ACH.map(a => ({ a, on: !!C.achEarned?.[a.id], v: a.v(C) })),
    earned = ach.filter(x => x.on),
    next = ach
      .filter(x => !x.on)
      .sort((x, y) => y.v / y.a.n - x.v / x.a.n)
      .slice(0, 3);
  const hero = C.look?.skin === 'hero',
    heroName = (C.look?.heroName || '').trim() || t('Hero');
  return `<div class="kroot" style="--ka:${th[1]}">${hero ? `<div class="herohud" aria-hidden="true"><span>${esc(t('Hero HQ').toUpperCase())}</span><span class="lcd">${esc(heroName.toUpperCase())}</span></div>` : ''}<div class="phead"><div class="khi">${hero ? HERO_SVG(72) : avatar(C.look?.avatar, 64)}<div><h1>${hero ? esc(t('Ready, {name}?', { name: heroName })) : `Hi, ${esc(C.name)}!`}</h1><div style="font-size:1.1em">${now.toLocaleDateString(LOC(), { weekday: 'long', month: 'long', day: 'numeric' })}</div></div></div>
  <div style="text-align:end"><button class="kcustb" data-a="kCustom" aria-haspopup="dialog"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5c0-4-4-7.4-9-7.4z"></path><circle cx="7.5" cy="11" r="1.2" fill="currentColor"></circle><circle cx="10.5" cy="7.5" r="1.2" fill="currentColor"></circle><circle cx="15" cy="7.5" r="1.2" fill="currentColor"></circle></svg>Customize</button><div class="clock">${fmtT(pad(h) + ':' + pad(now.getMinutes()))}</div>${st.cur ? `<div class="streak">${FLAME}<b>${st.cur}</b> day streak</div>` : ''}</div></div>
  <div class="pcard kcheck">${
    st.today
      ? `<div class="kdone">${FLAME}<div><b>Checked in today!</b><br>${st.cur}-day streak. Come back tomorrow to keep it going.</div></div>`
      : `<button class="big kgo" data-a="checkIn">${FLAME}${hero ? esc(t('Report for duty')) : 'Check in for today'}</button><p class="muted" style="margin:8px 0 0;text-align:center;font-size:.85em">${st.cur ? `Keep your ${st.cur}-day streak going!` : 'Start a streak by checking in every day.'}</p>`
  }</div>
  ${pend
    .map(
      m => `<div class="note"><b>Message from ${esc(m.from)}</b><p>${esc(m.text)}</p>
    <div class="kq" role="group" aria-label="Quick reply">${QUICK_REPLIES.map(r => `<button class="callb" data-a="kidReply" data-id="${esc(m.id)}" data-t="${esc(r)}">${esc(r)}</button>`).join('')}</div>
    <div class="nacts" style="margin-top:10px"><button class="big pri" data-a="ack" data-id="${esc(m.id)}">Got it</button></div>${replyBox(m)}</div>`,
    )
    .join('')}
  <div class="pcard kidsend"><h2>Send a message</h2><p class="muted" style="margin:-4px 0 12px;font-size:.85em">Tap one and it goes straight to your family.</p>
    <div class="kq big2">${C.canned
      .map(q => {
        const s = justSent(q);
        return `<button data-a="kidSend" data-t="${esc(q)}"${s ? ' class="sent"' : ''}>${esc(q)}${s ? `<span class="sentmark"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M5 12l5 5 9-10"></path></svg>${esc(t('Sent {time}', { time: kidTime(s.ts) }))}</span>` : ''}</button>`;
      })
      .join('')}</div>${upBox()}${sentList()}</div>
  ${familyCards()}
  ${hero && ch.some(x => !choreDone(today, x.id)) ? `<div class="heroalert" role="status"><b>${esc(t('Hero needed nearby!'))}</b> ${esc(t('{n} missions left today', { n: ch.filter(x => !choreDone(today, x.id)).length }))}</div>` : ''}
  <div class="pcard"><h2>${hero ? esc(t('Missions today')) : 'My chores today'}</h2>${ch.length ? '' : '<p class="muted">No chores today. Nice!</p>'}${ch
    .map(c => {
      const at = choreDone(today, c.id);
      return `<div class="dose"><div><b>${esc(c.title)}</b></div>
    ${at ? `<div class="done">✓ Done!<br><button class="ghost" data-a="choreUndo" data-id="${esc(c.id)}">Undo</button></div>` : `<button class="big took" data-a="choreDo" data-id="${esc(c.id)}">I did it</button>`}</div>`;
    })
    .join('')}</div>
  <div class="pcard"><h2>${hero ? esc(t('Hero goals')) : 'My goals'}</h2>${kidDeals()}${goals.length ? '' : '<p class="muted">No goals yet. Suggest one!</p>'}${goals
    .map(
      ({
        g,
        pr,
      }) => `<div class="kgoal"><div class="kgh"><b>${esc(g.title)}</b><span>${Math.min(pr.n, g.target)} of ${g.target}</span></div>
    <div class="kbar" role="progressbar" aria-valuemin="0" aria-valuemax="${g.target}" aria-valuenow="${Math.min(pr.n, g.target)}" aria-label="${esc(g.title)}"><i style="width:${pr.pct}%"></i></div>
    <div class="muted" style="font-size:.8em;margin-top:4px">${pr.done ? (C.paid?.[pr.key] ? 'Reward given. Nice work!' : `You did it! Reward: ${esc(g.reward || 'ask your family')}`) : `${esc(PERIOD[g.period])} · ${[g.chores ? (g.choreIds?.length ? 'certain chores' : 'chores') : '', g.checkins ? 'check-ins' : ''].filter(Boolean).join(' and ')} count${g.reward ? ' · Reward: ' + esc(g.reward) : ''}`}</div>
    ${!pr.done && !(C.proposals || []).some(x => x.goalId === g.id && (x.status === 'pending' || x.status === 'countered')) ? `<button class="ghost kdeal" data-a="kidDeal" data-id="${esc(g.id)}">Make a deal</button>` : ''}</div>`,
    )
    .join('')}
    <button class="kgo2" data-a="kidDeal">Suggest a new goal</button></div>
  <div class="pcard"><h2>My achievements</h2><p class="muted" style="margin:-4px 0 12px;font-size:.85em">${earned.length} of ${ACH.length} earned</p>
    <div class="badges">${[...earned, ...next].map(({ a, on, v }) => `<div class="badge${on ? '' : ' off'}">${medal(a.k, on)}<b>${esc(a.t)}</b><span>${on ? esc(a.d) : `${Math.min(v, a.n)} of ${a.n}`}</span>${on && C.achRewards?.[a.id] ? `<em>${esc(C.achRewards[a.id])}</em>` : ''}</div>`).join('')}</div></div>
  <div class="pcard"><h2>Today</h2>${plans.length ? plans.map(x => `<div class="sch"><span class="t">${x.t ? fmtT(x.t) : 'All day'}</span><span><b>${esc(x.title)}</b><br><span class="muted">${esc(x.sub || '')}</span></span></div>`).join('') : '<p class="muted">Nothing planned today.</p>'}</div>
  <div${ppl.length ? '' : ' hidden'}><h2 style="font-size:1.25em;margin-bottom:12px">Call or text</h2><div class="calls">${ppl.map(c => `<div class="kidc"><b>${esc(c.name)}</b><span>${esc(c.role)}</span>${IS_PHONE ? `<div class="kidcb"><a class="callb" href="tel:${esc(telNum(c.phone))}">${ICON_CALL}Call</a><a class="callb" href="sms:${esc(telNum(c.phone))}">${ICON_TEXT}Text</a></div>` : `<span style="display:block;white-space:nowrap;color:var(--ink);font-weight:700">${esc(c.phone)}</span>`}</div>`).join('')}</div></div>
  ${lockLine()}</div>`;
}
function kidDeals() {
  return (C.proposals || [])
    .filter(p => p.status === 'pending' || p.status === 'countered' || (p.status !== 'pending' && recent(p.decidedAt)))
    .map(p => {
      if (p.status === 'pending')
        return `<div class="kdl wait"><b>Deal sent!</b> Waiting for an answer on "${esc(p.title)}": ${p.target} ${p.goalId ? '' : 'to reach it'}${p.reward ? ' for ' + esc(p.reward) : ''}.</div>`;
      if (p.status === 'countered')
        return `<div class="kdl ask"><b>${esc(p.counter.by)} has a counter-offer!</b> "${esc(p.title)}": how about <b>${p.counter.target}</b>${p.counter.reward ? ' for ' + esc(p.counter.reward) : ''}?${p.counter.note ? `<br><i>"${esc(p.counter.note)}"</i>` : ''}
      <div class="kdlb"><button class="big took" data-a="dealYes" data-id="${esc(p.id)}">Deal!</button><button class="big callb" data-a="dealNo" data-id="${esc(p.id)}">No thanks</button></div></div>`;
      if (p.status === 'closed')
        return `<div class="kdl ok"><b>${esc(t('You already did it!'))}</b> ${esc(t('You reached "{title}", so that deal isn\u2019t needed.', { title: p.title }))}</div>`;
      if (p.status === 'accepted')
        return `<div class="kdl ok"><b>It's a deal!</b> "${esc(p.title)}" is now ${p.final.target}${p.final.reward ? ' for ' + esc(p.final.reward) : ''}.</div>`;
      return `<div class="kdl no"><b>Not this time</b> for "${esc(p.title)}".${p.parentNote ? ` <i>"${esc(p.parentNote)}"</i>` : ''}</div>`;
    })
    .join('');
}
function dealForm(g) {
  openM(`<h2>${g ? 'Make a deal' : 'Suggest a new goal'}</h2><form id="fD">
${g ? `<p>Right now: <b>${g.target} ${unitOf(g)}</b>${g.reward ? ` for <b>${esc(g.reward)}</b>` : ''}.</p>` : `<label for="dT">What do you want to earn?</label><input id="dT" required maxlength="70" placeholder="30 more minutes of tablet time">`}
<div class="two"><div><label for="dN">How many ${g ? esc(unitOf(g)) : 'chores'}?</label><input id="dN" type="number" min="1" max="999" required value="${g ? Math.max(1, g.target - 2) : 10}"></div>
<div><label for="dR">Reward</label><input id="dR" maxlength="70" value="${esc(g?.reward || '')}" placeholder="What you'd get"></div></div>
${g ? '' : `<div class="two"><div><label for="dC">What counts</label><select id="dC"><option value="c">Chores</option><option value="k">Check-ins</option><option value="ck">Both</option></select></div><div><label for="dP">By when</label><select id="dP"><option value="week">This week</option><option value="month">This month</option><option value="once">No rush</option></select></div></div>`}
<label for="dW">Why is it a good deal? (optional)</label><input id="dW" maxlength="120" placeholder="I'll do them before dinner every day!">
<div class="acts"><button type="button" data-a="close">Cancel</button><button class="pri">Send my deal</button></div></form>`);
  document.getElementById('fD').onsubmit = e => {
    e.preventDefault();
    const v = id => document.getElementById(id)?.value.trim() || '';
    const pr = {
      id: uid(),
      goalId: g?.id || null,
      title: g ? g.title : v('dT'),
      target: Math.max(1, +v('dN') || 1),
      reward: v('dR'),
      note: v('dW'),
      ts: Date.now(),
      status: 'pending',
    };
    if (!g) {
      const c = v('dC');
      pr.chores = c !== 'k';
      pr.checkins = c !== 'c';
      pr.period = v('dP');
    }
    (C.proposals ??= []).unshift(pr);
    act(`${C.name} proposed a deal: "${pr.title}"`);
    closeM();
    toast('Deal sent!', 'Your family will see it.');
    render();
  };
}
function counterForm(pr) {
  openM(`<h2>Counter-offer</h2><form id="fK"><p>${esc(C.name)} asked for <b>${pr.target}</b>${pr.reward ? ` for <b>${esc(pr.reward)}</b>` : ''}.</p>
<div class="two"><div><label for="kN">Your number</label><input id="kN" type="number" min="1" max="999" required value="${pr.target + 1}"></div><div><label for="kR">Reward</label><input id="kR" maxlength="70" value="${esc(pr.reward)}"></div></div>
<label for="kW">Note to ${esc(C.name)} (optional)</label><input id="kW" maxlength="120" placeholder="Meet me in the middle?">
<div class="acts"><button type="button" data-a="close">Cancel</button><button class="pri">Send counter-offer</button></div></form>`);
  document.getElementById('fK').onsubmit = e => {
    e.preventDefault();
    const v = id => document.getElementById(id).value.trim();
    pr.status = 'countered';
    pr.counter = { target: Math.max(1, +v('kN') || 1), reward: v('kR'), note: v('kW'), by: S.me };
    act(`${S.me} sent ${C.name} a counter-offer`);
    closeM();
    render();
  };
}
function declineForm(pr) {
  openM(`<h2>Decline this deal?</h2><form id="fX"><label for="xW">Note to ${esc(C.name)} (optional)</label><input id="xW" maxlength="120" placeholder="Let's try again next week">
<div class="acts"><button type="button" data-a="close">Cancel</button><button class="pri">Decline</button></div></form>`);
  document.getElementById('fX').onsubmit = e => {
    e.preventDefault();
    pr.status = 'declined';
    pr.parentNote = document.getElementById('xW').value.trim();
    pr.decidedAt = Date.now();
    act(`${S.me} declined a deal`);
    closeM();
    render();
  };
}
function dealCards() {
  return (C.proposals || [])
    .filter(p => p.status === 'pending')
    .map(p => {
      const g = p.goalId && (C.goals || []).find(x => x.id === p.goalId);
      return `<div class="heads deal"><span><span class="etag">${avatar(C.look?.avatar, 20)}${esc(C.name)} wants to make a deal</span><b>${esc(p.title)}</b>: ${g ? `${g.target} → <b>${p.target}</b> ${unitOf(g)}${p.reward && p.reward !== g.reward ? `, reward: ${esc(p.reward)}` : ''}` : `new goal, ${p.target} ${p.chores && p.checkins ? 'chores and check-ins' : p.checkins ? 'check-ins' : 'chores'} (${esc(PERIOD[p.period] || '')})${p.reward ? ` for ${esc(p.reward)}` : ''}`}${p.note ? `<br><i>"${esc(p.note)}"</i>` : ''}</span>
    <span class="hdacts"><button class="pri" data-a="dealAccept" data-id="${esc(p.id)}">Accept</button><button data-a="dealCounter" data-id="${esc(p.id)}">Counter</button><button class="ghost" data-a="dealDecline" data-id="${esc(p.id)}">Decline</button></span></div>`;
    })
    .join('');
}
// "Did it send?" A button shows Sent for 10 minutes after it's tapped, and the last few
// messages are listed with Sent, or Seen by (name) once a grown-up has read them.
const kidTime = ts => {
  const d = new Date(ts),
    tm = fmtT(pad(d.getHours()) + ':' + pad(d.getMinutes()));
  return ds(d) === today ? tm : dayLbl(ds(d)) + ' ' + tm;
};
function justSent(text) {
  return C.msgs.find(m => fromKid(m) && !m.re && m.text === text && Date.now() - m.ts < 10 * 60e3);
}
function sentList() {
  const formal = !isKid(),
    mine = C.msgs.filter(m => fromKid(m) && Date.now() - m.ts < 24 * 3600e3).slice(0, 3);
  if (!mine.length) return '';
  return `<div class="sentlist" aria-live="polite"><h3 class="kh3">${esc(t('Sent'))}</h3>${mine
    .map(
      m =>
        `<div class="sentrow"><span><b>${m.re ? esc(t(formal ? 'Your reply' : 'You replied')) + (formal ? ': ' : ' ') : ''}"${esc(m.text)}"</b> <span class="muted">${kidTime(m.ts)}</span></span><span class="sst ${m.ack ? 'seen' : ''}">${m.ack ? `<svg width="18" height="18" viewBox="0 0 28 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M2 12l5 5 9-10M12 17l1 0 9-10"></path></svg>${esc(m.seenBy ? t('Seen by {name}', { name: m.seenBy }) : t('Seen'))}` : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M5 12l5 5 9-10"></path></svg>${esc(t('Sent'))}`}</span></div>`,
    )
    .join('')}</div>`;
}
// Typing a message of their own, on the kid's and the person cared for's screens.
const UP_MAX = 500;
// A child can type messages only once a parent turns it on (Messages tab), agreeing to the
// children's notice wording that covers it. Off by default: quick messages and quick replies only.
const canType = (p = C) => !isKid(p) || !!p.kidTyping;
function upBox() {
  if (!canType()) return '';
  const kid = isKid();
  return `<label for="upTxt" class="uplbl">${kid ? 'Or type your own' : 'Your message'}</label><textarea id="upTxt" class="uptxt" rows="3" maxlength="${UP_MAX}" placeholder="${kid ? 'Type a message' : 'Type your message here'}"></textarea>
  <div class="nacts" style="margin-top:10px"><button class="big pri" data-a="upSend">${kid ? 'Send' : 'Send message'}</button></div>`;
}
// A reply box opens only when they ask for it, so a screen with several notes stays simple.
const replyOpen = new Set();
function replyBox(m) {
  if (!canType()) return '';
  if (!replyOpen.has(m.id))
    return `<div class="nacts" style="margin-top:8px"><button class="big" data-a="upReplyOpen" data-id="${esc(m.id)}">${esc(t('Write back to {name}', { name: m.from }))}</button></div>`;
  return `<label for="rp-${esc(m.id)}" class="uplbl">${esc(t('Write back to {name}', { name: m.from }))}</label><textarea id="rp-${esc(m.id)}" class="uptxt" rows="2" maxlength="${UP_MAX}"></textarea>
  <div class="nacts" style="margin-top:8px"><button class="big ghost" data-a="upReplyClose" data-id="${esc(m.id)}">${esc(t('Cancel'))}</button><button class="big pri" data-a="upReply" data-id="${esc(m.id)}">${esc(t('Send reply'))}</button></div>`;
}
function sendUp(text, re) {
  C.msgs.unshift({ id: uid(), from: C.name, text, ts: Date.now(), ack: false, dir: 'up', ...(re ? { re } : {}) });
  act(`${C.name}: ${text}`);
  LIVE?.push?.notify(C, 'team', { title: C.name, body: text, tag: 'kid:' + Date.now() });
}

// The Customize sheet: big themes change the whole look; colors keep the usual layout.
function custForm() {
  const lk = C.look || {},
    skin = KSKINS[lk.skin] ? lk.skin : '';
  const radio = (cur, k, attrs, inner, cls = '') =>
    `<button role="radio" aria-checked="${cur === k}" class="${cls}" ${attrs}>${inner}</button>`;
  openM(`<div class="kcust"><h2>Customize</h2>
  <h3 class="kh3">Big themes</h3><div class="kskins" role="radiogroup" aria-label="Big themes">
    ${radio(skin, '', 'data-a="kSkin" data-v=""', `<span class="ksw" aria-hidden="true" style="--b:var(--bg);--a:var(--ka,#1f6fb5);--t:var(--ink)"><i></i><b>Aa</b></span><span><b>Classic</b><small>Your colors below</small></span>`)}
    ${Object.entries(KSKINS)
      .filter(([k]) => !KSKIN_SECRET.includes(k) || lk.unlocked?.[k])
      .map(([k, [n, d, bg, ac, tx]]) =>
        radio(
          skin,
          k,
          `data-a="kSkin" data-v="${k}"`,
          `<span class="ksw ksw-${k}" aria-hidden="true" style="--b:${bg};--a:${ac};--t:${tx}"><i></i><b>Aa</b></span><span><b>${esc(t(n))}</b><small>${esc(t(d))}</small></span>`,
        ),
      )
      .join('')}</div>
  ${
    skin
      ? `<p class="muted" style="margin:14px 0 0">${esc(t('{theme} has its own colors. Pick Classic to choose colors and a background.', { theme: t(KSKINS[skin][0]) }))}</p>`
      : `<h3 class="kh3">Color</h3><div class="kthemes" role="radiogroup" aria-label="Color theme">${Object.entries(
          KTHEMES,
        )
          .map(([k, [n, cl]]) =>
            radio(
              C.theme || 'ocean',
              k,
              `aria-label="${esc(t(n))}" title="${esc(t(n))}" data-a="kTheme" data-t="${k}" style="--c:${cl}"`,
              '',
            ),
          )
          .join('')}</div>
  <h3 class="kh3">Background</h3><div class="kthemes" role="radiogroup" aria-label="Background">${Object.entries(KBG)
    .map(([k, [n, cl]]) =>
      radio(
        lk.bg || 'none',
        k,
        `aria-label="${esc(t(n))}" title="${esc(t(n))}" data-a="kLook" data-k="bg" data-v="${k}" style="--c:${cl || 'var(--bg)'}"`,
        '',
        k === 'none' ? 'plain' : '',
      ),
    )
    .join('')}</div>
  <h3 class="kh3">Light or dark</h3><div class="kseg" role="radiogroup" aria-label="Light or dark">${[
    ['auto', 'Match device'],
    ['light', 'Light'],
    ['dark', 'Dark'],
  ]
    .map(([k, l]) => radio(lk.mode || 'auto', k, `data-a="kLook" data-k="mode" data-v="${k}"`, l))
    .join('')}</div>`
  }
  ${skin === 'hero' ? `<h3 class="kh3"><label for="heroN">${esc(t('Hero name'))}</label></h3><input id="heroN" class="heron" maxlength="20" value="${esc(lk.heroName || '')}" placeholder="${esc(t('Hero'))}" data-change="heroName">` : ''}
  <h3 class="kh3">Avatar</h3><div class="kavs" role="radiogroup" aria-label="Avatar">${Object.keys(AVATARS)
    .map(k =>
      radio(lk.avatar, k, `data-a="kLook" data-k="avatar" data-v="${k}" title="${AVATARS[k][0]}"`, avatar(k, 52)),
    )
    .join('')}</div>
  <div class="acts"><button class="pri" data-a="close">Done</button></div></div>`);
}

/* ---------- family messages ---------- */
// Two people cared for, such as a grandparent and a grandchild, can message each other. A
// caregiver who looks after both sets it up (Care info), and caregivers can read the
// conversation. Messages are newest first; side 'a' or 'b' says who wrote each one.
const linksFor = (p = C) => (S.links || []).filter(l => l.a?.circle === p.id || l.b?.circle === p.id);
const sideIn = (l, p = C) => (l.a.circle === p.id ? 'a' : 'b');
const otherIn = (l, p = C) => (l.a.circle === p.id ? l.b : l.a);
const FAM_QUICK = ['Love you!', 'Thinking of you', 'Call me?', 'Good night!'];
const famOpen = new Set(); // conversations with the typing box open
function familyCards() {
  return linksFor()
    .map(l => {
      const me = sideIn(l),
        o = otherIn(l),
        shown = (l.msgs || []).slice(0, 6).reverse(),
        fresh = (l.msgs || []).some(m => m.side !== me && !m.seen);
      const rows = shown.length
        ? shown
            .map(
              m =>
                `<li class="${m.side === me ? 'mine' : 'theirs'}${m.side !== me && !m.seen ? ' new' : ''}"><b>${esc(m.side === me ? t('Me') : m.from)}</b> ${esc(m.text)} <span class="muted">${kidTime(m.ts)}</span></li>`,
            )
            .join('')
        : `<li class="muted">${esc(t('No messages yet. Say hello!'))}</li>`;
      const typing = canType()
        ? famOpen.has(l.id)
          ? `<label for="fm-${esc(l.id)}" class="uplbl">${esc(t('Write to {name}', { name: o.name }))}</label><textarea id="fm-${esc(l.id)}" class="uptxt" rows="2" maxlength="${UP_MAX}"></textarea>
            <div class="nacts" style="margin-top:8px"><button class="big ghost" data-a="famClose" data-l="${esc(l.id)}">${esc(t('Cancel'))}</button><button class="big pri" data-a="famSend" data-l="${esc(l.id)}">${esc(t('Send'))}</button></div>`
          : `<div class="nacts" style="margin-top:8px"><button class="big" data-a="famOpen" data-l="${esc(l.id)}">${esc(t('Write to {name}', { name: o.name }))}</button></div>`
        : '';
      return `<section class="pcard famcard" aria-labelledby="fh-${esc(l.id)}"><h2 id="fh-${esc(l.id)}">${esc(t('Messages with {name}', { name: o.name }))}</h2>
      <ul class="famlist">${rows}</ul>
      ${fresh ? `<div class="nacts" style="margin:8px 0"><button class="big pri" data-a="famSeen" data-l="${esc(l.id)}">${esc(t('Got it'))}</button></div>` : ''}
      <div class="kq" role="group" aria-label="${esc(t('Quick messages to {name}', { name: o.name }))}">${FAM_QUICK.map(q => `<button class="callb" data-a="famQuick" data-l="${esc(l.id)}" data-t="${esc(q)}">${esc(t(q))}</button>`).join('')}</div>
      ${typing}</section>`;
    })
    .join('');
}
const kidIn = l => [l.a, l.b].some(x => isKid(S.people.find(p => p.id === x.circle) || {}));
function famSend(l, text) {
  const me = sideIn(l),
    o = otherIn(l);
  (l.msgs ??= []).unshift({ id: uid(), side: me, from: C.name, text, ts: Date.now(), seen: false });
  l.msgs.forEach(m => m.side !== me && (m.seen = true)); // replying means they read it
  l.msgs.splice(200); // keep the latest 200
  // The other person's own devices get it; for a child, so do the parent's, since a child's
  // screen may run under a parent's account.
  const note = { title: C.name, body: text, tag: 'fam:' + l.id };
  LIVE?.push?.notify(l, 'other', note);
  if (isKid(S.people.find(p => p.id === o.circle) || {})) LIVE?.push?.notify(l, 'team', note);
  save();
}
// Conversations a child is in follow the children's notice: messages go after 90 days.
function pruneLinkMsgs() {
  const cut = Date.now() - KID_MSG_DAYS * 864e5;
  for (const l of S.links || [])
    if (kidIn(l) && l.msgs?.some(m => m.ts < cut)) l.msgs.splice(0, l.msgs.length, ...l.msgs.filter(m => m.ts >= cut));
}
