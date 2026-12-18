// Pop-up forms: add/edit people, appointments, events, medications, chores, goals, deals, screen lock.
// Plain script: shares top-level names with the other files in js/ui, loaded in order by index.html.
/* ---------- modal forms ---------- */
const mod = document.getElementById('modal'),
  mBox = document.getElementById('mBox');
// Dialogs: remember what had focus, name the dialog by its heading, keep Tab inside, and return focus on close.
let mReturn = null;
function openM(html) {
  if (!mod.classList.contains('on')) mReturn = document.activeElement;
  mBox.innerHTML = html;
  mod.classList.add('on');
  const h = mBox.querySelector('h2');
  if (h) {
    h.id = 'mH';
    h.tabIndex = -1;
  }
  (mBox.querySelector('input:not([type=hidden]),select,textarea') || h || mBox).focus();
}
const closeM = () => {
  if (!mod.classList.contains('on')) return;
  mod.classList.remove('on');
  if (mReturn?.isConnected) mReturn.focus();
  mReturn = null;
};
mod.addEventListener('keydown', e => {
  if (e.key !== 'Tab') return;
  const f = [
    ...mBox.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex="0"]'),
  ].filter(x => x.offsetParent);
  if (!f.length) return;
  const a = f[0],
    z = f[f.length - 1];
  if (e.shiftKey && (document.activeElement === a || !mBox.contains(document.activeElement))) {
    e.preventDefault();
    z.focus();
  } else if (!e.shiftKey && document.activeElement === z) {
    e.preventDefault();
    a.focus();
  }
});
function apptForm(a = {}) {
  openM(`<h2>${a.id ? 'Edit' : 'Add'} appointment</h2><form id="fA">
<label for="aT">What</label><input id="aT" required value="${esc(a.title)}" placeholder="Dr. Lee, annual physical">
<div class="two"><div><label for="aD">Date</label><input id="aD" type="date" required value="${esc(a.date || selD)}"></div><div><label for="aH">Time</label><input id="aH" type="time" required value="${esc(a.time || '10:00')}"></div></div>
<div id="aFree" aria-live="polite">${whoFreeHtml(a.date || selD, a.time || '10:00')}</div>
<label for="aP">Where</label><input id="aP" value="${esc(a.place)}"><label for="aN">Notes for ${esc(C.name)}</label><textarea id="aN" rows="2">${esc(a.notes)}</textarea>
<label for="aQ">Questions to ask the doctor (one per line)</label><textarea id="aQ" rows="2" placeholder="Is the new dose working?">${esc(a.questions)}</textarea>
<label for="aR">Remind ${esc(C.name)}</label><select id="aR">${[
    [30, '30 minutes before'],
    [60, '1 hour before'],
    [120, '2 hours before'],
    [720, 'The night before (12 hr)'],
    [1440, '1 day before'],
  ]
    .map(([v, l]) => `<option value="${v}" ${+a.remind === v ? 'selected' : ''}>${l}</option>`)
    .join('')}</select>
<div class="acts"><button type="button" data-a="close">Cancel</button><button class="pri">Save</button></div></form>`);
  const free = () =>
    (document.getElementById('aFree').innerHTML = whoFreeHtml(
      document.getElementById('aD').value,
      document.getElementById('aH').value,
    ));
  ['aD', 'aH'].forEach(id => document.getElementById(id).addEventListener('change', free));
  document.getElementById('fA').onsubmit = e => {
    e.preventDefault();
    const v = id => document.getElementById(id).value.trim();
    const o = {
      id: a.id || uid(),
      title: v('aT'),
      date: v('aD'),
      time: v('aH'),
      place: v('aP'),
      notes: v('aN'),
      questions: v('aQ'),
      remind: +v('aR'),
    };
    if (a.id) C.appts[C.appts.findIndex(x => x.id === a.id)] = o;
    else C.appts.push(o);
    act(`${S.me} ${a.id ? 'updated' : 'added'} "${o.title}"`);
    selD = o.date;
    closeM();
    render();
  };
}
function medForm(m = {}) {
  openM(`<h2>${m.id ? 'Edit' : 'Add'} medication</h2><form id="fM">
<div class="two"><div><label for="mN">Name</label><input id="mN" required value="${esc(m.name)}"></div><div><label for="mD">Dose</label><input id="mD" value="${esc(m.dose)}" placeholder="10 mg tablet"></div></div>
<label for="mP">What it's for</label><input id="mP" value="${esc(m.purpose)}"><label for="mT">Times (comma separated, 24 hr)</label><input id="mT" required value="${esc((m.times || ['08:00']).join(', '))}">
<label for="mI">Instruction ${esc(C.name)} sees</label><input id="mI" value="${esc(m.note)}" placeholder="With breakfast">
<div class="two"><div><label for="mL">Pills on hand</label><input id="mL" type="number" min="0" value="${m.left ?? 30}"></div><div><label for="mR">Pills per day</label><input id="mR" type="number" min="1" value="${m.perDay ?? 1}"></div></div>
<div class="acts"><button type="button" data-a="close">Cancel</button><button class="pri">Save</button></div></form>`);
  document.getElementById('fM').onsubmit = e => {
    e.preventDefault();
    const v = id => document.getElementById(id).value.trim();
    const times = v('mT')
      .split(',')
      .map(s => s.trim())
      .filter(s => /^\d{1,2}:\d{2}$/.test(s))
      .map(s => s.padStart(5, '0'));
    if (!times.length) {
      document.getElementById('mT').setCustomValidity('Use times like 08:00, 20:00');
      document.getElementById('mT').reportValidity();
      return;
    }
    const o = {
      id: m.id || uid(),
      name: v('mN'),
      dose: v('mD'),
      purpose: v('mP'),
      times,
      note: v('mI'),
      left: +v('mL') || 0,
      perDay: +v('mR') || 1,
    };
    if (m.id) C.meds[C.meds.findIndex(x => x.id === m.id)] = o;
    else C.meds.push(o);
    act(`${S.me} ${m.id ? 'updated' : 'added'} ${o.name}`);
    closeM();
    render();
  };
}
function eventForm(e = {}) {
  const ty = e.type || (isKid() ? 'practice' : 'birthday');
  openM(`<h2>${e.id ? 'Edit' : 'Add'} event</h2><p class="muted">Events show on ${esc(C.name)}'s calendar, with a heads-up a few days before so there's time to prepare.</p><form id="fE">
<label for="eY">Type</label><select id="eY">${Object.entries(EV)
    .filter(([k, v]) => isKid() || !v.kid)
    .sort((a, b) => (isKid() ? !!b[1].kid - !!a[1].kid : 0))
    .map(([k, v]) => `<option value="${k}" ${k === ty ? 'selected' : ''}>${v.label}</option>`)
    .join('')}</select>
<label for="eT">Name</label><input id="eT" required value="${esc(e.title)}" placeholder="Sarah's birthday">
<div class="two"><div><label for="eD">Date</label><input id="eD" type="date" required value="${esc(e.date || selD)}"></div><div><label for="eH">Time (optional)</label><input id="eH" type="time" value="${esc(e.time)}"></div></div>
<div class="two"><div><label for="eR">Repeats</label><select id="eR">${Object.entries(REP)
    .map(([k, v]) => `<option value="${k}" ${k === (e.repeat || EV[ty].repeat) ? 'selected' : ''}>${v}</option>`)
    .join('')}</select></div>
<div><label for="eL">Heads-up</label><select id="eL">${[1, 2, 3, 5, 7, 10, 14, 21, 30].map(n => `<option value="${n}" ${n === (e.lead || EV[ty].lead) ? 'selected' : ''}>${n} day${n > 1 ? 's' : ''} before</option>`).join('')}</select></div></div>
<label for="eK">What needs doing before</label><input id="eK" value="${esc(e.task ?? EV[ty].task)}" placeholder="Mail a card, pack, tidy up">
<p class="muted" id="eM" style="font-size:var(--fs-sm)">${EV[ty].mail ? 'Birthdays and anniversaries also show a "mail by" date, 4 days ahead, so cards arrive on time.' : ''}</p>
<div class="acts"><button type="button" data-a="close">Cancel</button><button class="evb">Save</button></div></form>`);
  const g = id => document.getElementById(id);
  g('eY').onchange = () => {
    const t = EV[g('eY').value];
    g('eR').value = t.repeat;
    g('eL').value = t.lead;
    g('eK').value = t.task;
    g('eM').textContent = t.mail
      ? 'Birthdays and anniversaries also show a "mail by" date, 4 days ahead, so cards arrive on time.'
      : '';
  };
  g('fE').onsubmit = ev => {
    ev.preventDefault();
    const v = id => g(id).value.trim();
    const o = {
      id: e.id || uid(),
      type: v('eY'),
      title: v('eT'),
      date: v('eD'),
      time: v('eH'),
      repeat: v('eR'),
      lead: +v('eL'),
      task: v('eK'),
      done: e.done || {},
    };
    if (e.id) C.events[C.events.findIndex(x => x.id === e.id)] = o;
    else C.events.push(o);
    act(`${S.me} ${e.id ? 'updated' : 'added'} "${o.title}"`);
    selD = o.date >= today ? o.date : nextOcc(o) || o.date;
    closeM();
    render();
  };
}
function choreForm(c = {}) {
  const dd = c.days || [];
  openM(`<h2>${c.id ? 'Edit' : 'Add'} chore</h2><form id="fC">
<label for="chT">Chore</label><input id="chT" required maxlength="60" value="${esc(c.title)}" placeholder="Make your bed">
<p class="muted" style="font-size:var(--fs-sm);margin:12px 0 6px">Which days? Leave all off for every day.</p>
<div class="chs">${DOW.map((d, i) => `<label class="chk"><input type="checkbox" name="chD" value="${i}" ${dd.includes(i) ? 'checked' : ''}>${d}</label>`).join('')}</div>
<div class="acts"><button type="button" data-a="close">Cancel</button><button class="pri">Save</button></div></form>`);
  document.getElementById('fC').onsubmit = e => {
    e.preventDefault();
    const t = document.getElementById('chT').value.trim(),
      days = [...document.querySelectorAll('#fC [name=chD]:checked')].map(x => +x.value);
    const o = { id: c.id || uid(), title: t, days };
    if (c.id) C.chores[C.chores.findIndex(x => x.id === c.id)] = o;
    else C.chores.push(o);
    act(`${S.me} ${c.id ? 'updated' : 'added'} the chore "${t}"`);
    closeM();
    render();
  };
}
function lockSetup() {
  openM(`<h2>Lock this device to ${esc(C.name)}'s screen</h2>
<p>${esc(C.name)} will only see their own screen on this device. Choose a PIN that only you know; you'll need it to unlock. The lock screen will say you set it, so ${esc(C.name)} knows who to ask.</p>
<form id="fL"><div class="two"><div><label for="lP1">PIN (4 to 8 digits)</label><input id="lP1" inputmode="numeric" pattern="[0-9]{4,8}" required autocomplete="off" type="password"></div><div><label for="lP2">PIN again</label><input id="lP2" inputmode="numeric" required autocomplete="off" type="password"></div></div>
<details style="margin-top:14px"><summary style="cursor:pointer;font-weight:700">Stop them leaving the app too (recommended)</summary>
<p style="font-size:var(--fs-md)"><b>iPhone or iPad:</b> Settings → Accessibility → Guided Access. Turn it on and set a passcode. Open Footbridge, then triple-click the side button (or Home button) and tap Start. Triple-click again and enter the passcode to end it.</p>
<p style="font-size:var(--fs-md)"><b>Android:</b> Settings → Security (or Security &amp; privacy → More) → App pinning, and turn it on. Open Footbridge, open your recent apps, tap the app's icon and choose Pin. Menu names vary a little by phone.</p></details>
<div class="acts"><button type="button" data-a="close">Cancel</button><button class="pri">Lock</button></div></form>`);
  document.getElementById('fL').onsubmit = async e => {
    e.preventDefault();
    const a = document.getElementById('lP1'),
      b = document.getElementById('lP2');
    b.setCustomValidity(a.value === b.value ? '' : "The PINs don't match");
    if (!b.reportValidity()) return;
    LOCK = { cur: C.id, h: await pinHash(a.value), by: S.me, at: Date.now() };
    try {
      localStorage.setItem('fb-lock', JSON.stringify(LOCK));
    } catch (err) {}
    closeM();
    view = 'p';
    render();
    toast('Locked', `This device now shows only ${C.name}'s screen.`);
  };
}
function unlockForm() {
  openM(`<h2>Unlock</h2><form id="fU"><label for="uP">${isKid(C) ? 'Parent PIN' : 'Caregiver PIN'}</label><input id="uP" inputmode="numeric" type="password" autocomplete="off" required>
<p class="muted" id="uErr" style="color:var(--coral);min-height:1.4em;margin:6px 0 0"></p><div class="acts"><button type="button" data-a="close">Cancel</button><button class="pri">Unlock</button></div></form>`);
  document.getElementById('fU').onsubmit = async e => {
    e.preventDefault();
    if ((await pinHash(document.getElementById('uP').value)) !== LOCK.h) {
      document.getElementById('uErr').textContent = "That PIN isn't right.";
      return;
    }
    LOCK = null;
    try {
      localStorage.removeItem('fb-lock');
    } catch (err) {}
    closeM();
    view = 'c';
    render();
  };
}
async function pinHash(pin) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('footbridge-lock:' + pin));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
// kind: which choice starts selected ('adult', 'child' or 'self'), e.g. from the first-run screen.
function personForm(kind = 'adult') {
  if (kind === 'self' && selfProfile()) kind = 'adult';
  const ck = k => (k === kind ? ' checked' : '');
  openM(`<h2>${kind === 'self' ? esc(t('Set up your own profile')) : 'Add someone'}</h2><form id="fP">
<fieldset class="kind"><legend class="muted" style="font-size:var(--fs-sm);margin-bottom:6px">Who is this for?</legend>
${selfProfile() ? '' : `<label class="chk"><input type="radio" name="nK" value="self"${ck('self')}>Myself</label>`}<label class="chk"><input type="radio" name="nK" value="adult"${ck('adult')}>Adult care</label>
<label class="chk"><input type="radio" name="nK" value="child"${ck('child')}>Child care</label></fieldset>
<p class="muted" id="nKd" style="font-size:var(--fs-sm);margin:8px 0 0">A parent, spouse, relative, friend or client. They get their own simple screen.</p>
<div class="two"><div><label for="nN">Name shown on their screen</label><input id="nN" required placeholder="Dad, Aunt Rose, Mr. Lee"></div><div><label for="nF">Full name</label><input id="nF"></div></div>
<label for="nR">How you're connected (optional)</label><input id="nR" placeholder="Parent, spouse, client, neighbor…">
<div id="nKp" hidden><label for="nPh">Your phone number</label><input id="nPh" inputmode="tel" autocomplete="tel" placeholder="So they can call or text you from their screen"></div>
<div id="nKc" hidden class="agree"><label class="chk"><input type="checkbox" id="nGc"><span>${esc(t("I'm this child's parent or legal guardian. I've read the children's privacy notice and agree to Footbridge keeping what my child and I add, as it describes."))} <a href="/privacy#children" target="_blank" rel="noopener">${esc(t("Children's privacy notice"))}</a></span></label></div>
<div class="acts"><button type="button" data-a="close">Cancel</button><button class="pri">Add</button></div></form>`);
  const kd = () => document.querySelector('#fP [name=nK]:checked').value === 'child';
  const me = () => document.querySelector('#fP [name=nK]:checked').value === 'self';
  document.querySelectorAll('#fP [name=nK]').forEach(
    r =>
      (r.onchange = () => {
        const k = kd(),
          self = me();
        document.getElementById('nKd').textContent = self
          ? 'Your own medicines, appointments, allergies and MyChart, alongside everyone you care for. Private to you unless you invite someone.'
          : k
            ? 'Chores, school and activities, quick messages to you, and a locked-down screen with only the people you choose.'
            : 'A parent, spouse, relative, friend or client. They get their own simple screen.';
        if (self && !document.getElementById('nN').value) document.getElementById('nN').value = S.me || '';
        document.querySelector('label[for="nN"]').textContent = self ? 'Your name' : 'Name shown on their screen';
        document.getElementById('nR').closest('form').querySelector('label[for="nR"]').hidden = self;
        document.getElementById('nR').hidden = self;
        document.getElementById('nN').placeholder = k ? 'Ava, Max' : 'Dad, Aunt Rose, Mr. Lee';
        document.getElementById('nR').placeholder = k
          ? 'Son, daughter, grandchild…'
          : 'Parent, spouse, client, neighbor…';
        document.getElementById('nKp').hidden = !k;
        document.getElementById('nKc').hidden = !k;
        document.getElementById('nGc').required = k;
      }),
  );
  document.querySelector('#fP [name=nK]:checked').onchange();
  document.getElementById('fP').onsubmit = e => {
    e.preventDefault();
    const v = id => document.getElementById(id).value.trim();
    const p = blankPerson(v('nN'), v('nF') || v('nN'), me() ? 'Me' : v('nR'));
    if (me()) p.kind = 'self';
    else if (kd()) {
      p.guardianConsent = { by: S.me, at: Date.now(), version: CHILD_CONSENT_VERSION };
      kidDefaults(p);
      p.contacts.push({ name: S.me, role: 'Parent', phone: v('nPh') });
    } else if (!me()) p.contacts.push({ name: S.me, role: 'Caregiver', phone: '' });
    if (LIVE) {
      closeM();
      LIVE.createPerson(p);
      return;
    }
    S.people.push(p);
    S.cur = p.id;
    C = p;
    act(me() ? `${S.me} set up their own profile` : `${S.me} added ${p.name} to Footbridge`);
    tab = 'info';
    closeM();
    render();
  };
}
function sendMsg(text, from = S.me) {
  C.msgs.unshift({ id: uid(), from, text, ts: Date.now(), ack: false });
  act(`${from} sent a message to ${C.name}`);
  LIVE?.push?.notify(C, 'recipient', { title: `Message from ${from}`, body: text, tag: 'msg:' + Date.now() });
}

