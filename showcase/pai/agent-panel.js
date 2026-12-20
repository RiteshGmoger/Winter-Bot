// The research card: when an answer comes from the web (a search or a fetched page) or turns into a list, it
// streams into this card instead of the Companion's speech bubble, as a one-line answer, points and the sites
// it used, with full markdown (markdown.js). It opens where the drawn cards go (the next free spot from the left,
// beside the window) and stays put while the Companion keeps following the cursor. Drag it by its top bar.
// Real type in the setup guide's look (pixel frame, Martian Mono), scrollable, closable, links open in the browser.
// The overlay is click-through, so the host asks Companion.panelHit(x, y) whether the cursor is over it.
// API: Companion.panel.open({ status, near }) .status(text) .append(text) .end() .fail(text) .close() .isOpen .onLink
(() => {
  const R = window.Companion;
  const css = `
.rp { position: fixed; z-index: 5; width: 380px; display: flex; flex-direction: column;
  background: var(--line-hot); border-radius:8px; padding: 1px; box-sizing: border-box;
  font: 400 12.5px/1.6 var(--display); color: var(--ink);
  box-shadow:0 7px 18px #0003;
  opacity: 0; transform: translateX(-8px) scale(.98); transform-origin: top left;
  transition: opacity .16s var(--ease), transform .16s var(--ease); pointer-events: auto; cursor: default; }
.rp.on { opacity: 1; transform: none; }
.rp-in { background:var(--panel); color: var(--ink); border-radius:8px; display: flex; flex-direction: column; min-height: 0; flex: 1; }
.rp-head { display: flex; align-items: center; gap: 8px; padding: 9px 8px 8px 14px; border-bottom: 1px solid var(--line); cursor: grab; touch-action: none; user-select: none; }
.rp.drag .rp-head { cursor: grabbing; }
.rp.drag { transition: none; }
.rp-dot { width: 6px; height: 6px; background: var(--accent); border-radius:50%; flex: none; }
.rp.busy .rp-dot { animation: rp-blink .9s steps(2, jump-none) infinite; }
.rp-status { flex: 1; font-size: 11px; line-height: 1.3; letter-spacing: .04em; text-transform: uppercase; color: var(--ink-3);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rp-x { all: unset; width: 26px; height: 26px; display: grid; place-items: center; color: var(--ink-3); cursor: pointer; flex: none; }
.rp-x:hover { color: var(--ink); background: var(--inset); }
.rp-x:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.rp-body { overflow-y: auto; overflow-x: hidden; overflow-wrap: anywhere; min-width: 0; padding: 12px 16px 14px; min-height: 0; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--line-hi) transparent; }
.rp-body > :first-child { margin-top: 0; }
.rp-body p { margin: 0 0 8px; }
.rp-body p.lead { font-weight: 600; font-size: 13.5px; line-height: 1.5; color: var(--ink); margin-bottom: 10px; }
.rp-body h4 { margin: 12px 0 6px; font: 600 11px/1.3 var(--display); letter-spacing: .04em; text-transform: uppercase; color: var(--accent); }
.rp-body ul, .rp-body ol { margin: 0 0 8px; padding: 0; list-style: none; }
.rp-body li { position: relative; padding-left: 16px; margin: 0 0 6px; color: var(--ink-2); }
.rp-body ul > li::before { content: ""; position: absolute; left: 2px; top: .62em; width: 5px; height: 5px; background: var(--accent); }
.rp-body ol { counter-reset: n; }
.rp-body ol > li { counter-increment: n; padding-left: 22px; }
.rp-body ol > li::before { content: counter(n) "."; position: absolute; left: 0; color: var(--accent); }
.rp-body b { color: var(--ink); font-weight: 600; }
.rp-body em { font-style: italic; color: var(--ink); }
.rp-body s { color: var(--ink-3); }
.rp-body code { font: inherit; color: var(--accent); }
/* Arabic and Hebrew paragraphs (dir=auto): the Arabic font first, for its own word spacing; code stays monospace. */
.rp-body :dir(rtl) { font-family: "PAI Arabic RTL", var(--display); }
.rp-body pre, .rp-body code, .rp-body :dir(rtl) pre, .rp-body :dir(rtl) code { font-family: var(--code); }
.rp-body a { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; text-decoration-thickness: 1px; cursor: pointer; }
.rp-body a:hover { color: var(--ink); }
.rp-body a:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.rp-body li > ul, .rp-body li > ol { margin: 6px 0 0; }
.rp-body blockquote { margin: 0 0 8px; padding: 2px 0 2px 12px; border-left: 2px solid var(--line-hi); color: var(--ink-2); }
.rp-body blockquote p { margin: 0 0 4px; }
.rp-body pre { margin: 0 0 10px; padding: 9px 11px; background: var(--inset); border: 1px solid var(--line); overflow-x: auto;
  font: 400 11.5px/1.55 var(--display); color: var(--ink-2); white-space: pre; }
.rp-body pre code { color: inherit; }
.rp-body hr { border: 0; border-top: 1px solid var(--line); margin: 10px 0; }
.rp-table { overflow-x: auto; margin: 0 0 10px; }
.rp-body table { border-collapse: collapse; font-size: 11.5px; line-height: 1.45; min-width: 100%; }
.rp-body th, .rp-body td { text-align: left; padding: 5px 9px; border-bottom: 1px solid var(--line); vertical-align: top; color: var(--ink-2); }
.rp-body th { color: var(--ink); font-weight: 600; border-bottom-color: var(--line-hi); }
.rp-src { margin: 10px 0 0; padding-top: 9px; border-top: 1px solid var(--line); font-size: 11px; line-height: 1.5; color: var(--ink-3); }
.rp-caret { display: inline-block; width: 7px; height: 1.05em; vertical-align: -0.15em; background: var(--accent); margin-left: 2px; animation: rp-blink .9s steps(2, jump-none) infinite; }
.rp-body figure { margin:10px 0; background:var(--inset);border:1px solid var(--line);border-radius:5px;overflow:hidden }
.rp-body figcaption { display:flex;align-items:center;justify-content:space-between;padding:4px 8px;font:11px var(--code) }
.rp-body figcaption button { color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:4px;cursor:pointer }
.rp-body .table-wrap {overflow-x:auto}
@keyframes rp-blink { 50% { opacity: .25; } }
@media (prefers-reduced-motion: reduce) { .rp { transform: none; transition: opacity .1s linear; } .rp.busy .rp-dot, .rp-caret { animation: none; } }
`;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  // Model text → DOM through markdown.js, safely: elements and textContent only, never HTML.
  const render = (body, text, streaming) => {
    const view=R.responseView(text,url=>api.onLink?.(url),async (value,button)=>{
      try {await navigator.clipboard.writeText(value);button.textContent='Copied';}
      catch {button.textContent='Select to copy';}
    });
    body.replaceChildren(...view.childNodes);
    if (streaming) {
      const caret = document.createElement('span'); caret.className='rp-caret'; caret.setAttribute('aria-hidden', 'true');
      let host = body.lastElementChild ?? body;
      while (host.lastElementChild && /^(UL|OL|LI|BLOCKQUOTE|PRE|DIV|TABLE|TBODY|TR)$/.test(host.tagName)) host = host.lastElementChild;
      host.append(caret);
    }
  };

  let el = null, body = null, statusEl = null, text = '', streaming = false, raf = 0, closeTimer = 0, hovered = false, follow = true, drag = null;
  // Older versions kept where it was last dragged and opened every later card there: that spot is forgotten.
  try { localStorage.removeItem('pai.cardPos'); } catch {}
  const build = () => {
    el = document.createElement('section');
    el.className = 'rp';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Answer from the web');
    const inner = document.createElement('div'); inner.className = 'rp-in';
    const head = document.createElement('div'); head.className = 'rp-head';
    const dot = document.createElement('span'); dot.className = 'rp-dot'; dot.setAttribute('aria-hidden', 'true');
    statusEl = document.createElement('span'); statusEl.className = 'rp-status'; statusEl.setAttribute('aria-live', 'polite');
    const x = document.createElement('button'); x.className = 'rp-x'; x.type = 'button'; x.setAttribute('aria-label', 'Close');
    x.innerHTML = '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1 1l8 8M9 1L1 9" stroke="currentColor" stroke-width="2" stroke-linecap="square"/></svg>';
    x.addEventListener('click', () => api.close());
    body = document.createElement('div'); body.className = 'rp-body';
    // Scrolling up to reread stops the auto-follow; scrolling back to the bottom resumes it.
    body.addEventListener('scroll', () => { follow = body.scrollTop + body.clientHeight >= body.scrollHeight - 8; }, { passive: true });
    head.append(dot, statusEl, x);
    // Drag it by the top bar; it stays where it's put.
    head.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('.rp-x')) return;
      const r = el.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      el.classList.add('drag');
      try { head.setPointerCapture(e.pointerId); } catch {}
      e.preventDefault();
    });
    head.addEventListener('pointermove', (e) => { if (drag) moveTo(e.clientX - drag.dx, e.clientY - drag.dy); });
    const drop = () => { if (!drag) return; drag = null; el.classList.remove('drag'); };
    head.addEventListener('pointerup', drop);
    head.addEventListener('pointercancel', drop);
    // Links open in the browser (through the sidecar's safety check), never inside this overlay.
    body.addEventListener('auxclick', (e) => { if (e.target.closest('a')) e.preventDefault(); });
    inner.append(head, body);
    el.append(inner);
    el.addEventListener('pointerenter', () => { hovered = true; });
    el.addEventListener('pointerleave', () => { hovered = false; });
    document.body.append(el);
  };
  const paint = () => {
    raf = 0;
    if (!el) return;
    render(body, text, streaming);
    if (follow) body.scrollTop = body.scrollHeight;
    // Growing taller must not push it off the bottom of the screen.
    if (!drag && api.isOpen) moveTo(parseFloat(el.style.left) || 0, parseFloat(el.style.top) || 0);
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(paint); };

  const bounds = () => { const S = R.safe ?? { top: 0, right: 0, bottom: 0, left: 0 }; return { l: S.left + 8, t: S.top + 8, r: innerWidth - S.right - 8, b: innerHeight - S.bottom - 8 }; };
  // Kept fully on screen, however tall it grows.
  const moveTo = (x, y) => {
    const B = bounds(), w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = `${Math.round(Math.max(B.l, Math.min(x, B.r - w)))}px`;
    el.style.top = `${Math.round(Math.max(B.t, Math.min(y, B.b - h)))}px`;
  };
  // Where the drawn cards go: the next free spot from the left, beside the window (room kept for it to grow to about
  // 320 tall as the answer streams in). Without the drawing layer: just past the cursor and the Sidekick.
  const GROWS_TO = 320;
  const place = (near) => {
    const B = bounds(), w = el.offsetWidth;
    el.style.maxHeight = `${Math.min(B.b - B.t, 560)}px`;
    el.style.transformOrigin = 'top left';
    const spot = R.ink?.spot?.(w, GROWS_TO);
    if (spot) return moveTo(spot[0], spot[1]);
    if (!near) return moveTo(B.l + 8, B.t + 8);
    const [cx, cy] = near.cursor, a = near.buddy;
    const right = Math.max(cx, a ? a.x + a.r : cx) + 24, left = Math.min(cx, a ? a.x - a.r : cx) - 24 - w;
    const x = right + w <= B.r ? right : left >= B.l ? left : right;
    el.style.transformOrigin = x < cx ? 'top right' : 'top left';
    moveTo(x, cy - 28);
  };

  const armClose = () => {
    clearTimeout(closeTimer);
    if (R.keepReplies) return; // stays until its X or Esc (#213)
    // Read at leisure: it stays while the cursor is on it, and goes a while after the answer is done.
    const tick = () => { if (hovered) { closeTimer = setTimeout(tick, 4000); return; } api.close(); };
    closeTimer = setTimeout(tick, 60000);
  };

  const api = {
    get isOpen() { return !!el && el.classList.contains('on'); },
    // Still looking things up or writing: the Sidekick stays out (following the cursor) until it's done.
    get working() { return api.isOpen && streaming; },
    get center() { if (!api.isOpen) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; },
    // Where it is, so drawn cards keep off it: [x, y, w, h], or null when it's closed.
    get rect() { if (!api.isOpen) return null; const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; },
    open({ status = 'Searching the web', near } = {}) {
      clearTimeout(closeTimer);
      if (!el) build();
      const wasOpen = api.isOpen;
      text = ''; streaming = true; follow = true;
      el.classList.add('busy');
      statusEl.textContent = status;
      paint();
      // A follow-up reuses the open card where it is.
      if (!wasOpen) place(near);
      requestAnimationFrame(() => el.classList.add('on'));
      return api;
    },
    status(s) { if (el) statusEl.textContent = s; return api; },
    append(s) { if (!el) return api; text += s; schedule(); return api; },
    end(label = 'From the web') {
      if (!el) return api;
      streaming = false; el.classList.remove('busy'); statusEl.textContent = label;
      schedule(); armClose();
      return api;
    },
    fail(msg) { if (!el) return api; text = text || msg; return api.end("Couldn't finish"); },
    close() {
      clearTimeout(closeTimer);
      if (!el || !el.classList.contains('on')) return;
      el.classList.remove('on');
      hovered = false;
    },
  };
  R.panel = api;
  R.panelHit = (x, y) => {
    if (drag) return true;
    if (!api.isOpen) return false;
    const r = el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  // Where the card is, as [x, y, w, h] (null when closed): part of the window's click shape on Linux (host.js).
  R.panelRect = () => {
    if (!api.isOpen) return null;
    const r = el.getBoundingClientRect();
    return [r.left, r.top, r.width, r.height];
  };
})();
