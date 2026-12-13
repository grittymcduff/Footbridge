// Connect MyChart (Epic, SMART on FHIR). The person signs in to MyChart (their own, or a caregiver's
// proxy access), and this device reads the medicine list and allergies straight from the health system.
// Nothing is added until a caregiver reviews it. The MyChart sign-in token lives only in this page's
// memory and is dropped as soon as the records are read; Footbridge's server never sees the records.
// Plain script: shares top-level names with the other files in js/ui, loaded in order by index.html.
const MC_KEY = 'fb-mychart',
  MC_SANDBOX = 'https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4/',
  MC_SCOPE = 'launch/patient patient/Patient.read patient/MedicationRequest.read patient/AllergyIntolerance.read';
const mcRedirect = () => location.origin + '/mychart/callback';
// Coming back from MyChart: keep the code in memory and tidy the address bar before the app starts.
let mcReturn = null,
  mcBusy = false;
if (location.pathname === '/mychart/callback') {
  const q = new URLSearchParams(location.search);
  mcReturn = { code: q.get('code'), state: q.get('state'), error: q.get('error_description') || q.get('error') };
  history.replaceState(null, '', '/');
}
const mcB64 = buf =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const mcRand = n => mcB64(crypto.getRandomValues(new Uint8Array(n)));

async function mychartForm() {
  let cfg = {};
  try {
    cfg = await (await fetch('/api/config')).json();
  } catch (e) {}
  const live = !!cfg.mychart?.live;
  openM(`<h2>${esc(t("Connect {name}'s MyChart", { name: C.name }))}</h2>
  <p>${esc(t('You sign in to MyChart: theirs, or your own if you have proxy access to their account. This device then reads their medicine list and allergies directly from MyChart, and you choose what to add.'))}</p>
  <p class="muted" style="font-size:var(--fs-sm)">${esc(t("Footbridge doesn't keep the MyChart sign-in, and the records go only to this device, encrypted like everything else."))}</p>
  ${
    live
      ? `<label for="mcQ">${esc(t('Their health system'))}</label><input id="mcQ" autocomplete="off" placeholder="${esc(t('Hartford HealthCare'))}"><div id="mcList" class="mclist" role="list"></div>`
      : `<div class="soonb"><span class="soont">${esc(t('Testing'))}</span><span>${esc(t("MyChart connections are still being tested with Epic. For now this connects to Epic's test system with sample patients, not a real health system."))}</span></div>`
  }
  <p class="verr" id="mcErr" role="alert"></p>
  <div class="acts"><button type="button" data-a="close">${esc(t('Cancel'))}</button>${live ? '' : `<button type="button" class="pri" id="mcTry">${esc(t('Try with sample patients'))}</button>`}</div>`);
  const err = m => (document.getElementById('mcErr').textContent = m);
  document
    .getElementById('mcTry')
    ?.addEventListener('click', () => mychartStart(MC_SANDBOX, "Epic's test system").catch(e => err(e.message)));
  const q = document.getElementById('mcQ');
  if (!q) return;
  let timer;
  q.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const box = document.getElementById('mcList');
      if (q.value.trim().length < 2) return (box.innerHTML = '');
      try {
        const { orgs } = await (await fetch('/api/mychart/orgs?q=' + encodeURIComponent(q.value.trim()))).json();
        box.innerHTML = orgs.length
          ? orgs
              .map(
                (o, i) => `<button type="button" class="ghost" role="listitem" data-i="${i}">${esc(o.name)}</button>`,
              )
              .join('')
          : `<p class="muted">${esc(t('No match. Try the name on their MyChart sign-in page.'))}</p>`;
        box
          .querySelectorAll('[data-i]')
          .forEach(b =>
            b.addEventListener('click', () =>
              mychartStart(orgs[b.dataset.i].base, orgs[b.dataset.i].name).catch(e => err(e.message)),
            ),
          );
      } catch (e) {
        err(t("Couldn't load the list of health systems. Try again in a minute."));
      }
    }, 250);
  });
  q.focus();
}

