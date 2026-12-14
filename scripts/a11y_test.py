# Accessibility scan with axe-core: every tab for every sample person, both views, the main
# forms, and each caregiver handoff, in light and dark, on a phone and a desktop.
# Runs on the /demo walkthrough, so it needs no accounts.
# Run `npm run dev` first, then: python3 scripts/a11y_test.py
# Needs: npm install (for axe-core), pip install playwright && playwright install chromium
import sys, pathlib
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8787"
AXE = (pathlib.Path(__file__).parent.parent / "node_modules/axe-core/axe.min.js").read_text()
TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]
FORMS = ["newAppt", "newEvent", "newMed", "newChore", "newGoal", "display", "hoNew", "kidTypeOn"]
SIZES = {"phone": {"width": 390, "height": 844}, "desktop": {"width": 1280, "height": 900}}

found = {}  # rule + target -> where first seen

def scan(pg, where):
    pg.wait_for_timeout(200)
    # let dialogs finish fading in, so colors are measured as they end up
    pg.wait_for_function("() => document.getAnimations().every(a => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity)", timeout=5000)
    if not pg.evaluate("() => !!window.axe"): pg.add_script_tag(content=AXE)
    res = pg.evaluate("tags => axe.run(document, { runOnly: { type: 'tag', values: tags } })", TAGS)
    for v in res["violations"]:
        for n in v["nodes"]:
            key = f'{v["id"]}: {" ".join(n["target"])}'
            found.setdefault(key, (where, v["help"], n.get("failureSummary", "").split("\n")[-1].strip()))

with sync_playwright() as p:
    b = p.chromium.launch()
    for scheme in ("light", "dark"):
        for size, vp in SIZES.items():
            ctx = b.new_context(viewport=vp, color_scheme=scheme)
            pg = ctx.new_page()
            pg.goto(BASE + "/demo"); pg.wait_for_timeout(1500)
            pg.evaluate("""() => { const p = blankPerson(S.me, S.me, 'Me'); p.kind = 'self'; p.meds.push({ id: 'sm1', name: 'Atorvastatin', dose: '20 mg', times: ['21:00'], days: [0,1,2,3,4,5,6], left: 30, perDay: 1, note: '' }); S.people.push(p); render(); }""")  # a Myself profile, for the self-care screens
            tag = f"{scheme} {size}"
            for pid in pg.eval_on_selector_all("#selP option", "os => os.map(o => o.value)"):
                pg.evaluate(f"() => {{ S.cur = '{pid}'; view = 'c'; render(); }}")
                name = pg.evaluate("() => C.name")
                for t in pg.eval_on_selector_all(".nav [data-tab]", "bs => bs.filter(b => !b.hidden).map(b => b.dataset.tab)"):
                    pg.evaluate(f"() => {{ tab = '{t}'; render(); }}")
                    scan(pg, f"{tag} · {name} · {t}")
                for a in FORMS:
                    if pg.evaluate(f"() => !!(typeof TX !== 'undefined' && TX['{a}']) || !!document.querySelector('[data-a={a}]')"):
                        try:
                            btn = pg.query_selector(f'[data-a="{a}"]')
                            if btn and btn.is_visible(): btn.click()
                            else: pg.evaluate(f"() => TX['{a}']()")
                        except Exception: continue
                        if pg.is_visible("#mBox"): scan(pg, f"{tag} · {name} · {a} form"); pg.keyboard.press("Escape")
                for hid in pg.evaluate("() => (C.handoffs || []).map(h => h.id)"):
                    pg.evaluate(f"() => hoView('{hid}')"); scan(pg, f"{tag} · {name} · handoff"); pg.keyboard.press("Escape")
                pg.evaluate("() => { view = 'p'; render(); }"); scan(pg, f"{tag} · {name} · their view")
                # with a reply box open
                if pg.evaluate("() => { const m = C.msgs.find(x => !fromKid(x) && !x.ack); if (m) { replyOpen.add(m.id); render(); } return !!m; }"):
                    scan(pg, f"{tag} · {name} · writing back")
            ctx.close()
    b.close()

for k, (where, help_, fix) in sorted(found.items()):
    print(f"FAIL [{where}] {k}\n     {help_}. {fix}")
if found:
    print(f"\nFAIL accessibility: {len(found)} problem(s)"); sys.exit(1)
print("PASS accessibility: no axe problems in light or dark, phone or desktop")