function toast(head, body) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = `<b>${esc(head)}</b>${esc(body)}`;
  document.getElementById('toasts').append(t);
  setTimeout(() => t.remove(), 4200);
}
let gStep = 'start';
function rGate() {
  if (LIVE) {
    LIVE.gate();
    return;
  }
  const g = document.getElementById('gate');
  g.classList.toggle('on', !S.signedIn);
  if (S.signedIn) return;
  const logo = `<div class="brand">Footbridge</div>`;
  const lock = `<div class="lock"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2" fill="var(--indt)"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="var(--ind)" stroke-width="2.5"/></svg><span>Care details are encrypted on your device before they're saved. Footbridge's server can't read them.</span></div>`;
  let h;
  if (gStep === 'start')
    h = `${logo}<h1 id="gH"><span class="nb">Caring for Someone,</span> <span class="nb">Kept in One Place</span></h1><p class="lead">Medicines, appointments and notes for the person you look after, whether it's just you or a whole family.</p>
   <div class="sso"><button class="apl" data-a="sso" data-p="Apple">Continue with Apple</button><button data-a="sso" data-p="Google">Continue with Google</button><button class="ghost" data-a="sso" data-p="email">Continue with email</button></div>
   <div class="or">or</div><div class="sso"><button class="ghost" data-a="gJoin">I have an invite code</button></div>${lock}
   <p class="fine">Prototype: any button signs you in as the sample caregiver, Sarah. The real app uses Apple's and Google's official sign-in buttons.</p>
   <p class="fine" style="text-align:center"><a href="/privacy" style="color:inherit">Privacy policy</a></p>`;
  else if (gStep === 'join')
    h = `${logo}<h1 id="gH">Join a Care Team</h1><p class="lead">Enter the code from your invite text or email.</p>
   <label for="gCode">Invite code</label><input id="gCode" placeholder="e.g. MAPLE-4821" autocomplete="off"><div class="sso" style="margin-top:14px"><button class="pri" data-a="gJoinGo">Join</button><button class="ghost" data-a="gBack">Back</button></div>
   <p class="fine">The invite also carries the team's encryption key, so you can read the shared care details as soon as you join.</p>`;
  else
    h = `${logo}<h1 id="gH">Welcome, ${esc(S.me)}</h1><p class="lead">Signed in with ${esc(gStep)}. Who would you like to open?</p>
   <div class="sso">${S.people.map(p => `<button data-a="gPick" data-id="${esc(p.id)}">${esc(p.full)}${p.rel ? ' · ' + esc(p.rel) : ''}</button>`).join('')}<button class="ghost" data-a="gPick" data-id="new">+ Someone new</button></div>
   <p class="fine">Save your recovery code somewhere safe. It's the only way to unlock your team's data if everyone loses access.</p>`;
  document.getElementById('gBox').innerHTML = h;
}