// Sends the browser to MyChart's sign-in page (OAuth 2 with PKCE; no secret is ever needed).
async function mychartStart(base, org) {
  const r = await fetch('/api/mychart/auth?base=' + encodeURIComponent(base));
  if (!r.ok) throw new Error(t("Couldn't reach that health system. Try again in a minute."));
  const a = await r.json(),
    verifier = mcRand(48),
    state = mcRand(16),
    challenge = mcB64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  sessionStorage.setItem(
    MC_KEY,
    JSON.stringify({
      state,
      verifier,
      token: a.token,
      base: a.base,
      clientId: a.clientId,
      person: C.id,
      org,
      at: Date.now(),
    }),
  );
  const u = new URL(a.authorize);
  Object.entries({
    response_type: 'code',
    client_id: a.clientId,
    redirect_uri: mcRedirect(),
    scope: MC_SCOPE,
    state,
    aud: a.base,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }).forEach(([k, v]) => u.searchParams.set(k, v));
  location.assign(u.href);
}

// After a render: if we just came back from MyChart and the care info is unlocked, finish connecting.
async function mychartResume() {
  if (!mcReturn || mcBusy || !LIVE || !S?.people?.length) return;
  let st = null;
  try {
    st = JSON.parse(sessionStorage.getItem(MC_KEY));
  } catch (e) {}
  const ret = mcReturn;
  mcReturn = null;
  sessionStorage.removeItem(MC_KEY);
  const fail = msg => toast(t("MyChart didn't connect"), msg || t('Please try again.'));
  if (!st || !ret.state || ret.state !== st.state || Date.now() - st.at > 15 * 60e3) return fail();
  if (ret.error || !ret.code) return fail(ret.error);
  const p = S.people.find(x => x.id === st.person);
  if (!p) return fail();
  mcBusy = true;
  if (S.cur !== p.id) {
    S.cur = p.id;
    render();
  }
  openM(`<h2>${esc(t('Reading MyChart…'))}</h2><p class="muted">${esc(t('This takes a few seconds.'))}</p>`);
  try {
    const tr = await fetch(st.token, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: ret.code,
        redirect_uri: mcRedirect(),
        client_id: st.clientId,
        code_verifier: st.verifier,
      }),
    });
    if (!tr.ok) throw new Error('token ' + tr.status);
    const tok = await tr.json(),
      pid = tok.patient;
    if (!tok.access_token || !pid) throw new Error('no patient');
    const get = async path => {
      const r = await fetch(st.base + path, {
        headers: { authorization: 'Bearer ' + tok.access_token, accept: 'application/fhir+json' },
      });
      if (!r.ok) throw new Error(path + ' ' + r.status);
      return r.json();
    };
    const id = encodeURIComponent(pid);
    const [pt, mr, al] = await Promise.all([
      get('Patient/' + id),
      get('MedicationRequest?patient=' + id + '&status=active'),
      get('AllergyIntolerance?patient=' + id + '&clinical-status=active'),
    ]);
    // The token goes out of scope here and is never saved.
    const d = mcParse(pt, mr, al),
      link = { org: st.org, base: st.base, patient: pid };
    const linkedElsewhere = p.mychart?.patient && p.mychart.base === st.base && p.mychart.patient !== pid;
    if (linkedElsewhere || mcSame(d.patient, p) === 'no') return mychartMismatch(p, st, link, d, linkedElsewhere);
    mychartReview(p, link, d);
  } catch (e) {
    console.warn('MyChart', e);
    closeM();
    fail(t("MyChart didn't share the records. Please try again."));
  } finally {
    mcBusy = false;
  }
}

