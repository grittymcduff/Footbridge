# Spanish coverage: opens every screen of the demo in Spanish and fails on any
# interface text still in English. Run `npm run dev` first, then: python3 scripts/i18n_test.py
#
# How "still in English" is decided, without a dictionary download: a text counts as
# English if it is itself an English phrase from js/es.js, or if it contains a word that
# appears in the English side of js/es.js but never in the Spanish side.
# Names and sample notes that are meant to stay as typed are listed in scripts/i18n-allow.txt;
# they are taken out of a text before it is checked.
# Add the translation to js/es.js when this fails; add to the allow list only for
# things people type (names, notes, sample data).
import pathlib, sys
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8787"
ALLOW = {l.rstrip('\n') for l in (pathlib.Path(__file__).parent / "i18n-allow.txt").read_text().splitlines() if l.strip() and not l.startswith("#")}

COLLECT = r"""(allow) => {
  const d = window.ES_DICT, words = s => (s.toLowerCase().match(/[a-z']{3,}/g) || []);
  if (!window.__enOnly) {
    const en = new Set(), es = new Set();
    Object.keys(d.exact).forEach(k => words(k).forEach(w => en.add(w)));
    Object.values(d.exact).forEach(v => typeof v === 'string' && words(v).forEach(w => es.add(w)));
    window.__enOnly = new Set([...en].filter(w => !es.has(w)));
  }
  const out = new Set(), check = s => {
    s = (s || '').replace(/\s+/g, ' ').trim();
    for (const a of allow) s = s.split(a).join(' ');
    if (!s || !/[A-Za-z]/.test(s)) return;
    if (Object.prototype.hasOwnProperty.call(d.exact, s) && d.exact[s] !== s) out.add(s);
    else if (words(s).some(w => window.__enOnly.has(w))) out.add(s);
  };
  const skip = n => n.closest && n.closest('[data-noi18n],script,style,svg,textarea,#printArea');
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n;
  while ((n = w.nextNode())) {
    if (n.nodeType === 3) { if (!skip(n.parentElement)) check(n.nodeValue); }
    else if (!skip(n)) for (const a of ['placeholder', 'aria-label', 'title', 'alt']) check(n.getAttribute(a));
  }
  return [...out];
}"""

found = {}
errors = []
def crawl(p, hour):
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 1200, "height": 900})
    import datetime
    ctx.clock.install(time=datetime.datetime.now().replace(hour=hour, minute=40))
    ctx.add_init_script("try{localStorage.setItem('fb-lang','es')}catch(e){}")
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(BASE + "/demo"); pg.wait_for_timeout(1500)
    pg.evaluate("""() => { const p = blankPerson(S.me, S.me, 'Me'); p.kind = 'self'; p.meds.push({ id: 'sm1', name: 'Atorvastatin', dose: '20 mg', times: ['21:00'], days: [0,1,2,3,4,5,6], left: 30, perDay: 1, note: '' }); S.people.push(p); render(); }""")  # a Myself profile, for the self-care screens

    def grab(where):
        pg.wait_for_timeout(250)
        for s in pg.evaluate(COLLECT, sorted(ALLOW, key=len, reverse=True)):
            found.setdefault(s, f"{hour}:40 · {where}")

    def close_modal():
        if pg.is_visible('#mBox [data-a="close"]'): pg.click('#mBox [data-a="close"]')
        elif pg.is_visible('#mBox'): pg.keyboard.press("Escape")
        pg.wait_for_timeout(150)

    people = pg.eval_on_selector_all("#selP option", "os => os.map(o => o.value)")
    for pid in people:
        pg.select_option("#selP", pid); pg.wait_for_timeout(300)
        name = pg.eval_on_selector("#selP", "s => s.selectedOptions[0].textContent")
        for tab in pg.eval_on_selector_all(".nav [data-tab]", "bs => bs.filter(b => !b.hidden).map(b => b.dataset.tab)"):
            pg.evaluate(f"() => {{ tab = '{tab}'; render(); }}")
            grab(f"{name} · {tab}")
            if tab == "meds" and pg.query_selector("#vK"):  # the health log's other reading types
                for k in ["sugar", "weight"]:
                    pg.select_option("#vK", k); grab(f"{name} · health log ({k})")
                pg.evaluate("() => { HS.kind = 'bp'; render(); }")
        for a in ["newAppt", "newEvent", "newMed", "newChore", "newGoal", "display", "tabMore", "tabOrder", "shMeds", "hoNew", "kidTypeOn"]:
            if pg.evaluate(f"() => typeof TX !== 'undefined' && !!TX['{a}'] || typeof HX !== 'undefined' && !!HX['{a}'] || !!document.querySelector('[data-a={a}]')"):
                btn = pg.query_selector(f'[data-a="{a}"]')
                try:
                    if btn and btn.is_visible(): btn.click()
                    else: pg.evaluate(f"() => TX['{a}'] && TX['{a}']()")
                except Exception: continue
                if pg.is_visible("#mBox"): grab(f"{name} · {a} form"); close_modal()
        if pg.evaluate("() => (C.handoffs || []).length > 0"):  # each caregiver handoff, opened
            for hid in pg.evaluate("() => C.handoffs.map(h => h.id)"):
                pg.evaluate(f"() => hoView('{hid}')"); grab(f"{name} · handoff {hid}"); close_modal()
        if not pg.is_visible("#vP"): continue  # your own profile has no separate view
        pg.click("#vP"); pg.wait_for_timeout(400); grab(f"{name} · their view")
        if pg.query_selector("#parent .kcustb"):  # a child: the Customize sheet and each big theme
            pg.click("#parent .kcustb"); grab(f"{name} · customize"); close_modal()
            for sk in pg.evaluate("() => Object.keys(KSKINS)"):
                pg.evaluate(f"() => {{ (C.look ??= {{}}).skin = '{sk}'; render(); }}"); grab(f"{name} · theme {sk}")
                pg.evaluate("() => custForm()"); grab(f"{name} · customize ({sk})"); close_modal()
            pg.evaluate("() => { C.look.skin = ''; render(); }")
        pg.click("#vC"); pg.wait_for_timeout(300)
        for lv in ("simple", "advanced"):  # the other two layouts, on both sides
            pg.evaluate(f"() => {{ dispSet('layout', '{lv}'); C.homeLevel = '{lv}'; tab = 'overview'; view = 'c'; render(); }}")
            grab(f"{name} · {lv} overview")
            pg.evaluate("() => { view = 'p'; render(); }"); grab(f"{name} · {lv} their view")
            pg.evaluate("() => { dispSet('layout', 'standard'); C.homeLevel = 'standard'; view = 'c'; render(); }")
    for path in ["/signin"]:  # the home page has its own Spanish (data-t in home.html)
        pg.goto(BASE + path); pg.wait_for_timeout(1000); grab(path)
    b.close()

with sync_playwright() as p:
    for hour in (7, 22):  # morning (doses still to come) and night (missed doses)
        crawl(p, hour)

for s, where in sorted(found.items(), key=lambda x: x[1]):
    print(f"MISSING [{where}] {s}")
if errors: print("Page errors:", errors)
print(f"\n{'PASS' if not found and not errors else 'FAIL'} Spanish coverage: {len(found)} untranslated text(s)")
sys.exit(1 if found or errors else 0)