// Display & language for this device.
function displayForm() {
  const d = dispGet(),
    r = (name, val, label, cur, attr = '') =>
      `<label><input type="radio" name="${name}" value="${val}" ${cur === val ? 'checked' : ''} ${attr}><span>${label}</span></label>`;
  openM(`<h2>Display &amp; language</h2><form class="disp" id="fDisp">
  <fieldset><legend>Text size</legend><div class="seg">${r('text', 'md', 'Normal', d.text || 'md')}${r('text', 'lg', 'Large', d.text)}${r('text', 'xl', 'Larger', d.text)}</div></fieldset>
  <fieldset><legend>Contrast</legend><div class="seg">${r('contrast', 'std', 'Standard', d.contrast || 'std')}${r('contrast', 'more', 'High', d.contrast)}</div></fieldset>
  <fieldset><legend>Colors</legend><div class="seg">${r('cvd', 'std', 'Standard', d.cvd || 'std')}${r('cvd', 'on', 'Color-blind friendly', d.cvd)}</div><p class="muted" style="font-size:var(--fs-sm);margin:6px 0 0">Uses blue and orange instead of green and red, and adds shapes so nothing relies on color alone.</p></fieldset>
  <fieldset><legend>Theme</legend><div class="seg">${r('theme', 'auto', 'Match device', d.theme || 'auto')}${r('theme', 'light', 'Light', d.theme)}${r('theme', 'dark', 'Dark', d.theme)}</div></fieldset>
  <fieldset data-noi18n><legend>${LANG === 'es' ? 'Idioma' : 'Language'}</legend><div class="seg">${r('lang', 'en', 'English', LANG, 'lang="en"')}${r('lang', 'es', 'Español', LANG, 'lang="es"')}</div></fieldset>
  <p class="muted" style="margin:0">These settings are saved on this device only.</p>
  ${S.me ? `<fieldset><legend>Your town</legend><input id="dTown" name="town" value="${esc(S.mine?.[S.me]?.town || '')}" placeholder="Canton, CT" autocomplete="off" aria-describedby="dTownH"><p class="muted" id="dTownH" style="font-size:var(--fs-sm);margin:6px 0 0">Shows your weather in the Footbridge picture at the top. Only the town name is used, never this device's location.</p></fieldset>` : ''}
  <div class="acts"><button type="button" class="pri" data-a="close">Done</button></div></form>`);
  document.getElementById('fDisp').onchange = e => {
    const i = e.target;
    if (i.name === 'lang') return setLang(i.value);
    if (i.name === 'town') {
      (S.mine[S.me] ??= defMine()).town = i.value.trim();
      save();
      return sceneAfterRender();
    }
    dispSet(i.name, i.value);
  };
  addLayoutChoice();
}

// Letting a child type their own messages: a parent turns it on and agrees to the children's
// notice that covers it. Recorded like the consent for adding a child (who, which wording, when).
function kidTypeForm() {
  openM(`<h2>${esc(t('Let {name} type their own messages?', { name: C.name }))}</h2><form id="fKt">
  <p>${esc(t('{name} will be able to type messages and replies to the care team, as well as using quick messages. Messages go only to the care team, never to anyone outside it, and are removed automatically after 90 days.', { name: C.name }))}</p>
  <div class="agree"><label class="chk"><input type="checkbox" id="kTc" required><span>${esc(t("I'm this child's parent or legal guardian. I've read the children's privacy notice and agree to Footbridge keeping the messages my child types, as it describes."))} <a href="/privacy#children" target="_blank" rel="noopener">${esc(t("Children's privacy notice"))}</a></span></label></div>
  <div class="acts"><button type="button" data-a="close">Cancel</button><button class="pri">Turn on typing</button></div></form>`);
  document.getElementById('fKt').onsubmit = e => {
    e.preventDefault();
    C.kidTyping = { by: S.me, at: Date.now(), version: CHILD_CONSENT_VERSION };
    LIVE?.childConsent?.();
    act(`${S.me} turned on typed messages for ${C.name}`);
    closeM();
    render();
  };
}
// A parent or guardian confirms consent for a child profile made before consent was asked.
function guardianForm() {
  openM(`<h2>${esc(t('A quick check about {name}', { name: C.name }))}</h2><form id="fGc">
  <p>${esc(t('Footbridge keeps information about children only with a parent or guardian’s consent.'))}</p>
  <div class="agree"><label class="chk"><input type="checkbox" id="gGc" required><span>${esc(t("I'm this child's parent or legal guardian. I've read the children's privacy notice and agree to Footbridge keeping what my child and I add, as it describes."))} <a href="/privacy#children" target="_blank" rel="noopener">${esc(t("Children's privacy notice"))}</a></span></label></div>
  <div class="acts"><button type="button" data-a="close">Not now</button><button class="pri">Confirm</button></div></form>`);
  document.getElementById('fGc').onsubmit = e => {
    e.preventDefault();
    C.guardianConsent = { by: S.me, at: Date.now(), version: CHILD_CONSENT_VERSION };
    LIVE?.childConsent?.();
    act(`${S.me} confirmed consent for ${C.name}'s profile`);
    closeM();
    render();
  };
}

