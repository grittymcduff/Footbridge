// The Footbridge scene: the bridge and its lantern, drawn in SVG and moved with CSS (css/scene.css).
// Time of day comes from this device's clock (dawn, day, dusk, night). Weather comes from the town saved
// in a profile, looked up by the Footbridge server (/api/weather), never from this device's location.
// If the weather can't be had, the scene is plain day or night. Nothing moves with Reduce Motion.
// Plain script with no dependencies, so the home page can use it too. Exposes one global: FBScene.
(() => {
  const BR =
    '<path d="M24 20V64M76 20V64" class="sb w5"/><path d="M16 22H84" class="sb w5"/><path d="M24 34L36 22M76 34L64 22" class="sb w3"/><path d="M50 22V32" class="sb w25"/><path d="M45.5 33H54.5" class="sb w3"/>';
  const LANTERN =
    '<rect x="45" y="34" width="10" height="12" rx="2.5" class="lamp"/><rect x="48" y="37" width="4" height="7" rx="2" class="flame"/><path d="M46.5 47.5H53.5" class="sb w25"/>';
  const DECK =
    '<path d="M12 56L49 52M51 52L88 56" class="sb w3"/><path d="M32 53.8V61.7M42 52.8V60.7M58 52.8V60.7M68 53.8V61.7" class="sb w25"/><path d="M8 64L49 60M51 60L92 64" class="sb w5"/>';
  const cloud = (cx, cy, k, cls, n) =>
    `<g class="cloud ${cls}"><ellipse cx="${cx}" cy="${cy}" rx="${9 * k}" ry="${3.6 * k}" class="cf${n}"/><ellipse cx="${cx + 5 * k}" cy="${cy - 2.2 * k}" rx="${6 * k}" ry="${3.4 * k}" class="cf${n}"/><ellipse cx="${cx - 4 * k}" cy="${cy - 1.4 * k}" rx="${4.5 * k}" ry="${2.8 * k}" class="cf${n}"/></g>`;
  const WING =
    '<path d="M12 12C9 4 2 3 2.5 8.5 3 12 7 13 12 12z"/><path d="M12 12c3-8 10-9 9.5-3.5C21 12 17 13 12 12z"/><path d="M12 12c-2 4-6 7-7.5 5S8 12.5 12 12zM12 12c2 4 6 7 7.5 5S16 12.5 12 12z" opacity=".85"/>';
  const fly = (cls, x, y, s, fill, line) =>
    `<g class="bfly ${cls}"><g transform="translate(${x} ${y}) scale(${s}) translate(-12 -12)"><g class="wing" fill="${fill}" stroke="${line}" stroke-width="1">${WING}</g><path d="M12 7v10" stroke="${line}" stroke-width="1.6" stroke-linecap="round"/></g></g>`;
  const DROPS = [
    [38.5, 10.4, -0.72],
    [16.4, 32, -0.4],
    [15.1, 30.4, -0.04],
    [48.2, 5.9, -0.1],
    [47.4, 48.3, -0.14],
    [29.6, 37.1, -1.04],
    [60.8, 24.2, -1.07],
    [14.1, 50.1, -0.32],
    [22.7, 8.6, -0.34],
    [81.8, 12.1, -0.64],
    [66.2, 22.9, -0.6],
    [15.5, 5.3, -0.23],
    [69.9, 25.9, -0.35],
    [61.5, 27.4, -0.33],
    [79.9, 41.1, -0.27],
    [60.5, 31.4, -0.96],
  ];
  const FLAKES = [
    [70.2, 11.5, 1, -0.83],
    [42.8, 30.3, 1, -6.53],
    [43.1, 38.5, 1, -5.35],
    [56.4, 35, 1.2, -2.38],
    [36.8, 19.9, 1.2, -0.48],
    [14.2, 10.8, 1.5, -4.65],
    [11.3, 28.1, 1.5, -4.05],
    [65.9, 17.8, 1.5, -2.7],
    [64.8, 0.9, 1.2, -2.49],
    [59.8, 19.7, 1, -5.38],
    [17.4, 9.9, 1.2, -6.42],
    [49.7, 6.7, 1.2, -3.85],
    [83.7, 32.8, 1.5, -1.95],
    [42.5, 14.4, 1.2, -6.7],
  ];
  let uid = 0;

  // The markup for one scene. calm: slower, softer motion (the cared-for person's screen).
  function svg({ calm = false, label = '' } = {}) {
    const g = 'fbsky' + ++uid;
    const st = `--ph:${phase()}s`;
    return `<svg class="fbs${calm ? ' calm' : ''}" viewBox="0 0 100 100" style="${st}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'} focusable="false">
<defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="sk1"/><stop offset="1" class="sk2"/></linearGradient></defs>
<rect width="100" height="100" fill="url(#${g})"/>
<g class="fair">${cloud(22, 12, 0.78, '', 0)}${cloud(74, 11, 0.62, 'cloud2', 0)}</g>
<g class="wxc">${cloud(21, 11, 1.2, '', 1)}${cloud(74, 9, 1.15, 'cloud2', 2)}${cloud(49, 13, 0.9, 'cloud3', 3)}</g>
<g class="glowg"><circle class="glow g1" cx="50" cy="40" r="17"/><circle class="glow g2" cx="50" cy="40" r="10"/></g>
<path class="wave" d="M14 82q9-4 18 0t18 0t18 0t18 0"/><path class="wave wave2" d="M26 89q8-3 16 0t16 0t16 0"/>
<rect x="19" y="64" width="10" height="13" rx="1.5" class="pier"/><rect x="71" y="64" width="10" height="13" rx="1.5" class="pier"/>
${BR}${LANTERN}${DECK}
<g class="snowcap"><path d="M15 19.4H85" stroke-width="2.6"/><path d="M12.5 54.4L48.5 50.5M51.5 50.5L87.5 54.4" stroke-width="1.8"/><path d="M9 62.4L48.5 58.5M51.5 58.5L91 62.4" stroke-width="1.8"/><path d="M19.5 63.5H28.5M71.5 63.5H80.5" stroke-width="2"/></g>
<g class="flies">${fly('bf1', 64, 31, 0.34, '#E8893A', '#6B3A12')}${fly('bf2', 33, 43, 0.27, '#7FA7E0', '#23406E')}</g>
<g class="ffs"><circle class="ff" cx="16" cy="44" r="1.4"/><circle class="ff ff2" cx="82" cy="36" r="1.4"/><circle class="ff ff3" cx="64" cy="46" r="1.2"/></g>
<g class="rain">${[
      [36, 85, 0],
      [62, 92, -0.5],
      [84, 86, -1],
    ]
      .map(([x, y, d]) => `<ellipse class="ring" style="--d:${d}s" cx="${x}" cy="${y}" rx="3.2" ry="1"/>`)
      .join(
        '',
      )}${DROPS.map(([x, y, d], i) => `<path class="drop${i % 2 ? ' odd' : ''}" style="--d:${d}s" d="M${x} ${y}l-1.6 4.4"/>`).join('')}</g>
<g class="snow">${FLAKES.map(([x, y, r, d], i) => `<circle class="flake${i % 2 ? ' odd' : ''}" style="--d:${d}s" cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>
<g class="fogs"><rect class="fog" x="-10" y="58" width="80" height="9" rx="4.5"/><rect class="fog fog2" x="35" y="70" width="80" height="8" rx="4"/><rect class="fog fog3" x="-5" y="26" width="60" height="7" rx="3.5"/></g>
</svg>`;
  }
  // All scenes share one clock, so a scene drawn again (when a screen refreshes) carries on smoothly.
  const phase = () => -((Date.now() / 1000) % 3600).toFixed(2);

  // ---- time of day ----
  const mins = hm => {
    const [h, m] = String(hm).split(':').map(Number);
    return h * 60 + (m || 0);
  };
  // Rough sunrise and sunset for mid-northern latitudes, used until a town's real times are known.
  function guessSun(d) {
    const doy = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5),
      day = 12 + 3 * Math.sin((2 * Math.PI * (doy - 80)) / 365),
      noon = 12.75 * 60;
    return [noon - (day * 60) / 2, noon + (day * 60) / 2];
  }
  function tod(d = new Date(), sun) {
    const [rise, set] = sun?.rise ? [mins(sun.rise), mins(sun.set)] : guessSun(d),
      m = d.getHours() * 60 + d.getMinutes();
    if (m >= rise - 40 && m < rise + 40) return 'dawn';
    if (m >= rise + 40 && m < set - 40) return 'day';
    if (m >= set - 40 && m < set + 40) return 'dusk';
    return 'night';
  }

  // ---- weather (through the Footbridge server, cached here for 30 minutes) ----
  const KEY = 'fb-wx:',
    FRESH = 30 * 60e3,
    pending = new Map();
  const norm = t =>
    String(t || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  function cached(town) {
    try {
      const v = JSON.parse(localStorage.getItem(KEY + norm(town)));
      return v && v.at && v.data ? v : null;
    } catch (e) {
      return null;
    }
  }
  async function weather(town) {
    const k = norm(town);
    if (!k) return null;
    const c = cached(k);
    if (c && Date.now() - c.at < FRESH) return c.data;
    if (pending.has(k)) return pending.get(k);
    const p = (async () => {
      try {
        const r = await fetch('/api/weather?town=' + encodeURIComponent(town.trim()));
        if (!r.ok) throw 0;
        const data = await r.json();
        if (!data || !data.now) throw 0;
        try {
          localStorage.setItem(KEY + k, JSON.stringify({ at: Date.now(), data }));
          localStorage.setItem('fb-wx-last', k);
        } catch (e) {}
        return data;
      } catch (e) {
        // An older answer is better than none, for up to 6 hours; then plain day or night.
        return c && Date.now() - c.at < 6 * 3600e3 ? c.data : null;
      } finally {
        pending.delete(k);
      }
    })();
    pending.set(k, p);
    return p;
  }
  const lastTown = () => {
    try {
      return localStorage.getItem('fb-wx-last') || '';
    } catch (e) {
      return '';
    }
  };

  // Puts a scene into each [data-fbscene] slot (once) and sets its time of day and weather.
  // Slot attributes: data-town (whose weather), data-calm (slower motion), data-last (use the
  // last town this device looked up; for the sign-in screen, before anyone is known).
  async function paint(root = document) {
    const slots = [...root.querySelectorAll('[data-fbscene]')];
    await Promise.all(
      slots.map(async el => {
        if (!el.firstElementChild) el.innerHTML = svg({ calm: 'calm' in el.dataset });
        const s = el.firstElementChild,
          town = el.dataset.town || ('last' in el.dataset ? lastTown() : '');
        const force = FBScene.force;
        let w = null;
        if (!force && town) {
          const c = cached(town);
          if (c) set(s, c.data);
          w = await weather(town);
        }
        set(s, w, force);
      }),
    );
  }
  function set(s, w, force) {
    const t = force?.tod || tod(new Date(), w?.sun),
      wx = force?.wx || w?.now?.wx || 'clear';
    s.dataset.tod = t;
    s.dataset.wx = wx;
  }

  window.FBScene = { svg, tod, weather, paint, data: town => cached(town)?.data || null, force: null };
  // Draw every scene on the page once it has loaded, then keep the time of day current and
  // refresh the weather now and then.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => paint());
  else paint();
  setInterval(() => paint(), 5 * 60e3);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && paint());
})();
