// Rendering, click handling, and startup (live, demo, or the /demo walkthrough).
// Plain script: shares top-level names with the other files in js/ui, loaded in order by index.html.
/* ---------- render + events ---------- */
// Keep the Customize sheet open and up to date after a change, with focus on the same choice.
function custRefresh(b) {
  if (!document.querySelector('#mBox .kcust')) return;
  const sel = ['a', 'k', 't', 'v']
    .map(x => (b.dataset[x] !== undefined ? `[data-${x}="${b.dataset[x]}"]` : ''))
    .join('');
  const top = document.querySelector('#mBox .mbody, #mBox')?.scrollTop;
  custForm();
  const box = document.querySelector('#mBox .mbody, #mBox');
  if (box && top) box.scrollTop = top;
  document.querySelector('#mBox ' + sel)?.focus();
}
function render() {
  if (!S && !LIVE) return;
  if (C) pruneKidMsgs(C); // still starting: nothing to show until the demo or the signed-in app is ready
  if (S?.links) pruneLinkMsgs();
  const sk = document.getElementById('skipL');
  if (sk) sk.href = view === 'p' ? '#parent' : '#cgMain';
  rGate();
  if (!S.people.length) return; // live mode with nobody added yet: the sign-in screen stays up
  if (LOCK && S.people.some(p => p.id === LOCK.cur)) {
    S.cur = LOCK.cur;
    view = 'p';
  }
  C = P();
  S.cur = C.id;
  if (caredFor()) view = 'p';
  if (isSelf()) view = 'c'; // your own profile has only the caregiver side
  LIVE?.beforeRender(C);
  ensureShared(C);
  if (LOCK && LOCK.cur === C.id) view = 'p';
  const sw = document.querySelector('.top .sw');
  if (LOCK && LOCK.cur === C.id) {
    sw.style.display = 'none';
    sw.dataset.locked = '1';
  } else if (sw.dataset.locked) {
    sw.dataset.locked = '';
    if (!LIVE) sw.style.display = '';
  }
  const kid = isKid(),
    solo = isSelf() && !S.team.some(x => x.name !== S.me && !/view|cared|recipient/i.test(x.role || '')),
    show = { chores: kid, goals: kid, meds: !kid || !!C.useMeds, alerts: !kid, msgs: !isSelf(), team: !solo };
  if (kid) {
    kidDefaults(C);
    syncAwards(C);
  }
  document.querySelectorAll('.nav [data-tab]').forEach(b => {
    const t = b.dataset.tab;
    b.hidden = t in show && !show[t];
  });
  document.querySelector('.nav [data-tab="info"]').textContent = kid ? 'Info' : 'Care info';
  if (tab in show && !show[tab]) tab = 'overview';
  // Your own profile is listed first, as "Me", and has no simple screen to switch to.
  document.getElementById('selP').innerHTML = [...S.people]
    .sort((a, b) => isSelf(b) - isSelf(a))
    .map(
      p =>
        `<option value="${esc(p.id)}" ${p.id === C.id ? 'selected' : ''}>${esc(isSelf(p) ? t('Me ({name})', { name: p.full }) : p.full)}</option>`,
    )
    .join('');
  document.getElementById('vP').hidden = isSelf();
  document.getElementById('vC').hidden = isSelf(); // your own profile has one view, so no switch
  document.getElementById('selMe').innerHTML = S.team
    .map(t => `<option ${t.name === S.me ? 'selected' : ''}>${esc(t.name)}</option>`)
    .join('');
  document.getElementById('caregiver').style.display = view === 'c' ? '' : 'none';
  document.getElementById('parent').style.display = view === 'p' ? 'block' : 'none';
  document.getElementById('vC').setAttribute('aria-pressed', view === 'c');
  document.getElementById('vP').setAttribute('aria-pressed', view === 'p');
  document.getElementById('vP').textContent = C.name + "'s view";
  const low = C.meds.filter(m => daysLeft(m) <= 7).length;
  document.getElementById('refBadge').innerHTML = low
    ? `<span class="pill" aria-label="${esc(t(low === 1 ? '1 refill due' : low + ' refills due'))}">${low}</span>`
    : '';
  document.querySelectorAll('.nav [data-tab]').forEach(b => b.setAttribute('aria-current', b.dataset.tab === tab));
  navBadges();
  if (view === 'c') {
    document.getElementById('cgMain').innerHTML = R[tab]();
    delete document.documentElement.dataset.skin;
  } else {
    const par = document.getElementById('parent');
    par.style.setProperty('--z', zoom);
    const lk = kid ? C.look || {} : {};
    par.style.colorScheme = lk.mode === 'light' || lk.mode === 'dark' ? lk.mode : '';
    const bgc = KBG[lk.bg]?.[1];
    par.classList.toggle('kidbg', !!bgc);
    par.classList.toggle('kidview', kid);
    if (bgc) par.style.setProperty('--kbg', bgc);
    // big theme: a class on the kids' screen and on <html> (so the page header changes too)
    const skin = kid && KSKINS[lk.skin] ? lk.skin : '';
    Object.keys(KSKINS).forEach(k => par.classList.toggle('skin-' + k, skin === k));
    skin ? (document.documentElement.dataset.skin = skin) : delete document.documentElement.dataset.skin;
    if (skin) par.style.colorScheme = '';
    document.getElementById('pMain').innerHTML = kid ? rKid() : rParent();
  }
  sceneAfterRender();
  save();
}
// The person cared for, signed in on their own device, only ever gets their own screen.
function caredFor() {
  return LIVE?.role?.(C) === 'recipient';
}
document.getElementById('vC').onclick = () => {
  if (caredFor()) return;
  view = 'c';
  render();
};
document.getElementById('vP').onclick = () => {
  view = 'p';
  render();
  scrollTo(0, 0);
};
document.querySelector('.nav').onclick = e => {
  const b = e.target.closest('[data-tab]');
  if (b) {
    tab = b.dataset.tab;
    render();
    toTabTop();
  }
};
// After picking a tab, start at the top of it (with focus there for keyboard and screen readers).
function toTabTop() {
  window.scrollTo({ top: 0, behavior: 'instant' });
  const m = document.getElementById('cgMain');
  if (m) {
    m.setAttribute('tabindex', '-1');
    m.focus({ preventScroll: true });
  }
}
mod.onclick = e => {
  if (e.target === mod) closeM();
};
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeM();
});
document.addEventListener('input', e => {
  const k = e.target.dataset?.info,
    f = e.target.dataset?.pf;
  if (k) {
    C.info[k] = e.target.value;
    save();
  }
  if (f && (f === 'rel' || f === 'town' || e.target.value.trim())) {
    C[f] = e.target.value.trim();
    save();
    document.getElementById('vP').textContent = C.name + "'s view";
    document.getElementById('selP').selectedOptions[0].textContent = isSelf()
      ? t('Me ({name})', { name: C.full })
      : C.full;
  }
});
document.addEventListener('change', e => {
  if (e.target.dataset?.pf === 'town') {
    sceneAfterRender();
    return;
  }
  if (e.target.dataset?.change === 'heroName') {
    (C.look ??= {}).heroName = e.target.value.trim().slice(0, 20);
    render();
    return;
  }
  const ak = e.target.dataset?.ach;
  if (ak) {
    C.achRewards ??= {};
    const v = e.target.value.trim();
    if (v) C.achRewards[ak] = v;
    else delete C.achRewards[ak];
    render();
    return;
  }
  const p = e.target.dataset?.set;
  if (!p) return;
  const el = e.target,
    v = el.type === 'checkbox' ? el.checked : /^\d+$/.test(el.value) ? +el.value : el.value;
  if (p.startsWith('esc.')) {
    const n = p.slice(4),
      l = C.alerts.escTo;
    el.checked ? l.includes(n) || l.push(n) : l.splice(l.indexOf(n), 1);
  } else {
    const [root, ...ks] = p.split('.'),
      o = root === 'p' ? C.alerts : (S.mine[S.me] ??= defMine());
    let t = o;
    ks.slice(0, -1).forEach(k => (t = t[k]));
    t[ks.at(-1)] = v;
  }
  const f = document.activeElement?.dataset?.set;
  render();
  if (f && el.type !== 'checkbox' && el.tagName === 'INPUT') document.querySelector(`[data-set="${f}"]`)?.focus();
});
document.getElementById('selP').onchange = e => {
  S.cur = e.target.value;
  selD = today;
  render();
};
document.getElementById('selMe').onchange = e => {
  S.me = e.target.value;
  render();
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (!b) return;
  const a = b.dataset.a,
    id = b.dataset.id;
  const H = {
    close: closeM,
    newEvent: () => {
      if (b.dataset.d) selD = b.dataset.d;
      eventForm();
    },
    editEvent: () => eventForm(C.events.find(x => x.id === id)),
    delEvent: () => {
      const x = C.events.find(x => x.id === id);
      openM(
        `<h2>Delete "${esc(x.title)}"?</h2><p>${x.repeat !== 'none' ? 'This removes every repeat of it. ' : ''}It will disappear from ${esc(C.name)}'s screen too.</p><div class="acts"><button data-a="close">Keep it</button><button class="pri" data-a="delEventOk" data-id="${id}">Delete</button></div>`,
      );
    },
    delEventOk: () => {
      const x = C.events.find(x => x.id === id);
      C.events = C.events.filter(x => x.id !== id);
      act(`${S.me} deleted "${x.title}"`);
      closeM();
      render();
    },
    evDone: () => {
      const x = C.events.find(x => x.id === id);
      (x.done ??= {})[b.dataset.n] = Date.now();
      act(`${view === 'p' ? C.name : S.me} handled "${x.title}"`);
      render();
    },
    newAppt: () => {
      if (b.dataset.d) selD = b.dataset.d;
      apptForm();
    },
    editAppt: () => apptForm(C.appts.find(x => x.id === id)),
    delAppt: () => {
      const x = C.appts.find(x => x.id === id);
      openM(
        `<h2>Delete "${esc(x.title)}"?</h2><p>It will disappear from ${esc(C.name)}'s screen too.</p><div class="acts"><button data-a="close">Keep it</button><button class="pri" data-a="delApptOk" data-id="${id}">Delete</button></div>`,
      );
    },
    delApptOk: () => {
      const x = C.appts.find(x => x.id === id);
      C.appts = C.appts.filter(x => x.id !== id);
      act(`${S.me} deleted "${x.title}"`);
      closeM();
      render();
    },
    remindNow: () => {
      const x = C.appts.find(x => x.id === id);
      toast('Sent to ' + C.name, 'Reminder: ' + x.title);
      sendMsg(
        `Reminder: ${x.title}, ${dayLbl(x.date).toLowerCase()} at ${fmtT(x.time)}.${x.notes ? ' ' + x.notes : ''}`,
      );
      render();
    },
    selDay: () => {
      selD = b.dataset.d;
      render();
    },
    mon: () => {
      calM = new Date(calM.getFullYear(), calM.getMonth() + +b.dataset.n, 1);
      render();
    },
    newMed: () => medForm(),
    editMed: () => medForm(C.meds.find(x => x.id === id)),
    delMed: () => {
      C.meds = C.meds.filter(x => x.id !== id);
      render();
    },
    refill: () => {
      const m = C.meds.find(x => x.id === id);
      m.left += 30 * m.perDay;
      act(`${S.me} logged a refill of ${m.name}`);
      render();
    },
    nudge: () => {
      if (b.dataset.k === 'all') {
        const list = doses(today)
          .filter(x => x.st === 'bad')
          .map(x => `${x.m.name} (${fmtT(x.t)})`);
        sendMsg(`Did you take your ${list.join(', ')}? If so, tap "I took it" for each one.`);
        toast('Sent to ' + C.name, 'One reminder for all of them');
        render();
        return;
      }
      const [mid, t] = b.dataset.k.split('@'),
        m = C.meds.find(x => x.id === mid);
      sendMsg(`Did you take your ${m.name} (${fmtT(t)})? If so, tap "I took it".`);
      render();
    },
    quick: () => {
      document.getElementById('mTxt').value = b.textContent;
    },
    send: () => {
      const t = document.getElementById('mTxt').value.trim();
      if (t) {
        sendMsg(t);
        toast(
          'Sent to ' + C.name,
          Object.keys(C.alerts.msg)
            .filter(k => C.alerts.msg[k])
            .map(k => CHL[k])
            .join(' + ') || 'Shown in the app',
        );
        render();
      }
    },
    addPortal: () => {
      const g = i => document.getElementById(i),
        n = g('ptN'),
        uEl = g('ptU');
      let u = uEl.value.trim();
      if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u;
      n.setCustomValidity(n.value.trim() ? '' : 'Give this portal a name');
      uEl.setCustomValidity(
        safeUrl(u) !== '#' && /\./.test(hostOf(u)) ? '' : 'Enter a web address like mychart.example.org',
      );
      if (!n.reportValidity() || !uEl.reportValidity()) return;
      (C.portals ??= []).push({ id: uid(), name: n.value.trim(), url: safeUrl(u), note: g('ptO').value.trim() });
      act(`${S.me} added ${n.value.trim()}`);
      render();
    },
    delPortal: () => {
      C.portals = (C.portals || []).filter(p => p.id !== id);
      render();
    },
    addC: () => {
      const v = i => document.getElementById(i).value.trim();
      if (v('cN')) {
        C.contacts.push({ name: v('cN'), role: v('cR'), phone: v('cP') });
        render();
      }
    },
    delC: () => {
      C.contacts.splice(+b.dataset.i, 1);
      render();
    },
    take: () => {
      const k = b.dataset.k,
        [mid] = k.split('@'),
        m = C.meds.find(x => x.id === mid),
        x = doses(today).find(y => y.k === k);
      if (!m || !x || x.early || x.st === 'ok') return render();
      const sx = ((C.logSt ??= {})[today] ??= {});
      (C.log[today] ??= {})[k] = Date.now();
      ((C.logBy ??= {})[today] ??= {})[k] = C.name;
      // Checked off well after it was due: the time is when they said so, not when they took it.
      if (Date.now() - x.dueAt > 3600e3) sx[k] = 'late';
      else delete sx[k];
      m.left = Math.max(0, m.left - 1);
      act(sx[k] === 'late' ? `${C.name} said they took ${m.name} (${fmtT(x.t)})` : `${C.name} took ${m.name}`);
      render();
    },
    notSure: () => {
      const k = b.dataset.k,
        m = C.meds.find(x => x.id === k.split('@')[0]);
      if (!m) return;
      ((C.logSt ??= {})[today] ??= {})[k] = 'unsure';
      ((C.logBy ??= {})[today] ??= {})[k] = C.name;
      act(`${C.name} isn't sure about ${m.name} (${fmtT(k.split('@')[1])})`);
      render();
    },
    untake: () => {
      const k = b.dataset.k,
        m = C.meds.find(x => x.id === k.split('@')[0]);
      if (!C.log[today]?.[k]) return;
      delete C.log[today][k];
      if (C.logSt?.[today]) delete C.logSt[today][k];
      m.left++;
      act(`${C.name} undid ${m.name}`);
      render();
    },
    ack: () => {
      C.msgs.find(x => x.id === id).ack = true;
      act(`${C.name} read a message`);
      render();
    },
    signOut: () => {
      if (LIVE) return LIVE.signOut();
      if (TRY) {
        location.href = '/';
        return;
      }
      S.signedIn = false;
      gStep = 'start';
      render();
    },
    sso: () => {
      gStep = b.dataset.p === 'email' ? 'email' : b.dataset.p;
      rGate();
    },
    gJoin: () => {
      gStep = 'join';
      rGate();
      document.getElementById('gCode')?.focus();
    },
    gBack: () => {
      gStep = 'start';
      rGate();
    },
    gJoinGo: () => {
      gStep = 'invite';
      rGate();
    },
    gPick: () => {
      S.signedIn = true;
      if (id === 'new') {
        render();
        personForm();
      } else {
        S.cur = id;
        tab = 'overview';
        render();
      }
    },
    testAlert: () => {
      const a = C.alerts,
        ch = Object.keys(a.med).filter(k => a.med[k] && k === 'push'); // texts and calls aren't sent yet
      if (!ch.length) {
        toast('Nothing sent', 'All medicine reminder channels are off.');
        return;
      }
      ch.forEach((k, i) =>
        setTimeout(() => {
          if ((k === 'text' || k === 'call') && (!a.phone || !a.consent))
            toast(CHL[k] + ' skipped', 'Add a phone number and record consent first.');
          else
            toast(
              CHL[k] + ' to ' + C.name,
              k === 'call'
                ? '"Hi ' + C.name + ', this is Footbridge. It is time for your medicine. Press 1 if you have taken it."'
                : 'Footbridge: Time for your medicine. Open the app to check it off.',
            );
        }, i * 700),
      );
    },
    newChore: () => choreForm(),
    editChore: () => choreForm(C.chores.find(x => x.id === id)),
    delChore: () => {
      C.chores = C.chores.filter(x => x.id !== id);
      render();
    },
    choreDo: () => {
      const c = C.chores.find(x => x.id === id);
      (C.choreLog[today] ??= {})[id] = Date.now();
      act(`${C.name} finished "${c.title}"`);
      render();
    },
    choreUndo: () => {
      if (C.choreLog[today]) delete C.choreLog[today][id];
      render();
    },
    kidSend: () => {
      sendUp(b.dataset.t);
      toast('Sent', 'Your family will see it.');
      render();
      // keep focus on the same button, now showing Sent, and give it a little pop
      const nb = [...document.querySelectorAll('#parent [data-a=kidSend]')].find(x => x.dataset.t === b.dataset.t);
      nb?.focus();
      nb?.classList.add('pop');
    },
    upSend: () => {
      if (!canType()) return;
      const box = document.getElementById('upTxt'),
        v = box?.value.trim();
      if (!v) return box?.focus();
      sendUp(v.slice(0, UP_MAX));
      toast(t('Sent'), isKid() ? t('Your family will see it.') : t('Your care team will see it.'));
      render();
      document.querySelector('#parent [data-a=upSend]')?.focus();
    },
    upReplyOpen: () => {
      replyOpen.add(id);
      render();
      document.getElementById('rp-' + id)?.focus();
    },
    upReplyClose: () => {
      replyOpen.delete(id);
      render();
    },
    upReply: () => {
      if (!canType()) return;
      const m = C.msgs.find(x => x.id === id),
        box = document.getElementById('rp-' + id),
        v = box?.value.trim();
      if (!v) return box?.focus();
      sendUp(v.slice(0, UP_MAX), m?.text);
      if (m) m.ack = true;
      replyOpen.delete(id);
      toast(t('Sent'), t('Replied to {name}', { name: m?.from || '' }));
      render();
    },
    famRead: () => {
      tab = 'msgs';
      render();
    },
    famOn: () => {
      const P = S.people.find(p => p.id === document.getElementById('famWho')?.value);
      if (!P) return;
      // A child in the conversation: the parent confirms first, as for typed messages.
      if (isKid(C) || isKid(P)) return famKidForm(P);
      famConnect(P, b);
    },
    famOff: async () => {
      if (b.dataset.sure !== '1') {
        b.dataset.sure = '1';
        b.textContent = t('Tap again to turn off and delete their messages');
        return;
      }
      const l = (S.links || []).find(x => x.id === b.dataset.l);
      if (!l) return;
      b.disabled = true;
      try {
        if (LIVE) await LIVE.disconnect(l.id);
        else S.links = S.links.filter(x => x.id !== l.id);
        act(`${S.me} turned off messages between ${l.a.name} and ${l.b.name}`);
      } catch (e) {
        toast(t('That did not work'), e.message);
      }
      save();
      render();
    },
    famOpen: () => {
      famOpen.add(b.dataset.l);
      render();
      document.getElementById('fm-' + b.dataset.l)?.focus();
    },
    famClose: () => {
      famOpen.delete(b.dataset.l);
      render();
    },
    famSend: () => {
      const l = (S.links || []).find(x => x.id === b.dataset.l),
        box = document.getElementById('fm-' + b.dataset.l),
        v = box?.value.trim();
      if (!l || !canType()) return;
      if (!v) return box?.focus();
      famSend(l, v.slice(0, UP_MAX));
      famOpen.delete(l.id);
      toast(t('Sent'), t('{name} will see it.', { name: otherIn(l).name }));
      render();
    },
    famQuick: () => {
      const l = (S.links || []).find(x => x.id === b.dataset.l);
      if (!l) return;
      famSend(l, t(b.dataset.t));
      toast(t('Sent'), t('{name} will see it.', { name: otherIn(l).name }));
      render();
    },
    famSeen: () => {
      const l = (S.links || []).find(x => x.id === b.dataset.l);
      if (!l) return;
      const me = sideIn(l);
      l.msgs.forEach(m => m.side !== me && (m.seen = true));
      save();
      render();
    },
    kidReply: () => {
      const m = C.msgs.find(x => x.id === id);
      sendUp(b.dataset.t, m?.text);
      if (m) m.ack = true;
      toast('Sent', `Replied "${b.dataset.t}"`);
      render();
    },
    ackUp: () => {
      const m = C.msgs.find(x => x.id === id);
      if (m) {
        m.ack = true;
        m.seenBy = S.me; // the child sees "Seen by (name)"
      }
      render();
    },
    kidTypeOn: () => kidTypeForm(),
    // From your own profile: go to Care info's team card, set up to invite a backup person.
    backupInvite: () => {
      tab = 'info';
      render();
      const r = document.getElementById('tRole');
      if (r) {
        r.value = 'caregiver';
        r.dispatchEvent(new Event('change', { bubbles: true }));
        r.scrollIntoView({ block: 'center' });
        r.focus();
      } else toast(t('Invites work once you sign in'), t('In the demo, nothing is sent.'));
    },
    soloBackupNo: () => {
      C.soloBackupSeen = true;
      render();
    },
    kidTypeOff: () => {
      delete C.kidTyping;
      act(`${S.me} turned off typed messages for ${C.name}`);
      render();
    },
    addCanned: () => {
      const v = document.getElementById('cnN').value.trim();
      if (v && !C.canned.includes(v)) {
        C.canned.push(v);
        render();
      }
    },
    delCanned: () => {
      C.canned.splice(+b.dataset.i, 1);
      render();
    },
    toggleMeds: () => {
      C.useMeds = b.checked;
      render();
    },
    checkIn: () => {
      C.checkins[today] = Date.now();
      act(`${C.name} checked in`);
      const n = streakInfo().cur;
      toast('Checked in!', n > 1 ? `${n}-day streak. Keep it up!` : 'Streak started!');
      render();
    },
    kTheme: () => {
      C.theme = b.dataset.t;
      render();
      custRefresh(b);
    },
    kLook: () => {
      (C.look ??= {})[b.dataset.k] = b.dataset.v;
      render();
      custRefresh(b);
    },
    kSkin: () => {
      (C.look ??= {}).skin = b.dataset.v;
      render();
      custRefresh(b);
    },
    kCustom: () => custForm(),
    kidDeal: () => dealForm(id ? (C.goals || []).find(x => x.id === id) : null),
    dealYes: () => {
      const p = C.proposals.find(x => x.id === id);
      applyDeal(p, p.counter.target, p.counter.reward);
      toast("It's a deal!", p.title);
      render();
    },
    dealNo: () => {
      const p = C.proposals.find(x => x.id === id);
      p.status = 'declined';
      p.decidedAt = Date.now();
      p.parentNote = '';
      act(`${C.name} said no thanks to the counter-offer`);
      render();
    },
    dealAccept: () => {
      const p = C.proposals.find(x => x.id === id);
      applyDeal(p, p.target, p.reward);
      toast('Deal accepted', p.title);
      render();
    },
    dealCounter: () => counterForm(C.proposals.find(x => x.id === id)),
    dealDecline: () => declineForm(C.proposals.find(x => x.id === id)),
    newGoal: () => goalForm(),
    editGoal: () => goalForm(C.goals.find(x => x.id === id)),
    delGoal: () => {
      C.goals = C.goals.filter(x => x.id !== id);
      render();
    },
    payReward: () => {
      (C.paid ??= {})[b.dataset.k] = Date.now();
      act(`${S.me} gave a reward`);
      toast('Marked as given', 'Nice!');
      render();
    },
    lockSetup: () => lockSetup(),
    display: () => displayForm(),
    mychart: () => mychartForm(),
    gcalConnect: () => gcalSync(true),
    gcalUpdate: () => gcalSync(false),
    gcalStop: () => gcalStop(),
    unlock: () => unlockForm(),
    pickP: () => {
      S.cur = id;
      selD = today;
      render();
    },
    newPerson: () => personForm(),
    delPerson: () => {
      if (LIVE) return LIVE.confirmRemove(C);
      if (S.people.length < 2) {
        openM(
          `<h2>Can't remove</h2><p>Footbridge needs at least one person. Add someone else first.</p><div class="acts"><button class="pri" data-a="close">OK</button></div>`,
        );
        return;
      }
      openM(
        `<h2>Remove ${esc(C.full)}?</h2><p>Their medications, appointments, messages and notes will be deleted for the whole care team.</p><div class="acts"><button data-a="close">Keep</button><button class="pri" data-a="delPersonOk">Remove</button></div>`,
      );
    },
    delPersonOk: () => {
      S.people = S.people.filter(p => p.id !== C.id);
      S.cur = S.people[0].id;
      tab = 'overview';
      closeM();
      render();
    },
    addT: () => {
      const n = document.getElementById('tN').value.trim();
      if (n && !S.team.some(t => t.name === n)) {
        S.team.push({ name: n, role: document.getElementById('tR').value });
        render();
      }
    },
    delT: () => {
      S.team.splice(+b.dataset.i, 1);
      render();
    },
    zoom: () => {
      zoom = +b.dataset.z;
      try {
        localStorage.setItem('fb-z', zoom);
      } catch (e) {}
      render();
    },
  };
  H[a]?.();
});
setInterval(() => {
  if (S && S.people.length && view === 'p' && !mod.classList.contains('on')) render();
}, 60000);
window.PL = {
  get S() {
    return S;
  },
  set S(v) {
    S = v;
  },
  get C() {
    return C;
  },
  get view() {
    return view;
  },
  set view(v) {
    view = v;
  },
  set tab(v) {
    tab = v;
  },
  render,
  openM,
  closeM,
  toast,
  esc,
  uid,
  blankPerson,
  defAlerts,
  defMine,
  kidDefaults,
};
Object.assign(window.PL, { ds, addD, doses, parseD, fmtT }); // date and dose helpers for live.js (reminders)
function startTry() {
  TRY = true;
  S = sample();
  normalizeDemo();
  S.signedIn = true;
  document.querySelector('.top .demo')?.remove();
  const bar = document.createElement('div');
  bar.className = 'trybar';
  bar.setAttribute('role', 'status');
  bar.innerHTML =
    '<span><b>Demo</b> with sample people and data. Look around and try anything; nothing here is saved.</span><a href="/signin">Sign in to start</a>';
  document.body.prepend(bar);
  document.title = 'Footbridge demo';
  const so = document.querySelector('.signout');
  if (so) so.textContent = 'Leave demo';
  render();
}
(async () => {
  if (location.pathname === '/demo') {
    startTry();
    return;
  }
  try {
    const ctl = new AbortController();
    setTimeout(() => ctl.abort(), 2500);
    const r = await fetch('/api/health', { signal: ctl.signal });
    if (r.ok && (await r.json()).ok) {
      LIVE = await (await import('../live.js')).start(window.PL);
      return;
    }
  } catch (e) {}
  S = demoState();
  normalizeDemo();
  render();
})();

// Easter egg: on a child's screen, tapping the bridge logo 5 times quickly unlocks the
// secret Hero HQ theme (it then also appears in their Customize sheet).
{
  let taps = [];
  document.querySelector('.top .brand')?.addEventListener('click', () => {
    if (view !== 'p' || !C || !isKid()) return;
    const now = Date.now();
    taps = [...taps.filter(x => now - x < 4000), now];
    if (taps.length < 5) return;
    taps = [];
    const lk = (C.look ??= {}),
      first = !lk.unlocked?.hero;
    (lk.unlocked ??= {}).hero = true;
    lk.skin = 'hero';
    act(`${C.name} found the secret Hero HQ theme`);
    render();
    const fx = document.createElement('div');
    fx.className = 'heroflash';
    fx.setAttribute('role', 'status');
    fx.innerHTML = `<div>${HERO_SVG(120)}<b>${esc(t('Access granted'))}</b><span>${esc(first ? t('Hero HQ unlocked!') : t('Welcome back to Hero HQ'))}</span></div>`;
    document.body.appendChild(fx);
    setTimeout(() => fx.remove(), 2200);
  });
}
