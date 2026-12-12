// Language support. English is written directly in the templates; when Spanish is
// chosen, this file translates interface text as it appears on the page, using the
// dictionary in js/es.js (loaded just before this file) (exact phrases plus patterns for sentences with names and numbers).
// What people type (names, notes, messages) is left alone unless it exactly matches a phrase.
// Plain script: shares top-level names with the other files in js/ui, loaded in order by index.html.
// Settings saved under the app's earlier name ("bb-" keys) carry over once to the "fb-" keys.
try {
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k?.startsWith('bb-') && localStorage.getItem('fb-' + k.slice(3)) === null)
      localStorage.setItem('fb-' + k.slice(3), localStorage.getItem(k));
  }
} catch (e) {}
let LANG = 'en';
try {
  LANG = localStorage.getItem('fb-lang') || ((navigator.language || '').toLowerCase().startsWith('es') ? 'es' : 'en');
} catch (e) {}
if (LANG !== 'es') LANG = 'en';
document.documentElement.lang = LANG;
const LOC = () => (LANG === 'es' ? 'es-US' : 'en-US');

// Translate one string. Used by code (t('Save')) and by the page translator below.
function t(s, vars) {
  let r = s;
  if (LANG === 'es' && window.ES_DICT) {
    const d = window.ES_DICT;
    if (Object.prototype.hasOwnProperty.call(d.exact, s)) r = d.exact[s];
    else {
      let hit = false;
      for (const [re, out] of d.patterns) {
        const m = s.match(re);
        if (m) {
          r = typeof out === 'function' ? out(...m) : s.replace(re, out);
          hit = true;
          break;
        }
      }
      // "0 of 5 doses taken · " → translate the words, keep the separators around them
      if (!hit) {
        const m = s.match(/^([\s·:,—\-]*)(.*?)([\s·:,—\-]*)$/);
        if (m && m[2] && m[2] !== s) {
          const c = t(m[2]);
          if (c !== m[2]) r = m[1] + c + m[3];
        }
      }
    }
  }
  if (vars) r = r.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
  return r;
}

const I18N_ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
function trText(node) {
  const raw = node.nodeValue,
    s = raw.trim();
  if (!s || !/[A-Za-z]/.test(s)) return;
  const out = t(s);
  if (out !== s) node.nodeValue = raw.replace(s, out);
}
function trEl(el) {
  if (el.nodeType === 3) return trText(el);
  if (el.nodeType !== 1 || el.closest('[data-noi18n],script,style,svg')) return;
  for (const a of I18N_ATTRS) {
    const v = el.getAttribute(a);
    if (v) {
      const o = t(v);
      if (o !== v) el.setAttribute(a, o);
    }
  }
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: n =>
      n.nodeType === 1 && n.matches('script,style,svg,[data-noi18n]')
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  let n;
  while ((n = w.nextNode())) {
    if (n.nodeType === 3) trText(n);
    else
      for (const a of I18N_ATTRS) {
        const v = n.getAttribute(a);
        if (v) {
          const o = t(v);
          if (o !== v) n.setAttribute(a, o);
        }
      }
  }
}
let i18nBusy = false;
function i18nStart() {
  if (LANG !== 'es') return;
  const run = muts => {
    if (i18nBusy) return;
    i18nBusy = true;
    try {
      if (!muts) trEl(document.body);
      else
        for (const m of muts) {
          if (m.type === 'characterData') trText(m.target);
          else if (m.type === 'attributes') trEl(m.target.nodeType === 1 ? m.target : m.target.parentNode);
          else m.addedNodes.forEach(trEl);
        }
      const tt = t(document.title);
      if (tt !== document.title) document.title = tt;
    } finally {
      i18nBusy = false;
    }
  };
  run();
  new MutationObserver(run).observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: I18N_ATTRS,
  });
}
if (document.body) i18nStart();
else addEventListener('DOMContentLoaded', i18nStart);
function setLang(l) {
  try {
    localStorage.setItem('fb-lang', l);
  } catch (e) {}
  location.reload();
}

// Display preferences for this device: text size, contrast, light/dark.
const DISP_KEY = 'fb-display';
function dispGet() {
  try {
    return JSON.parse(localStorage.getItem(DISP_KEY)) || {};
  } catch (e) {
    return {};
  }
}
function dispApply(d = dispGet()) {
  const r = document.documentElement;
  d.text && d.text !== 'md' ? (r.dataset.text = d.text) : delete r.dataset.text;
  d.contrast ? (r.dataset.contrast = d.contrast) : delete r.dataset.contrast;
  d.theme && d.theme !== 'auto' ? (r.dataset.theme = d.theme) : delete r.dataset.theme;
  d.cvd === 'on' ? (r.dataset.cvd = 'on') : delete r.dataset.cvd;
}
function dispSet(k, v) {
  const d = dispGet();
  d[k] = v;
  try {
    localStorage.setItem(DISP_KEY, JSON.stringify(d));
  } catch (e) {}
  dispApply(d);
}
dispApply();