// FHIR → the few things Footbridge keeps.
function mcParse(pt, mr, al) {
  const res = b => (b.entry || []).map(e => e.resource).filter(Boolean);
  const txt = c => c?.text || c?.coding?.find(x => x.display)?.display || '';
  const nm = pt.name?.find(n => n.use === 'official') || pt.name?.[0] || {};
  const patient = {
    name: nm.text || [...(nm.given || []), nm.family].filter(Boolean).join(' '),
    born: pt.birthDate || '',
  };
  const meds = res(mr)
    .filter(x => x.resourceType === 'MedicationRequest')
    .map(x => ({
      name: (txt(x.medicationCodeableConcept) || x.medicationReference?.display || '').trim(),
      how: (x.dosageInstruction?.[0]?.text || x.dosageInstruction?.[0]?.patientInstruction || '').trim(),
      why: txt(x.reasonCode?.[0]).trim(),
    }))
    .filter(x => x.name);
  const allergies = res(al)
    .filter(x => x.resourceType === 'AllergyIntolerance')
    .map(x => {
      const what = txt(x.code).trim(),
        how = txt(x.reaction?.[0]?.manifestation?.[0]).trim();
      return how ? `${what} (${how.toLowerCase()})` : what;
    })
    .filter(x => x && !/^no known/i.test(x));
  const uniq = a =>
    a.filter((x, i) => a.findIndex(y => (y.name || y).toLowerCase() === (x.name || x).toLowerCase()) === i);
  return { patient, meds: uniq(meds), allergies: uniq(allergies) };
}

// Is this MyChart record the person whose profile it's going on? 'yes', 'no' or 'maybe' (can't tell).
// A parent with proxy access picks whose record to share on MyChart's own screen, so it may not be.
const mcWords = s =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z\s'-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
// The birth date on a profile, from Care info's "Date of birth" (free text, e.g. "March 14, 1944"), as YYYY-MM-DD.
function mcBorn(p) {
  const raw = p.info?.['Date of birth'] || '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const d = raw && new Date(raw);
  return d && !isNaN(d) ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : '';
}
function mcSame(rec, p) {
  const pBorn = mcBorn(p);
  if (rec.born && pBorn && rec.born !== pBorn) return 'no';
  const a = mcWords(rec.name),
    b = mcWords(p.full || p.name);
  const bornOk = !!(rec.born && pBorn);
  if (!a.length || !b.length) return bornOk ? 'yes' : 'maybe';
  const family = b.includes(a[a.length - 1]),
    first = b.includes(a[0]);
  if (family && first) return 'yes';
  if (!a.some(w => b.includes(w))) return bornOk ? 'maybe' : 'no';
  return bornOk ? 'yes' : 'maybe';
}
function mychartMismatch(p, st, link, d, linkedElsewhere) {
  const born = d.patient.born
    ? new Date(d.patient.born + 'T12:00').toLocaleDateString(LOC(), { dateStyle: 'medium' })
    : '';
  const other = S.people.find(
    q =>
      q !== p &&
      mcSame(d.patient, q) === 'yes' &&
      !(q.mychart?.patient && q.mychart.base === link.base && q.mychart.patient !== link.patient),
  );
  const looksLikeMe = !other && !selfProfile() && mcSame(d.patient, { full: S.me }) !== 'no';
  openM(`<h2>${esc(t('This record is for someone else'))}</h2>
  <p>${esc(born ? t('MyChart sent the record for {name}, born {date}.', { name: d.patient.name, date: born }) : t('MyChart sent the record for {name}.', { name: d.patient.name }))} ${esc(linkedElsewhere ? t("{name}'s profile is already linked to a different MyChart record.", { name: p.full }) : t("That doesn't look like {name}.", { name: p.full }))}</p>
  <p class="muted" style="font-size:var(--fs-sm)">${esc(t('If your MyChart has more than one person in it, MyChart asks whose record to share. Choose again and pick the right person.'))}</p>
  ${looksLikeMe ? `<p class="muted" style="font-size:var(--fs-sm)">${esc(t('If this is your own record: add yourself with "+ Add someone" and "Myself", then connect MyChart there.'))}</p>` : ''}
  <div class="acts" style="flex-wrap:wrap">${other ? `<button class="pri" id="mcOther">${esc(t("Add it to {name}'s profile", { name: other.full }))}</button>` : ''}<button class="${other ? '' : 'pri'}" id="mcAgain">${esc(t('Choose again in MyChart'))}</button><button class="ghost" id="mcAnyway">${esc(t("It's {name}'s, continue", { name: p.name }))}</button><button class="ghost" data-a="close">${esc(t('Cancel'))}</button></div>`);
  document.getElementById('mcOther')?.addEventListener('click', () => {
    S.cur = other.id;
    C = other;
    render();
    mychartReview(other, link, d);
  });
  document.getElementById('mcAgain').addEventListener('click', () => {
    S.cur = p.id;
    C = p;
    mychartStart(st.base, st.org).catch(e => toast(t("MyChart didn't connect"), e.message));
  });
  document.getElementById('mcAnyway').addEventListener('click', () => mychartReview(p, link, d));
}