// Family messages: connect this person with another person you care for.
async function famConnect(P, b) {
  if (b) b.disabled = true;
  try {
    if (LIVE) await LIVE.connect(C, P);
    else
      (S.links ??= []).push({
        id: uid(),
        kind: 'link',
        a: { circle: C.id, name: C.name },
        b: { circle: P.id, name: P.name },
        by: S.me,
        at: Date.now(),
        msgs: [],
      });
    act(`${S.me} let ${C.name} and ${P.name} message each other`);
    toast(t('Connected'), t('{a} and {b} can now message each other.', { a: C.name, b: P.name }));
  } catch (e) {
    if (b) b.disabled = false;
    toast(t('That did not work'), e.message);
  }
  save();
  render();
}
// When a child is one of the two, a parent or guardian agrees to the children's notice first.
function famKidForm(P) {
  const kid = isKid(C) ? C : P,
    other = kid === C ? P : C;
  openM(`<h2>${esc(t('Let {a} and {b} message each other?', { a: kid.name, b: other.name }))}</h2><form id="fFk">
  <p>${esc(t('{kid} will be able to send {other} quick messages, and type messages only if typing is on for {kid}. Nobody else can message {kid}. You and {kid}’s care team can read the whole conversation, and turning it off deletes it. Messages are removed automatically after 90 days.', { kid: kid.name, other: other.name }))}</p>
  <div class="agree"><label class="chk"><input type="checkbox" id="fFkC" required><span>${esc(t("I'm this child's parent or legal guardian. I've read the children's privacy notice and agree to Footbridge keeping these messages, as it describes."))} <a href="/privacy#children" target="_blank" rel="noopener">${esc(t("Children's privacy notice"))}</a></span></label></div>
  <div class="acts"><button type="button" data-a="close">Cancel</button><button class="pri">${esc(t('Connect them'))}</button></div></form>`);
  document.getElementById('fFk').onsubmit = e => {
    e.preventDefault();
    kid.famConsent = { by: S.me, at: Date.now(), version: CHILD_CONSENT_VERSION, with: other.name };
    LIVE?.childConsent?.();
    closeM();
    famConnect(P, null);
  };
}
