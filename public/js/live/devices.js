// Approving a new device for the same person: a bar on the devices they already use,
// showing a code to compare before that device gets any keys.
// Part of the signed-in app: ../live.js passes in what it shares.
import { deviceCode } from '../vault.js';

export function startDeviceApprovals(ctx, pollMs) {
  const { api, entries, PL } = ctx;
  const dismissed = new Set();
  let devCheck = 0,
    seq = 0;
  async function checkDevices() {
    if (!ctx.user || !api.device || !entries.size || document.hidden) return;
    // Checks can overlap; only the newest one may change the bar, so an older answer can't hide a fresh request.
    const mine = ++seq;
    // A request counts from when it was last made, so "Ask again" brings back one that was dismissed.
    const asked = d => Math.max(d.createdAt || 0, d.askedAt || 0);
    const pend = (await api.raw('GET', '/devices').catch(() => ({ out: { devices: [] } }))).out.devices
      .filter(
        d =>
          !d.admitted &&
          d.id !== api.device.id &&
          !dismissed.has(d.id + ':' + (d.askedAt || 'new')) &&
          asked(d) > Date.now() / 1000 - 14 * 86400,
      )
      .sort((a, b) => asked(b) - asked(a));
    if (mine !== seq) return;
    let bar = document.getElementById('devBar');
    if (!pend.length) {
      if (bar) bar.hidden = true;
      return;
    }
    const d = pend[0],
      code = await deviceCode(d.pubkey);
    if (mine !== seq) return;
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'devBar';
      bar.className = 'devbar';
      bar.setAttribute('role', 'alertdialog');
      bar.setAttribute('aria-labelledby', 'devBarT');
      document.body.append(bar);
    }
    bar.hidden = false;
    bar.innerHTML = `<button class="x" data-dev="later" aria-label="${esc(t('Not now'))}">×</button><p id="devBarT"><b>${esc(t('A new device wants to see your care info: {label}', { label: d.label || t('a device') }))}</b></p><p>${esc(t('Approve it only if it shows this code:'))} <span class="devcode">${esc(code)}</span></p>
      <div class="acts"><button data-dev="no" data-id="${esc(d.id)}">${esc(t("That's not me"))}</button><button class="pri" data-dev="yes" data-id="${esc(d.id)}">${esc(t('Approve'))}</button></div>`;
    bar.onclick = async ev => {
      const btn = ev.target.closest('[data-dev]');
      if (!btn) return;
      btn.disabled = true;
      try {
        if (btn.dataset.dev === 'later') {
          // hidden until it's asked again or this page is reloaded
        } else if (btn.dataset.dev === 'yes') {
          for (const e of entries.values()) await e.circle.approveDevice(d);
          PL.toast(t('Approved'), t('That device can now see your care info.'));
        } else {
          await api.raw('DELETE', `/devices/${d.id}`);
          PL.toast(t('Blocked'), t('That device was removed.'));
        }
      } catch (err) {
        PL.toast(t('That did not work'), err.message);
      }
      dismissed.add(d.id + ':' + (d.askedAt || 'new'));
      bar.hidden = true;
    };
  }
  setInterval(() => {
    if (++devCheck % 2 === 0) checkDevices();
  }, pollMs);
  setTimeout(checkDevices, 1500);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkDevices();
  });
  return checkDevices;
}
