// Health log (blood pressure, blood sugar, weight), allergies on the Medications tab,
// and the printable medicine and allergy list.
//
// Readings live in the care section with allergies and contacts (see SECTION_FIELDS in
// api.js), so view-only team members never receive them. Activity entries say that a
// reading was added but never include the numbers, because everyone on the team sees activity.
const VK = {
  bp: { label: 'Blood pressure', unit: 'mmHg' },
  sugar: { label: 'Blood sugar', unit: 'mg/dL' },
  weight: { label: 'Weight', unit: 'lb' },
};
const VWHEN = ['Fasting', 'Before a meal', 'After a meal', 'Bedtime'];
// Plausible limits catch typos (an extra zero, numbers swapped), not health judgments.
const VLIM = {
  bp: [
    [50, 260],
    [30, 160],
  ],
  sugar: [[20, 600]],
  weight: [[20, 700]],
};
const vitalsOf = (k, p = C) => (p.vitals || []).filter(v => v.kind === k).sort((a, b) => b.ts - a.ts);
const vFmt = v => (v.kind === 'bp' ? `${v.a}/${v.b}` : String(v.a));
const vWhen = ts =>
  new Date(ts).toLocaleString(LOC(), {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

// A small trend line of the last readings, oldest on the left. Decorative: the list beside it has the numbers.
function vSpark(list) {
  const pts = list.slice(0, 10).reverse();
  if (pts.length < 2) return '';
  const series = pts[0].kind === 'bp' ? [pts.map(v => v.a), pts.map(v => v.b)] : [pts.map(v => v.a)];
  const all = series.flat(),
    lo = Math.min(...all),
    hi = Math.max(...all),
    span = hi - lo || 1,
    W = 140,
    H = 40;
  const line = s =>
    s
      .map(
        (y, i) =>
          `${((i / (s.length - 1)) * (W - 8) + 4).toFixed(1)},${(H - 4 - ((y - lo) / span) * (H - 8)).toFixed(1)}`,
      )
      .join(' ');
  return `<svg class="vspark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${series
    .map(
      (s, i) =>
        `<polyline points="${line(s)}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" opacity="${i ? 0.55 : 1}"/>`,
    )
    .join('')}</svg>`;
}

function allergyCard() {
  if (!canSee('care')) return '';
  return `<div class="card allergy" style="margin-bottom:18px"><label for="medAl"><h2 style="margin:0 0 4px">Allergies</h2></label>
  <p class="muted" style="margin:0 0 8px;font-size:var(--fs-sm)">Also printed on the medicine list and the Emergency sheet. Saves as you type.</p>
  <textarea id="medAl" data-info="Allergies" rows="2" placeholder="${esc(t('Penicillin (rash), shellfish'))}">${esc(C.info?.Allergies || '')}</textarea></div>`;
}

function healthCard() {
  if (!canSee('care')) return '';
  const k = HS.kind;
  const sections = Object.keys(VK)
    .map(kind => {
      const list = vitalsOf(kind);
      if (!list.length) return '';
      const last = list[0];
      return `<section class="vsec" aria-labelledby="vh-${kind}"><div class="vtop"><div><h3 id="vh-${kind}">${t(VK[kind].label)}</h3>
      <p class="vlast"><b>${vFmt(last)}</b> <span class="muted">${VK[kind].unit}</span></p>
      <p class="muted vmeta">${esc(vWhen(last.ts))}${last.when ? ' · ' + esc(t(last.when)) : ''}${last.by ? ' · ' + esc(last.by) : ''}</p></div>${vSpark(list)}</div>
      <ul class="vlist">${list
        .slice(0, layout() === 'advanced' ? 10 : 4)
        .map(
          v =>
            `<li><span><b>${vFmt(v)}</b> <span class="muted">${esc(vWhen(v.ts))}${v.when ? ' · ' + esc(t(v.when)) : ''}${v.note ? ' · ' + esc(v.note) : ''}</span></span><button class="ghost vdel" data-a="vDel" data-id="${esc(v.id)}" aria-label="${esc(t('Remove reading {v} from {when}', { v: vFmt(v), when: vWhen(v.ts) }))}">Remove</button></li>`,
        )
        .join('')}</ul></section>`;
    })
    .join('');
  return `<div class="card health" style="margin-bottom:18px"><h2 id="hlH">Health log</h2>
  <p class="muted" style="margin-top:-6px;font-size:var(--fs-sm)">${isSelf() ? esc(t("Blood pressure, blood sugar and weight, for you and your doctor. Footbridge doesn't judge readings: ask your doctor which numbers to watch for.")) : `Blood pressure, blood sugar and weight, for the care team and the doctor. Footbridge doesn't judge readings: ask ${esc(C.name)}'s doctor which numbers to watch for.`}</p>
  ${sections || `<p class="muted">No readings yet.</p>`}
  <form class="vform" data-vform aria-labelledby="hlAdd"><h3 id="hlAdd">Add a reading</h3>
  <div class="two"><div><label for="vK">Type</label><select id="vK">${Object.keys(VK)
    .map(x => `<option value="${x}"${x === k ? ' selected' : ''}>${t(VK[x].label)}</option>`)
    .join('')}</select></div>
  <div><label for="vT">When</label><input id="vT" type="datetime-local" value="${nowLocal()}"></div></div>
  <div class="two">${
    k === 'bp'
      ? `<div><label for="vA">Top number (systolic)</label><input id="vA" inputmode="numeric" autocomplete="off"></div><div><label for="vB">Bottom number (diastolic)</label><input id="vB" inputmode="numeric" autocomplete="off"></div>`
      : `<div><label for="vA">${k === 'sugar' ? 'Blood sugar (mg/dL)' : 'Weight (lb)'}</label><input id="vA" inputmode="decimal" autocomplete="off"></div>${
          k === 'sugar'
            ? `<div><label for="vW">Taken</label><select id="vW"><option value="">Not sure</option>${VWHEN.map(w => `<option value="${w}">${t(w)}</option>`).join('')}</select></div>`
            : '<div></div>'
        }`
  }</div>
  <label for="vN">Note (optional)</label><input id="vN" placeholder="${esc(t('Felt dizzy, after a walk, new cuff…'))}">
  <p class="verr" id="vErr" role="alert"></p>
  <div class="acts" style="margin-top:10px"><button class="pri" data-a="vAdd">Add reading</button></div></form></div>`;
}
const HS = { kind: 'bp' };
const nowLocal = () => {
  const d = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4);
  return d.toISOString().slice(0, 16);
};

// The latest reading of each kind, for the printed sheets.
function readingsHTML(p = C) {
  const rows = Object.keys(VK)
    .map(k => {
      const list = vitalsOf(k, p).filter(v => v.ts > Date.now() - 30 * 864e5);
      if (!list.length) return '';
      const recent = list.slice(0, 5);
      return `<tr><td><b>${t(VK[k].label)}</b></td><td>${recent.map(v => `${vFmt(v)} <span class="shsmall">(${esc(new Date(v.ts).toLocaleDateString(LOC(), { month: 'short', day: 'numeric' }))}${v.when ? ', ' + esc(t(v.when).toLowerCase()) : ''})</span>`).join(' · ')}</td><td>${VK[k].unit}</td></tr>`;
    })
    .join('');
  return rows
    ? `<table class="shtab"><thead><tr><th scope="col">${t('Reading')}</th><th scope="col">${t('Most recent first')}</th><th scope="col">${t('Unit')}</th></tr></thead><tbody>${rows}</tbody></table>`
    : '';
}

function medListHTML(p = C) {
  const pharm = p.contacts.filter(c => /pharm/i.test(c.role || '') && c.phone);
  return `<div class="sheet">${sheetHead(t('Medicine and allergy list'), p)}
  <div class="shrow"><section class="shsec shalert"><h3>${t('Allergies')}</h3><p><b>${lines(infoOf('Allergies', p) || t('None known'))}</b></p></section>
  ${shSec(t('Conditions'), infoOf('Conditions', p) ? `<p>${lines(infoOf('Conditions', p))}</p>` : '')}</div>
  ${shSec(t('Current medicines'), medRows(p))}
  <div class="shrow">${shSec(t('Doctors'), infoOf('Doctors', p) ? `<p>${lines(infoOf('Doctors', p))}</p>` : '')}${shSec(
    t('Pharmacy'),
    pharm.length ? `<ul>${pharm.map(c => `<li><b>${esc(c.name)}</b>: ${esc(c.phone)}</li>`).join('')}</ul>` : '',
  )}</div>
  ${shSec(t('Recent readings'), readingsHTML(p))}
  <p class="shfoot">${t('Bring this to every appointment, pharmacy visit and hospital trip. Print a fresh copy whenever medicines change.')}</p></div>`;
}

function vAdd() {
  const k = document.getElementById('vK').value,
    err = document.getElementById('vErr'),
    num = id => {
      const s = (document.getElementById(id)?.value || '').trim();
      return s === '' ? NaN : Number(s);
    },
    a = num('vA'),
    b = k === 'bp' ? num('vB') : null,
    when = k === 'sugar' ? document.getElementById('vW').value : '',
    ts = Date.parse(document.getElementById('vT').value) || Date.now();
  const bad = (v, [lo, hi]) => !Number.isFinite(v) || v < lo || v > hi;
  let msg = '';
  if (bad(a, VLIM[k][0]) || (k === 'bp' && bad(b, VLIM.bp[1])))
    msg =
      k === 'bp'
        ? t('Enter both numbers, like 128 over 82.')
        : t('Enter a number between {lo} and {hi}.', { lo: VLIM[k][0][0], hi: VLIM[k][0][1] });
  else if (k === 'bp' && b >= a) msg = t('The top number is usually the bigger one. Check the order.');
  else if (ts > Date.now() + 5 * 6e4) msg = t("That time hasn't happened yet.");
  if (msg) {
    err.textContent = msg;
    document.getElementById(bad(a, VLIM[k][0]) ? 'vA' : 'vB')?.focus();
    return;
  }
  const v = { id: uid(), kind: k, a: k === 'weight' ? Math.round(a * 10) / 10 : Math.round(a), ts, by: S.me };
  if (k === 'bp') v.b = Math.round(b);
  if (when) v.when = when;
  const note = document.getElementById('vN').value.trim();
  if (note) v.note = note.slice(0, 200);
  (C.vitals ??= []).push(v);
  act(`${S.me} added a health reading`);
  render();
  toast(t('Reading added'), `${t(VK[k].label)}: ${vFmt(v)} ${VK[k].unit}`);
  document.getElementById('hlH')?.scrollIntoView({ block: 'start' });
}

const HX = {
  vAdd,
  vDel: b => removeWithUndo('vitals', v => v.id === b.dataset.id, t('reading')),
  shMeds: () => openSheet('meds'),
};
document.addEventListener(
  'click',
  e => {
    const b = e.target.closest('[data-a]');
    if (b && HX[b.dataset.a]) {
      e.preventDefault();
      e.stopImmediatePropagation();
      HX[b.dataset.a](b);
    }
  },
  true,
);
document.addEventListener('submit', e => {
  if (e.target.matches('[data-vform]')) {
    e.preventDefault();
    vAdd();
  }
});
// Switching the reading type swaps the number fields, keeping anything typed in the shared ones.
document.addEventListener('change', e => {
  if (e.target.id !== 'vK') return;
  const keep = { vT: document.getElementById('vT')?.value, vN: document.getElementById('vN')?.value };
  HS.kind = e.target.value;
  render();
  Object.entries(keep).forEach(([id, v]) => {
    const el = document.getElementById(id);
    if (el && v != null) el.value = v;
  });
  document.getElementById('vK')?.focus();
});
