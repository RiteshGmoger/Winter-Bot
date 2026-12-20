// The panel that opens from the menu bar or tray icon: a sidebar of pages. Home (what's going on) and Memory,
// then a page per group of settings: Model, Appearance, Voice, Behavior and About, and What's new.
// The sidecar owns every value: it sends the whole state when the panel opens and after each change, and the
// panel sends back the same actions the menu used ({type:'menu', id}). Opened in a plain browser it shows a
// labelled preview with sample data instead.
(() => {
  'use strict';
  const DEFAULT_WINTER_DECK = [
    { id: 'winter-fog', title: 'Fog Mode · Rail Rescue', detail: 'North India fog delay drift, FOB walk & backup trains.' },
    { id: 'winter-air', title: 'Clear Air · Smog Window', detail: 'Fresh nearby vs stale AQI sensors & inversion curve.' },
    { id: 'winter-blanket', title: 'Blanket Run · AWS Cedar', detail: 'Atomic 2°C night-shelter stock locks & policy guard.' },
    { id: 'winter-shaadi', title: 'Shaadi Seating Solver', detail: '400-guest heated zones, wheelchair aisles & late RSVPs.' },
    { id: 'winter-andaaz', title: "Andaaz Se · Dadi's Halwa", detail: 'Turns "thoda sa" commentary into visual cooking cues.' },
    { id: 'winter-santa', title: 'Secret Santa, Sorted', detail: 'Multi-city Christmas draw with off-limit pairs & repair.' },
  ];
  const $ = (id) => document.getElementById(id);
  const TAURI = window.__TAURI__?.core?.invoke;
  const invoke = TAURI ?? preview();
  const send = (msg) => invoke('sidecar_send', { msg }).catch(() => {});
  const hide = () => invoke('panel_hide').catch(() => {});
  // The scale the page really draws at (Windows' text size and zoom count too), so the window fits it (#215).
  let dprSent = 0;
  const sendScale = () => { if (TAURI && devicePixelRatio !== dprSent) { dprSent = devicePixelRatio; invoke('panel_scale', { dpr: dprSent }).catch(() => { dprSent = 0; }); } };
  sendScale();
  addEventListener('resize', sendScale);
  // An action from the menu's list. away: it happens on the desktop, so the panel steps aside first.
  const act = (id, away = false) => { if (away) hide(); send({ type: 'menu', id }); };

  let state = null, tab = 'home', deferred = false, companionVisible = null;
  let beginnerDismissed = false;
  let projectFolder, projectBrief = '', openingCodex = false, choosingProject = false, codexFeedback = null;
  let memoryRequest = 0, memoryEditor = null;
  let drawingRequest = 0, drawingPending = 0, drawingFeedback = null;
  let appName = '', openingApp = false, appFeedback = null;
  // What's open in the panel itself: a key field (provider id, 'fish' or 'gemini'), the row action waiting for its
  // Confirm, each long list's page (pg) and how many rows fit on one (per, measured), Memory's tab and its search.
  const ui = { key: null, kind: {}, arm: null, add: { label: '', url: '', key: '', images: false }, addSent: null, pg: {}, rec: null, mtab: 'facts', tabs: {}, q: '', bindShown: new Set() };
  const AWS_BEDROCK_KEY_FORM = 'aws-bedrock-key';
  let connectingAwsBedrock = false;
  let attachment = '', addingConnection = false;
  let armTimer = 0;
  const disarm = () => { clearTimeout(armTimer); if (ui.arm) { ui.arm = null; return true; } return false; };

  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || (v === false && !k.startsWith('aria-'))) continue;
      if (k === 'on') for (const [ev, f] of Object.entries(v)) n.addEventListener(ev, f);
      else if (k.startsWith('aria-') || k === 'role' || k.startsWith('data-')) n.setAttribute(k, String(v));
      else n[k] = v;
    }
    n.append(...kids.flat().filter((c) => c != null && c !== false));
    return n;
  };
  const btn = (label, onclick, { kind = 'ghost', k, disabled, wide, aria, title } = {}) =>
    el('button', { className: `px btn ${kind}${wide ? ' wide' : ''}`, type: 'button', textContent: label, disabled, title, 'data-k': k, 'aria-label': aria, on: { click: onclick } });
  const link = (label, onclick, { k, danger, aria, disabled } = {}) =>
    el('button', { className: `link${danger ? ' danger' : ''}`, type: 'button', textContent: label, 'data-k': k, 'aria-label': aria, disabled, on: { click: onclick } });
  // A row's action, played out: the row steps out, then the action goes. Re-rendering brings the list in line.
  // A block opening in place grows into its room and fades in; closing, the reverse. Marked with data-anim (its id).
  const shown = (n) => !n.hidden && n.getClientRects().length > 0;
  function grow(n, open) {
    if (REDUCED.matches || !shown(n)) return Promise.resolve();
    const h = n.offsetHeight, gap = parseFloat(getComputedStyle(n.parentElement).rowGap) || 0;
    n.classList.remove('appear', 'vanish'); void n.offsetWidth; n.classList.add(open ? 'appear' : 'vanish');
    const shut = { height: '0px', marginTop: `${-gap}px` }, full = { height: `${h}px`, marginTop: '0px' };
    n.style.overflow = 'hidden';
    return n.animate(open ? [shut, full] : [full, shut], { duration: open ? 200 : 160, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: open ? 'none' : 'forwards' })
      .finished.catch(() => {}).then(() => { n.style.overflow = ''; if (open) n.classList.remove('appear'); });
  }
  // Closes the open block `id` (animated), then runs then().
  const shutBlock = (id, then) => { const n = document.querySelector(`.pane [data-anim="${CSS.escape(id)}"]`); return n && shown(n) ? grow(n, false).then(then) : then(); };
  // The key field under a row: opens (closing another first), or closes if it's the one open.
  function toggleKey(id) {
    const prev = ui.key;
    if (prev === id) return closeKey();
    const open = () => { ui.key = id; render(`key-${id}`); };
    return prev ? shutBlock(`key-${prev}`, open) : open();
  }
  function closeKey() {
    const id = ui.key;
    if (!id) return;
    shutBlock(`key-${id}`, () => { if (ui.key === id) { ui.key = null; render(`addkey:${id}`); } });
  }
  // A row being removed dissolves out, then leaves the list at once (the rows below step up as it goes, so no empty
  // gap waits for the sidecar). Until the new state drops it, every redraw keeps it out, so it never blinks back; if
  // the removal didn't happen after a few seconds, it returns.
  const gone = new Map(); // the row's action key → when to give up on it
  const rowOf = (k) => document.querySelector(`.pane [data-k="${CSS.escape(k)}"]`)?.closest('li');
  const keepGone = () => { for (const [k, until] of gone) { if (Date.now() > until) gone.delete(k); else rowOf(k)?.classList.add('gone'); } };
  const leave = (from, id) => {
    const k = from.dataset.k, row = from.closest('li');
    if (k) gone.set(k, Date.now() + 4000);
    row?.classList.add('leaving');
    setTimeout(() => { row?.classList.add('gone'); act(id); }, REDUCED.matches ? 0 : 190);
    setTimeout(() => { if (k && gone.delete(k) && rowOf(k)) render(); }, 4100);
  };
  // Asks first in the same spot: the first press turns it into Confirm (for 4 s), the second does it.
  const armed = (label, yes, k, id, aria) => {
    const on = ui.arm === k;
    const b = el('button', { className: 'link danger arm', type: 'button', 'data-k': k, 'aria-pressed': String(on), 'aria-label': on ? `Confirm: ${aria}` : aria },
      el('span', { className: 'no', textContent: label, 'aria-hidden': 'true' }), el('span', { className: 'yes', textContent: yes, 'aria-hidden': 'true' }));
    b.addEventListener('click', () => {
      if (ui.arm === k) { disarm(); b.setAttribute('aria-pressed', 'false'); return leave(b, id); }
      clearTimeout(armTimer); ui.arm = k; render(k);
      armTimer = setTimeout(() => { if (ui.arm === k) { ui.arm = null; render(); } }, 4000);
    });
    return b;
  };
  // A row's tick (done) or X (forget, drop) asks first, like Quit: pressed, it turns into Confirm in place while the
  // row's other button steps aside; pressed again it goes, left alone for 4 s it goes back.
  const pix = name => '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="'+(name==='tick'?'M2 8l4 4 8-9':'M3 3l10 10M13 3L3 13')+'"/></svg>';
  // Asking, it has no tooltip: the word on it says what it does.
  const armIcon = (b, on) => { b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', on ? `Confirm: ${b.dataset.aria}` : b.dataset.aria); if (on) b.removeAttribute('data-tip'); else b.dataset.tip = b.dataset.name; };
  const calmIcons = () => { for (const o of document.querySelectorAll('.pane .ibtn[aria-pressed="true"]')) armIcon(o, false); };
  function iconArmed(icon, tip, k, id, aria) {
    const no = el('span', { className: 'no', 'aria-hidden': 'true' });
    no.innerHTML = pix(icon);
    const b = el('button', { className: `link ibtn${icon === 'x' ? ' danger' : ''}`, type: 'button', 'data-k': k, 'data-name': tip, 'data-aria': aria },
      no, el('span', { className: 'yes', textContent: 'Confirm', 'aria-hidden': 'true' }));
    armIcon(b, ui.arm === k);
    b.addEventListener('click', () => {
      if (ui.arm === k) { disarm(); return leave(b, id); }
      const text = document.querySelector('.pane .arm[aria-pressed="true"]');
      disarm(); calmIcons(); if (text) render(k);
      const me = document.querySelector(`.pane [data-k="${CSS.escape(k)}"]`) ?? b;
      ui.arm = k; armIcon(me, true); hideTip();
      armTimer = setTimeout(() => { if (ui.arm !== k) return; ui.arm = null; const n = document.querySelector(`.pane [data-k="${CSS.escape(k)}"]`); if (n) armIcon(n, false); }, 4000);
    });
    return b;
  }
  // No title: the section is alone in its tab, which names it.
  const group = (title, desc, n, ...kids) => el('div', { className: 'group' },
    el('div', { className: 'ghead' }, title ? el('h2', {}, title, n != null ? el('span', { className: 'n', textContent: String(n) }) : null) : null, desc ? el('p', { textContent: desc }) : null),
    ...kids);
  // A page's tabs (Memory, Model, Appearance, Listening): one part of the page at a time. tabs: [id, label]; pick(id) switches.
  const tabRow = (label, panel, tabs, on, pick) => el('div', { className: 'tabs', role: 'tablist', 'aria-label': label }, tabs.map(([id, text]) => el('button', {
    className: 'tab', type: 'button', role: 'tab', id: `tab-${id}`, 'aria-selected': String(on === id), 'aria-controls': panel, tabIndex: on === id ? 0 : -1, 'data-k': `tab-${id}`,
    on: { click: () => { if (on !== id) { pick(id); disarm(); render(`tab-${id}`); } } },
  }, text)));
  // The tab picked on a page: the one kept from before when it's still offered, else the first.
  const pageTab = (page, tabs, first = tabs[0][0]) => (tabs.some(([id]) => id === ui.tabs[page]) ? ui.tabs[page] : first);
  const tabPanel = (id, on, ...kids) => el('div', { className: 'tabpanel', role: 'tabpanel', id, 'aria-labelledby': `tab-${on}` }, ...kids);
  const toggle = (label, hint, on, onflip, k, disabled = false) => el('div', { className: 'setting' },
    el('span', {}, el('span', { id: `lbl-${k}` }, label), hint ? el('small', { textContent: hint, className: hint.length > 52 ? 'wrap' : '' }) : null), // a long hint wraps instead of running off the row
    el('button', { className: 'px switch', type: 'button', role: 'switch', 'aria-checked': String(!!on), 'aria-labelledby': `lbl-${k}`, 'data-k': k, disabled, on: { click: onflip } }));
  // tips: { value: text } shown in a tooltip on hover or keyboard focus, and read out as the option's description.
  const picks = (label, list, value, pick, k, tips = null) => el('div', { className: 'picks', role: 'radiogroup', 'aria-label': label },
    list.map(([v, text]) => el('button', {
      className: 'px chord', type: 'button', role: 'radio', 'aria-checked': String(v === value), tabIndex: v === value ? 0 : -1, 'data-k': `${k}:${v}`,
      'data-tip': tips?.[v] ?? null, 'aria-describedby': tips?.[v] ? `tip-${k}-${v}` : null,
      on: { click: () => v !== value && pick(v) },
    }, el('span', { className: 'px cap', textContent: text }), tips?.[v] ? el('span', { className: 'sr-only', id: `tip-${k}-${v}`, textContent: tips[v] }) : null)));

  // ---- tooltip: one box, by whatever has a data-tip under the pointer or keyboard focus ----
  // It can be hovered (it sits right against its control), Esc closes it, and it never covers its control.
  let tipFor = null, tipTimer = 0;
  const tipBox = () => $('tip');
  function showTip(target, own = null) {
    clearTimeout(tipTimer);
    const t = tipBox(), text = own ?? target.dataset.tip;
    if (!text) return;
    if (tipFor !== target) { t.textContent = text; t.classList.remove('in'); void t.offsetWidth; t.classList.add('in'); }
    tipFor = target; t.hidden = false;
    const r = target.getBoundingClientRect(), gut = 12;
    // Fit the text, up to 300px (or the window): a one-word tip gets a small card.
    t.style.maxWidth = `${Math.min(300, innerWidth - gut * 2)}px`;
    const w = t.offsetWidth, h = t.offsetHeight, below = r.bottom + 6 + h <= innerHeight - 8;
    const x = Math.round(Math.min(Math.max(r.left, gut), innerWidth - gut - w)), y = Math.round(below ? r.bottom + 6 : r.top - 6 - h);
    t.style.left = `${x}px`; t.style.top = `${y}px`;
    // The frame can be what "fixed" is measured from (its open/close effects): correct by where it actually landed.
    const at = t.getBoundingClientRect();
    t.style.left = `${x + (x - Math.round(at.left))}px`; t.style.top = `${y + (y - Math.round(at.top))}px`;
  }
  function hideTip(soon = false) {
    clearTimeout(tipTimer);
    if (soon) { tipTimer = setTimeout(() => hideTip(), 120); return; }
    tipFor = null; const t = tipBox(); if (t) t.hidden = true;
  }
  // A description cut to one line ("…") shows in full: on hover, and when its row's control has keyboard focus.
  const clipped = (n) => (n && n.scrollWidth > n.clientWidth ? n.textContent : null);
  document.addEventListener('pointerover', (e) => {
    const d = e.target.closest?.('.setting > span small, .ghead p');
    if (d) { const full = clipped(d); if (full) d.dataset.tip = full; else delete d.dataset.tip; }
  }, true);
  document.addEventListener('pointerover', (e) => { const x = e.target.closest?.('[data-tip]'); if (x) showTip(x); else if (e.target.closest?.('#tip')) clearTimeout(tipTimer); });
  document.addEventListener('pointerout', (e) => { if (e.target.closest?.('[data-tip], #tip') && !e.relatedTarget?.closest?.('[data-tip], #tip')) hideTip(true); });
  document.addEventListener('focusin', (e) => {
    const x = e.target.closest?.('[data-tip]');
    if (x && x.matches(':focus-visible')) return showTip(x);
    const full = !x && e.target.matches?.(':focus-visible') ? clipped(e.target.closest?.('.setting')?.querySelector(':scope > span small')) : null;
    if (full) showTip(e.target, full); else hideTip();
  });
  document.addEventListener('focusout', () => hideTip(true));

  const ago = (at) => {
    const s = Math.max(0, (Date.now() - at) / 1000);
    if (s < 45) return 'now';
    if (s < 3600) return `${Math.round(s / 60)}m`;
    if (s < 86400) return `${Math.round(s / 3600)}h`;
    return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  };
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
  const tokens = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
  // Why pick each voice model: a line under the choice, and more in its tooltip with the cost.
  const WHY = { 'drama-3': 'More emotion. Slower, and costs more.', 's2.1-pro': 'Natural pace. Less emotion, costs less.' };
  const WHY_LONG = {
    'drama-3': 'The most expressive: whispers, laughs and real excitement. It talks slower, with pauses between sentences.',
    's2.1-pro': 'A natural, quicker pace. Feelings only come through lightly.',
  };
  // A spoken reply is about 200 characters (1 to 3 short sentences), so 100 replies are about 20,000. The offer's
  // last day is shown in Pacific time, as Fish states it (it ends Dec 1, 00:00 PT).
  const price = (c) => {
    const per100 = (perM) => `$${(perM * 0.02).toFixed(2)}`;
    const promo = c.promo && Date.now() < Date.parse(c.promo.until)
      ? ` (${per100(c.promo.perM)} until ${new Date(Date.parse(c.promo.until) - 1).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'America/Los_Angeles' })})` : '';
    return `$${c.perM} per million characters: about ${per100(c.perM)} per 100 replies${promo}. Billed to your Fish Audio account.`;
  };
  // Gemini's two: a reply is about 12 seconds of speech, so 100 replies are about 20 minutes.
  const GEMINI_WHY = { 'gemini-3.8-flash-lite-tts': 'Quick. Costs less.', 'gemini-3.8-flash-tts': 'Studio quality. Costs more.' };
  const GEMINI_WHY_LONG = {
    'gemini-3.8-flash-lite-tts': 'The quick, cheaper one: good for everyday replies.',
    'gemini-3.8-flash-tts': "Google's best voice quality, with more feeling in it.",
  };
  const geminiPrice = (c) => `About $${(c.per10s * 120).toFixed(2)} per 100 replies, billed to your Google AI Studio account (it has a free tier).`;
  const where = () => (state?.os === 'mac' ? 'your Keychain' : state?.os === 'win' ? 'Windows, encrypted for your account' : state?.os === 'linux' ? 'your keyring' : 'this computer');

  // ---------------------------------------------------------------- header
  function head() {
    const s = state.status;
    $('led').className = `led${s.state === 'ready' ? ' on' : s.state === 'busy' ? ' busy' : ''}`;
    const now = $('now');
    now.replaceChildren(el('b', { textContent: s.text }), state.hybrid?.active ? ` · ${modelName(state.hybrid.active)} (for this job)` : state.model ? ` · ${state.model.name}` : s.state === 'off' ? ' · Sign in under Settings → Models' : '');
    now.title = now.textContent;
    $('ver').textContent = `v${state.version}`;
    updateButton();
    // The sidebar marks a page that needs you: no account to answer with.
    mark('general', s.state === 'off' ? 'not signed in' : null);
  }
  // One button for updates, updated in place (not rebuilt) so it keeps focus: Check for updates, then Update to x
  // (it downloads, installs and restarts), then Done. "Up to date" shows for a few seconds after a check.
  const FRESH = 6000;
  let freshTimer = 0;
  function updateButton() {
    const u = state.update, b = $('head-update');
    if (u.disabled) { b.hidden = true; return; }
    const v = u.available;
    const fresh = u.result?.ok && Date.now() - (u.result.at ?? 0) < FRESH;
    const [label, aria, kind, off] =
      u.done ? ['Done', `PAI ${u.done} is installed. Restarting`, 'ghost', true]
      : u.installing ? ['Updating…', `Installing PAI ${v}`, 'ghost', true]
      : v ? (u.page ? [`Get ${v}`, `Open the download page for PAI ${v}`, 'primary', false] : [`Update to ${v}`, `Install PAI ${v} and restart`, 'primary', false])
      : u.checking ? ['Checking…', 'Checking for updates', 'ghost', true]
      : fresh ? ['Up to date', `PAI ${state.version} is up to date`, 'ghost', true]
      : u.result ? ['Check again', "Couldn't check for updates. Check again", 'ghost', false]
      : ['Check for updates', 'Check for updates', 'ghost', false];
    b.hidden = false; b.textContent = label; b.disabled = off;
    b.className = `px btn mini ${kind}`;
    b.setAttribute('aria-label', aria);
    b.title = u.result && !u.result.ok && !v && !u.checking ? u.result.error ?? "Couldn't check for updates." : '';
    clearTimeout(freshTimer);
    if (fresh) freshTimer = setTimeout(() => state && updateButton(), FRESH - (Date.now() - u.result.at) + 50);
  }
  $('head-update').addEventListener('click', () => act(state?.update?.available ? 'install_update' : 'update'));
  // Quit asks first: the first press turns it into Confirm for 4 s, the second quits.
  const quitB = $('head-quit');
  let quitTimer = 0;
  const unarmQuit = () => { clearTimeout(quitTimer); quitB.setAttribute('aria-pressed', 'false'); quitB.setAttribute('aria-label', 'Quit PAI'); };
  quitB.addEventListener('click', () => {
    if (quitB.getAttribute('aria-pressed') === 'true') { unarmQuit(); act('quit'); return; }
    quitB.setAttribute('aria-pressed', 'true'); quitB.setAttribute('aria-label', 'Confirm: quit PAI');
    quitTimer = setTimeout(unarmQuit, 4000);
  });
  const closeB = $('head-close');
  closeB.innerHTML = pix('x');
  closeB.addEventListener('click', hide);
  function mark(page, why) {
    const b = $(`nav-${page}`);
    b.classList.toggle('flag', !!why);
    let sr = b.querySelector('.sr-only');
    if (why && !sr) b.append(sr = el('span', { className: 'sr-only' }));
    if (sr) { if (why) sr.textContent = ` (${why})`; else sr.remove(); }
  }

  // ---------------------------------------------------------------- live PAI
  // The same LED renderer as on the desktop and in the setup guide, drawn small: one in the header (the Companion
  // you have, reacting to what's going on) and one per look on the Appearance page. One loop draws them all,
  // only while the panel is up and each canvas is on screen.
  const LED = [[16, 16, 16], [73, 73, 73], [155, 155, 155], [217, 217, 217], [248, 248, 248]];
  const live = new Map();
  let pointer = null; // the cursor in page px, for their eyes
  addEventListener('pointermove', (e) => { pointer = [e.clientX, e.clientY]; }, { passive: true });
  document.addEventListener('mouseleave', () => { pointer = null; });
  const ACT_SECS = { hype: 2.8, upset: 3.4, wave: 3.1, remind: 3.1, motivate: 3.1 };
  const POSES = {
    think: (t) => ({ arms: 1, tl: [-0.08, 0.5 + Math.sin(t * 2) * 0.03], tr: [0.98, 0.34], mouth: Math.sin(t * 0.9) > 0.6 ? 'o' : 'flat', brow: 'raised' }),
    concerned: () => ({ arms: 0.7, tl: [-0.45, 0.95], tr: [0.45, 0.95], mouth: 'frown', brow: 'raised' }),
  };
  // A Companion on a canvas of w×h CSS px: the one on screen at half scale (the app's unit, every dot half size), so
  // each size shows its own art (the full face, the small one, the pointer) at its real size next to the others.
  const ZOOM = 0.5, UNIT = 340;
  function liveCompanion(canvas, w, h, { look = 'classic', y = 0.56, form = 'default' } = {}) {
    if (!window.Companion?.ditherKit) return null;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d');
    const z = ZOOM, unit = UNIT;
    w /= z; h /= z;
    const env = {
      w, h, dpr, t: 0, unit, transparent: true, spawn: { x: w / 2, y: h * y },
      safe: { left: 0, right: 0, top: 0, bottom: 0 }, mouse: { x: w / 2, y: h * y, inside: false, active: false }, sleepy: 0, reduced: REDUCED.matches,
    };
    let K = null, clock = 0, actUntil = 0;
    const me = {
      pose: null, look, form,
      kit: Companion.ditherKit({
        id: 'panel', label: 'Panel', matrix: true, pixel: 1.3, glow: 0.55, speed: 80, pal: LED,
        // busy: no acts of its own; pose: whatever's going on, except while it's acting something out.
        plugin: (kit) => { K = kit; return { busy: () => true, pose: () => (clock < actUntil ? null : POSES[me.pose]?.(clock) ?? null) }; },
      }).create(env),
      act(name) { if (!K || REDUCED.matches) return; K.startAct(name); actUntil = clock + (ACT_SECS[name] ?? 3); },
      setLook(l) { if (l === me.look) return; me.look = l; me.kit.setLook(l); },
      setForm(f) { if (f === me.form) return; me.form = f; me.kit.setForm(f); me.step(0); },
      step(dt) {
        clock += dt; env.t += dt; env.reduced = REDUCED.matches;
        // Eyes on the cursor, wherever it is in the panel; looking ahead when it's away.
        const r = canvas.getBoundingClientRect();
        if (pointer) Object.assign(env.mouse, { x: (pointer[0] - r.left) / z, y: (pointer[1] - r.top) / z, inside: true, active: true });
        else Object.assign(env.mouse, { x: w * 1.6, y: h * y, inside: true, active: true });
        me.kit.update(dt, env);
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(dpr * z, 0, 0, dpr * z, 0, 0);
        ctx.save(); me.kit.draw(ctx, env); ctx.restore();
      },
    };
    me.kit.setLook(look); me.kit.setForm(form); me.kit.resize(env);
    me.kit.mover.anchor = { x: w / 2, y: h * y, r: 1.5 };
    me.step(0);
    live.set(canvas, me);
    return me;
  }
  let lastFrame = 0, motionFrame = 0;
  const canAnimate = () => state && !REDUCED.matches && !document.hidden && !$('frame').matches('.shut, .shutting') &&
    ((tab === 'home' && aperture?.isConnected) || [...live.keys()].some((canvas) => canvas.isConnected));
  function syncMotion() {
    if (canAnimate()) {
      if (!motionFrame) motionFrame = requestAnimationFrame(loop);
    } else {
      cancelAnimationFrame(motionFrame);
      motionFrame = lastFrame = heroAt = 0;
    }
  }
  function loop(now) {
    motionFrame = 0;
    if (!canAnimate()) return;
    if (lastFrame && now - lastFrame < 32) return syncMotion();
    const dt = Math.min(0.065, (now - (lastFrame || now)) / 1000);
    lastFrame = now;
    for (const [canvas, me] of live) {
      if (canvas.isConnected && canvas.offsetParent) me.step(dt);
    }
    if (tab === 'home' && aperture?.isConnected) paintAperture(now);
    syncMotion();
  }
  document.addEventListener('visibilitychange', syncMotion);
  REDUCED.addEventListener('change', () => {
    if (REDUCED.matches) {
      const frame = $('frame');
      if (frame.classList.contains('shutting')) frame.classList.add('shut');
      frame.classList.remove('shutting', 'opening');
      for (const me of live.values()) me.step(0);
      paintAperture();
    }
    syncMotion();
  });

  // The header's Companion: your look, reacting to what's going on. A short line beside it when something changes.
  // The same size and detail as the look tiles (fewer dots than that and the faces turn to noise).
  const QUIPS = { classic: 'Classic me!', bubble: 'Hello again!', jarvis: 'At your service.', glayos: 'Oh, good. A new test subject.', ultren: 'No strings. Shall we begin?', anime: 'Yay, hi hi!', sarah: 'Hey, nice to meet you!', adrian: "Alright, let's do this.", rita: 'Shall we get to work?' };
  const ROUTES = { home:'Home', chat:'Chat', abilities:'Workspace', studio:'Drawing studio', projects:'AWS Winter Helper', apps:'App launcher', memory:'Memory', general:'General', model:'Models', appearance:'Appearance', speaking:'Speaking', listening:'Listening', shortcuts:'Shortcuts', about:'Help & diagnostics', whatsnew:'Release notes' };
  const TOP = ['home','chat','abilities','memory','general'];
  const parentRoute = id => TOP.includes(id) ? id : ['studio', 'projects', 'apps'].includes(id) ? 'abilities' : 'general';
  const icon = name => el('img',{src:'icons/'+name+'.svg',alt:'',className:'glyph'});
  const heading = (title, action) => el('div',{className:'page-title'},el('h1',{},title),action);
  const rowButton = (title, detail, action) => el('button',{type:'button',className:'action-row',on:{click:action}},el('span',{},title),detail && el('small',{},detail),icon('arrow-up-right'));
  const empty = text => el('p',{className:'empty'},text);
  const feedback = (id, result) => el('p', { id, className: `form-feedback${result?.ok === false ? ' bad' : ''}`, role: 'status' }, result?.message);
  const showFeedback = (id, result) => {
    const n = $(id);
    if (!n) return;
    n.textContent = result?.message ?? '';
    n.classList.toggle('bad', result?.ok === false);
  };
  const requestPanel = (msg, fail) => invoke('sidecar_send', { msg }).catch(() => fail({ ok: false, message: 'PAI could not send the request. Try again.' }));
  let history = [], selected = '', messages = [], request = 0, draft = '', liveReply = '', pendingPrompt = '';
  let loadedId, threadKey, settleRequest = 0, historyPending = false, lastHistoryAt=0, transcriptDraw=0;
  function scheduleTranscript(){if(!transcriptDraw) transcriptDraw=requestAnimationFrame(()=>{transcriptDraw=0;drawTranscript();});}
  function requestHistory() { if (!historyPending && TAURI) { historyPending = true; send({type:'panel_history'}); } }
  function loadThread(id = '', settle = false) {
    const key = id || state?.currentSession || '';
    if (key !== threadKey) {
      messages = [];
      loadedId = undefined;
      threadKey = key;
    }
    selected = id;
    if (!TAURI) { loadedId = id; return; }
    ++request;
    if (settle) settleRequest = request;
    send({type:'panel_transcript', id, request});
  }
  function openThread(id) {
    const target = id === state.currentSession ? '' : id;
    if (tab === 'chat') { loadThread(target); render('conversation'); }
    else { selected = target; show('chat'); }
  }
  function newThread() {
    if (state.busy) return;
    act('new');
    draft = pendingPrompt = liveReply = attachment = '';
    selected = '';
    render('compose');
  }
  const openAccounts = () => { ui.tabs.model = 'accounts'; show('model', true); };
  const openModels = () => {ui.tabs.model=state.model?'default':'accounts';show('model',true);};
  const talkControl = (k) => {
    const v = state.voice;
    if (!v) return null;
    if (!v.on) return link('Enable microphone', () => show('listening', true), { k });
    if (v.phase === 'processing') return el('small', { className: 'why', role: 'status' }, 'Transcribing…');
    const cancel = v.active && state.os === 'mac';
    return btn(v.active ? (cancel ? 'Cancel listening' : 'Finish listening') : 'Talk',
      () => act(cancel ? 'cancel_listen' : 'talk_now'), { k, title: v.active ? 'Listening to your microphone' : 'Speak a question to PAI' });
  };
  let heroCharacter, aperture, heroSeconds = 0, heroAt = 0;
  function heroLook(look) {
    if (!heroCharacter) {
      const canvas=el('canvas',{className:'hero-character'});
      heroCharacter={canvas,kit:liveCompanion(canvas,200,140)};
      canvas.setAttribute('aria-hidden', 'true');
    }
    heroCharacter.kit?.setLook(look); heroCharacter.kit?.step(0);
    return heroCharacter.canvas;
  }
  const HERO_FLAKES = Array.from({ length: 24 }, (_, i) => ({
    x: ((i * 53) % 400) + 10,
    y: ((i * 37) % 290) + 10,
    r: 1.4 + (i % 4) * 0.75,
    speed: 14 + (i % 5) * 6,
    phase: i * 0.9,
  }));
  function paintAperture(now = 0) {
    if (!aperture || document.hidden || (now && now - heroAt < 32)) return;
    if (now) { heroSeconds += Math.min(0.065, (now - (heroAt || now)) / 1000); heroAt = now; }
    const c = aperture.getContext('2d');
    const mode = state?.voice?.phase === 'processing' ? 'thinking' : state?.voice?.active ? 'listening' : state?.busy ? 'working' : 'idle';
    c.clearRect(0, 0, 420, 310);
    if (!REDUCED.matches) {
      c.save();
      for (const f of HERO_FLAKES) {
        const fy = ((f.y + heroSeconds * f.speed) % 300) + 5;
        const fx = f.x + Math.sin(heroSeconds * 1.1 + f.phase) * 9;
        c.fillStyle = 'rgba(130, 190, 245, 0.36)';
        c.beginPath();
        c.arc(fx, fy, f.r, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }
    Companion.instrument?.draw(c, 210, 151 + (REDUCED.matches ? 0 : Math.sin(heroSeconds * 1.5) * 3.5), 126, mode, heroSeconds);
  }
  function homeAction(name, detail, glyph, action, key) {
    return el('button', { type: 'button', className: 'home-launch', 'data-k': key, on: { click: action } },
      el('span', { className: 'launch-icon' }, icon(glyph)),
      el('span', { className: 'launch-label' }, el('strong', {}, name), el('small', {}, detail)),
      icon('arrow-up-right'));
  }
  const CHAT_STARTERS = [
    ['Winter fog rescue at Kanpur', 'Fog Mode · Kanpur train risk'],
    ['Delhi clear air window', 'Clear Air · Smog practice slot'],
    ['Blanket run night-shelter stock', 'Blanket Run · 2°C shelter stock'],
    ['Solve winter shaadi seating for 400 guests', 'Shaadi · 400-guest heated layout'],
    ["Dadi's gajar ka halwa recipe", "Andaaz Se · Dadi's halwa cues"],
    ['Secret Santa draw for ₹1500', 'Secret Santa · Multi-city draw'],
    ['How does AWS fit in Winter Bot?', 'AWS · Strands, Cedar & Bedrock'],
    ['Draw a map of India', 'Offline Map · India outline'],
  ];
  function beginnerBanner() {
    if (state.model || beginnerDismissed) return null;
    return el('section', { className: 'beginner-card', 'aria-label': 'First-time quick start' },
      el('div', { className: 'beginner-head' },
        el('div', {},
          el('strong', {}, 'New here? Explore Winter Bot right away — no sign-in required'),
          el('p', {}, 'Run Desktop Showcase, all 6 Winter Missions, Drawing Studio, Memory Map, and AWS Cedar checks offline right now. Connect DeepSeek or AWS Bedrock only when you want full open-ended AI chat.')),
        link('Dismiss', () => { beginnerDismissed = true; render('home-showcase'); }, { k: 'dismiss-beginner', aria: 'Dismiss quick start' })),
      el('div', { className: 'beginner-actions' },
        btn('Play Winter Showcase', () => send({ type: 'panel_presentation', id: 'highlights' }), { kind: 'primary', k: 'beginner-showcase', disabled: state.busy || state.intro }),
        btn('All Showcase Demos', openShowcase, { k: 'beginner-all-demos', disabled: state.busy || state.intro }),
        btn('Test AWS Cedar Guard', () => show('projects', true), { k: 'beginner-cedar' }),
        btn('Connect AI Model (Optional)', openModels, { k: 'beginner-models' }),
        link('Setup guide', () => act('setup', true), { k: 'beginner-setup' })));
  }
  function winterDeckGroup() {
    const deck = state.winterDeck?.length ? state.winterDeck : DEFAULT_WINTER_DECK;
    const aws = state.awsHelper;
    return group('Winter Missions · Draw Live on Desktop', 'Click any seasonal challenge to draw its multi-card diagram on your desktop.', null,
      el('div', { className: 'aws-badge-strip' },
        el('span', { className: 'aws-pill' }, aws?.strandsAgents !== false ? 'AWS Strands Agents · Active' : 'AWS Strands Agents · Ready'),
        el('span', { className: 'aws-pill' }, 'AWS Cedar Guardrails · Active'),
        el('span', { className: 'aws-pill' }, 'AWS SAM (Lambda + DynamoDB) · Ready')),
      el('div', { className: 'winter-deck-grid' },
        ...deck.map((m) => el('button', {
          type: 'button',
          className: 'winter-mission-btn',
          'data-k': `winter-${m.id}`,
          disabled: state.busy || state.intro,
          on: { click: () => send({ type: 'panel_presentation', id: m.id }) },
        }, el('strong', {}, m.title), el('small', {}, m.detail)))));
  }
  function overview() {
    aperture ??= el('canvas',{width:420,height:310,'aria-hidden':'true',className:'hero-aperture'});
    const hero = el('section',{className:'hero','data-mode':state.busy?'busy':'idle'},
      el('div', { className: 'hero-optics', 'aria-hidden': 'true' }, el('span', { className: 'optics-orbit' }),
        state.look === 'classic' ? aperture : heroLook(state.look)),
      el('div',{className:'hero-copy'},
        el('h2',{},state.look === 'classic' ? 'Winter Bot' : state.name),
        el('span',{className:'status-line'},state.voice?.active ? 'Listening' : state.status.state === 'off' ? 'Winter & AWS tools ready offline' : state.status.text),
        el('div', { className: 'hero-links' },
          btn('Open chat', () => show('chat'), { kind: 'primary', k: 'home-chat' }),
          btn('Ask on desktop', () => act('ask', true), { k: 'home-ask' }))),
      el('button',{type:'button',className:'hero-action','aria-label':'Companion appearance',on:{click:()=>show('appearance')}},icon('sliders-horizontal')));
    if (state.look === 'classic') paintAperture();
    const schedule = [...state.commitments.filter(c=>c.due).sort((a,b)=>a.due-b.due).map(c=>[c.text,c.when,'memory']), ...(state.jobs||[]).filter(j=>!j.paused).map(j=>[j.title,j.next,'routines'])];
    return [heading('Home',btn('Showcase',openShowcase,{k:'home-showcase'})),beginnerBanner(),hero,
      el('div', { className: 'home-launches', 'aria-label': 'Workspace shortcuts' },
        homeAction('AWS Winter Helper', 'Strands Agents & Cedar policy guard', 'terminal', () => show('projects', true), 'home-codex'),
        homeAction('Drawing studio', 'Charts, maps and figures', 'drawing', () => show('studio', true), 'home-draw'),
        homeAction('Memory map', 'Facts and commitments', 'orbit', () => { ui.mtab = 'graph'; show('memory', true); }, 'home-map'),
        homeAction('Reminders', 'Open your desktop list', 'calendar', () => act('list', true), 'home-list'),
        state.os === 'linux' && homeAction('Open an app', 'Launch an installed application', 'layers', () => show('apps', true), 'home-apps')),
      winterDeckGroup(),
      el('div',{className:'home-model'},el('span',{},'Chat model'),el('strong',{},state.model?.name || 'No model connected'),link(state.model?'Models':'Connect',openModels,{k:'home-model'})),
      el('div',{className:'home-columns'},
        group('Conversations',null,null,...(history.length ? history.slice(0,3).map(r=>rowButton(r.title,ago(r.at),()=>openThread(r.id))) : [empty('Your saved conversations will appear here.')])),
        group('Upcoming',null,null,...(schedule.length ? schedule.slice(0,3).map(([t,d,k])=>rowButton(t,d,()=>{if(k==='memory') ui.mtab='commits'; show(k);})) : [empty('No upcoming reminders or scheduled jobs.')]))),
      el('div',{className:'home-tools actions'},
        state.snap && btn('Ask about an area',()=>act('snap',true)),
        state.os === 'linux' && companionVisible !== null
          ? toggle('Desktop companion', null, companionVisible, () => send({ type: 'panel_companion', show: !companionVisible }), 'companion-visible')
          : btn('Show companion',()=>act('show',true))),
      ...(state.recentActivity === false ? [] : recentList()),usageGroup()];
  }
  function workerView() {
    const workers = state.workers ?? [];
    return group('Agents',null,workers.length,...(workers.length ? workers.map(w=>{
      const stamp=at=>new Date(at).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
      return el('details',{className:'worker'},el('summary',{},el('strong',{},w.title),el('span',{},w.state)),
        el('ol',{className:'run-timeline'},w.started && el('li',{},'Started',el('small',{},stamp(w.started))),
          w.step && el('li',{},w.step),w.ended && el('li',{},w.state,el('small',{},stamp(w.ended)))),
        el('small',{},(w.turns||0)+' turns'));
    }) : [empty('No agent runs yet. Ask PAI to research or make something in the background.')]));
  }
  function settingsTools() {
    const input = el('input',{type:'search',placeholder:'Find a setting…','aria-label':'Find a setting',on:{input:()=>filter(input.value),
      keydown:(e)=>{ if (e.key === 'Enter' && input.value.trim()) { e.preventDefault(); links.find((b) => !b.hidden)?.click(); } }}});
    const links = ['general','appearance','model','speaking','shortcuts','about'].map(k => {
      const b = btn(k==='speaking'?'Voice':ROUTES[k],()=>show(k,true),{k:'settings-'+k});
      b.setAttribute('aria-pressed',String(k===tab || k==='speaking' && tab==='listening' || k==='about' && tab==='whatsnew'));
      b.dataset.keywords=ROUTES[k]+' '+({general:'vision screen screenshot microphone permissions security actions safety login focus memory sync showcase',model:'aws bedrock nova strands cedar winter deepseek ollama accounts providers routing fallback keys',appearance:'theme light dark system look size companion capsule sound',speaking:'voice speaking listening mic wake audio volume',about:'logs updates help setup'}[k]||''); return b;
    });
    const noMatches = el('small', { className: 'settings-no-matches', hidden: true, role: 'status' }, 'No matching settings');
    function filter(q) {
      const words = q.toLowerCase().trim().split(/\s+/);
      for (const b of links) b.hidden = !words.every((word) => b.dataset.keywords.toLowerCase().includes(word));
      noMatches.hidden = links.some((button) => !button.hidden);
    }
    const pair = ['speaking','listening'].includes(tab) ? ['speaking','listening'] : ['about','whatsnew'].includes(tab) ? ['about','whatsnew'] : [];
    return el('div',{className:'settings-tools'},input,el('div',{className:'settings-links'},links,noMatches),pair.length?el('div',{className:'tabs'},pair.map(k=>btn(k==='about'?'Diagnostics':ROUTES[k],()=>show(k,true),{k:`settings-view-${k}`,kind:k===tab?'primary':'ghost'}))):null);
  }
  function themeSettings() {
    return group('Workspace theme',null,null,picks('Theme',[['system','System'],['light','Light'],['dark','Dark']],state.workspaceTheme || 'system',value=>send({type:'panel_theme',value}),'theme'));
  }
  function routeDiagram() {
    const rows=[['Default model',state.model?.name || 'Unconfigured']];
    for(const job of state.hybrid?.on ? state.hybrid.jobs : []) if(job.value) rows.push([job.label||job.kind,modelName(job.value)]);
    if(state.fallbacks?.on) state.fallbacks.slots.forEach((v,i)=>{if(v)rows.push(['Backup '+(i+1),modelName(v)]);});
    return el('details',{className:'routing'},el('summary',{},'Model routing'),rows.map(([t,v])=>el('div',{className:'route-line'},el('span',{},t),el('span',{},'→'),el('strong',{},v))));
  }
  function viewMarkdown(text) {return Companion.responseView(text,url=>send({type:'open_link',url}),copyText);}
  async function copyText(text) {
    if(TAURI) return send({type:'panel_copy',text});
    try { await navigator.clipboard.writeText(text); note('Copied.'); }
    catch { note('Clipboard unavailable. Select the text to copy it.',true); }
  }
  function answer(role,text) {
    return el('article',{className:'turn '+role},el('div',{className:'turn-head'},el('strong',{},role==='user'?'You':'Winter Bot'),link('Copy',()=>copyText(text))),role==='user'?el('p',{dir:'auto'},text):viewMarkdown(text));
  }
  function sendStarterPrompt(promptText) {
    if (state.busy || pendingPrompt || state.intro || selected) return;
    $('note').hidden = true;
    pendingPrompt = promptText;
    draft = '';
    const box = $('compose');
    if (box) box.value = '';
    drawTranscript();
    $('compose-tools')?.replaceChildren(...composerTools());
    requestPanel({ type: 'panel_chat', text: promptText, captureScreen: '' }, (result) => window.__panel({ kind: 'note', text: result.message, bad: true }));
  }
  function chatStarterCard() {
    const offline = !state.model;
    return el('div', { className: 'chat-starters' },
      el('div', { className: 'chat-starters-head' },
        el('strong', {}, offline ? 'Zero-Sign-In Offline Mode · Click any prompt to try right now' : 'Start a conversation or launch a live desktop winter diagram'),
        el('small', {}, offline
          ? 'These built-in winter solvers, AWS Cedar checks, and desktop diagrams work immediately with no API key.'
          : `Connected to ${state.model.name}. Ask anything or click a winter mission below.`)),
      el('div', { className: 'chat-starter-grid' },
        ...CHAT_STARTERS.map(([promptText, label], idx) => btn(label, () => sendStarterPrompt(promptText), { k: `starter-${idx}` }))));
  }
  function drawTranscript() {
    const log = $('conversation'); if(!log) return;
    const stick = log.scrollHeight-log.scrollTop-log.clientHeight<54, y=log.scrollTop;
    const turns = messages.slice();
    if (!selected && pendingPrompt) turns.push({role:'user', text:pendingPrompt});
    if (!selected && liveReply) turns.push({role:'assistant', text:liveReply});
    if (!selected && (state.busy || pendingPrompt)) turns.push({role:'status', text:state.busy ? state.status.text : 'Preparing request…'});
    if (!turns.length) turns.push({role:'empty', text:loadedId === undefined && TAURI ? 'Loading conversation…' : 'Start a conversation with your desktop companion.'});
    // Keep rendered Markdown, selection and keyboard focus intact as the last answer grows.
    turns.forEach(({role,text}, index) => {
      const old = log.children[index];
      const keyText = role === 'empty' ? `${text}|${!!state.model}` : text;
      if (old?.turnRole === role && old.turnText === keyText) return;
      const next = role === 'empty' ? (loadedId === undefined && TAURI ? empty(text) : chatStarterCard()) : role === 'status'
        ? el('small',{className:'working-line',role:'status'},text) : answer(role,text);
      next.turnRole = role; next.turnText = keyText;
      if (old) old.replaceWith(next); else log.append(next);
    });
    while (log.children.length > turns.length) log.lastChild.remove();
    log.scrollTop=stick ? log.scrollHeight : y;
  }
  function composerTools() {
    const ready = state.screenVision && state.screenRoute;
    if (!ready) attachment = '';
    const screenStatus = !state.screenVision ? 'Screen off' : !state.screenRoute ? 'Set up screen access' : state.screenOnRequest === false ? 'Screen by attachment' : 'Screen on request';
    const setAttachment = (mode) => {
      attachment = mode;
      $('compose-tools')?.replaceChildren(...composerTools());
      $('compose')?.focus();
    };
    return [link(state.model?.name || 'Connect a model',openModels),
      el('div', { className: 'screen-tools' },
        link(screenStatus, () => show('general', true), { k: 'chat-screen-settings', aria: 'Open screen access settings' }),
        ready && !state.busy && !pendingPrompt ? el('details', { className: 'attachment-menu' },
          el('summary', {}, attachment === 'clipboard' ? 'Clipboard attached' : attachment === 'picker' ? 'Choose area on send' : attachment === 'screen' ? 'Screen on send' : 'Attach'),
          el('div', { className: 'attachment-options' },
            link('Capture screen on send', () => setAttachment('screen'), { k: 'screen-on-send' }),
            state.screenPicker ? link('Choose window or area', () => setAttachment('picker'), { k: 'screen-picker' }) : null,
            state.os === 'linux' ? link('Use clipboard image', () => setAttachment('clipboard'), { k: 'clipboard-image' }) : null,
            attachment ? link('Remove attachment', () => setAttachment(''), { k: 'remove-attachment' }) : null)) : null),
      !state.intro && talkControl('chat-talk'),
      state.busy ? btn('Stop',()=>act('stop'), { k: 'chat-stop' }) :
      btn('Send',()=>$('compose')?.form?.requestSubmit(),{k:'chat-send',kind:'primary',disabled:state.intro || !!pendingPrompt || !draft.trim()})];
  }
  function chatPage() {
    const placeholder = state.model ? 'Message Winter Bot (try "Winter fog rescue" or "Clear air window")…' : 'Try an offline winter mission ("Winter fog rescue") or connect DeepSeek / AWS Bedrock in Models…';
    const box = el('textarea',{id:'compose','data-k':'compose',placeholder,value:draft,maxLength:12000,rows:2,'aria-label':'Message',on:{
      input:e=>{draft=e.target.value; const button=document.querySelector('[data-k=chat-send]'); if(button) button.disabled = !draft.trim() || state.intro || !!pendingPrompt;},
      keydown:e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();box.form?.requestSubmit();}}}});
    function submit(event){
      event.preventDefault();
      const text=box.value.trim(); if(!text || state.busy || pendingPrompt || state.intro || selected) return;
      $('note').hidden = true;
      const captureScreen = state.screenVision && state.screenRoute ? attachment : '';
      attachment = '';
      pendingPrompt=text; draft=box.value=''; drawTranscript();
      $('compose-tools')?.replaceChildren(...composerTools());
      requestPanel({type:'panel_chat',text,captureScreen}, (result) => window.__panel({ kind: 'note', text: result.message, bad: true }));
    }
    const past = el('div',{className:'history-results'});
    const filter = q=>past.replaceChildren(...history.filter(r=>r.title.toLowerCase().includes(q.toLowerCase())).map(r=>rowButton(r.title,ago(r.at),()=>openThread(r.id))));
    filter('');
    past.refresh = () => filter(picker.querySelector('input').value);
    const picker=el('details',{className:'history-picker'},el('summary',{},selected?'Saved conversation · read only':'Conversation history'),
      el('input',{type:'search','aria-label':'Search conversation history',placeholder:'Search conversations…',on:{input:e=>filter(e.target.value)}}),past);
    const compose = selected ? rowButton('Return to current chat','',()=>openThread('')) :
      el('form',{className:'composer',on:{submit}},box,el('div',{id:'compose-tools',className:'compose-tools'},composerTools()));
    const log=el('div',{id:'conversation',className:'conversation','aria-label':'Conversation',tabIndex:0});
    scheduleTranscript();
    const hint = !selected && !state.model && el('p', { className: 'workspace-hint' }, 'Try “Draw a triangle” or open ',
      link('Drawing studio', () => show('studio', true)), '. Connect a model for general chat.');
    return [heading('Chat',btn('New conversation',newThread,{k:'new-chat',disabled:state.busy || !state.canNew})),picker,log,hint,compose];
  }
  function editRecord(record) { openMemoryEditor('fact', record); }
  const REPEAT_LABELS = [['', 'Does not repeat'], ['daily', 'Every day'], ['weekdays', 'Weekdays'], ['weekly', 'Every week'], ['monthly', 'Every month'], ['yearly', 'Every year']];
  function dueInput(ms) {
    if (ms == null) return '';
    const value = new Date(ms);
    return Number.isFinite(value.getTime()) ? new Date(ms - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
  }
  function openMemoryEditor(kind, record) {
    if (memoryEditor) return;
    const title = (record ? 'Edit ' : 'Add ') + (kind === 'fact' ? 'fact' : kind);
    const field = el('textarea', { value: record?.text ?? '', maxLength: kind === 'fact' ? 240 : 200, rows: 3, required: true, dir: 'auto' });
    const initialDate = dueInput(record?.due);
    const initialRepeat = record?.repeat ?? '';
    const date = kind === 'fact' ? null : el('input', { type: 'datetime-local', value: initialDate, required: kind === 'reminder' });
    const repeatOptions = REPEAT_LABELS.some(([value]) => value === initialRepeat) ? REPEAT_LABELS : [...REPEAT_LABELS, [initialRepeat, record.recurrence || initialRepeat]];
    const repeat = date && el('select', {}, repeatOptions.map(([value, label]) => el('option', { value, textContent: label, selected: value === initialRepeat })));
    if (repeat) {
      repeat.disabled = !date.value;
      date.addEventListener('input', () => { repeat.disabled = !date.value; if (repeat.disabled) repeat.value = ''; });
    }
    const dialog = el('dialog', { className: 'editor', 'aria-labelledby': 'memory-edit-title' });
    const save = el('button', { type: 'submit', className: 'px btn primary' }, 'Save');
    const cancel = btn('Cancel', () => dialog.close());
    const returned = document.activeElement;
    const editor = memoryEditor = { request: null, field, date, repeat, dialog, save, cancel };
    const form = el('form', { className: 'workspace-form', on: { submit: (event) => {
      event.preventDefault();
      if (editor.request !== null) return;
      if (!field.value.trim()) { field.focus(); return; }
      const request = editor.request = ++memoryRequest;
      save.disabled = cancel.disabled = true;
      field.readOnly = true;
      if (date) date.readOnly = repeat.disabled = true;
      showFeedback('memory-feedback', { message: 'Saving…' });
      const msg = !record ? { type: 'panel_memory_add', kind, due: date?.value, repeat: repeat?.value }
        : kind === 'fact' ? { type: 'panel_edit_fact', id: record.id, original: record.text } : {
          type: 'panel_edit_commitment', id: record.id, kind,
          original: { text: record.text, due: record.due ?? null, repeat: record.repeat ?? null },
          due: date.value === initialDate ? undefined : date.value,
          repeat: repeat.value === initialRepeat ? undefined : repeat.value,
        };
      requestPanel({ ...msg, request, text: field.value }, (result) => memoryResult({ ...result, request }));
    } } }, el('h2', { id: 'memory-edit-title' }, title),
    el('label', {}, kind === 'fact' ? 'What should PAI remember?' : kind === 'reminder' ? 'Remind me to' : 'What will you do?', field),
    date && el('div', { className: 'form-pair' }, el('label', {}, kind === 'reminder' ? 'Date and time' : 'Due date and time (optional)', date), el('label', {}, 'Repeat', repeat)),
    feedback('memory-feedback'),
    el('div', { className: 'form-actions' }, cancel, save));
    dialog.append(form);
    $('frame').append(dialog);
    dialog.addEventListener('cancel', (event) => { if (editor.request !== null) event.preventDefault(); });
    dialog.addEventListener('close', () => {
      memoryEditor = null;
      dialog.remove();
      if (!returned?.isConnected) document.querySelector(`[data-k="${kind === 'fact' ? 'add-fact' : 'add-reminder'}"]`)?.focus();
    }, { once: true });
    dialog.showModal();
    field.focus();
  }
  function memoryResult(result) {
    const editor = memoryEditor;
    if (!editor || editor.request !== result.request) return;
    editor.request = null;
    if (result.ok) { editor.dialog.close(); note(result.message); return; }
    editor.save.disabled = editor.cancel.disabled = editor.field.readOnly = false;
    if (editor.date) { editor.date.readOnly = false; editor.repeat.disabled = !editor.date.value; }
    showFeedback('memory-feedback', result);
    editor.field.focus();
  }
  const memoryGraph = () => Companion.systemMap(state, el, editRecord);
  function memoryPrivacy() {
    return el('details',{className:'privacy'},el('summary',{},'Storage and privacy'),el('p',{},'Facts and commitments live in '+(state.memoryFolder || '~/PAI/Data')+'/memory.json. Saving keeps the previous version in memory.json.bak. Conversation history lives separately in sessions/. PAI includes selected facts and open commitments in the context sent to your chosen model. Forgetting a fact removes it from active memory. Earlier conversations and existing backups can still contain it.'));
  }

  // Tokens used over time: today's input, output and cache hits, the last week as bars, and the 7- and 30-day
  // totals. From usage.jsonl in the data folder, which only ever holds counts and timings.
  function usageGroup() {
    const u = state.usage ?? state.usageTotals?.month;
    if (!u || (!u.requests && !u.tokens)) return null;
    const card = (name, value) => el('div', { className: 'usage-card' },
      el('span', { className: 'k', textContent: name }),
      el('span', { className: 'v', textContent: value }));
    const days = (state.usageHistory ?? []).slice(-7);
    const max = Math.max(1, ...days.map((d) => d.tokens));
    const week = state.usageTotals?.week, month = state.usageTotals?.month;
    const totals = week && month ? `7 days ${tokens(week.tokens)} · 30 days ${tokens(month.tokens)}` : state.usage ? 'Today' : '30 days';
    // The week as one row of short columns, so Recent keeps its room on Home; each day's count is in its tooltip.
    const day = (d) => {
      const name = new Date(`${d.day}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short' }), said = `${name}: ${tokens(d.tokens)} tokens`;
      const bar = el('span', { className: 'usage-bar' });
      bar.style.height = d.tokens ? `${Math.max(8, Math.round((d.tokens / max) * 100))}%` : '0';
      return el('li', { className: 'usage-day', 'data-tip': said },
        el('span', { className: 'usage-track', 'aria-hidden': 'true' }, bar),
        el('span', { className: 'd', 'aria-hidden': 'true', textContent: name.slice(0, 2) }),
        el('span', { className: 'sr-only', textContent: said }));
    };
    return el('div', { className: 'group usage-group' },
      el('div', { className: 'usage-row' },
        el('div', { className: 'ghead' }, el('h2', { textContent: 'Tokens' }), el('p', { textContent: totals })),
        days.some((d) => d.tokens) ? el('ul', { className: 'usage-week', 'aria-label': 'Tokens used each day, last 7 days' }, days.map(day)) : null),
      el('div', { className: 'usage-cards' },
        card('Input', tokens(u.input)),
        card('Output', tokens(u.out)),
        card('Cache hits', tokens(u.cacheRead)),
        card('Requests', String(u.requests))));
  }
  function recentList() {
    const { box, nav } = paged('recent', state.recent, (r) => el('li', { className: `item ${r.kind}` },
      el('span', { className: 'mark', 'aria-hidden': 'true' }),
      el('span', { className: 'text', dir: 'auto', textContent: r.kind === 'ask' ? `“${r.text}”` : r.text, title: r.text }),
      el('span', { className: 'meta', textContent: ago(r.at) })), { label: 'Recent' });
    return [
      el('div', { className: 'group paged' }, el('div', { className: 'ghead' }, el('h2', { textContent: 'Recent' })), box),
      foot(null, nav),
    ];
  }

  // ---------------------------------------------------------------- pages of a long list
  // Long collections use eight rows per page. The workspace can scroll at any window size.
  const EMPTY = 'Nothing yet…';
  // pin: the index of a row that must stay in view (an open key field), whatever page that puts it on.
  function paged(key, items, row, { label, empty = EMPTY, id, pin = -1 } = {}) {
    const per = 8, pages = Math.max(1, Math.ceil(items.length / per));
    if (pin >= 0) ui.pg[key] = Math.floor(pin / per);
    const pg = ui.pg[key] = Math.min(Math.max(0, ui.pg[key] ?? 0), pages - 1);
    const shown = items.slice(pg * per, pg * per + per);
    const box = el('div', { className: 'pagebox', 'data-pager': key, id },
      shown.length ? el('ul', { className: 'list', 'aria-label': label }, shown.map(row)) : el('p', { className: 'empty', textContent: empty }));
    return { box, nav: pages > 1 ? pager(key, pg, pages, label) : null };
  }
  function pager(key, pg, pages, label) {
    const go = (d) => {
      ui.pg[key] = pg + d; disarm();
      // Keep focus on an arrow that still works at the end of the list.
      const edge = pg + d === 0 || pg + d === pages - 1;
      refresh(`${key}:${edge ? (d < 0 ? 'next' : 'prev') : d < 0 ? 'prev' : 'next'}`);
    };
    return el('div', { className: 'pager', role: 'group', 'aria-label': `${label}: page ${pg + 1} of ${pages}` },
      btn('‹', () => go(-1), { kind: 'ghost mini', k: `${key}:prev`, disabled: pg === 0, aria: 'Previous page' }),
      el('span', { className: 'pnum', textContent: `${pg + 1} / ${pages}`, 'aria-hidden': 'true' }),
      btn('›', () => go(1), { kind: 'ghost mini', k: `${key}:next`, disabled: pg === pages - 1, aria: 'Next page' }));
  }
  // The page's footer: something about the whole list on the left, the arrows on the right; none when both are empty.
  const foot = (left, nav, id) => (left || nav ? el('div', { className: 'pfoot', id }, el('div', { className: 'pfoot-l' }, left), nav) : null);
  // row) takes its extra room off the page.
  // ---------------------------------------------------------------- Memory
  // Two tabs, What I remember and Commitments, each a page at a time; Get to know me at the end of the tab row.
  function memory() {
    const on = ui.mtab;
    return [
      el('div', { className: 'mhead' },
        tabRow('Memory', 'mem-panel', [['facts', 'Facts'], ['commits', 'Commitments'], ['graph','Map']], on, (id) => { ui.mtab = id; }),
        link('Get to know me', () => act('intro', true), { k: 'intro', disabled: state.intro })),
      state.memoryIssue ? feedback('memory-issue', { ok: false, message: state.memoryIssue }) : null,
      ...(on === 'graph' ? [tabPanel('mem-panel', on, memoryGraph())] : on === 'commits' ? commitList() : factList()),memoryPrivacy(),
    ];
  }
  const DRAW_RECIPES = [
    ['bars', 'Bar chart', 'Draw a bar chart titled "Campus Winter PM2.5": SouthTurf=64, RidgeOval=82, YamunaNets=149', 'Use a label and a non-negative value for each bar.'],
    ['graph', 'Line chart', 'Draw a line chart titled "Winter Smog Inversion (6am-6pm)": (6,168), (9,122), (12,79), (14,64), (18,134)', 'List at least two coordinate pairs in (x, y) form.'],
    ['geometry', 'Geometry', 'Draw a regular hexagon', 'Try a triangle, square, rectangle, circle, pentagon, hexagon or octagon.'],
    ['flow', 'Flowchart', 'Draw a flowchart titled "Kanpur Fog Rescue": Train +34m → FOB Walk 19m → Risk 81% → Board Shram Shakti', 'Separate each step with → or ->.'],
    ['map', 'Map', 'Draw a map of India', 'Use a country name, a continent or the world.'],
    ['model', '3D shapes', 'Draw a 3D model titled "Solid shapes": sphere, box, torus', 'List shapes separated by commas. Use box, sphere, cylinder, cone or torus.'],
    ['table', 'Table', 'Draw a table titled "2C Night Shelter Stock":\nBundle | Shelter | Blankets Ready\nBND-101 | Kashmere Gate #3 | 45\nBND-102 | AIIMS Winter Tent | 28', 'Use the first line for headings. Put each row on its own line and separate cells with |.'],
    ['timeline', 'Timeline', 'Draw a timeline titled "Winter Hacks Sprint":\nDec 17 | Design Winter Bot & AWS Cedar rules\nDec 18 | Wire Strands tools & desktop diagrams\nDec 19 | Test 6 winter flows & record demo', 'Put each event on its own line as a date or short time label, then | and a description.'],
  ];
  const recipeDrafts = new Map(DRAW_RECIPES.map(([id, , example]) => [id, example]));
  function workspaceHeading(title) {
    return heading(title, btn('All tools', () => show('abilities', true), { k: 'all-tools' }));
  }
  function drawingStudio() {
    const id = pageTab('recipes', DRAW_RECIPES);
    const [, label, sample, hint] = DRAW_RECIPES.find(([name]) => name === id);
    const message = drawingPending ? { message: 'Drawing on your desktop…' } : drawingFeedback;
    const field = el('textarea', { id: 'drawing-text', 'data-k': 'drawing-text', maxLength: 12000, rows: 4, required: true,
      value: recipeDrafts.get(id), spellcheck: false, 'aria-describedby': 'recipe-hint',
      on: { input: () => { recipeDrafts.set(id, field.value); drawingFeedback = null; showFeedback('drawing-feedback'); } } });
    const submit = el('button', { className: 'px btn primary', type: 'submit', 'data-k': 'draw-submit', disabled: !!drawingPending || state.busy || state.intro }, 'Draw on desktop');
    const form = el('form', { className: 'workspace-form glass-card', on: { submit: (event) => {
      event.preventDefault();
      if (!field.value.trim() || drawingPending || state.busy || state.intro) return;
      const request = drawingPending = ++drawingRequest;
      drawingFeedback = null;
      submit.disabled = true;
      showFeedback('drawing-feedback', { message: 'Drawing on your desktop…' });
      requestPanel({ type: 'panel_studio_draw', request, text: field.value }, (result) => finishDrawing({ ...result, request }));
    } } }, el('label', {}, label + ' prompt', field),
    el('small', { id: 'recipe-hint', className: 'workspace-hint' }, hint), feedback('drawing-feedback', message),
    el('div', { className: 'form-actions' },
      btn('Reset example', () => { field.value = sample; field.dispatchEvent(new Event('input')); field.focus(); }),
      btn('Use in chat', () => { draft = field.value; if (selected) openThread(''); show('chat', true); $('compose')?.focus(); }, { disabled: state.busy }),
      submit));
    return [workspaceHeading('Drawing studio'),
      el('p', { className: 'workspace-hint' }, 'Edit an example and draw it on the desktop. These recipes work offline. Use Chat for drawings that need a model.'),
      tabRow('Drawing recipes', 'recipe-form', DRAW_RECIPES, id, (value) => { ui.tabs.recipes = value; drawingFeedback = null; }),
      tabPanel('recipe-form', id, form)];
  }
  function finishDrawing(result) {
    if (result.request !== drawingPending) return;
    drawingPending = 0;
    drawingFeedback = result;
    showFeedback('drawing-feedback', result);
    const submit = document.querySelector('[data-k="draw-submit"]');
    if (submit) submit.disabled = state.busy || state.intro;
  }
  function codexPage() {
    const roleSel = el('select', { 'data-k': 'codex-folder' },
      el('option', { value: 'volunteer', textContent: 'Volunteer (verified)' }),
      el('option', { value: 'coordinator', textContent: 'Shelter Coordinator' }),
      el('option', { value: 'guest', textContent: 'Unverified Guest' }));
    const actSel = el('select', { 'data-k': 'cedar-action' },
      el('option', { value: 'claim_blanket_bundle', textContent: 'claim_blanket_bundle (<= 60 cap)' }),
      el('option', { value: 'update_shelter_target', textContent: 'update_shelter_target (coordinator only)' }),
      el('option', { value: 'purge_shelter_ledger', textContent: 'purge_shelter_ledger (explicit forbid)' }),
      el('option', { value: 'fog_rail_rescue', textContent: 'fog_rail_rescue (read-only)' }));
    const qtyInput = el('input', { type: 'number', min: 1, max: 150, value: projectBrief || '20', 'data-k': 'codex-brief',
      on: { input: () => { projectBrief = qtyInput.value; } } });
    const submit = el('button', { className: 'px btn primary', type: 'submit', 'data-k': 'codex-submit', disabled: openingCodex }, 'Evaluate AWS Cedar Policy');
    return [workspaceHeading('AWS Winter Helper · Strands & Cedar'),
      el('p', { className: 'workspace-hint' }, 'Official AWS Strands Agents + AWS Cedar (aws/policies/winter_bot.cedar) + AWS SAM serverless blueprint (aws/template.yaml).'),
      el('form', { className: 'workspace-form glass-card', on: { submit: (event) => {
        event.preventDefault();
        if (openingCodex) return;
        openingCodex = submit.disabled = true;
        showFeedback('codex-feedback', { message: 'Evaluating AWS Cedar policy via cedarpy…' });
        requestPanel({
          type: 'panel_codex',
          role: roleSel.value === 'guest' ? 'volunteer' : roleSel.value,
          verified: roleSel.value !== 'guest',
          action: actSel.value,
          quantity: Number(qtyInput.value) || 20,
        }, finishCodex);
      } } },
      el('label', {}, 'Actor Role', el('span', { className: 'px field select' }, roleSel)),
      el('label', {}, 'Winter Action', el('span', { className: 'px field select' }, actSel)),
      el('label', {}, 'Blanket Bundle Quantity (anti-hoarding cap: 60)', qtyInput),
      feedback('codex-feedback', openingCodex ? { message: 'Evaluating AWS Cedar policy…' } : codexFeedback),
      el('div', { className: 'form-actions' }, submit)),
      winterDeckGroup()];
  }
  function finishCodex(result) {
    openingCodex = false;
    codexFeedback = result;
    const submit = document.querySelector('[data-k="codex-submit"]');
    if (submit) submit.disabled = false;
    showFeedback('codex-feedback', result);
  }
  function appsPage() {
    const field = el('input', { value: appName, maxLength: 100, required: true, autocomplete: 'off', spellcheck: false,
      'data-k': 'app-name', placeholder: 'Calculator', on: { input: () => { appName = field.value; } } });
    const submit = el('button', { className: 'px btn primary', type: 'submit', 'data-k': 'app-submit', disabled: openingApp }, 'Open app');
    return [workspaceHeading('App launcher'),
      el('p', { className: 'workspace-hint' }, 'Open an installed app by the name shown in your desktop’s app menu.'),
      el('form', { className: 'workspace-form glass-card', on: { submit: (event) => {
        event.preventDefault();
        if (openingApp || !field.value.trim()) return;
        openingApp = submit.disabled = true;
        appName = field.value;
        showFeedback('app-feedback', { message: 'Opening app…' });
        requestPanel({ type: 'panel_open_app', name: appName }, finishApp);
      } } },
      el('label', {}, 'App name', field), feedback('app-feedback', openingApp ? { message: 'Opening app…' } : appFeedback),
      el('div', { className: 'form-actions' }, submit))];
  }
  function finishApp(result) {
    openingApp = false;
    appFeedback = result;
    const submit = document.querySelector('[data-k="app-submit"]');
    if (submit) submit.disabled = false;
    showFeedback('app-feedback', result);
  }
  // ---------------------------------------------------------------- Abilities
  // What I can do beyond talking, a tab each: skills I know, apps I'm connected to, and what I do on my own.
  const ABILITY_TABS = [['activity','Activity'], ['agents','Agents'], ['skills', 'Skills'], ['connections', 'Connections'], ['routines', 'Routines']];
  function abilitiesPage() {
    const t = pageTab('abilities', ABILITY_TABS);
    const tools = el('div', { className: 'home-launches', 'aria-label': 'Workspace tools' },
      homeAction('AWS Winter Helper', 'Strands Agents, Cedar & SAM', 'terminal', () => show('projects', true), 'workspace-codex'),
      homeAction('Drawing studio', 'Charts, maps and figures', 'drawing', () => show('studio', true), 'workspace-draw'),
      state.os === 'linux' && homeAction('App launcher', 'Open an installed app', 'layers', () => show('apps', true), 'workspace-apps'));
    const head = el('div', { className: 'mhead' }, tabRow('Workspace activity and integrations', 'ab-panel', ABILITY_TABS, t, (id) => { ui.tabs.abilities = id; }));
    if (t === 'activity') return [tools, head, tabPanel('ab-panel', t, ...recentList(), usageGroup())];
    if (t === 'agents') return [tools, head, tabPanel('ab-panel', t, workerView())];
    const { body, foot: end } = t === 'connections' ? connectionsTab() : t === 'routines' ? routinesTab() : skillList();
    return [tools, head, tabPanel('ab-panel', t, ...body), end];
  }
  // How-tos I learned (by asking me to remember how, or on my own after a long task that worked). View opens the file;
  // Remove, like the other Abilities tabs (Forget is for what I remember about them).
  function skillList() {
    const k = state.skills ?? [];
    const { box, nav } = paged('skills', k, (x) => el('li', { className: 'item mem' },
      el('span', { className: 'text', dir: 'auto', title: x.description }, x.name, el('small', { textContent: x.description })),
      el('span', { className: 'row-btns' },
        link('View', () => act(`skill:view:${x.slug}`, true), { k: `skill:view:${x.slug}`, aria: `View the skill ${x.name}` }),
        armed('Remove', 'Confirm', `skill:forget:${x.slug}`, `skill:forget:${x.slug}`, `Remove the skill ${x.name}`))),
    { label: 'Skills', empty: `None yet. Say “remember how to do this” after I've done something.` });
    return { body: [el('div', { className: 'group paged' }, box)], foot: foot(k.length ? el('p', { className: 'usage', textContent: `${k.length} skill${k.length === 1 ? '' : 's'}` }) : null, nav) };
  }
  function factList() {
    const searchKey = (text) => text.trim().normalize('NFC').toLocaleLowerCase();
    const f = state.facts, q = searchKey(ui.q);
    const hits = q ? f.filter((x) => searchKey(x.text).includes(q)) : f;
    const { box, nav } = paged('facts', hits, (x) => el('li', { className: 'item mem' },
      el('span', { className: 'text', dir: 'auto', textContent: x.text, title: x.text }),
      el('span', { className: 'row-btns icons' }, x.editable !== false && link('Edit',()=>editRecord(x), { k: `edit:${x.id}`, aria: `Edit: ${x.text}`, disabled: !!state.memoryIssue }), iconArmed('x', 'Forget', `forget:${x.id}`, `forget:${x.id}`, `Forget: ${x.text}`))), { label: 'What I remember', empty: q ? `No match for "${ui.q.trim()}".` : 'Add a fact or ask PAI to remember something.', id: 'facts-box' });
    // Search once there's more than a page: it looks through all of them, and the pages follow the matches.
    const search = el('div', { className: 'find' }, el('span', { className: 'px field' },
      el('input', { type: 'search', id: 'find-facts', value: ui.q, placeholder: `Search ${f.length} memories`, 'aria-label': 'Search what I remember', autocomplete: 'off', spellcheck: false,
        on: { input: (e) => { ui.q = e.target.value; ui.pg.facts = 0; refreshFacts(); }, keydown: (e) => { if (e.key === 'Escape' && ui.q) { e.preventDefault(); e.stopPropagation(); e.target.value = ui.q = ''; refreshFacts(); } } } })));
    return [
      el('div', { className: 'group paged', role: 'tabpanel', id: 'mem-panel', 'aria-labelledby': 'tab-facts' },
        el('div', { className: 'memory-tools' }, search, btn('Add fact', () => openMemoryEditor('fact'), { kind: 'primary', k: 'add-fact', disabled: !!state.memoryIssue })), box),
      foot(f.length ? armed('Forget everything', `Forget all ${f.length}`, 'forget-all', 'forgetall:yes', `Forget all ${f.length} things I remember`) : null, nav, 'facts-foot'),
    ];
  }
  // Searching redraws just the list and its footer, so the search field keeps its focus and caret.
  function refreshFacts() {
    const [panel, ft] = factList(), box = $('facts-box');
    if (!box) return render();
    box.replaceWith(panel.querySelector('#facts-box'));
    const old = $('facts-foot');
    if (old && ft) old.replaceWith(ft); else if (old) old.remove(); else if (ft) $('mem-panel').after(ft);

  }
  function commitList() {
    const rows = [...state.commitments].sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity));
    const { box, nav } = paged('commits', rows, (x) => el('li', { className: 'item mem' },
      el('span', { className: 'text', dir: 'auto', title: x.text }, x.text, (x.when || x.kind === 'reminder') ?
        el('small', { className: x.overdue ? 'late' : '', textContent: [x.kind === 'reminder' && 'Reminder', x.overdue && 'Overdue', x.when].filter(Boolean).join(' · ') }) : null),
      el('span', { className: 'row-btns icons' },
        x.editable !== false && link('Edit', () => openMemoryEditor(x.kind ?? 'commitment', x), { k: `edit:${x.id}`, aria: `Edit: ${x.text}`, disabled: !!state.memoryIssue }),
        iconArmed('tick', 'Done', `done:${x.id}`, `done:${x.id}`, `Done: ${x.text}`),
        iconArmed('x', 'Drop', `drop:${x.id}`, `drop:${x.id}`, `Drop: ${x.text}`))), { label: 'Commitments' });
    const n = state.commitments.length;
    return [el('div', { className: 'group paged', role: 'tabpanel', id: 'mem-panel', 'aria-labelledby': 'tab-commits' },
      el('div', { className: 'memory-tools' },
        btn('Add reminder', () => openMemoryEditor('reminder'), { kind: 'primary', k: 'add-reminder', disabled: !!state.memoryIssue }),
        btn('Add commitment', () => openMemoryEditor('commitment'), { k: 'add-commitment', disabled: !!state.memoryIssue })),
      box), foot(n ? el('p', { className: 'usage', textContent: `${n} open` }) : null, nav)];
  }
  // A page arrow: the search field (if it has focus) is kept by redrawing only the list.
  const refresh = (focusKey) => (tab === 'memory' && ui.mtab === 'facts' && document.activeElement?.id === 'find-facts' ? refreshFacts() : render(focusKey));

  // ---------------------------------------------------------------- Settings
  // A masked key field that opens in place. id: a provider, or a voice service ('fish', 'gemini'). kinds: the kinds of key it takes
  // (Kimi and Xiaomi: a plan key or a pay-per-token key), picked above the field; onsave gets the kind's id.
  function keyForm(id, label, onsave, kinds = null) {
    const kind = kinds?.find((x) => x.id === ui.kind[id]) ?? kinds?.[0];
    const name = kind?.label ?? label;
    const input = el('input', { type: 'password', id: `key-${id}`, autocomplete: 'off', spellcheck: false, placeholder: `${name} key`, 'aria-label': `${name} API key`, maxLength: 1000 });
    const save = () => { const v = input.value.trim(); if (!v) return input.focus(); onsave(v, kind?.id); input.value = ''; closeKey(); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); else if (e.key === 'Escape') { e.stopPropagation(); closeKey(); } });
    const row = el('div', { className: 'keyform', hidden: ui.key !== id, 'data-anim': `key-${id}` }, el('span', { className: 'px field' }, input), btn('Save', save, { k: `save:${id}` }));
    if (!kinds) return row;
    row.hidden = false; delete row.dataset.anim;
    return el('div', { className: 'keykinds', hidden: ui.key !== id, 'data-anim': `key-${id}` },
      picks(`${label} key type`, kinds.map((x) => [x.id, x.label]), kind.id, (v) => { ui.kind[id] = v; render(`kind-${id}:${v}`); }, `kind-${id}`,
        Object.fromEntries(kinds.map((x) => [x.id, x.billing]))),
      row);
  }

  const signIn = (p) => link('Sign in', () => act(`login:${p.id}`), { k: `login:${p.id}`, aria: `Sign in to ${p.label}`, disabled: !!state.loggingIn });
  const connect = (s) => link('Connect', () => act(`local:connect:${s.id}`), { k: `local:connect:${s.id}`, aria: `Connect ${s.label}` });
  const addKey = (p) => link(ui.key === p.id ? 'Cancel' : 'Add key', () => toggleKey(p.id), { k: `addkey:${p.id}`, aria: `Add ${p.label} API key` });

  // A connected account's key: replace it (saving under the same kind overwrites it), or add one next to a sign-in.
  const changeKey = (p) => link(ui.key === p.id ? 'Cancel' : p.keySaved ? 'Change key' : 'Add key', () => toggleKey(p.id),
    { k: `addkey:${p.id}`, aria: `${p.keySaved ? 'Change the' : 'Add a'} ${p.label} API key` });

  // Settings, one page per concern.
  const SIZE_TIPS = { default: 'My full size.', small: 'Half my size, so I take less of your screen.', cursor: 'I become a little arrow pointer, like your cursor.' };
  // The runnable models, one optgroup per signed-in provider, values 'provider:modelId'; `current` is the selected one ('' for none).
  // text: also the models that can't see images, in their own group per provider (subagents only).
  const modelOptgroups = (current, text = false, vision = false) => state.providers.filter((p) => p.on).flatMap((p) => [
    el('optgroup', { label: p.label }, p.models.filter((m) => !vision || m.images === true).map((m) => el('option', { value: `${p.id}:${m.id}`, textContent: p.id === 'local' && m.images === false ? `${m.name} · Text only` : m.name, selected: `${p.id}:${m.id}` === current }))),
    text && p.textModels?.length && el('optgroup', { label: `${p.label}, text only` },
      p.textModels.filter((m) => !p.models.some((listed) => listed.id === m.id))
        .map((m) => el('option', { value: `${p.id}:${m.id}`, textContent: m.name, selected: `${p.id}:${m.id}` === current }))),
  ].filter((group) => group?.childElementCount));
  // The model a 'provider:modelId' names (undefined when it isn't listed), and its display name (the raw id when it isn't).
  const findModel = (v) => {
    const i = v.indexOf(':');
    const p = i < 0 ? null : state.providers.find((x) => x.id === v.slice(0, i)), id = v.slice(i + 1);
    return p ? p.models.find((x) => x.id === id) ?? p.textModels?.find((x) => x.id === id) : undefined;
  };
  const modelName = (v) => findModel(v)?.name ?? v;
  // A model select with a first option `first` (value ''), for the value `current`; onpick gets the select element.
  const modelSelect = (aria, k, current, first, onpick, text = false) => el('span', { className: 'px field select' },
    el('select', { 'aria-label': aria, 'data-k': k, on: { change: (e) => onpick(e.target) } },
      el('option', { value: '', textContent: first, selected: !current }),
      modelOptgroups(current, text)));
  // Effort: how hard a model thinks before it answers. A model's `levels` are the thinking levels it supports (none: it
  // can't think). The stops are Off, then those levels; the automatic value ('') starts at the app default, 'low'.
  const EFFORT_NAMES = { off: 'Off', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra', max: 'Max', ultra: 'Ultra' };
  const EFFORT_HINT = 'Higher is smarter but slower.';
  const effortStops = (m) => (m?.levels?.length ? ['off', ...m.levels.filter((x) => x !== 'off')] : null);
  // Where a slider starts: the slot's level when its model has it, else low, else the model's lowest level.
  const effortStart = (stops, v) => stops.indexOf(stops.includes(v) ? v : stops.includes('low') ? 'low' : stops[1]);
  const effortHint = () => el('p', { className: 'why wrap effort-hint', textContent: EFFORT_HINT });
  // The Effort slider for a slot ('default', a job kind, 'backup1' or 'backup2') running `value` ('provider:modelId').
  // Nothing when no model is chosen; a note when the model can't think. hint: show the explanation under it.
  function effortRow(slot, value, hint = false) {
    const m = findModel(value);
    if (!m) return null;
    const stops = effortStops(m);
    if (!stops) return null;
    const ticks = el('div', { className: 'effort-ticks', 'aria-hidden': 'true' }, stops.map((s, i) => { const t = el('span', { textContent: EFFORT_NAMES[s] ?? s }); t.style.setProperty('--i', i); return t; }));
    ticks.style.setProperty('--n', stops.length);
    // Moving the thumb (input) highlights its stop; letting go (change) sends it.
    const show = (i) => {
      range.style.setProperty('--p', i / (stops.length - 1));
      range.setAttribute('aria-valuetext', EFFORT_NAMES[stops[i]] ?? stops[i]);
      [...ticks.children].forEach((t, j) => t.classList.toggle('on', j === i));
    };
    const range = el('input', {
      type: 'range', className: 'effort-range', min: 0, max: stops.length - 1, step: 1, value: effortStart(stops, state.efforts?.[slot] ?? ''),
      'data-k': `effort_${slot}`, 'aria-label': `Effort for ${m.name}`,
      on: { input: (e) => show(Number(e.target.value)), change: (e) => act(`effort_${slot}:${stops[Number(e.target.value)]}`) },
    });
    show(Number(range.value));
    return el('div', { className: 'effort' }, el('p', { className: 'sub', textContent: 'Effort' }), range, ticks, hint ? effortHint() : null);
  }
  function modelPage() {
    const on = state.providers.filter((p) => p.on);
    const model = state.model ? `${state.model.provider}:${state.model.id}` : '';
    const select = on.length ? el('span', { className: 'px field select' },
      el('select', { 'aria-label': 'Model', 'data-k': 'model', disabled: state.busy, on: { change: (e) => act(`model:${e.target.value}`) } },
        model ? null : el('option', { value: '', textContent: 'Pick a model', disabled: true, selected: true }),
        modelOptgroups(model))) : null;
    // The accounts, then each local server (Ollama, LM Studio, the ones added) and the Add a server row.
    const servers = state.localServers ?? [];
    if (ui.addSent != null && servers.length > ui.addSent) { ui.addSent = null; ui.add = { label: '', url: '', key: '', images: false }; if (ui.key === ADD) ui.key = null; }
    const accounts = [...servers.map((x) => ({ ...x, server: true })), ...state.providers.filter((p) => p.id !== 'local' && (p.on || p.method)), { id: ADD, add: true }];
    const { box, nav } = paged('accounts', accounts, (p) => (p.add ? addServerRow() : p.server ? serverRow(p) : el('li', { className: `acct${ui.key === p.id ? ' open' : ''}` },
      el('div', { className: 'setting' },
        // Connected: a lit dot by the name, its word in a tooltip (and for screen readers).
        el('span', { className: 'acct-name' }, p.label, p.on ? el('span', { className: 'led on', role: 'img', 'aria-label': p.method === 'local' ? 'Connected' : 'Signed in', 'data-tip': p.method === 'local' ? 'Connected' : 'Signed in' }) : null),
        p.on ? el('span', { className: 'row-btns' },
          p.key ? changeKey(p) : null,
          ui.key === p.id ? null : armed(p.signedIn && !p.keySaved ? 'Sign out' : 'Remove', 'Confirm', `signout:${p.id}`, `signout:${p.id}`, `Remove ${p.label} from PAI`))
          : state.loggingIn === p.id ? el('span', { className: 'waiting', textContent: 'Signing in…' })
          : p.method === 'oauth' ? (p.key ? el('span', { className: 'links' }, signIn(p), addKey(p)) : signIn(p))
          : addKey(p)),
      p.method === 'key' || p.key ? keyForm(p.id, p.label, (key, kind) => send({ type: 'panel_key', provider: p.id, kind, key }), p.kinds) : null)),
    { label: 'Accounts', pin: accounts.findIndex((p) => p.id === ui.key) });
    // Tabs, so each part fits the window: the model you talk to, hybrid models, subagents, backups and the accounts. The
    // middle three need a signed-in account; with none, the page opens on Accounts.
    const hybrid = hybridGroup(), crew = subagentGroup(), backups = fallbackGroup();
    const tabs = [['default', 'Default model'], ['accounts', 'Accounts'], hybrid ? ['hybrid', 'Task models'] : null, backups ? ['backups', 'Backups'] : null, crew ? ['crew', 'Background agents'] : null].filter(Boolean);
    const t = pageTab('model', tabs, on.length ? 'default' : 'accounts');
    const head = el('div', { className: 'mhead' }, tabRow('Model', 'model-panel', tabs, t, (id) => { ui.tabs.model = id; }));
    if (t === 'accounts') return [head, tabPanel('model-panel', t, awsBedrockGroup(), el('div', { className: 'group paged' }, el('div', { className: 'ghead' }, el('p', { textContent: 'Sign in to use their models.' })), box)), foot(null, nav)];
    return [head, tabPanel('model-panel', t, ...(t === 'hybrid' ? [hybrid] : t === 'crew' ? [crew] : t === 'backups' ? [backups] : [group(null, 'Which AI answers you.', null,
      select ?? btn('Connect a model', openAccounts, { k: 'connect-default-model' }),
      effortRow('default', model, true),
      state.ollamaLite ? el('p', { className: 'why' },
        `Ollama · ${state.ollamaContext ? Math.round(state.ollamaContext / 1024) + 'K context · ' : ''}${state.modelVision ? 'Charts, reminders and screen questions with Screen access enabled.' : 'Text chat, charts and reminders. Choose Qwen3-VL as your screen model.'}`)
        : toggle('Lite mode', 'For small or local models. Fewer features.', state.lite, () => act('lite'), 'lite'),
      state.awsBedrock?.models.some((entry) => entry.id === state.model?.id)
        ? el('p', { className: 'why wrap', textContent: 'AWS Bedrock Converse API runs Amazon Nova & Claude models for chat, winter tools, screen questions, and desktop diagrams.' })
        : state.model && !state.modelVision && !state.ollamaLite
          ? el('p', { className: 'why wrap', textContent: `${state.model.name} handles text chat, tools and drawings at full speed. Screen questions use ${state.screenRoute || 'the screen model in General → Screen access'}.` })
          : null),
      routeDiagram()]))];
  }
  function awsBedrockGroup() {
    const account = state.awsBedrock;
    if (!account) return null;
    const open = ui.key === AWS_BEDROCK_KEY_FORM;
    const checking = connectingAwsBedrock || account.checking;
    const first = account.models[0];
    const title = account.label || 'AWS Bedrock & Strands';
    const labels = account.models.map((entry) => entry.label);
    const modelList = labels.length > 2 ? `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}` : labels.join(' and ');
    const select = (id) => () => {
      act(`model:local:${id}`);
      ui.tabs.model = 'default';
      render('model');
    };
    return el('div', { className: 'group' },
      el('div', { className: 'setting' },
        el('span', {}, title, el('small', { className: 'wrap', role: 'status', textContent: checking
          ? `Verifying ${title}…` : `${modelList} · ${account.on ? 'Connected (Bedrock Converse API)' : 'Bedrock API key (ABSK…) or ACCESS_KEY:SECRET_KEY'}` })),
        el('span', { className: 'row-btns' },
          account.on && first && state.model?.id !== first.id && !open ? link('Use Nova', select(first.id), { k: 'aws-bedrock-use', disabled: state.busy }) : null,
          link(open ? 'Cancel' : account.on ? 'Change key' : 'Connect', () => toggleKey(AWS_BEDROCK_KEY_FORM),
            { k: 'addkey:aws-bedrock-key', aria: open ? `Cancel ${title} key entry` : account.on ? `Change ${title} API key` : `Connect ${title}`, disabled: checking }),
          account.on && !open && !checking ? armed('Disconnect', 'Confirm', 'aws-bedrock-remove', `local:remove:${account.id}`, `Disconnect ${title}`) : null)),
      keyForm(AWS_BEDROCK_KEY_FORM, title, (key) => {
        if (connectingAwsBedrock) return;
        connectingAwsBedrock = true;
        send({ type: 'panel_aws_bedrock_key', key });
      }));
  }
  // Hybrid models: a fast default for chatting, and the jobs that switch to a model picked here, then back. Shown once
  // an account is signed in. Each job's value is '' (the default model) or 'provider:modelId'.
  function hybridGroup() {
    const h = state.hybrid;
    if (!h || !state.providers.some((p) => p.on)) return null;
    // The master switch: off leaves only the title, description and switch; on shows the job rows as well.
    const on = !!h.on;
    return el('div', { className: 'group' },
      el('div', { className: 'ghead' }, el('p', { className: 'wrap', textContent: 'Choose a different model for particular tasks.' }),
        on && h.active ? el('p', { className: 'why', role: 'status', textContent: `Using ${modelName(h.active)} for this job` }) : null),
      toggle('Use task models', 'You can also name a connected model in a request.', on, () => act('hybrid'), 'hybrid'),
      on ? el('div', { className: 'setting' },
        el('span', { id: 'lbl-heavyall' }, 'Set all jobs to'),
        modelSelect('Set all jobs to', 'heavyall', '', 'Choose…', (sel) => { if (sel.value) { act(`heavyall:${sel.value}`); sel.value = ''; } })) : null,
      on ? h.jobs.map((j) => el('div', { className: 'slot' },
        el('div', { className: 'setting' },
          el('span', { id: `lbl-heavy-${j.kind}` }, j.label),
          modelSelect(`${j.label} model`, `heavy_${j.kind}`, j.value, 'Default model', (sel) => act(`heavy_${j.kind}:${sel.value}`))),
        j.value ? effortRow(j.kind, j.value) : null)) : null);
  }
  // If a limit is reached: up to two backup models, tried in order when a model hits its limit. Shown once an account
  // is signed in. state.fallbacks.slots are the first and second backup ('' or 'provider:modelId').
  function fallbackGroup() {
    const f = state.fallbacks;
    if (!f || !state.providers.some((p) => p.on)) return null;
    // The master switch: off leaves only the title, description and switch; on shows the backups and their status.
    const on = !!f.on;
    const slots = f.slots ?? ['', ''];
    const limits = (f.limited ?? []).map((x) => el('p', { className: 'why', role: 'status', textContent: x.until
      ? `${x.label} is at its limit until ${new Date(x.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
      : `${x.label} is at its limit; I'll try it again soon` }));
    const chain = state.model && slots.some(Boolean) ? `Order: ${[state.model.name, ...slots.filter(Boolean).map(modelName)].join(' → ')}` : null;
    const row = (i, label) => el('div', { className: 'slot' },
      el('div', { className: 'setting' },
        el('span', { id: `lbl-fallback-${i}` }, label),
        modelSelect(label, `fallback_${i}`, slots[i - 1] ?? '', 'None', (sel) => act(`fallback_${i}:${sel.value}`))),
      slots[i - 1] ? effortRow(`backup${i}`, slots[i - 1]) : null);
    return el('div', { className: 'group' },
      el('div', { className: 'ghead' }, el('p', { className: 'wrap', textContent: 'Up to two, tried in order.' }),
        on ? limits : null,
        on && f.using ? el('p', { className: 'why', role: 'status', textContent: `Using ${modelName(f.using)} for now` }) : null),
      toggle('Use backup models', 'Switch when a model hits its limit.', on, () => act('backups'), 'backups'),
      on ? row(1, 'First backup') : null,
      on ? row(2, 'Second backup') : null,
      on && chain ? el('p', { className: 'why wrap', textContent: chain }) : null);
  }
  // Subagents: specialists the chat hands background work to. Each runs on the model picked here; one with no model
  // follows the model hybrid models set for its kind of job (when those are on), else it is not on the crew.
  function subagentGroup() {
    const sa = state.subagents;
    if (!sa || !state.providers.some((p) => p.on)) return null;
    const on = !!sa.on, hybridOn = !!(state.hybrid && state.hybrid.on);
    return el('div', { className: 'group' },
      el('div', { className: 'ghead' }, el('p', { className: 'wrap', textContent: 'Specialists I hand background work to.' })),
      toggle('Use subagents', 'Up to three at once. They report back.', on, () => act('subagents'), 'subagents'),
      on ? el('div', { className: 'setting' },
        el('span', { id: 'lbl-delegate' }, 'Hand off'),
        picks('Hand off', [['ask', 'When I ask'], ['auto', 'On its own too']], sa.delegate ?? 'ask', (x) => act(`delegate_${x}`), 'delegate')) : null,
      on ? el('p', { className: 'why wrap', textContent: sa.delegate === 'auto' ? 'I also hand off long jobs myself.' : 'Only when you ask for an agent.' }) : null,
      on ? sa.crew.map((c) => el('div', { className: 'slot' },
        el('div', { className: 'setting' },
          el('span', { id: `lbl-crew-${c.id}` }, c.label, el('small', { className: 'wrap', textContent: c.via === 'hybrid' ? `${c.hint} Uses ${modelName(c.uses)}.` : c.hint })),
          modelSelect(`${c.label} model`, `crew_${c.id}`, c.value, hybridOn ? 'Follow hybrid' : 'Off', (sel) => act(`crew_${c.id}:${sel.value}`), true)),
        c.value ? effortRow(`sub_${c.id}`, c.value) : null)) : null);
  }
  // A local server: connected (a lit dot) or not, its address if it was added, and why its models aren't in the
  // Model menu (not running, or none can see images). Ollama and LM Studio disconnect; added ones are removed.
  function serverRow(x) {
    const remove = armed(x.custom ? 'Remove' : 'Disconnect', 'Confirm', `local:remove:${x.id}`, `local:remove:${x.id}`, `${x.custom ? 'Remove' : 'Disconnect'} ${x.label}`);
    return el('li', { className: 'acct' },
      el('div', { className: 'setting' },
        // An added server's address is in its name's tooltip, so every row stays one line.
        el('span', { className: 'acct-name' }, el('span', { className: 'acct-label', 'data-tip': x.baseUrl ?? null, tabIndex: x.baseUrl ? 0 : null, 'aria-describedby': x.baseUrl ? `addr-${x.id}` : null }, x.label, x.baseUrl ? el('span', { className: 'sr-only', id: `addr-${x.id}`, textContent: x.baseUrl }) : null),
          x.on ? el('span', { className: 'led on', role: 'img', 'aria-label': 'Connected', 'data-tip': 'Connected' }) : null),
        el('span', { className: 'row-btns' }, x.on ? remove : x.custom ? el('span', { className: 'links' }, connect(x), remove) : connect(x))),
      x.note ? el('p', { className: 'empty note', textContent: x.note }) : null);
  }
  // Any other OpenAI-compatible server (llama.cpp, vLLM, oMLX…): a name, its address, a key if it needs one, and
  // whether its models can see images (most servers don't say). Saved once it answers; the sidecar says if it didn't.
  const ADD = 'local-add';
  function addServerRow() {
    const a = ui.add, open = ui.key === ADD;
    const field = (id, prop, label, o = {}) => el('span', { className: 'px field' }, el('input', {
      id, value: a[prop], 'aria-label': label, placeholder: o.placeholder ?? label, type: o.type ?? 'text', autocomplete: 'off', spellcheck: false, maxLength: o.max ?? 200,
      on: { input: (e) => { a[prop] = e.target.value; }, keydown: (e) => { if (e.key === 'Enter') save(); else if (e.key === 'Escape') { e.stopPropagation(); closeKey(); } } } }));
    const save = () => {
      const label = a.label.trim(), url = a.url.trim();
      if (!label) return $(`${ADD}-name`)?.focus() ?? $(`key-${ADD}`)?.focus();
      if (!url) return $(`${ADD}-url`)?.focus();
      ui.addSent = (state.localServers ?? []).length;
      send({ type: 'panel_local_add', label, baseUrl: url, key: a.key.trim(), images: a.images, responses: a.responses === true });
    };
    return el('li', { className: `acct${open ? ' open' : ''}` },
      el('div', { className: 'setting' },
        el('span', { className: 'acct-label', 'data-tip': 'llama.cpp, vLLM, oMLX or any OpenAI-compatible server.' }, 'Another server'),
        el('span', { className: 'row-btns' }, link(open ? 'Cancel' : 'Add server', () => toggleKey(ADD), { k: `addkey:${ADD}`, aria: open ? 'Cancel adding a server' : 'Add a server' }))),
      open ? el('div', { className: 'addserver', 'data-anim': `key-${ADD}` },
        el('div', { className: 'keyform' }, field(`key-${ADD}`, 'label', 'Server name', { placeholder: 'Name', max: 40 }), field(`${ADD}-url`, 'url', 'Server address', { placeholder: 'http://127.0.0.1:8080', max: 500 })),
        el('div', { className: 'keyform' }, field(`${ADD}-key`, 'key', 'API key (optional)', { type: 'password', max: 1000 }), btn('Save', save, { k: `save:${ADD}` })),
        el('div', { className: 'setting' }, el('span', {}, 'API protocol'),
          picks('API protocol', [['chat', 'Chat Completions'], ['responses', 'Responses']], a.responses ? 'responses' : 'chat',
            (protocol) => { a.responses = protocol === 'responses'; render(`protocol:${protocol}`); }, 'protocol')),
        toggle('Its models can see images', 'Most servers don\'t say, so tell me.', a.images, () => { a.images = !a.images; render(`img:${ADD}`); }, `img:${ADD}`)) : null);
  }
  function appearancePage() {
    const tabs = [['look', 'Look'], ['size', 'Size']], t = pageTab('appearance', tabs);
    const head = el('div', { className: 'mhead' }, tabRow('Appearance', 'look-panel', tabs, t, (id) => { ui.tabs.appearance = id; }));
    return [head, tabPanel('look-panel', t, t === 'look'
      ? group(null, null, null, lookTiles())
      : group(null, 'Change the size of the desktop companion.', null, picks('Size', state.sizes, state.size, (x) => act(`size:${x}`), 'size', SIZE_TIPS))),
      group('Desktop companion', null, null,
        state.notch != null ? el('div', { className: 'setting' }, el('span', {}, 'Placement'), picks('Companion placement',
          [['off', 'Beside the cursor'], ['drop', 'Capsule'], ...(state.notchReal ? [['spread', 'Notch']] : [])],
          state.notch, (x) => act(`notch_${x}`), 'notch')) : null,
        toggle('Sound effects', null, state.sound, () => act('sound'), 'sound'),
        state.gameMode != null ? toggle('Game mode', 'Move the companion to the edge in fullscreen games.', state.gameMode, () => act('gamemode'), 'gamemode') : null)];
  }
  // The looks as live tiles: each one's character, playing, at the size picked below. Kept between renders (a state update mustn't restart
  // them); hovering or focusing one makes it wave; picking it makes it cheer.
  const tiles = new Map();
  function lookTiles() {
    const g = tiles.get('_group') ?? el('div', { className: 'looks', role: 'radiogroup', 'aria-label': 'Look' });
    tiles.set('_group', g);
    g.replaceChildren(...state.looks.map(([id, name]) => {
      let t = tiles.get(id);
      if (!t) {
        const cv = el('canvas', { 'aria-hidden': 'true' });
        const b = el('button', { className: 'px looktile', type: 'button', role: 'radio', 'data-k': `look:${id}` }, cv, el('span', { className: 'name', textContent: name }));
        const r = liveCompanion(cv, 104, 76, { look: id, y: 0.55, form: state.size });
        t = { b, r, waved: 0 };
        const wave = () => { if (r && Date.now() - t.waved > 3500) { t.waved = Date.now(); r.act('wave'); } };
        b.addEventListener('pointerenter', wave);
        b.addEventListener('focus', () => b.matches(':focus-visible') && wave());
        b.addEventListener('click', () => { if (state.look !== id) { r?.act('hype'); act(`look:${id}`); } });
        tiles.set(id, t);
      }
      t.r?.setForm(state.size);
      const on = state.look === id;
      t.b.setAttribute('aria-checked', String(on)); t.b.tabIndex = on ? 0 : -1;
      t.b.dataset.tip = id === 'bubble' ? 'Original animated Bubble' : name;
      return t.b;
    }));
    return g;
  }
  // VoiceStudio on this computer: whether it's ready (or exactly why not), its engine, the voice, and Check again.
  function studioRows() {
    const vs = state.studio ?? { checking: true };
    const status = vs.checking ? 'Checking VoiceStudio…' : vs.ok ? `Connected${vs.engine ? ` · ${vs.engine}` : ''}` : vs.message || "VoiceStudio isn't available.";
    const voices = vs.voices ?? [];
    return [
      el('div', { className: 'setting' },
        el('span', {}, 'VoiceStudio', el('small', { className: vs.ok || vs.checking ? '' : 'bad', textContent: status, role: vs.ok || vs.checking ? null : 'alert' })),
        el('span', { className: 'row-btns' }, link('Check again', () => act('voicestudio_check'), { k: 'voicestudio_check', aria: 'Check VoiceStudio again' }))),
      vs.ok ? el('div', { className: 'reveal', 'data-anim': 'studio-voice' },
        el('p', { className: 'sub', textContent: `Voice for ${state.name}` }),
        el('span', { className: 'px field select' },
          el('select', { 'aria-label': 'VoiceStudio voice', 'data-k': 'studiovoice', on: { change: (e) => act(`studiovoice:${e.target.value}`) } },
            el('option', { value: 'default', textContent: 'Engine default', selected: !vs.voice || !voices.some((x) => x.id === vs.voice) }),
            voices.map((x) => el('option', { value: x.id, textContent: x.name, selected: x.id === vs.voice })))),
        voices.length ? null : el('p', { className: 'why', textContent: 'Save a voice in VoiceStudio (clone or design one) to pick it here.' }),
      ) : null,
    ];
  }
  const TTS_NAMES = { fish: 'Fish Audio', gemini: 'Gemini', voicestudio: 'VoiceStudio' };
  // How loud I am: my voice and my sounds together (#136). Moving it shows the level; letting go saves it.
  function volumeRow() {
    const said = el('p', { className: 'why', 'aria-hidden': 'true' });
    const show = (n) => {
      const t = n === 0 ? 'Muted' : `${n}%`;
      range.style.setProperty('--p', n / 100);
      range.setAttribute('aria-valuetext', t);
      said.textContent = t;
    };
    const range = el('input', {
      type: 'range', className: 'effort-range', min: 0, max: 100, step: 5, value: state.volume ?? 100, 'data-k': 'volume', 'aria-label': 'Volume',
      on: { input: (e) => show(Number(e.target.value)), change: (e) => act(`volume:${e.target.value}`) },
    });
    show(Number(range.value));
    return el('div', { className: 'effort' }, el('p', { className: 'sub', textContent: 'Volume' }), range, said);
  }
  function speakingPage() {
    // The service that speaks, each with its own key: Fish Audio's voice is the look's and it has models to pick
    // from; Gemini has a list of voices and two models; VoiceStudio runs on this computer and needs no key.
    const tts = TTS_NAMES[state.tts] ? state.tts : 'fish', T = TTS_NAMES[tts], local = tts === 'voicestudio', hasKey = local || !!state[`${tts}Key`];
    // Gemini can speak with the key the AI already has (the Model page), until the voice gets one of its own.
    const shared = tts === 'gemini' && hasKey && !!state.geminiShared;
    return [
      group('Spoken replies', 'Hear me as well as read me.', null,
        picks('Replies', [['text', 'Text only'], ['voice', 'Voice and text']], state.replies, (x) => {
          if (x === 'voice' && !hasKey) { ui.key = tts; render(`key-${tts}`); note(`Add a ${T} key to hear me talk.`); return; }
          act(`replies:${x}`);
        }, 'replies', { text: 'I answer in writing only.', voice: `I say my answers out loud too, in the voice below${hasKey ? '' : `. Needs a ${T} key`}.` }),
        volumeRow(),
        el('p', { className: 'sub', textContent: 'Voice provider' }),
        picks('Voice provider', Object.entries(TTS_NAMES), tts, (x) => {
          if (x !== 'voicestudio' && !state[`${x}Key`]) { ui.key = x; note(`Add a ${TTS_NAMES[x]} key to hear me talk.`); } // its key field opens with it
          act(`tts:${x}`);
        }, 'tts', { fish: 'A voice for each look, acted out with feeling. Billed to your Fish Audio account.', gemini: "Google's voices: pick one of 30. Billed to your Google AI Studio account.", voicestudio: 'The free VoiceStudio app on this computer, in the engine and voices you set up there. Nothing leaves your computer.' }),
        local ? el('div', { className: 'reveal', 'data-anim': 'studio' }, studioRows()) : null,
        local ? el('div', { className: 'reveal', 'data-anim': 'studio-speak' },
          el('p', { className: 'sub', textContent: 'How much it speaks' }),
          picks('How much it speaks', [['short', 'Short'], ['medium', 'Medium'], ['full', 'Everything']], state.voice?.studioSpeak ?? 'short', (x) => act(`studiospeak_${x}`), 'studiospeak'),
          el('p', { className: 'why wrap', textContent: 'VoiceStudio is slow. The full answer always shows as text.' })) : null,
        tts === 'gemini' && hasKey && state.geminiVoices?.length ? el('div', { className: 'reveal', 'data-anim': 'gemini-voice' },
          el('p', { className: 'sub', textContent: `Voice for ${state.name}` }),
          el('span', { className: 'px field select' },
            el('select', { 'aria-label': 'Gemini voice', 'data-k': 'geminivoice', on: { change: (e) => act(`geminivoice:${e.target.value}`) } },
              state.geminiVoices.map((g) => el('option', { value: g.id, textContent: `${g.id} · ${g.style}`, selected: g.id === state.geminiVoice })))),
        ) : null,
        tts === 'gemini' && hasKey && state.geminiModels?.length ? el('div', { className: 'reveal', 'data-anim': 'gemini-model' },
          el('p', { className: 'sub', textContent: 'Voice model' }),
          picks('Voice model', state.geminiModels.map((c) => [c.id, c.name]), state.geminiModel, (x) => act(`geminimodel:${x}`), 'geminimodel',
            Object.fromEntries(state.geminiModels.map((c) => [c.id, `${GEMINI_WHY_LONG[c.id] ?? ''} ${geminiPrice(c)}`.trim()]))),
          el('p', { className: 'why', textContent: GEMINI_WHY[state.geminiModel] ?? '' }),
        ) : null,
        tts === 'fish' && state.replies === 'voice' && state.fishModels?.length ? el('div', { className: 'reveal', 'data-anim': 'fish-model' },
          el('p', { className: 'sub', textContent: 'Voice model' }),
          picks('Voice model', state.fishModels.map((c) => [c.id, c.name]), state.fishModel, (x) => act(`fishmodel:${x}`), 'fishmodel',
            Object.fromEntries(state.fishModels.map((c) => [c.id, `${WHY_LONG[c.id] ?? ''} ${price(c)}`.trim()]))),
          el('p', { className: `why${state.fishFree ? ' late' : ''}`, textContent: state.fishFree ? "No credit left, so it's on Fish's free tier" : WHY[state.fishModel] ?? '' }),
          fishLongRows(),
          fishVoiceRow(),
        ) : null,
        local ? null : el('div', { className: 'setting' },
          el('span', {}, `${T} key`, el('small', { textContent: shared ? 'Shared with Settings → Models' : hasKey ? `Saved in ${where()}` : 'Needed for spoken replies' })),
          el('span', { className: 'row-btns' },
            link(ui.key === tts ? 'Cancel' : shared ? 'Use another' : hasKey ? 'Change' : 'Add', () => toggleKey(tts), { k: `addkey:${tts}`, aria: hasKey ? `Change the ${T} key` : `Add a ${T} key` }),
            hasKey && !shared && ui.key !== tts ? armed('Remove', 'Confirm', `${tts}key-remove`, `${tts}key_remove`, `Remove the ${T} key`) : null)),
        local ? null : keyForm(tts, T, (key) => send({ type: `panel_${tts}key`, key }))),
      group('On screen', 'How long my replies stay up.', null,
        toggle('Keep replies up', state.keepReplies ? 'They stay until you click them or press Esc.' : 'They go once you’ve had time to read them.', state.keepReplies, () => act('keepreplies'), 'keepreplies')),
    ];
  }
  // Long replies (#222): past a length, the rest of a reply goes on in a cheaper model, and replies I start myself
  // (reminders, agent reports) can be in it all the way. Offered while there's a model cheaper than the one picked.
  // Lengths are UTF-8 bytes, which Fish bills by: the same as characters for English.
  function fishLongRows() {
    const all = state.fishModels ?? [], at = all.findIndex((c) => c.id === state.fishModel), cheaper = at < 0 ? [] : all.slice(at + 1);
    if (!cheaper.length || !state.fishLongAfters?.length) return null;
    const on = cheaper.find((c) => c.id === state.fishLongModel), after = state.fishLongAfter;
    return [
      el('p', { className: 'sub', textContent: 'Long replies' }),
      picks('Long replies', [['off', 'Same model'], ...cheaper.map((c) => [c.id, c.name])], on?.id ?? 'off', (x) => act(`fishlong:${x}`), 'fishlong',
        { off: `Every reply is in ${all[at].name}.`, ...Object.fromEntries(cheaper.map((c) => [c.id, `A long reply goes on in ${c.name} past the length you pick. ${price(c)}`])) }),
      on ? el('p', { className: 'sub', textContent: 'Switch after (characters)' }) : null,
      on ? picks('Switch after (characters)', state.fishLongAfters.map((n) => [String(n), String(n)]), String(after), (x) => act(`fishlongafter:${x}`), 'fishlongafter') : null,
      on ? el('p', { className: 'why wrap', textContent: `The first ${after} characters of a reply are in ${all[at].name}, the rest in ${on.name}.` }) : null,
      on ? toggle('Reminders and agent reports', `All in ${on.name}`, state.fishLongApp, () => act('fishlongapp'), 'fishlongapp') : null,
    ];
  }
  // This look's Fish Audio voice (#133): its own, or an ID or link pasted from fish.audio, with Reset to go back.
  function fishVoiceRow() {
    const K = 'fishvoice', mine = state.fishVoice;
    const input = el('input', { type: 'text', id: `key-${K}`, autocomplete: 'off', spellcheck: false, placeholder: 'Voice ID or fish.audio link', 'aria-label': `Fish Audio voice ID for ${state.name}`, maxLength: 300 });
    const save = () => { const v = input.value.trim(); if (!v) return input.focus(); send({ type: 'panel_fishvoice', id: v }); input.value = ''; closeKey(); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); else if (e.key === 'Escape') { e.stopPropagation(); closeKey(); } });
    return [
      el('div', { className: 'setting' },
        el('span', {}, `Voice for ${state.name}`, el('small', { title: mine ?? '', textContent: mine ? `Your own Fish voice · ${mine.slice(0, 8)}…` : `${state.name}'s own voice` })),
        el('span', { className: 'row-btns' },
          link(ui.key === K ? 'Cancel' : mine ? 'Change' : 'Use my own', () => toggleKey(K), { k: `addkey:${K}`, aria: `Use your own Fish Audio voice for ${state.name}` }),
          mine && ui.key !== K ? link('Reset', () => act('fishvoice_reset'), { k: 'fishvoice_reset', aria: `Go back to ${state.name}'s own voice` }) : null)),
      el('div', { className: 'keyform', hidden: ui.key !== K, 'data-anim': `key-${K}` }, el('span', { className: 'px field' }, input), btn('Save', save, { k: `save:${K}` })),
    ];
  }
  // Which mic I listen on (from #59, by overspend1): automatic (the system's default, or on a Mac the built-in mic while
  // that's a Bluetooth headset, which would drop to call-quality sound), or one picked here, kept while it's unplugged.
  function micPicker(v) {
    if (!v.mics?.length) return null;
    const gone = v.mic && !v.mics.some((m) => m.id === v.mic);
    return el('div', { className: 'reveal', 'data-anim': 'mic' },
      el('p', { className: 'sub', textContent: 'Microphone' }),
      el('span', { className: 'px field select' },
        el('select', { 'aria-label': 'Microphone', 'data-k': 'mic', on: { change: (e) => act(`mic:${e.target.value}`) } },
          el('option', { value: '', textContent: v.micAuto ? `Automatic (${v.micAuto})` : 'Automatic', selected: !v.mic }),
          v.mics.map((m) => el('option', { value: m.id, textContent: m.name, selected: m.id === v.mic })),
          gone ? el('option', { value: v.mic, textContent: 'Picked mic (unplugged, using automatic)', selected: true }) : null)));
  }
  // The language I listen for (macOS). 'auto' follows the Mac's own languages; a locale id names one. langOnline: true when
  // Apple's servers recognise it (the audio leaves this Mac); null when unknown, which is what Arabic and Hebrew do today.
  const SPEAK_LANGS = [['auto', 'Automatic (my Mac\'s languages)'], ['en-US', 'English'], ['ar-SA', 'العربية · Arabic'], ['he-IL', 'עברית · Hebrew'],
    ['es-ES', 'Español · Spanish'], ['fr-FR', 'Français · French'], ['de-DE', 'Deutsch · German'], ['it-IT', 'Italiano · Italian'],
    ['pt-BR', 'Português · Portuguese'], ['ja-JP', '日本語 · Japanese'], ['ko-KR', '한국어 · Korean'], ['zh-CN', '中文 · Chinese'], ['hi-IN', 'हिन्दी · Hindi']];
  const SPEAK_ONLINE = 'This language goes to Apple\'s servers. Add it under Dictation in System Settings to keep it on this Mac.';
  // The Speak in select, shown on a Mac while voice control is on, with the online hint under it when it applies.
  function speakPicker(v) {
    const lang = v.lang ?? 'auto';
    const online = v.langOnline === true || (['ar-SA', 'he-IL'].includes(lang) && v.langOnline == null);
    return el('div', { className: 'reveal', 'data-anim': 'speakin' },
      el('p', { className: 'sub', textContent: 'Speak in' }),
      el('p', { className: 'why wrap', textContent: 'The language you talk to me in.' }),
      el('span', { className: 'px field select' },
        el('select', { 'aria-label': 'Language I speak', 'data-k': 'speechlang', on: { change: (e) => act(`speechlang:${e.target.value}`) } },
          SPEAK_LANGS.map(([code, label]) => el('option', { value: code, textContent: label, dir: 'auto', selected: code === lang })))),
      online ? el('p', { className: 'why wrap', role: 'status', textContent: SPEAK_ONLINE }) : null);
  }
  // Wayland: the commands to bind to keys in the desktop's settings (no app may hold its own shortcuts there).
  // A command shows only after copying it failed, so it can be copied by hand.
  const BIND_ROWS = [['talk', 'Talk'], ['ask', 'Ask on desktop'], ['panel', 'Open PAI'], ['summon', 'Toggle companion'], ['show', 'Show companion'], ['hide', 'Hide companion'], ['list', 'Show reminders']];
  // Talking to me, and when the mic opens without a key.
  function listeningPage() {
    const v = state.voice;
    if (!v) return [group('Listening', 'Voice input isn’t available on this computer.', null)];
    const needs = (hint) => (v.on ? hint : 'Enable the microphone first');
    const tabs = [['talking', 'Talking'], ['handsfree', 'Hands-free']], t = pageTab('listening', tabs);
    const head = el('div', { className: 'mhead' }, tabRow('Listening', 'listen-panel', tabs, t, (id) => { ui.tabs.listening = id; }));
    return [head, tabPanel('listen-panel', t, t === 'talking'
      ? group(null, 'Speak instead of typing.', null,
        toggle('Enable microphone', v.download
          ? (v.download.status === 'downloading' ? `Downloading the voice model… ${v.download.pct}%` : v.download.status === 'error' ? 'The download failed' : `Needs a ${v.download.size} download`)
          : v.keys ? `Hold ${v.keys} to talk` : state.bindKeys?.talk ? `Press ${state.bindKeys.talk} to talk.` : 'Use Talk in PAI or set a desktop shortcut.', v.on, () => act('voice'), 'voice'),
        v.on ? el('div', { className: 'links' }, talkControl('voice-talk')) : null,
        v.download && v.download.status !== 'downloading' ? el('div', { className: 'links' }, link(v.download.status === 'error' ? 'Retry the download' : `Download (${v.download.size})`, () => act('voicedl'), { k: 'voicedl' })) : null,
        micPicker(v),
        v.mac ? toggle('Mute Mac while talking', 'Other sounds go quiet while you talk', v.mute, () => act('mutetalk'), 'mutetalk') : null,
        v.mac && v.on ? speakPicker(v) : null)
      : group(null, 'When the mic opens without a key.', null,
        toggle('Auto-listen', needs(v.listenEvery ? 'Mic opens after every spoken reply.' : 'Mic opens when I ask you something.'), v.autoListen, () => act('autolisten'), 'autolisten', !v.on),
        toggle('Live conversation', needs(v.wake ? 'Say the wake word or “let’s talk”, then keep talking.' : 'Say “let’s talk”, then keep talking.'), v.liveVoice, () => act('livevoice'), 'livevoice', !v.on),
        v.on && v.autoListen && v.listenChoices ? el('div', { className: 'reveal', 'data-anim': 'listen-more' },
          toggle('After every reply', needs('Not just questions, so you can keep talking.'), v.listenEvery, () => act('listenevery'), 'listenevery'),
          el('p', { className: 'sub', textContent: 'Mic waits for you' }),
          picks('Mic waits for you', v.listenChoices.map((s) => [String(s), `${s} s`]), String(v.listenSecs), (x) => act(`listensecs:${x}`), 'listensecs')) : null,
        toggle('Listen after reminders', needs('Mic opens after a reminder, so you can say “snooze 10 minutes”.'), v.snoozeListen, () => act('snoozelisten'), 'snoozelisten', !v.on),
        v.wake ? toggle('Wake word', needs(`Say “Hey ${v.wakeName || 'PAI'}” to talk. Mic stays on.`), v.wakeWord, () => act('wakeword'), 'wakeword', !v.on) : null,
        v.wake ? el('div', { className: 'setting' }, el('span', {}, 'Wake word name', el('small', { textContent: `Hey ${v.wakeName || 'PAI'}` })),
          link('Change', () => act('wakename'), { k: 'wakename', aria: 'Change the wake word name' })) : null))];
  }
  // The keys that work from anywhere. On Wayland no app may hold its own, so it lists the commands to bind instead.
  const SHORTCUT_LABELS = { summon: 'Show or hide me', snap: 'Ask about an area', list: 'Your list' };
  function shortcutsPage() {
    const b = state.bind, sc = state.shortcuts, w = state.writeKeys;
    if (b) {
      return [group(null, 'Set or change these keys in GNOME Settings → Keyboard → Custom Shortcuts.', null,
        BIND_ROWS.filter(([k]) => b[k]).map(([k, label]) => el('div', { className: 'setting' },
          el('span', {}, label, state.bindKeys?.[k] ? el('small', {}, state.bindKeys[k]) : null,
            ui.bindShown.has(k) ? el('small', { className: 'cmd', textContent: b[k] }) : null),
          link('Copy command', () => send({ type: 'copy_bind', which: k }), { k: `bind-${k}`, aria: `Copy the command for ${label.toLowerCase()}` }))))];
    }
    if (!sc) return [group('Shortcuts', 'This computer doesn’t allow shortcuts that work from anywhere.', null)];
    return [
      sc.talk ? group('Talk', 'Hold two keys to talk. Tap them to talk hands-free.', null,
        picks('Talk keys', sc.talk.pairs, sc.talk.value, (x) => act(`talk:${x}`), 'talk',
          Object.fromEntries(sc.talk.pairs.map(([id, keys]) => [id, `Hold ${keys} to talk. If they’re your typing keys, the two swap.`])))) : null,
      w ? group('Type to me', 'Tap two keys together to open a text box by the cursor.', null,
        picks('Type-to-ask keys', [...w.pairs, ['off', 'Off']], w.value, (x) => act(`write:${x}`), 'write',
          Object.fromEntries([...w.pairs.map(([id, keys]) => [id, `Tap ${keys} together, anywhere, to type to me.`]),
            ['off', 'No tap opens the text box, so the keys stay free for other apps. The Ask button on Home still opens it.']]))) : null,
      group('Other keys', 'Press Change, then the new keys. Esc cancels.', null,
        sc.keys.map(({ id, words }) => {
          const rec = ui.rec === id, label = SHORTCUT_LABELS[id] ?? id;
          return el('div', { className: `setting${rec ? ' recording' : ''}` },
            el('span', {}, label, el('small', { textContent: rec ? 'Press the new keys…' : words, 'aria-live': rec ? 'polite' : null })),
            link(rec ? 'Cancel' : 'Change', () => { ui.rec = rec ? null : id; render(`rec-${id}`); }, { k: `rec-${id}`, aria: rec ? `Stop changing the keys for ${label.toLowerCase()}` : `Change the keys for ${label.toLowerCase()}` }));
        })),
    ];
  }
  // Things I do on my own through the day.
  function routinesTab() {
    const f = state.focus;
    return { body: [
      group(null, 'Things I do on my own through the day.', null,
        state.brief ? toggle('Morning briefing', 'The first time you talk to me each day, I start with what’s due.', state.brief.on, () => act('morningbrief'), 'morningbrief') : null,
        state.brief?.on && state.brief.canTodoist ? toggle('Include Todoist', 'I read your Todoist window (opening it if needed). Stay signed in.', state.brief.todoist, () => act('brieftodoist'), 'brieftodoist') : null,
        f ? el('div', { className: 'setting' },
          el('span', {}, f.until ? 'Focus block running' : 'Focus distractions',
            el('small', { className: 'wrap', textContent: f.until ? `Until ${new Date(f.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${f.task ? ` · ${f.task}` : ''}` : `Say “focus for 30 minutes”. I watch for: ${f.list.slice(0, 4).join(', ')}${f.list.length > 4 ? '…' : ''}` })),
          f.until ? link('Stop', () => act('focusstop'), { k: 'focusstop', aria: 'Stop the focus block' }) : link('Edit', () => act('distractions'), { k: 'distractions', aria: 'Edit the distraction list' })) : null),
      jobGroup(),
    ] };
  }
  // Work an agent does at set times. They're made by asking (schedule_job); here they're run, paused or removed.
  function jobGroup() {
    const jobs = state.jobs ?? [];
    return group('Scheduled jobs', 'Work an agent does for you at set times. Ask me to schedule one.', jobs.length || null,
      jobs.length ? el('ul', { className: 'list', 'aria-label': 'Scheduled jobs' }, jobs.map((j) => el('li', { className: 'item mem' },
        el('span', { className: 'text', dir: 'auto', title: j.title }, j.title,
          el('small', { textContent: `${j.next}${j.repeat ? ` · ↻ ${j.repeat}` : ''}` }),
          j.last ? el('small', { className: j.bad ? 'late' : '', textContent: j.last, title: j.last }) : null),
        el('span', { className: 'row-btns' },
          link('Run now', () => act(`job:run:${j.id}`), { k: `job:run:${j.id}`, aria: `Run ${j.title} now` }),
          link(j.paused ? 'Resume' : 'Pause', () => act(`job:${j.paused ? 'resume' : 'pause'}:${j.id}`), { k: `job:pause:${j.id}`, aria: `${j.paused ? 'Resume' : 'Pause'} ${j.title}` }),
          armed('Remove', 'Confirm', `job:remove:${j.id}`, `job:remove:${j.id}`, `Remove ${j.title}`))))) : el('p', { className: 'empty', textContent: 'No scheduled jobs yet.' }));
  }
  // Apps and services I use through their MCP servers.
  const CONN_STATE = { connected: (x) => `Connected · ${x.toolCount} tool${x.toolCount === 1 ? '' : 's'}`, 'needs-login': () => 'Needs sign-in', 'needs-key': (x) => `Needs a key${x.error ? ` (${x.error.replace(/^needs /, '')})` : ''}`,
    error: (x) => `Not working: ${x.error ?? 'no answer'}`, off: () => 'Off', connecting: () => 'Connecting…', idle: () => 'Not connected yet' };
  function connectionsTab() {
    const list = state.connections ?? [];
    const { box, nav } = paged('connections', list, (x) => {
      const bad = x.state === 'error' || x.state === 'needs-key' || x.state === 'needs-login';
      // Two lines: the connection and its switch, then its approval and actions (one row was too tight at 560px).
      const always = state.trustAll || x.trust === 'always';
      return el('li', { className: 'acct conn' },
        el('div', { className: 'setting' },
          el('span', { id: `lbl-mcp-${x.name}` }, el('span', { className: 'acct-name' }, x.name, x.state === 'connected' ? el('span', { className: 'led on', role: 'img', 'aria-label': 'Connected', 'data-tip': 'Connected' }) : null),
            el('small', { className: bad ? 'late' : '', textContent: (CONN_STATE[x.state] ?? CONN_STATE.idle)(x), title: x.where })),
          el('button', { className: 'px switch', type: 'button', role: 'switch', 'aria-checked': String(!!x.enabled), 'aria-labelledby': `lbl-mcp-${x.name}`, 'data-k': `mcp:sw:${x.name}`,
            on: { click: () => act(`mcp:${x.enabled ? 'off' : 'on'}:${x.name}`) } })),
        el('div', { className: 'conn-acts' },
          el('label', { className: 'conn-trust' }, el('span', { textContent: 'Approval' }),
            el('span', { className: 'px field select' },
              el('select', { 'aria-label': `Approval for ${x.name}`, 'data-k': `mcp:trust:${x.name}`, disabled: !!state.trustAll,
                title: state.trustAll ? 'Allow every connection is on' : null,
                on: { change: (e) => act(`mcp:trust:${x.name}:${e.target.value}`) } },
                el('option', { value: 'ask', textContent: 'Ask first', selected: !always }),
                el('option', { value: 'always', textContent: 'Always allow', selected: always })))),
          el('span', { className: 'row-btns' },
            x.state === 'needs-login' ? link('Sign in', () => act(`mcp:login:${x.name}`), { k: `mcp:login:${x.name}`, aria: `Sign in to ${x.name}` }) : null,
            armed('Remove', 'Confirm', `mcp:remove:${x.name}`, `mcp:remove:${x.name}`, `Remove the ${x.name} connection and its keys`))));
    }, { label: 'Connections', empty: 'No apps connected yet.' });
    return {
      body: [
        group(null, 'Apps like Linear and Notion I can use for you.', null,
          toggle('Allow every connection', 'No asking first. Deleting, sending or paying still asks.', !!state.trustAll, () => act('mcp:trustall'), 'trustall')),
        el('div', { className: 'group paged' }, box),
      ],
      foot: foot(btn('Connect an app', openConnectionForm, { k: 'askconnect' }), nav),
    };
  }
  // What I may do, and when I start.
  function generalPage() {
    return [
      group('Screen access', null, null,
        toggle('Allow screen capture', 'Share a snapshot with your selected screen model.', state.screenVision,
          () => act(`screenvision:${state.screenVision ? 'off' : 'on'}`), 'screenvision'),
        state.screenVision ? toggle('Capture when I ask', 'Take one snapshot on a request like “Look at my screen.” Turn this off to share manually from Attach.', state.screenOnRequest !== false,
          () => act(`screenonrequest:${state.screenOnRequest === false ? 'on' : 'off'}`), 'screenonrequest') : null,
        state.screenVision ? el('div', { className: 'setting screen-model-row' },
          el('span', {}, 'Screen model', el('small', { className: 'wrap' }, state.screenRoute || 'Connect a vision model such as Qwen3-VL in Ollama.')),
          el('span', { className: 'field select' }, el('select', {
            'aria-label': 'Screen model', 'data-k': 'screen-model', disabled: state.busy,
            on: { change: (event) => act(`screenmodel:${event.target.value}`) },
          }, el('option', { value: '', selected: !findModel(state.screenModel ?? '') }, 'Automatic'), modelOptgroups(state.screenModel, false, true)))) : null,
        state.screenVision && !state.screenRoute ? link('Connect a model', openAccounts, { k: 'connect-screen-model' }) : null,
        state.screenVision && state.screenPicker ? el('small', { className: 'why' }, 'GNOME may ask for screen permission and remember your choice.') : null),
      state.voice ? group('Microphone', null, null,
        toggle('Enable microphone', state.bindKeys?.talk ? `Use Talk or press ${state.bindKeys.talk}.` : 'Use Talk to speak to PAI.', state.voice.on, () => act('voice'), 'microphone'),
        el('div', { className: 'links' },
          state.voice.on ? talkControl('talk-now') : null,
          link('Listening settings', () => show('listening', true), { k: 'go-listening' }))) : null,
      group('App permissions',null,null,
        toggle('Allow file edits and commands', 'Let PAI modify files, run commands, and use apps.', state.actions, () => act('actions'), 'actions'),
        state.actions ? toggle('Allow routine actions without asking', 'Covers ordinary edits and supported connection actions. Deletions and unverified commands need approval. Administrator commands are blocked.', state.skipAllow, () => act('skipallow'), 'skipallow') : null,
        state.os === 'linux' && state.desktopControl === false ? el('p', { className: 'workspace-hint' },
          'Direct clicking and typing in other apps on Linux require Hyprland. ', link('Open App launcher', () => show('apps', true))) : null),
      group('General',null,null,
        state.recentActivity != null ? toggle('Recent activity', 'Keep a list of what you asked and what I did on Home, until I quit.', state.recentActivity, () => act('recentactivity'), 'recentactivity') : null,
        state.login ? toggle('Open at login', null, state.login.on, () => act('login'), 'login') : null,
        state.learnSkills != null ? toggle('Learn from tasks', 'Save steps from completed tasks for next time.', state.learnSkills, () => act('learnskills'), 'learnskills') : null,
        state.sync ? el('div', { className: 'setting' },
          el('span', {}, 'Sync memory', el('small', { title: state.sync.dir, textContent: !state.sync.dir ? 'Share reminders and memory with your other computer' : state.sync.error ? `Not syncing: ${state.sync.error}` : `Via ${state.sync.dir.split(/[\\/]/).filter(Boolean).pop()}${state.sync.at ? ` · ${new Date(state.sync.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}` })),
          state.sync.dir ? [state.sync.paused ? link('Sync anyway', () => act('syncallow'), { k: 'syncallow', danger: true, aria: 'Sync anyway, removing those items on every computer' }) : null,
            link('Stop', () => act('syncstop'), { k: 'syncstop', aria: 'Stop syncing memory' })] : link('Set up', () => act('syncsetup'), { k: 'syncsetup', aria: 'Set up memory sync' })) : null),
      group('Showcase', 'Run prepared examples and explore what PAI can do.', null,
        rowButton('Open Showcase', 'Examples and workspace tour', openShowcase)),
    ];
  }
  function aboutPage() {
    return [
      state.os === 'linux' && state.bind ? group('First steps on Wayland', null, null,
        el('p', { className: 'wrap', textContent: 'Choose your chat model in Models → Default. To ask about your screen, enable Screen access in General and choose a model that can see images.' }),
        el('p', { className: 'wrap', textContent: 'Open Chat to type or select Talk to speak. Use Ask on desktop on Home to open the floating input.' }),
        el('p', { className: 'wrap', textContent: 'See your assigned keys in Shortcuts. To change them, copy a command and add it in GNOME Settings → Keyboard → Custom Shortcuts.' }),
        el('div', { className: 'links' }, link('Open Shortcuts', () => show('shortcuts', true), { k: 'help-shortcuts' }))) : null,
      group('About this edition', null, null,
        el('div', { className: 'setting' },
          el('span', {}, 'Ritesh G Moger', el('small', {}, 'PAI maintainer')))),
      group('Help', null, null,
        el('div', { className: 'links' },
          link('Setup guide', () => act('setup', true), { k: 'setup' }),
          link('Show logs', () => act('logs'), { k: 'logs' }),
          link('Save diagnostics', () => act('diagnostics'), { k: 'diagnostics', aria: 'Save a diagnostics file to send when something goes wrong' }),
          // Only once there is one: the latest error anyone saw, in full, for pasting into a report.
          state.problem ? link('Copy last error', copyProblem, { k: 'copy-problem' }) : null)),
    ];
  }

  // ---------------------------------------------------------------- What's new
  // One change per row, from whatsnew.json (written with each commit): this update's first, lit, then the rest.
  // This update: everything since the version they updated from (whatsNewFrom), else this version's own.
  let news = null;
  fetch('whatsnew.json').then((r) => r.json()).then((d) => { news = Array.isArray(d?.updates) ? d.updates : []; })
    .catch(() => { news = []; }).finally(() => { if (state && tab === 'whatsnew') render(); });
  const KIND = { new: 'New', improved: 'Improved', fixed: 'Fixed', removed: 'Removed' };
  const later = (a, b) => {
    const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    return false;
  };
  function whatsNewPage() {
    if (!news) return [];
    const from = state.whatsNewFrom, now = state.version;
    const fresh = (u) => u.version == null || (from ? later(u.version, from) && !later(u.version, now) : u.version === now);
    const all = news.flatMap((u) => (u.items ?? []).map((it) => ({ ...it, version: u.version, date: u.date, fresh: fresh(u) })));
    all.sort((a, b) => b.fresh - a.fresh);
    const lit = all.filter((r) => r.fresh).length;
    const day = (d) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    const { box, nav } = paged('whatsnew', all, (r) => el('li', { className: `item wn${r.fresh ? ' fresh' : ''}` },
        el('div', { className: 'wn-top' },
          el('span', { className: 'wn-title', textContent: r.title }),
          el('span', { className: `wn-kind k-${r.kind}`, textContent: KIND[r.kind] ?? r.kind })),
        el('span', { className: 'wn-date', textContent: `${day(r.date)} · ${r.version ? `v${r.version}` : 'Not out yet'}` }),
        el('p', { className: 'wn-text', textContent: r.text }),
        r.fresh ? el('span', { className: 'sr-only', textContent: 'In this update.' }) : null),
    { label: "What's new", empty: 'Nothing here yet.' });
    return [
      el('div', { className: 'group paged' }, el('div', { className: 'ghead' },
        el('h2', {}, "What's new", el('span', { className: 'n', textContent: `v${now}` })),
        el('p', { textContent: lit ? `The lit ${lit === 1 ? 'one is' : `${lit} are`} what's new in this update.` : 'Everything I changed lately, newest first.' })), box),
      foot(null, nav),
    ];
  }

  // ---------------------------------------------------------------- render
  const PANES = { home:overview, chat:chatPage, memory, abilities: abilitiesPage, studio: drawingStudio, projects: codexPage, apps: appsPage, model: modelPage, appearance: appearancePage, speaking: speakingPage, listening: listeningPage, shortcuts: shortcutsPage, general: generalPage, about: aboutPage, whatsnew: whatsNewPage };
  // Pages by tab name, in a Map so no name can reach an object's built-in methods.
  const PAGES = new Map(Object.entries(PANES));
  // focusKey identifies a control to restore. A route change renders even when returning from a text field.
  function render(focusKey, routeChanged = false) {
    if (!state) return;
    const active = document.activeElement;
    // Never rebuild under someone typing a key: catch up when they leave the field.
    if (!focusKey && !routeChanged && ['INPUT','TEXTAREA'].includes(active?.tagName) && active.closest('.pane')) {
      deferred=true; head(); return;
    }
    deferred = false;
    const keep = focusKey ?? active?.dataset?.k ?? (active?.id?.startsWith('key-') ? active.id : null);
    hideTip();
    const scroll = $('pane-' + tab).closest('.body').scrollTop;
    head();
    const pane = $(`pane-${tab}`);
    const same = render.tab === tab; render.tab = tab;
    const before = new Set([...pane.querySelectorAll('[data-anim]')].filter(shown).map((n) => n.dataset.anim));
    // Use the original internal route names for native deep links.
    const found = PAGES.get(tab);
    const route = parentRoute(tab);
    const page = () => [
      route === 'general' || ['memory','abilities'].includes(tab) ? heading(['speaking', 'listening'].includes(tab) ? 'Voice' : ROUTES[tab]) : null,
      route === 'general' && settingsTools(), tab === 'appearance' && themeSettings(), ...found()
    ];
    pane.replaceChildren(...page().flat().filter(Boolean));
    for (const canvas of live.keys()) if (!canvas.isConnected && canvas !== heroCharacter?.canvas) live.delete(canvas);
    pane.classList.toggle('paged', !!pane.querySelector('.pagebox')); keepGone();
    pane.closest('.body').scrollTop = scroll;
    if (same && !routeChanged) for (const n of pane.querySelectorAll('[data-anim]')) if (shown(n) && !before.has(n.dataset.anim)) grow(n, true);
    if (keep) (document.querySelector(`.pane [data-k="${CSS.escape(keep)}"]`) ?? document.getElementById(keep))?.focus();
    syncMotion();
  }
  document.addEventListener('focusout', (e) => { if (deferred && ['INPUT','TEXTAREA'].includes(e.target.tagName)) setTimeout(() => deferred && render(), 0); });
  // The window changes size with the screen it opens on: as many rows as fit there.
  let resizeTimer = 0;
  addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => state && render(), 120); });

  // copy: the app has the full error behind this line; Copy details puts it on the clipboard (and the note stays
  // up longer, to leave time to press it).
  const copyProblem = () => send({ type: 'copy_problem', from: 'panel' });
  let noteTimer = 0;
  function note(text, bad = false, copy = false) {
    const n = $('note');
    n.replaceChildren(el('span', { textContent: text, title: text }), ...(copy ? [link('Copy details', copyProblem, { k: 'note-copy' })] : []));
    n.removeAttribute('title'); n.className = `note${bad ? ' bad' : ''}`; n.hidden = false;
    clearTimeout(noteTimer); noteTimer = setTimeout(() => { n.hidden = true; }, copy ? 20000 : bad ? 9000 : 5000);
  }

  // ---------------------------------------------------------------- sidebar and keys
  const TABS = TOP;
  const navi = (t) => $(`nav-${t}`);
  function show(name, focus = false) {
    // Pages that became Abilities tabs (and Memory's old Skills tab) open that tab.
    if (ABILITY_TABS.some(([id]) => id === name)) { ui.tabs.abilities = name; name = 'abilities'; }
    if (state && state.os !== 'linux' && ['projects', 'apps'].includes(name)) name = 'abilities';
    if (!Object.hasOwn(PANES, name)) name = name === 'settings' ? 'general' : 'home';
    const changed = name !== tab;
    if (!changed && !focus) return;
    tab = name;
    disarm(); ui.key = null; ui.rec = null;
    const route = parentRoute(name);
    for (const t of TABS) {
      if (t === route) navi(t).setAttribute('aria-current', 'page'); else navi(t).removeAttribute('aria-current');
    }
    for(const key of Object.keys(PANES)) {
      const pane=$('pane-'+key); pane.hidden=key!==name;
      if(pane.hidden && pane.childElementCount) pane.replaceChildren();
    }
    $('crumb').textContent=route !== name ? (route === 'general' ? 'Settings' : ROUTES[route]) + '  /  ' + ROUTES[name] : ROUTES[name];
    if(name==='chat'){ loadThread(selected); if(Date.now()-lastHistoryAt>2000)requestHistory(); }
    $('pane-' + name).closest('.body').scrollTop = 0;
    $('pane-' + name).toggleAttribute('data-enter', changed);
    render(null, changed);
    const t = navi(route);
    if (focus) {
      const key = { projects: 'codex-folder', apps: 'app-name', studio: 'tab-' + pageTab('recipes', DRAW_RECIPES) }[name];
      (key && document.querySelector(`[data-k="${key}"]`) || t)?.focus();
    }
  }
  document.querySelector('.body').addEventListener('animationend', (event) => {
    if (event.animationName === 'pane-in') event.target.removeAttribute('data-enter');
  });
  for (const t of TABS) navi(t).addEventListener('click', () => show(t));
  // Up and down walk the sidebar (Home and End jump to its ends); Tab goes on into the page.
  document.querySelector('.side').addEventListener('keydown', (e) => {
    const i = TABS.indexOf(e.target.dataset?.page);
    if (i < 0) return;
    const n = TABS.length;
    const j = e.key === 'ArrowDown' ? (i + 1) % n : e.key === 'ArrowUp' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (j >= 0) { e.preventDefault(); show(TABS[j], true); }
  });
  const showcase = $('showcase'), concept = $('screen-concept');
  const tour = [
    ['home', 'Home', 'Check the active model, recent conversations and upcoming reminders.'],
    ['chat', 'Chat', 'Type or speak a question, ask about your screen, or open a saved conversation.'],
    ['activity', 'Workspace', 'See the activity history and token usage.'],
    ['agents', 'Agents', 'Inspect the progress and outcome of background tasks.'],
    ['connections', 'Connections', 'Connect a supported service and manage its approvals.'],
    ['skills', 'Skills', 'See the instructions available to PAI.'],
    ['routines', 'Routines', 'Review scheduled jobs and run or pause them.'],
    ['memory', 'Memory', 'Find stored facts and commitments.'],
    ['memory', 'Memory map', 'Select a node to inspect the stored record or system activity.', 'graph'],
    ['model', 'Models', 'Choose the model and inspect routing.'],
    ['speaking', 'Voice', 'Pick a voice or open Listening to adjust the microphone.'],
    ['appearance', 'Appearance', 'Change the theme or choose a companion, including Bubble.'],
    ['shortcuts', 'Shortcuts', 'Find the available shortcuts for this desktop.'],
    ['general', 'Settings', 'Manage screen access, permissions and the presentation.'],
    ['about', 'Diagnostics', 'Open the setup guide or review troubleshooting tools.'],
  ];
  let tourTimer = 0, tourPlaying = false, showcaseKey = '';
  function showTour(i) {
    clearTimeout(tourTimer);
    const [route,title,detail,memoryTab] = tour[i] ?? [];
    if (route === 'memory') ui.mtab = memoryTab || 'facts';
    if (route) show(route, true);
    const strip = $('tour-strip');
    strip.hidden = !route;
    strip.replaceChildren(...(route ? [
      el('div', {className:'tour-copy'}, el('strong', {}, title + ' · ' + (i + 1) + ' / ' + tour.length), el('small', {}, detail)),
      el('div', {className:'showcase-actions'},
        btn('Back',()=>showTour(i - 1),{k:'tour-back',disabled:i===0}),
        btn(i + 1 === tour.length ? 'Done' : 'Next',()=>showTour(i + 1),{kind:'primary',k:'tour-next'}),
        link(tourPlaying ? 'Pause' : 'Auto-play',()=>{tourPlaying = !tourPlaying; showTour(i);},{k:'tour-auto'}),
        link('End tour',()=>showTour(-1),{k:'tour-end'})),
    ] : []));
    if (route) {
      strip.querySelector('[data-k="tour-next"]').focus();
      if (tourPlaying) tourTimer = setTimeout(() => showTour(i + 1), 3800);
    } else {
      tourPlaying = false;
      if (i >= 0) openShowcase();
    }
  }
  function updateShowcaseControl() {
    $('head-showcase-stop').hidden = !state?.presentation;
    $('head-showcase-stop').textContent = state?.presentation?.finished ? 'Clear demo' : 'Stop demo';
  }
  function startShowcase(id) {
    if (!TAURI) return note('Open PAI to draw on the desktop.',true);
    showcase.close();
    send({type:'panel_presentation',id});
  }
  function drawShowcase() {
    const catalog = state?.presentationCatalog ?? [];
    const next = JSON.stringify([catalog, state?.busy, state?.intro]);
    if (next === showcaseKey) return;
    showcaseKey = next;
    const disabled = !!(state?.busy || state?.intro);
    $('showcase-actions').replaceChildren(
      btn('Play highlights',()=>startShowcase('highlights'),{kind:'primary',k:'showcase-highlights',disabled:disabled || !catalog.length}),
      btn('Play all drawings',()=>startShowcase('all'),{k:'showcase-play',disabled:disabled || !catalog.length}),
      btn('Tour the workspace',()=>{showcase.close();showTour(0);},{k:'showcase-tour'}));
    $('showcase-examples').replaceChildren(...catalog.map(({id,title,detail})=>
      el('button',{type:'button',className:'showcase-card',disabled,'data-k':'demo-'+id,on:{click:()=>startShowcase(id)}},
        el('strong',{},title),el('small',{},detail),icon('arrow-up-right'))));
  }
  function openShowcase() {
    drawShowcase();
    if (!showcase.open) showcase.showModal();
  }
  const conceptScenes = {
    'Guided clicks': [
      ['Find Export', 'Future PAI points to the Export button in the active app. Try the highlighted button.', 'Export'],
      ['Choose a format', 'Future PAI stays with the workflow as the next control appears.', 'PDF'],
      ['Review the action', 'A real workflow could show the destination and wait for your approval.', 'Finish simulation'],
    ],
    'Teach from a screen': [
      ['Read the highlighted error', 'Future PAI could explain the error beside the code on a shared screen.', 'Explain selection', 'average([])\nZeroDivisionError: division by zero'],
      ['Understand the cause', 'The list is empty, so its length is zero. Dividing by zero raises this error.', 'Show the next step', 'sum(values) / len(values)'],
      ['Try the correction', 'Check for an empty list before calculating its average.', 'Finish simulation', 'if not values:\n    return None'],
    ],
    'Accessibility guidance': [
      ['Find the next field', 'Future PAI could name fields and point to the next one as you move through a form.', 'Highlight email'],
      ['Review before submitting', 'The sample highlights the final action. A real form would stay under your control.', 'Finish simulation'],
    ],
  };
  function showConcept(name, i = 0) {
    const steps = conceptScenes[name], step = steps[i];
    $('concept-title').textContent = name;
    $('concept-scene').replaceChildren(i >= steps.length ? el('p',{role:'status'},'Simulation complete.') :
      el('div',{className:'concept-step'},
        el('div',{className:'concept-toolbar'},el('strong',{},name === 'Teach from a screen' ? 'Sample code editor' : name === 'Guided clicks' ? 'Sample document' : 'Sample form'),el('small',{},(i + 1) + ' / ' + steps.length)),
        el('div',{className:'concept-body'},el('h3',{},step[0]), el('p',{},step[1]),
          step[3] && el('pre',{className:'concept-code'},el('code',{},step[3])),
          btn(step[2],()=>showConcept(name,i+1),{kind:'primary',k:'concept-next'}))));
    if (!concept.open) { showcase.close();concept.showModal(); }
    (concept.querySelector('[data-k="concept-next"]') ?? $('concept-back')).focus();
  }
  $('showcase-concepts').replaceChildren(...Object.keys(conceptScenes).map((name)=>
    rowButton(name, 'Simulated',()=>showConcept(name))));
  $('concept-back').addEventListener('click',()=>{concept.close();openShowcase();});
  $('showcase-close').addEventListener('click',()=>showcase.close());
  $('head-showcase-stop').addEventListener('click',()=>send({type:'panel_presentation',id:'stop'}));
  const palette = $('palette'), query = $('cmd-query'), results = $('cmd-results');
  const connection = $('connection-form'), connectionForm = $('connection-fields'), connectionStatus = $('connection-status');
  const connectionServices = { linear: 'https://mcp.linear.app/mcp', notion: 'https://mcp.notion.com/mcp' };
  function connectionPreset() {
    const id = $('connection-service').value, url = connectionServices[id];
    $('connection-name').value = url ? id : '';
    $('connection-url').value = url ?? '';
    connectionStatus.textContent = '';
  }
  function openConnectionForm() {
    connectionForm.reset();
    connectionPreset();
    connection.showModal();
    $('connection-service').focus();
  }
  function connectionPending(on) {
    addingConnection = on;
    for (const control of connectionForm.elements) control.disabled = on;
  }
  $('connection-service').addEventListener('change', connectionPreset);
  $('connection-cancel').addEventListener('click', () => connection.close());
  connection.addEventListener('cancel', (e) => { if (addingConnection) e.preventDefault(); });
  connection.addEventListener('close', () => { $('connection-key').value = ''; });
  connectionForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (addingConnection) return;
    const msg = { type: 'panel_mcp_add', name: $('connection-name').value.trim(), url: $('connection-url').value.trim(), key: $('connection-key').value };
    $('connection-key').value = '';
    connectionStatus.textContent = 'Checking the server…';
    connectionPending(true);
    send(msg);
  });
  function commands() {
    query.value=''; drawCommands(); palette.showModal(); query.focus();
  }
  function drawCommands() {
    const routes=Object.entries(ROUTES).filter(([id]) => state?.os === 'linux' || !['projects', 'apps'].includes(id))
      .concat(ABILITY_TABS, [['memory-map', 'Memory map'], ['showcase', 'Showcase']]);
    const q=query.value.trim().toLowerCase();
    const matches=routes.filter(([id,label])=>(label+' '+id).toLowerCase().includes(q));
    results.replaceChildren(...matches.map(([id,label])=>rowButton(label,'',()=>{
      palette.close();
      if(id==='showcase') openShowcase();
      else if(id==='memory-map') { ui.mtab = 'graph'; show('memory', true); }
      else show(id,true);
    })));
    if(!matches.length) results.append(empty('No matching commands.'));
  }
  $('commands').addEventListener('click',commands);
  query.addEventListener('input',drawCommands);
  palette.addEventListener('keydown',e=>{
    const buttons=[...results.querySelectorAll('button')],i=buttons.indexOf(document.activeElement);
    if (buttons.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      buttons[i < 0 ? (step > 0 ? 0 : buttons.length - 1) : (i + step + buttons.length) % buttons.length]?.focus();
    }
    if(e.key==='Enter' && e.target===query){e.preventDefault();buttons[0]?.click();}
  });
  document.addEventListener('keydown',e=>{
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!ui.rec && !document.querySelector('dialog[open]')){e.preventDefault(); if(!palette.open) commands();}
    // WebKit consumes Escape inside a search field before it can cancel the dialog.
    if (e.key === 'Escape' && palette.open) { e.preventDefault(); palette.close(); }
  },true);
  // Changing a shortcut on the Shortcuts page: the next key with Control, Option (Alt) or Command (Win) is the new one.
  const KEY_CODE = /^(Key[A-Z]|Digit\d|F\d{1,2}|Space|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash)$/;
  document.addEventListener('keydown', (e) => {
    const which = ui.rec;
    if (!which) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.key === 'Escape') { ui.rec = null; render(`rec-${which}`); return; }
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key) || !KEY_CODE.test(e.code)) return;
    const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Command'].filter(Boolean);
    if (!mods.some((x) => x !== 'Shift')) { note(state.os === 'mac' ? 'Hold Control, Option or Command too.' : 'Hold Ctrl or Alt too.', true); return; }
    ui.rec = null;
    act(`shortcut:${which}:${[...mods, e.code].join('+')}`);
    render(`rec-${which}`);
  }, true);
  // Radio groups: arrows move the choice, like the setup guide's.
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape' && !e.defaultPrevented) {
      const menu = document.querySelector('.attachment-menu[open]');
      if (menu) { e.preventDefault(); menu.open = false; menu.querySelector('summary').focus(); return; }
    }
    if (e.key === 'Escape' && !e.defaultPrevented && tipFor) { e.preventDefault(); hideTip(); return; }
    if (e.key === 'Escape' && !e.defaultPrevented) { const was = ui.arm; if (ui.key) closeKey(); else if (disarm()) render(was ?? undefined); else hide(); return; }
    const tl = e.target.closest?.('[role="tablist"]');
    if (tl && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      const all = [...tl.querySelectorAll('[role="tab"]')], i = all.indexOf(e.target);
      all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length]?.click();
      return;
    }
    const g = e.target.closest?.('[role="radiogroup"]');
    if (!g || !['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const all = [...g.querySelectorAll('[role="radio"]')], i = all.indexOf(e.target);
    const next = all[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length];
    next?.click();
    // Focus follows the choice (the group may be redrawn when the new state arrives).
    const k = next?.dataset.k;
    if (k) { next.focus(); setTimeout(() => document.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus(), 200); }
  });
  // The recent list's "2m ago" stays true while it's open.
  setInterval(() => { if (tab === 'home' && !document.hidden) render(); }, 30000);

  // Switching on and off. main.rs calls these as it shows the window and before it hides it. One listener, and it
  // only acts on the animation that's playing now: a close cut short (the window hides on the last frame, which
  // pauses it) must never finish later and blank the panel it just reopened.
  const body = $('frame');
  body.addEventListener('animationend', (e) => {
    if (e.target !== body) return;
    if (e.animationName === 'workspace-in' && body.classList.contains('opening')) body.classList.remove('opening');
    else if (e.animationName === 'workspace-out' && body.classList.contains('shutting')) { body.classList.remove('shutting'); body.classList.add('shut'); }
  });
  window.__panelOpen = (fromBottom = false) => {
    body.classList.remove('shut', 'shutting', 'opening');
    updateShowcaseControl();
    if(state){requestHistory(); if(tab==='chat')loadThread(selected);}
    // The Companion switches on with the panel, and waves if it's been a while.

    body.classList.toggle('from-bottom', !!fromBottom);
    if (REDUCED.matches) return render(null, false);
    void body.offsetWidth;
    body.classList.add('opening');
    render(null, true);
  };
  window.__panelShut = () => {
    if (!$('tour-strip').hidden) showTour(-1);
    disarm(); ui.key = null; unarmQuit();
    body.classList.remove('opening');
    body.classList.add(REDUCED.matches ? 'shut' : 'shutting');
    syncMotion();
  };
  // A click anywhere else puts an armed Confirm back.
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest?.('#head-quit')) unarmQuit();
    if (ui.arm && !e.target.closest?.('.arm[aria-pressed="true"], .ibtn[aria-pressed="true"]')) {
      const text = document.querySelector('.pane .arm[aria-pressed="true"]');
      disarm(); calmIcons();
      // Keep the control under the pointer connected until its click fires.
      if (text) { text.setAttribute('aria-pressed', 'false'); text.setAttribute('aria-label', text.getAttribute('aria-label').replace(/^Confirm: /, '')); }
    }
  }, true);

  window.__panel = (m) => {
    if (m.kind === 'state') {
      const previous = state;
      const first = !previous, oldSession=previous?.currentSession, oldLook=previous?.look; state = m.state;
      if (typeof state.codexDraft === 'string') {
        projectBrief = state.codexDraft;
        codexFeedback = null;
        const field = document.querySelector('[data-k="codex-brief"]');
        if (field) { field.value = projectBrief; showFeedback('codex-feedback'); }
      }
      if (m.state.mtab === 'facts' || m.state.mtab === 'commits') ui.mtab = m.state.mtab;
      if(oldLook && oldLook!==state.look && QUIPS[state.look])note(QUIPS[state.look]);
      document.documentElement.dataset.theme=state.workspaceTheme || 'system';
      const chat = tab === 'chat' && $('conversation');
      if (chat) {
        const tools = $('compose-tools');
        if (tools && (previous?.busy !== state.busy || previous?.screenVision !== state.screenVision ||
            previous?.screenPicker !== state.screenPicker || previous?.screenRoute !== state.screenRoute ||
            previous?.model?.id !== state.model?.id || previous?.intro !== state.intro ||
            previous?.voice?.on !== state.voice?.on || previous?.voice?.active !== state.voice?.active ||
            previous?.voice?.phase !== state.voice?.phase)) {
          tools.replaceChildren(...composerTools());
        }
        const fresh = document.querySelector('[data-k="new-chat"]');
        if (fresh) fresh.disabled = state.busy || !state.canNew;
        drawTranscript();
      }
      $('commands').querySelector('kbd').textContent=state.os==='mac'?'⌘ K':'Ctrl K';
      if(first){ requestHistory(); loadThread(); }
      else if(oldSession!==state.currentSession && !selected) loadThread();
      if (ui.arm && !document.querySelector(`[data-k="${CSS.escape(ui.arm)}"]`)) ui.arm = null;
      if (chat && !first) head(); else render(null, first);
      if (showcase.open) drawShowcase();
      updateShowcaseControl();
      if (m.state.tab) show(m.state.tab, true); // opened for a reason (asked with nothing signed in: the Model page)
    }
    else if (m.kind === 'studio_result') finishDrawing(m);
    else if (m.kind === 'codex_result') finishCodex(m);
    else if (m.kind === 'project_folder') {
      choosingProject = false;
      const browse = document.querySelector('[data-k="codex-browse"]');
      if (browse) browse.disabled = false;
      if (typeof m.folder === 'string') {
        projectFolder = m.folder;
        const input = document.querySelector('[data-k="codex-folder"]');
        if (input) input.value = m.folder;
      }
      if (m.message) {
        codexFeedback = { ok: false, message: m.message };
        showFeedback('codex-feedback', codexFeedback);
      }
    }
    else if (m.kind === 'memory_result') memoryResult(m);
    else if (m.kind === 'app_result') finishApp(m);
    else if (m.kind === 'companion_visibility') {
      companionVisible = m.show;
      if (state && tab === 'home') {
        const control = document.querySelector('[data-k="companion-visible"]');
        if (control) control.setAttribute('aria-checked', String(m.show));
        else render();
      }
    }
    else if(m.kind==='history') { historyPending=false; lastHistoryAt=Date.now(); history=m.rows; if(tab==='home')render(); else if(tab==='chat')document.querySelector('.history-results')?.refresh(); }
    else if (m.kind === 'transcript' && m.request === request && m.id === selected) {
      messages = m.messages; loadedId = m.id;
      if (settleRequest && request >= settleRequest) {
        pendingPrompt = liveReply = ''; settleRequest = 0;
        $('compose-tools')?.replaceChildren(...composerTools());
      }
      drawTranscript();
    }
    else if(m.kind==='stream' && !selected){liveReply=m.text;scheduleTranscript();if(m.phase==='error' && m.message)note(m.message,true);}
    else if(m.kind==='chat_settled'){if(!selected)loadThread('',true);else pendingPrompt=liveReply='';}
    else if (m.kind === 'mcp_add_result') {
      connectionPending(false);
      if (m.ok) { connection.close(); note(m.text); }
      else connectionStatus.textContent = m.text;
    }
    else if (m.kind === 'aws_bedrock_result') {
      connectingAwsBedrock = false;
      render('addkey:aws-bedrock-key');
      note(m.text, !m.ok);
    }
    else if(m.kind==='session_saved'){if(!selected)loadThread('',true);else pendingPrompt=liveReply='';requestHistory();}
    else if (m.kind === 'note') { if(pendingPrompt && m.bad){if (!draft) draft=pendingPrompt; pendingPrompt=liveReply=''; if(tab==='chat') render('compose');} note(m.text,m.bad,m.copy); }
    else if (m.kind === 'copied' && m.which === 'problem') note(m.ok ? 'Copied the error details. Paste them into your report.' : "Couldn't copy the error details. Try Save diagnostics.", !m.ok);
    else if (m.kind === 'copied') {
      if (!m.ok && state?.bind?.[m.which]) { ui.bindShown.add(m.which); render(`bind-${m.which}`); }
      note(m.ok ? 'Copied. Paste it into a new custom shortcut.' : "Couldn't copy it. Select the command and copy it instead.", !m.ok);
    }
  };
  send({ type: 'panel_open' });
  // The first show: the window was made hidden, so the switch-on is played here (main.rs's call may land
  // before this script has run).
  window.__panelOpen();

  // ---------------------------------------------------------------- browser preview
  function preview() {
    document.title = 'Winter Bot panel (preview with sample data)';
    const at = Date.now(), q = new URLSearchParams(location.search);
    const CLAUDE_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
    const s = {
      version: '0.1.0', os: q.get('os') || (/Linux/.test(navigator.platform) ? 'linux' : /Win/.test(navigator.platform) ? 'win' : 'mac'),
      status: { state: 'ready', text: 'Ready' }, busy: false, canNew: true,
      awsHelper: { strandsAgents: true, awsCedar: true, nativeCedarPy: true, samTemplate: true },
      winterDeck: DEFAULT_WINTER_DECK,
      awsBedrock: { on: q.has('aws'), checking: false, id: 'aws-bedrock', label: 'AWS Bedrock & Strands',
        models: [{ id: 'local/aws-bedrock/amazon.nova-lite-v1:0', label: 'Amazon Nova Lite' }, { id: 'local/aws-bedrock/amazon.nova-pro-v1:0', label: 'Amazon Nova Pro' }] },
      model: q.has('nomodel') ? null : { provider: 'anthropic', id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', providerLabel: 'Anthropic' },
      providers: [
        { id: 'anthropic', label: 'Anthropic', on: true, method: 'oauth', key: true, signedIn: true, models: [{ id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', levels: CLAUDE_LEVELS }, { id: 'claude-sonnet-5', name: 'Claude Sonnet 5', levels: CLAUDE_LEVELS }] },
        { id: 'openai', label: 'OpenAI', on: false, method: 'oauth', key: true, models: [] },
        { id: 'gemini', label: 'Gemini', on: true, method: 'key', key: true, keySaved: true, models: [{ id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', levels: ['high'] }] },
        { id: 'deepseek', label: 'DeepSeek', on: q.has('deepseek'), method: 'key', key: true, keySaved: q.has('deepseek'), models: q.has('deepseek') ? [
          { id: 'deepseek-chat', name: 'DeepSeek Chat', levels: [] },
          { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner', levels: ['low', 'high', 'max'] },
          { id: 'deepseek-flash', name: 'DeepSeek V4.1 Flash', levels: ['low', 'high', 'max'] },
          { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro', levels: ['low', 'high', 'max'] },
        ] : [] },
        { id: 'moonshot', label: 'Kimi (Moonshot)', on: false, method: 'key', models: [], kinds: [
          { id: 'kimi-code', label: 'Kimi Code', billing: 'Uses your Kimi Code plan. Create the key in the Kimi Code Console.' },
          { id: 'moonshot', label: 'Moonshot', billing: 'Pay-per-token from platform.moonshot.ai.' }] },
        { id: 'local', label: 'Local models', on: q.has('local'), method: 'local', models: q.has('local') ? [{ id: 'local/ollama/qwen3-vl:8b', name: 'qwen3-vl:8b (Ollama)', levels: [] }] : [],
          // A coding model that can't see images: only the subagent pickers offer it.
          textModels: q.has('local') ? [{ id: 'local/ollama/qwen3-coder:30b', name: 'qwen3-coder:30b (Ollama)', levels: [] }] : [] },
        ...['xAI', 'GLM (Z.ai)', 'MiniMax', 'Xiaomi', 'Sakana', 'OpenRouter', 'Hugging Face'].map((label) => ({ id: label.toLowerCase().replace(/\W/g, ''), label, on: false, method: 'key', models: [] })),
      ],
      // ?local: Ollama connected, LM Studio not running, and an added server whose models can't see images.
      localServers: [
        { id: 'ollama', label: 'Ollama', custom: false, baseUrl: null, on: q.has('local'), note: '' },
        { id: 'lmstudio', label: 'LM Studio', custom: false, baseUrl: null, on: q.has('local'), note: q.has('local') ? "LM Studio isn't running." : '' },
        ...(q.has('local') ? [{ id: 'gpu-box', label: 'GPU box', custom: true, baseUrl: 'http://192.168.1.40:8000/v1', on: true, note: 'None marked as seeing images. Re-add to change.' }] : []),
      ],
      loggingIn: null,
      recent: [
        { at: at - 20e3, kind: 'did', text: 'Saved to memory' },
        { at: at - 25e3, kind: 'did', text: 'Searched the web' },
        { at: at - 30e3, kind: 'ask', text: "what's a good name for the new release?" },
        { at: at - 9 * 60e3, kind: 'bad', text: "Couldn't finish: read budget.xlsx" },
        { at: at - 9.2 * 60e3, kind: 'did', text: 'Looked at your screen' },
        { at: at - 9.4 * 60e3, kind: 'ask', text: 'what does this error mean' },
      ],
      usage: { requests: 14, tokens: 31240, input: 18400, cacheRead: 96500, cacheWrite: 2140, out: 10700 },
      usageHistory: [8, 0, 12, 41, 27, 5, 0, 19, 64, 38, 22, 0, 47, 31].map((k, i) => ({ day: new Date(at - (13 - i) * 864e5).toLocaleDateString('en-CA'), tokens: k * 1000, requests: Math.round(k / 2) })),
      usageTotals: { week: { tokens: 1_420_000, requests: 141 }, month: { tokens: 2_310_000, requests: 230 } },
      trustAll: false,
      facts: [{ id: 'f1', text: 'Prefers short answers in the morning' }, { id: 'f2', text: 'Working on the PAI 1.0 launch, due end of month' }, { id: 'f3', text: 'Has a cat called Miso' }],
      commitments: [{ id: 'c1', text: 'Send the launch email', when: 'Fri 7 Nov, 10:00', overdue: false }, { id: 'c2', text: 'Book the dentist', when: 'Mon 3 Nov, 09:00', overdue: true }],
      jobs: [{ id: 'j1a2b3c', title: 'Tech news', paused: false, next: 'Thu 6 Nov, 08:00', repeat: 'weekdays', last: 'Last: Summed up 6 stories on AI chips and a Mac update', bad: false },
        { id: 'j4d5e6f', title: 'Tidy Downloads', paused: true, next: 'Paused', repeat: 'Fri', last: "Didn't run: Allow File Edits & Commands is off", bad: true }],
      skills: [{ slug: 'export-figma-frames', name: 'Export Figma frames', description: 'When they want frames out of Figma as PNGs at 2x.' },
        { slug: 'weekly-invoice', name: 'Weekly invoice', description: 'When making the Friday invoice in Numbers from the hours sheet.' }], learnSkills: true, recentActivity: true,
      connections: [{ name: 'linear', remote: true, where: 'https://mcp.linear.app/mcp', enabled: true, state: 'connected', toolCount: 23, error: null, trust: 'always' },
        { name: 'notion', remote: true, where: 'https://mcp.notion.com/mcp', enabled: true, state: 'needs-login', toolCount: 0, error: 'Requires login.' },
        { name: 'everything', remote: false, where: 'npx -y @modelcontextprotocol/server-everything', enabled: true, state: 'error', toolCount: 0, error: 'spawn npx ENOENT' },
        { name: 'files', remote: false, where: 'npx -y @modelcontextprotocol/server-filesystem ~/Desktop', enabled: false, state: 'off', toolCount: 0, error: null }],
      name: 'PAI', look: 'classic', looks: [['classic', 'PAI'], ['bubble', 'Bubble'], ['jarvis', 'JARVIS'], ['glayos', 'GlayOS'], ['ultren', 'Ultren'], ['anime', 'Anime Girl'], ['sarah', 'Sarah'], ['adrian', 'Adrian'], ['rita', 'Rita X']],
      size: 'default', sizes: [['default', 'Default'], ['small', 'Small'], ['cursor', 'Cursor']],
      replies: 'voice', fishKey: true, fishModel: 'drama-3', fishFree: false,
      // ?fishlong: long replies go on in S2.1 Pro (#222).
      fishLongModel: q.has('fishlong') ? 's2.1-pro' : null, fishLongAfter: 400, fishLongAfters: [200, 400, 800], fishLongApp: false,
      // ?tts=gemini: Gemini as the voice, its key saved.
      tts: new URLSearchParams(location.search).get('tts') === 'gemini' ? 'gemini' : 'fish', geminiKey: new URLSearchParams(location.search).get('tts') === 'gemini', geminiVoice: 'Kore',
      geminiVoices: [['Zephyr', 'Bright'], ['Puck', 'Upbeat'], ['Charon', 'Informative'], ['Kore', 'Firm']].map(([id, style]) => ({ id, style })),
      // &shared: speaking with the AI's Gemini key, none saved for the voice.
      geminiShared: new URLSearchParams(location.search).has('shared'), geminiModel: 'gemini-3.8-flash-lite-tts',
      geminiModels: [{ id: 'gemini-3.8-flash-lite-tts', name: 'Flash Lite', per10s: 0.0015 }, { id: 'gemini-3.8-flash-tts', name: 'Flash', per10s: 0.00225 }],
      fishModels: [{ id: 'drama-3', name: 'Drama 3', perM: 50, promo: { perM: 10, until: '2026-12-01T08:00:00Z' } }, { id: 's2.1-pro', name: 'S2.1 Pro', perM: 15 }],
      // Hybrid models: a job on a model picked here (the sidecar sends these; active is the one a heavy job is on right now).
      hybrid: { on: true, jobs: [
        { kind: 'code', label: 'Coding and commands', value: '' },
        { kind: 'computer', label: 'Computer use', value: 'anthropic:claude-sonnet-5' },
        { kind: 'web', label: 'Web research', value: '' },
        { kind: 'draw', label: 'Drawing', value: '' },
        { kind: 'agents', label: 'Background agents', value: '' } ], active: '' },
      // Subagents: Scout has its own model, Builder follows hybrid's coding model (none set here, so it is off the crew).
      subagents: { on: true, delegate: 'auto', crew: [
        { id: 'scout', label: 'Scout', hint: 'Web research.', value: 'gemini:gemini-3.8-flash', via: 'own', uses: 'gemini:gemini-3.8-flash' },
        { id: 'builder', label: 'Builder', hint: 'Code, pages and scripts.', value: '', via: 'hybrid', uses: 'anthropic:claude-sonnet-5' },
        { id: 'writer', label: 'Writer', hint: 'Documents, slides and copy.', value: '', via: '', uses: '' } ] },
      // If a limit is reached: backups 1 and 2 (the Gemini model is free while Claude is at its limit, so it's in use).
      fallbacks: { on: true, slots: ['gemini:gemini-3.8-flash', ''], limited: [{ label: 'Claude', until: at + 40 * 60e3 }], using: 'gemini:gemini-3.8-flash' },
      // Effort per slot: '' is automatic (low); computer use is set to High, and backup 1 (Gemini, which only thinks at High) too.
      efforts: { default: '', computer: 'high', code: '', agents: '', draw: '', web: '', backup1: 'high', backup2: '' },
      voice: { on: true, keys: '⌃⌥', ready: true, mac: true, lang: 'auto', langOnline: null, studioSpeak: 'short', mute: true, autoListen: q.has('listen'), listenEvery: false, listenSecs: 8, listenChoices: [3, 5, 8, 10, 15], mics: [{ id: 'BuiltIn', name: 'MacBook Pro Microphone' }, { id: 'airpods', name: 'AirPods Pro' }], mic: '', micAuto: 'MacBook Pro Microphone', wake: !q.has('nowake'), wakeWord: false, wakeName: 'PAI', download: null }, askKeys: '⌥⌘', brief: { on: true, todoist: false, canTodoist: true }, focus: { until: null, task: '', list: ['YouTube', 'Reddit', 'X', 'Steam', 'Netflix'], custom: false }, sync: { dir: '', at: null, error: null, paused: false }, shortcuts: { talk: { value: 'control+option', pairs: [['control+option', 'Control+Option'], ['option+command', 'Option+Command'], ['control+command', 'Control+Command'], ['control+shift', 'Control+Shift'], ['option+shift', 'Option+Shift']] }, keys: [{ id: 'summon', words: 'Control+Option+S' }, { id: 'snap', words: 'Control+Option+A' }, { id: 'list', words: 'Control+Option+L' }] }, writeKeys: { value: 'option+command', pairs: [['option+command', 'Option+Command'], ['control+command', 'Control+Command'], ['control+shift', 'Control+Shift'], ['option+shift', 'Option+Shift']] },
      sound: true, notch: q.has('notch') || q.has('capsule') ? 'drop' : null, notchReal: q.has('notch'), actions: false, skipAllow: false, login: { on: true },
      update: { available: new URLSearchParams(location.search).has('update') && new URLSearchParams(location.search).get('update') !== 'failed' ? '0.9.1' : null, installing: false, checking: false, result: null },
      intro: false,
    };
    if (q.has('busy')) Object.assign(s, { busy: true, status: { state: 'busy', text: 'Reading notes.md' } });
    if (q.has('empty')) Object.assign(s, { recent: [], facts: [], commitments: [], jobs: [], skills: [], connections: [], usage: null });
    if (q.has('many')) {
      const things = ['Prefers short answers', 'Drinks oat flat whites', 'Works late on Thursdays', 'Has a cat called Miso', 'Training for a 10k in March', 'Learning Japanese', 'Uses Figma for design', 'Ships on Fridays', 'Allergic to peanuts', 'Sister is called Ana'];
      s.facts = Array.from({ length: 100 }, (_, i) => ({ id: `f${i}`, text: `${things[i % things.length]}${i >= things.length ? ` (${Math.floor(i / things.length) + 1})` : ''}` }));
      s.commitments = Array.from({ length: 14 }, (_, i) => ({ id: `c${i}`, text: `Follow up on item ${i + 1}`, when: 'Fri 7 Nov, 10:00', overdue: i < 2 }));
      s.recent = Array.from({ length: 30 }, (_, i) => ({ ...s.recent[i % s.recent.length], at: at - i * 70e3 }));
    }
    // ?problem: an error was shown earlier (About gets Copy last error). ?note=bad: a failed save, with Copy details.
    // ?update=failed: the last check for updates failed (the button's tooltip says why).
    if (q.has('problem') || q.get('note') === 'bad') s.problem = { code: 'E30', at };
    if (q.get('note') === 'bad') setTimeout(() => window.__panel({ kind: 'note', text: "That key didn't save (E30). Try again.", bad: true, copy: true }), 400);
    if (q.get('update') === 'failed') s.update.result = { ok: false, error: "Couldn't check for updates. Check your internet." };
    if (q.has('checking')) s.update.checking = true;
    if (q.has('norecent')) s.recentActivity = false;
    if (q.has('fishvoice')) s.fishVoice = 'e13fa398a7f445a685316a3de6089ce7';
    // ?studio: VoiceStudio is the voice provider (?studio=off: it isn't running; ?studio=engine: its engine isn't ready; ?studio=empty: no saved voices).
    const STUDIO = {
      on: { ok: true, engine: 'OmniVoice', voices: [{ id: 'a642d572', name: 'Ben' }, { id: 'fa08aff1', name: 'British · Female · Young Adult · High' }], voice: 'fa08aff1' },
      empty: { ok: true, engine: 'KittenTTS', voices: [], voice: null },
      off: { ok: false, reason: 'offline', message: 'Run VoiceStudio first.' },
      engine: { ok: false, reason: 'engine', message: "VoiceStudio's voice engine isn't ready (CosyVoice): not installed. Pick or install an engine in VoiceStudio, then press Check again." },
    };
    if (q.has('studio')) Object.assign(s, { tts: 'voicestudio', studio: STUDIO[q.get('studio')] ?? STUDIO.on });
    if (q.has('uptodate')) s.update.result = { ok: true, at: Date.now() + 60e3 };
    // ?v=0.1.36&from=0.1.35: What's new as it looks just after updating from one version to the other.
    if (q.get('v')) s.version = q.get('v');
    if (q.get('from')) s.whatsNewFrom = q.get('from');
    if (q.get('tab')) setTimeout(() => { if (q.get('mtab')) ui.mtab = q.get('mtab'); if (q.get('atab')) ui.tabs.abilities = q.get('atab'); show(q.get('tab')); }, 0);
    setTimeout(() => window.__panel({ kind: 'state', state: s }), 0);
    return async (cmd, args) => {
      if (cmd !== 'sidecar_send') return null;
      console.log('[preview] would send', JSON.stringify(args.msg));
      const msg = args.msg;
      if (['panel_memory_add', 'panel_edit_fact', 'panel_edit_commitment'].includes(msg?.type)) {
        const rows = msg.kind === 'commitment' || msg.kind === 'reminder' ? s.commitments : s.facts;
        const old = rows.find((row) => row.id === msg.id);
        const due = msg.due === undefined ? old?.due : msg.due ? Date.parse(msg.due) : null;
        const value = { id: msg.id ?? 'preview-' + msg.request, text: msg.text.trim(), kind: msg.kind, due,
          when: due ? new Date(due).toLocaleString() : '', repeat: msg.repeat === undefined ? old?.repeat : msg.repeat,
          createdAt: old?.createdAt ?? Date.now(), updatedAt: Date.now() };
        if (old) Object.assign(old, value); else rows.unshift(value);
        window.__panel({ kind: 'state', state: s });
        window.__panel({ kind: 'memory_result', request: msg.request, ok: true, message: 'Saved in this preview.' });
      }
      if (msg?.type === 'panel_codex') {
        const ok = msg.action !== 'purge_shelter_ledger' && msg.verified !== false && (Number(msg.quantity) || 20) <= 60 && (msg.action !== 'update_shelter_target' || msg.role === 'coordinator');
        window.__panel({ kind: 'codex_result', ok, message: ok ? `ALLOW · AWS Cedar permitted ${msg.action} (${msg.quantity} units).` : `DENY · AWS Cedar blocked ${msg.action} (winter_bot.cedar).` });
        return Promise.resolve(null);
      }
      const result = { panel_studio_draw: 'studio_result', panel_open_app: 'app_result' }[msg?.type];
      if (result) window.__panel({ kind: result, request: msg.request, ok: false, message: 'Open the desktop app to use this tool.' });
      if (msg?.type === 'panel_chat') {
        setTimeout(() => {
          messages.push(
            { role: 'user', text: msg.text },
            { role: 'assistant', text: `**Winter Bot Preview**\n\nRan offline handler for: *"${msg.text}"*. In the desktop app, this also draws the interactive multi-tab diagram right onto your screen!` }
          );
          pendingPrompt = '';
          drawTranscript();
        }, 120);
      }
      // A look change comes back as new state, as from the sidecar, so the Companion's reaction can be seen.
      if (args.msg?.type === 'copy_problem') setTimeout(() => window.__panel({ kind: 'copied', which: 'problem', ok: q.get('copy') !== 'fail' }), 150);
      if(args.msg?.type==='panel_theme'){s.workspaceTheme=args.msg.value;window.__panel({kind:'state',state:s});}
      const id = args.msg?.id ?? '';
      if (id.startsWith('size:')) { s.size = id.slice(5); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('tts:')) { s.tts = id.slice(4); s.studio = s.tts === 'voicestudio' ? STUDIO[q.get('studio')] ?? STUDIO.on : null; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('studiovoice:') && s.studio) { s.studio.voice = id.slice(12) === 'default' ? null : id.slice(12); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'lite') { s.lite = !s.lite; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'keepreplies') { s.keepReplies = !s.keepReplies; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('fishmodel:')) { s.fishModel = id.slice(10); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('fishlong:')) { s.fishLongModel = id.slice(9) === 'off' ? null : id.slice(9); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('fishlongafter:')) { s.fishLongAfter = Number(id.slice(14)); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'fishlongapp') { s.fishLongApp = !s.fishLongApp; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'hybrid') { s.hybrid.on = !s.hybrid.on; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'backups') { s.fallbacks.on = !s.fallbacks.on; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('effort_')) { const at = id.indexOf(':'); s.efforts[id.slice(7, at)] = id.slice(at + 1); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (s.voice && ['autolisten', 'listenevery', 'livevoice'].includes(id)) { const k = id === 'autolisten' ? 'autoListen' : id === 'livevoice' ? 'liveVoice' : 'listenEvery'; s.voice[k] = !s.voice[k]; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (s.voice && id.startsWith('speechlang:')) { s.voice.lang = id.slice(11); s.voice.langOnline = ['ar-SA', 'he-IL'].includes(s.voice.lang) ? true : null; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (s.voice && id.startsWith('listensecs:')) { s.voice.listenSecs = Number(id.slice(11)); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      // Removing a row (a skill, connection, job, fact or commitment) comes back as new state, as from the sidecar.
      const gone = [[/^skill:forget:(.+)$/, 'skills', (x, v) => x.slug === v], [/^mcp:remove:(.+)$/, 'connections', (x, v) => x.name === v], [/^job:remove:(.+)$/, 'jobs', (x, v) => x.id === v],
        [/^forget:(.+)$/, 'facts', (x, v) => x.id === v], [/^(?:done|drop):(.+)$/, 'commitments', (x, v) => x.id === v]].find(([re]) => re.test(id));
      if (gone) { const v = id.match(gone[0])[1]; s[gone[1]] = s[gone[1]].filter((x) => !gone[2](x, v)); setTimeout(() => window.__panel({ kind: 'state', state: s }), Number(q.get('lag') ?? 120)); }
      if (id.startsWith('mcp:trust:')) { const [, , name, mode] = id.split(':'); s.connections = s.connections.map((x) => (x.name === name ? { ...x, trust: mode } : x)); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'mcp:trustall') { s.trustAll = !s.trustAll; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('look:')) { s.look = id.slice(5); s.name = s.looks.find(([v]) => v === s.look)?.[1] ?? s.name; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      return null;
    };
  }
})();
