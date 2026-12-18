// The care team card: members, who sees which sections, invites, recovery codes,
// removing people, and deleting your own account.
// Part of the signed-in app: ../live.js passes in what it shares.
import { DEFAULT_SECTIONS } from '../api.js';
import { deviceCode, keyStore, newRecoveryKeys } from '../vault.js';

export const ROLE_LABEL = {
  owner: 'Owner',
  caregiver: 'Caregiver',
  aide: 'Aide',
  viewer: 'View only',
  recipient: 'Person cared for',
};
export const SECTION_LABEL = { core: 'Everyday care', care: 'Care info', docs: 'Documents', money: 'Expenses' };
const INVITE_ROLES = [
  ['caregiver', 'Caregiver: can change everything'],
  ['aide', 'Aide: day-to-day care'],
  ['viewer', 'View only'],
  ['recipient', 'The person cared for (their simple screen)'],
];

export function createTeam(ctx) {
  const { api, entries, PL } = ctx;
  function teamCard(C) {
    const e = entries.get(C.id);
    if (!e) return '';
    const mine = e.circle.role,
      canInvite = mine === 'owner' || mine === 'caregiver';
    const seeTxt = m => m.sections.map(s => t(SECTION_LABEL[s])).join(' · ');
    // For a child with no own-screen account yet, the invite is most likely for the child.
    const firstRole =
      C.kind === 'child' && !e.circle.members.some(m => m.role === 'recipient') ? 'recipient' : 'caregiver';
    return `<div class="card"><h2>Care team</h2><p class="muted" style="margin-top:-6px;font-size:var(--fs-sm)">Each person sees only the sections they have keys for. Your role: <b>${esc(ROLE_LABEL[mine] || mine)}</b>.</p>
      ${e.circle.members
        .map(
          m => `<div class="ctc"><span><b>${esc(m.displayName || 'Helper')}</b> <span class="muted">${esc(m.role === 'recipient' && C.kind === 'child' ? 'Child' : ROLE_LABEL[m.role] || m.role)}</span><br><span class="muted" style="font-size:var(--fs-sm)">${esc(t('Can see: {list}', { list: seeTxt(m) }))}</span></span>
        <span class="acts" style="margin:0">${m.userId === ctx.user.id ? '<span class="muted">You</span>' : `${canInvite && m.devices?.length ? `<button class="ghost" data-l="mDevs" data-u="${esc(m.userId)}">${esc(m.devices.length === 1 ? t('1 device') : t('{n} devices', { n: m.devices.length }))}</button>` : ''}${canInvite && m.role !== 'owner' ? `<button class="ghost" data-l="access" data-u="${esc(m.userId)}">Change access</button>` : ''}${mine === 'owner' ? `<button class="ghost" data-l="rmMember" data-u="${esc(m.userId)}" data-n="${esc(m.displayName)}">Remove</button>` : ''}`}</span></div>`,
        )
        .join('')}
      ${
        canInvite
          ? `<label for="tRole">Invite someone as</label><select id="tRole">${INVITE_ROLES.filter(
              ([v]) => !(C.kind === 'self' && v === 'recipient'), // on your own profile, you're the one cared for
            )
              .map(([v, l]) => [
                v,
                v === 'recipient' && C.kind === 'child'
                  ? `${C.name} (their own screen)`
                  : v === 'caregiver' && C.kind === 'child'
                    ? 'Parent or guardian: can change everything'
                    : l,
              ])
              .map(([v, l]) => `<option value="${v}" ${v === firstRole ? 'selected' : ''}>${esc(l)}</option>`)
              .join('')}</select>
      <fieldset class="split"><legend>They can see</legend><div class="chs" id="tSecs">${secBoxes(DEFAULT_SECTIONS[firstRole])}</div></fieldset>
      <div class="acts" style="margin-top:10px"><button class="pri" data-l="invite">Create invite link</button><button class="ghost" data-l="newCode">Make a new recovery code</button></div>`
          : ''
      }</div>`;
  }
  const secBoxes = on =>
    ['core', 'care', 'docs', 'money']
      .map(
        s =>
          `<label class="chk"><input type="checkbox" name="sec" value="${s}" ${on.includes(s) ? 'checked' : ''} ${s === 'core' ? 'disabled' : ''}>${esc(t(SECTION_LABEL[s]))}</label>`,
      )
      .join('');
  const pickedSections = box => [
    'core',
    ...[...box.querySelectorAll('[name=sec]:checked')].map(x => x.value).filter(x => x !== 'core'),
  ];
  document.addEventListener('change', ev => {
    if (ev.target.id === 'tRole')
      document.getElementById('tSecs').innerHTML = secBoxes(DEFAULT_SECTIONS[ev.target.value] || ['core']);
  });
  let inviteMsg = null; // the message for the invite link shown right now
  document.addEventListener('click', async ev => {
    const b = ev.target.closest('#cgMain [data-l], #mBox [data-l]');
    if (!b) return;
    const C = PL.C,
      e = entries.get(C?.id);
    if (!e) return;
    try {
      if (b.dataset.l === 'invite') {
        const role = document.getElementById('tRole').value,
          sections = pickedSections(document.getElementById('tSecs'));
        b.disabled = true;
        const { link } = await api.invite(e.circle, role, location.origin, sections);
        b.disabled = false;
        // The secret is after "#", so it never reaches Footbridge's server. Sending goes through the
        // person's own email app or share sheet for the same reason; Footbridge never emails the key.
        const S = PL.S,
          me = S.me || 'Someone',
          forThem = role === 'recipient';
        inviteMsg = {
          subject: forThem ? `${me} set up Footbridge for you` : `Join ${C.name}'s care team on Footbridge`,
          body: forThem
            ? `Hi ${C.name},\n\n${me} set up Footbridge for you: your medicines, appointments and messages on one simple screen.\n\nOpen this link on your phone or tablet to get started:\n${link}\n\nThe link works once and expires in 7 days.`
            : `Hi,\n\n${me} invited you to help care for ${C.name} on Footbridge, where the care team keeps medicines, appointments and notes in one place.\n\nOpen this link to join:\n${link}\n\nThe link works once and expires in 7 days. Please don't forward it: anyone with it can join.`,
          link,
        };
        PL.openM(`<h2>Invite link ready</h2><p>Send it by email or text. It works once and expires in 7 days.</p>
          <label for="invTo">Their email (optional)</label><input id="invTo" type="email" autocomplete="off" placeholder="name@example.com">
          <div class="acts" style="justify-content:flex-start;margin-top:10px"><button class="pri" data-l="invEmail">Email invite</button>${navigator.share ? '<button data-l="invShare">Share…</button>' : ''}</div>
          <p class="muted" style="font-size:var(--fs-sm);margin:6px 0 12px">Opens a ready-to-send message in your own email app, so it comes from you.</p>
          <label for="invLink">Or copy the link</label>
          <input id="invLink" readonly value="${esc(link)}" style="font-size:var(--fs-sm)"><div class="acts"><button data-a="close">Done</button><button data-l="copy" data-t="invLink">Copy link</button></div>
          <p class="fine">Anyone who opens this link can join ${esc(C.name)}'s care team, so only send it to them.</p>`);
      }
      if (b.dataset.l === 'invEmail' && inviteMsg) {
        const to = document.getElementById('invTo').value.trim();
        const url =
          'mailto:' +
          encodeURIComponent(to) +
          '?subject=' +
          encodeURIComponent(inviteMsg.subject) +
          '&body=' +
          encodeURIComponent(inviteMsg.body);
        b.dataset.mailto = url; // lets the tests check the message
        location.href = url;
        b.textContent = 'Email opened';
      }
      if (b.dataset.l === 'invShare' && inviteMsg) {
        try {
          await navigator.share({
            title: inviteMsg.subject,
            text: inviteMsg.body.replace(inviteMsg.link, '').trim(),
            url: inviteMsg.link,
          });
        } catch {}
      }
      if (b.dataset.l === 'copy') {
        const el = document.getElementById(b.dataset.t);
        el.select();
        try {
          await navigator.clipboard.writeText(el.value);
          b.textContent = 'Copied';
        } catch {
          b.textContent = 'Select and copy';
        }
      }
      if (b.dataset.l === 'newCode') {
        PL.openM(
          `<h2>Make a new recovery code?</h2><p>Footbridge doesn't keep recovery codes, so it can't show the old one again. A new code replaces it, and the old one stops working.</p><div class="acts"><button data-a="close">Cancel</button><button class="pri" data-l="newCodeOk">Make a new code</button></div>`,
        );
      }
      if (b.dataset.l === 'newCodeOk') {
        const rec = await newRecoveryKeys();
        await e.circle.load();
        await e.circle.putKeys(
          ['core', 'care', 'docs', 'money'].map(s => ({ deviceId: 'recovery', pub: rec.pub, section: s })),
          { recoveryPub: rec.pub },
        );
        showRecovery(C, rec.code, true);
      }
      if (b.dataset.l === 'mDevs') {
        const m = e.circle.members.find(x => x.userId === b.dataset.u);
        if (!m) return;
        PL.openM(`<h2>${esc(t("{name}'s devices", { name: m.displayName || 'Helper' }))}</h2>
          <p class="muted" style="font-size:var(--fs-sm)">${esc(t("Removing a device takes away its access to {person}'s care: its keys here are deleted and everything it could open gets new keys. If {name} still uses it, they can approve it again from another of their devices.", { person: C.name, name: m.displayName || 'Helper' }))}</p>
          ${m.devices
            .map(
              d => `<div class="ctc"><span><b>${esc(d.label || t('Unnamed device'))}</b><br><span class="muted" style="font-size:var(--fs-sm)">${esc(t('Added {date}', { date: devDate(d.createdAt) }))} · ${esc(d.admitted ? t('Can open care info') : t('Not approved'))}</span></span>
            <span class="acts" style="margin:0"><button class="ghost" data-l="mDevRm" data-u="${esc(m.userId)}" data-d="${esc(d.id)}">${esc(t('Remove'))}</button></span></div>`,
            )
            .join('')}
          <div class="acts"><button data-a="close">${esc(t('Done'))}</button></div>`);
      }
      if (b.dataset.l === 'mDevRm') {
        if (b.dataset.sure !== '1') {
          b.dataset.sure = '1';
          b.textContent = t('Tap again to remove');
          return;
        }
        b.disabled = true;
        await api.removeMemberDevice(C.id, b.dataset.u, b.dataset.d);
        await e.circle.load();
        PL.closeM();
        PL.render();
        PL.toast(t('Device removed'), t("It can no longer open {person}'s care info.", { person: C.name }));
      }
      if (b.dataset.l === 'myDevOk') {
        const d = (myDevs || []).find(x => x.id === b.dataset.d);
        if (!d) return;
        b.disabled = true;
        for (const en of entries.values()) await en.circle.approveDevice(d);
        d.admitted = true;
        document.getElementById('devBar')?.setAttribute('hidden', '');
        PL.render();
        PL.toast(t('Approved'), t('That device can now see your care info.'));
      }
      if (b.dataset.l === 'myDevRm') {
        if (b.dataset.sure !== '1') {
          b.dataset.sure = '1';
          b.textContent = t('Tap again to remove');
          return;
        }
        b.disabled = true;
        const self = b.dataset.d === api.device?.id;
        await api.removeDevice(b.dataset.d);
        if (self) return ctx.deviceRemoved();
        myDevs = (myDevs || []).filter(d => d.id !== b.dataset.d);
        PL.render();
        PL.toast(t('Device removed'), t("It's signed out, and it can't read anything added from now on."));
      }
      if (b.dataset.l === 'access') {
        const m = e.circle.members.find(x => x.userId === b.dataset.u);
        if (!m) return;
        const roleLbl = v =>
          v === 'recipient' && C.kind === 'child'
            ? `${C.name} (their own screen)`
            : v === 'caregiver' && C.kind === 'child'
              ? 'Parent or guardian'
              : INVITE_ROLES.find(r => r[0] === v)[1].split(':')[0];
        const roleSel =
          e.circle.role === 'owner'
            ? `<label for="accRole">${esc(t('Role'))}</label><select id="accRole">${INVITE_ROLES.map(([v]) => `<option value="${v}" ${v === m.role ? 'selected' : ''}>${esc(roleLbl(v))}</option>`).join('')}</select><p class="muted" style="font-size:var(--fs-sm);margin:4px 0 10px">${esc(t('The person cared for only ever sees their own simple screen.'))}</p>`
            : '';
        PL.openM(`<h2>${esc(t('What can {name} see?', { name: m.displayName || 'Helper' }))}</h2><form id="fAcc">${roleSel}<div class="chs">${secBoxes(m.sections)}</div>
          <p class="muted" style="font-size:var(--fs-sm)">Turning something on hands them its key right away. Turning something off gives it a new key that they don't get, so they can't open it anymore. They keep anything they already saw.</p>
          <div class="acts"><button type="button" data-a="close">Cancel</button><button class="pri" data-l="accessOk" data-u="${esc(m.userId)}">Save</button></div></form>`);
      }
      if (b.dataset.l === 'accessOk') {
        ev.preventDefault();
        b.disabled = true;
        b.textContent = t('Updating keys…');
        const roleEl = document.getElementById('accRole'),
          before = e.circle.members.find(x => x.userId === b.dataset.u)?.role;
        const r = (
          await api.raw('PATCH', `/circles/${C.id}/members/${b.dataset.u}`, {
            sections: pickedSections(document.getElementById('fAcc')),
          })
        ).out;
        if (roleEl && roleEl.value !== before)
          await api.raw('PATCH', `/circles/${C.id}/members/${b.dataset.u}`, { role: roleEl.value });
        if (r.removed.length) await e.circle.rotate(r.removed);
        await e.circle.load();
        await e.circle.fillKeys();
        PL.closeM();
        PL.render();
        PL.toast(
          t('Access updated'),
          r.removed.length
            ? t('{list} got a new key.', { list: r.removed.map(s => t(SECTION_LABEL[s])).join(', ') })
            : t('Keys handed over.'),
        );
      }
      if (b.dataset.l === 'rmMember') {
        PL.openM(
          `<h2>Remove ${esc(b.dataset.n)}?</h2><p>They'll lose access to ${esc(C.name)}'s care info in Footbridge.</p><div class="acts"><button data-a="close">Keep</button><button class="pri" data-l="rmMemberOk" data-u="${esc(b.dataset.u)}">Remove</button></div>`,
        );
      }
      if (b.dataset.l === 'rmMemberOk') {
        const had = e.circle.members.find(x => x.userId === b.dataset.u)?.sections || ['core'];
        b.disabled = true;
        b.textContent = t('Updating keys…');
        await api.raw('DELETE', `/circles/${C.id}/members/${b.dataset.u}`);
        await e.circle.rotate(had); // everything they could see gets a new key
        PL.closeM();
        await e.circle.refresh();
        PL.render();
      }
      if (b.dataset.l === 'removeOk') {
        if (e.circle.role === 'owner') await api.raw('DELETE', `/circles/${C.id}`);
        else await api.raw('DELETE', `/circles/${C.id}/members/${ctx.user.id}`);
        PL.closeM();
        ctx.dropCircle(C.id);
        PL.render();
      }
    } catch (err) {
      b.disabled = false;
      PL.toast('That did not work', err.message);
    }
  });

  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-l="deleteMe"], [data-l="deleteMeOk"]');
    if (!b) return;
    if (b.dataset.l === 'deleteMe') {
      const owned = [...entries.values()]
        .filter(e => e.circle.role === 'owner' && e.local.kind !== 'link')
        .map(e => e.local.name);
      PL.openM(`<h2>Delete your account?</h2><p>This signs you out and removes you from every care team. It can't be undone.</p>
        ${owned.length ? `<p>You own the care info for <b>${owned.map(esc).join(', ')}</b>. It passes to another caregiver on that team, or is deleted if there isn't one.</p>` : ''}
        <div class="acts"><button data-a="close">Keep my account</button><button class="pri" data-l="deleteMeOk" style="background:var(--coral)">Delete my account</button></div>`);
    } else {
      b.disabled = true;
      api
        .raw('DELETE', '/me')
        .then(async () => {
          for (const id of entries.keys()) await keyStore.remove(id).catch(() => {});
          await keyStore.remove('device:' + ctx.user.id).catch(() => {});
          location.href = '/';
        })
        .catch(err => {
          b.disabled = false;
          PL.toast('Not deleted', err.message);
        });
    }
  });

  function showRecovery(C, code, isNew, upgrade) {
    PL.openM(`<h2>${isNew ? `Save ${esc(C.name)}'s recovery code` : 'Recovery code'}</h2>
      ${upgrade ? `<p><b>${esc(t('Footbridge upgraded how care info is locked: each section now has its own key, so you can choose who sees what. This is a new recovery code; the old one no longer works.'))}</b></p>` : ''}
      <p>This is the only way to unlock ${esc(C.name)}'s care info if everyone on the team loses their devices. Write it down or keep it in a password manager. It only works for owners and caregivers on the team.</p>
      <input id="recCode" readonly value="${esc(code)}" style="font:600 var(--fs-lg)/1.4 ui-monospace,monospace;letter-spacing:.04em">
      <div class="acts"><button data-l="copy" data-t="recCode">Copy</button><button class="pri" data-a="close">${isNew ? "I've saved it" : 'Done'}</button></div>`);
  }
  // ---------- your devices (for the whole account) ----------
  let myDevs = null,
    devCodes = {},
    myDevsAt = 0;
  const devDate = sec => new Date(sec < 1e12 ? sec * 1000 : sec).toLocaleDateString(LOC(), { dateStyle: 'medium' }); // the server counts seconds
  function devicesCard() {
    if (!myDevs || Date.now() - myDevsAt > 5e3) {
      myDevsAt = Date.now();
      api
        .listDevices()
        .then(async list => {
          // Devices waiting for approval show their code here too, so approval never depends on the pop-up.
          for (const d of list) if (!d.admitted && !devCodes[d.id]) devCodes[d.id] = await deviceCode(d.pubkey);
          const changed = JSON.stringify(list) !== JSON.stringify(myDevs);
          myDevs = list;
          // Redraw only this card: a full redraw would wipe anything half-typed elsewhere on the tab.
          const el = document.getElementById('devCard');
          if (changed && el) el.outerHTML = devicesCard();
        })
        .catch(() => {});
    }
    const list = myDevs || [];
    return `<div class="card" id="devCard"><h2>${esc(t('Your devices'))}</h2><p class="muted" style="margin-top:-6px;font-size:var(--fs-sm)">${esc(t("Phones, tablets and computers signed in to your account. Remove one you no longer use or don't recognize: it's signed out, and everything it could open gets new keys.", {}))}</p>
      ${
        myDevs
          ? list
              .map(d => {
                const me = d.id === api.device?.id;
                const waiting = !d.admitted && !me && devCodes[d.id] && entries.size;
                return `<div class="ctc"><span><b>${esc(d.label || t('Unnamed device'))}</b>${me ? ` <span class="tag">${esc(t('This device'))}</span>` : ''}<br><span class="muted" style="font-size:var(--fs-sm)">${esc(t('Added {date}', { date: devDate(d.createdAt) }))} · ${esc(d.admitted ? t('Approved') : t('Waiting for approval'))}</span>${waiting ? `<br><span style="font-size:var(--fs-sm)">${esc(t('Approve it only if it shows this code:'))} <b class="devcode" style="font-size:var(--fs-lg);margin:0">${esc(devCodes[d.id])}</b></span>` : ''}</span>
              <span class="acts" style="margin:0">${waiting ? `<button class="pri" data-l="myDevOk" data-d="${esc(d.id)}">${esc(t('Approve'))}</button>` : ''}<button class="ghost" data-l="myDevRm" data-d="${esc(d.id)}">${esc(me ? t('Remove and sign out') : t('Remove'))}</button></span></div>`;
              })
              .join('')
          : `<p class="muted">${esc(t('Loading…'))}</p>`
      }</div>`;
  }

  return { teamCard, showRecovery, devicesCard };
}
