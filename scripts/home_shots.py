# The home page previews: the family overview and Mom's own screen, same household, same morning,
# taken from the real demo with a sample family. # Marketing shot of the caregiver overview for a multi-generation family, taken from the real demo.
import datetime, sys
from playwright.sync_api import sync_playwright
# Run `npm run dev` first, then: python3 scripts/home_shots.py  (writes public/img/shot-cg.webp and shot-rec.webp)
import os, tempfile
OUT = tempfile.mkdtemp()
IMG = os.path.join(os.path.dirname(__file__), '..', 'public', 'img')
SETUP = r"""() => {
  document.querySelector('.trybar')?.remove();
  const [mar, walt, ava] = S.people.map(p => JSON.parse(JSON.stringify(p)));
  const tmr = ds(addD(T, 1)), fri = ds(addD(T, (5 - T.getDay() + 7) % 7 || 7));
  const me = Object.assign(walt, { id: 'me', kind: 'self', name: 'Jordan', full: 'Jordan Hayes', rel: '', meds: [], log: {}, logSt: {}, events: [], msgs: [], activity: [],
    appts: [{ id: 'a1', title: 'Annual physical', date: tmr, time: '09:00', place: 'Dr. Lee, Canton Family Medicine', notes: '', remind: 60 }] });
  const mom = Object.assign(mar, { id: 'mom', name: 'Mom', full: 'Margaret Hayes', appts: [], events: [], handoffs: [], tasks: [], cover: {}, claims: {}, msgs: [{ id: 'm1', from: 'Jordan', text: "I'll stop by after Brady's dentist appointment this afternoon. Love you!", ts: Date.now() - 40 * 60e3, ack: false }], activity: [{ ts: Date.now() - 2 * 3600e3, text: 'Mom marked Lisinopril (8:00 am) as taken', by: 'Mom' }, { ts: Date.now() - 3 * 3600e3, text: 'Sarah is covering Saturday', by: 'Sarah' }, { ts: Date.now() - 20 * 3600e3, text: 'Jordan added the task "Book Mom\'s eye exam"', by: 'Jordan' }] });
  const morning = mom.meds.flatMap(m => m.times.filter(t => t < '12:00').map(t => m.id + '@' + t));
  mom.log = { [today]: Object.fromEntries(morning.map(k => [k, Date.now() - 2 * 3600e3])) }; mom.logSt = {}; mom.logBy = { [today]: Object.fromEntries(morning.map(k => [k, 'Mom'])) };
  mom.meds.forEach(m => (m.left = 60));
  const emma = Object.assign(JSON.parse(JSON.stringify(ava)), { id: 'emma', name: 'Emma', full: 'Emma Hayes', appts: [], msgs: [],
    events: [{ id: 'e1', title: 'School health forms', type: 'school', date: fri, time: '', repeat: 'none', lead: 3, task: 'Sign any forms and check what to bring.' }] });
  const brady = Object.assign(ava, { id: 'brady', name: 'Brady', full: 'Brady Hayes', events: [], msgs: [],
    appts: [{ id: 'a2', title: 'Dentist appointment', date: today, time: '15:00', place: 'Bright Smiles Dental', notes: '', remind: 60 }] });
  brady.look = { ...(brady.look || {}), avatar: 'bear' };
  emma.look = { ...(emma.look || {}), avatar: 'fox' };
  S.people = [me, emma, brady, mom];
  S.me = 'Jordan'; S.team = [{ name: 'Jordan', role: 'Caregiver' }, { name: 'Sarah', role: 'Caregiver' }]; S.mine.Jordan = S.mine.Sarah;
  S.cur = 'mom'; view = 'c'; tab = 'overview'; render(); scrollTo(0, 0);
  return S.people.map(p => p.name);
}"""
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1240, 'height': 820}, device_scale_factor=2)
    # a Tuesday morning, so "tomorrow", "at 3 PM" and "due Friday" all read naturally
    ctx.clock.install(time=datetime.datetime(2026, 12, 15, 10, 10))
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8787/demo'); pg.wait_for_timeout(1500)
    print(pg.evaluate(SETUP)); pg.wait_for_timeout(600)
    print(pg.inner_text('.glance'))
    pg.screenshot(path=OUT + '/cg.png')
    from PIL import Image
    Image.open(OUT + '/cg.png').convert('RGB').save(IMG + '/shot-cg.webp', quality=86, method=6)
    # the phone: Mom's own screen, same household, same moment
    ph = b.new_context(viewport={'width': 390, 'height': 780}, device_scale_factor=2, is_mobile=True, has_touch=True)
    ph.clock.install(time=datetime.datetime(2026, 12, 15, 10, 10))
    pp = ph.new_page(); pp.on('pageerror', lambda e: errs.append(str(e)))
    pp.goto('http://localhost:8787/demo'); pp.wait_for_timeout(1500)
    pp.evaluate(SETUP.replace("view = 'c'", "view = 'p'"))
    # on her own device there's no caregiver switch or layout bar
    # locked to her screen, the way a family sets up a tablet for someone: no caregiver switch or layout bar
    pp.evaluate("() => { LOCK = { cur: 'mom', by: 'Jordan' }; render(); scrollTo(0, 0); }")
    pp.wait_for_timeout(700)
    pp.screenshot(path=OUT + '/rec.png')
    Image.open(OUT + '/rec.png').convert('RGB').save(IMG + '/shot-rec.webp', quality=86, method=6)
    print(errs); b.close()