function mychartReview(p, link, d) {
  const have = new Set(p.meds.map(m => m.name.toLowerCase().split(/\s+/)[0]));
  const hasMed = m => have.has(m.name.toLowerCase().split(/\s+/)[0]);
  const curAl = (p.info?.Allergies || '').toLowerCase();
  const hasAl = a => curAl.includes(a.toLowerCase().split(' (')[0]);
  const born = d.patient.born
    ? new Date(d.patient.born + 'T12:00').toLocaleDateString(LOC(), { dateStyle: 'medium' })
    : '';
  const row = (kind, i, label, sub, on, note) =>
    `<label class="chk mcrow"><input type="checkbox" data-k="${kind}" data-i="${i}" ${on ? 'checked' : ''}><span><b>${esc(label)}</b>${sub ? `<br><span class="muted">${esc(sub)}</span>` : ''}${note ? `<br><span class="muted">${esc(note)}</span>` : ''}</span></label>`;
  openM(`<h2>${esc(t('From MyChart'))}</h2>
  <p>${esc(born ? t('This record is for {name}, born {date}.', { name: d.patient.name, date: born }) : t('This record is for {name}.', { name: d.patient.name }))} ${esc(t('Check that this is {name} before adding anything.', { name: p.full }))}</p>
  <form id="fMc">
  <h3>${esc(t('Medicines'))}</h3>${d.meds.length ? d.meds.map((m, i) => row('m', i, m.name, [m.how, m.why].filter(Boolean).join(' · '), !hasMed(m), hasMed(m) ? t('Already on the list') : '')).join('') : `<p class="muted">${esc(t('No active medicines in MyChart.'))}</p>`}
  <h3 style="margin-top:14px">${esc(t('Allergies'))}</h3>${d.allergies.length ? d.allergies.map((a, i) => row('a', i, a, '', !hasAl(a), hasAl(a) ? t('Already on the list') : '')).join('') : `<p class="muted">${esc(t('No allergies listed in MyChart.'))}</p>`}
  <p class="muted" style="font-size:var(--fs-sm)">${esc(t('Medicines come in without reminder times. Add times on the Medications tab to start reminders.'))}</p>
  <div class="acts"><button type="button" data-a="close">${esc(t('Cancel'))}</button><button class="pri">${esc(t('Add selected'))}</button></div></form>`);
  document.getElementById('fMc').onsubmit = e => {
    e.preventDefault();
    const picked = k => [...e.target.querySelectorAll(`input[data-k="${k}"]:checked`)].map(x => +x.dataset.i);
    const ms = picked('m').map(i => d.meds[i]),
      as = picked('a').map(i => d.allergies[i]);
    ms.forEach(m =>
      p.meds.push({
        id: uid(),
        name: m.name,
        dose: '',
        purpose: m.why,
        times: [],
        note: m.how,
        left: 30,
        perDay: 1,
        src: 'mychart',
      }),
    );
    if (as.length) {
      p.info ??= blankInfo();
      const cur = (p.info.Allergies || '').trim();
      p.info.Allergies = /^(none known)?$/i.test(cur) ? as.join(', ') : cur + ', ' + as.join(', ');
    }
    p.mychart = { ...link, at: Date.now() }; // remembers which MyChart record this profile is tied to
    if (d.patient.born && !(p.info ??= blankInfo())['Date of birth'])
      p.info['Date of birth'] = new Date(d.patient.born + 'T12:00').toLocaleDateString('en-US', { dateStyle: 'long' });
    act(`${S.me} brought in ${ms.length} medicines and ${as.length} allergies from MyChart`);
    closeM();
    tab = ms.length ? 'meds' : tab;
    render();
    toast(t('Added from MyChart'), ms.length ? t('Add reminder times on the Medications tab.') : '');
  };
}
