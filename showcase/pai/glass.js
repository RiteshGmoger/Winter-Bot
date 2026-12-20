// Drawing surfaces shared by speech bubbles, task tags, diagrams and reminders.
(() => {
  const R = window.Companion;
  if (!R || typeof document === 'undefined') return;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ACC = '#d9dcd6', HOT = '#f7f8f5', MID = '#adb1ab', DEEP = '#575b55', EDGE = 'rgba(25,26,24,0.6)';
  const GLASS = 'rgba(28,29,27,0.97)', TEXT = '#f1f2ee', DIM = '#b4b8b0', CORAL = '#e1dcd8', NOTE = '#bdb9b5';
  const MONO = 'system-ui, "PAI Arabic", sans-serif';
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const rgba = (h, a) => `rgba(${hex(h).join(',')},${a})`;

  // Rounded card perimeter. Keep the ordered points for the pen animation and bubble tail.
  function stepped(x, y, w, h, corner = 8, tail = null) {
    const r = Math.max(0, Math.min(corner, w / 2, h / 2));
    const points = [];
    const corners = [[x+w-r,y+r], [x+w-r,y+h-r], [x+r,y+h-r], [x+r,y+r]];
    for (let side=0; side<4; side++) {
      const [cx,cy] = corners[side];
      for (let i=0; i<=5; i++) {
        const angle = (side - 1 + i / 5) * Math.PI / 2;
        points.push([cx + Math.cos(angle)*r, cy + Math.sin(angle)*r]);
      }
      const edge = ['right','bottom','left','top'][side];
      if (tail?.side !== edge) continue;
      const vertical = side % 2 === 0, dir = side < 2 ? 1 : -1;
      const min = vertical ? y : x, len = vertical ? h : w, half = (tail.w || 12) / 2;
      const at = clamp(tail.at,min+r+half,min+len-r-half);
      const [bx,by] = vertical ? [cx + dir*r, at] : [at,cy + dir*r];
      const along = side === 0 || side === 3 ? 1 : -1;
      const depth = Math.min(tail.max || 18, Math.max(6, ((vertical ? tail.to?.[0] : tail.to?.[1]) - (vertical ? bx : by))*dir || 12));
      points.push(vertical ? [bx,by-half*along] : [bx-half*along,by]);
      points.push(vertical ? [bx+dir*depth,by] : [bx,by+dir*depth]);
      points.push(vertical ? [bx,by+half*along] : [bx+half*along,by]);
    }
    return points;
  }
  function steppedPath(x,y,w,h,corner,tail) {
    const path = new Path2D();
    stepped(x,y,w,h,corner,tail).forEach(([px,py],i) => i ? path.lineTo(px,py) : path.moveTo(px,py));
    path.closePath();
    return path;
  }
  function chrome(c,x,y,w,h,o = {}) {
    const path = o.path || steppedPath(x,y,w,h,o.corner ?? 8,o.tail);
    c.save();
    c.fillStyle = o.fill || GLASS;
    c.shadowColor = 'rgba(0,0,0,.28)'; c.shadowBlur = 10; c.shadowOffsetY = 3;
    c.fill(path);
    c.shadowColor = 'transparent'; c.lineWidth = 1; c.strokeStyle = o.edge || MID;
    c.globalAlpha *= .68; c.stroke(path);
    c.restore();
  }

  const meas = document.createElement('canvas').getContext('2d');
  const textW = (s, font) => { meas.font = font; return meas.measureText(String(s ?? '')).width; };
  // Words typing themselves in; the last couple land white. Returns the full width.
  function typed(c, str, x, y, font, color, u = 1, o = {}) {
    str = String(str ?? '');
    c.save(); c.font = R.rtlFont ? R.rtlFont(str, font) : font; c.textBaseline = o.baseline || 'middle'; c.textAlign = 'left';
    const full = c.measureText(str).width, x0 = o.anchor === 'middle' ? x - full / 2 : o.anchor === 'end' ? x - full : x;
    const n = Math.floor(str.length * clamp(u, 0, 1));
    if (n >= str.length) { c.fillStyle = color; c.fillText(str, x0, y); }
    else if (n > 0) { const head = str.slice(0, Math.max(0, n - 2)); c.fillStyle = color; c.fillText(head, x0, y); c.fillStyle = '#ffffff'; c.fillText(str.slice(head.length, n), x0 + c.measureText(head).width, y); }
    c.restore();
    return full;
  }
  // Lines of at most w px (a word wider than a line is broken); past max rows the last one ends in an ellipsis.
  function wrapRows(str, w, font, max = Infinity) {
    meas.font = font;
    const fits = (t) => meas.measureText(t).width <= w, rows = [];
    for (const para of String(str ?? '').split('\n')) {
      let row = '';
      for (let wd of para.split(/\s+/).filter(Boolean)) {
        const tr = row ? `${row} ${wd}` : wd;
        if (fits(tr)) { row = tr; continue; }
        if (row) { rows.push(row); row = ''; }
        while (!fits(wd)) { let k = wd.length - 1; while (k > 1 && !fits(wd.slice(0, k))) k--; rows.push(wd.slice(0, k)); wd = wd.slice(k); }
        row = wd;
      }
      rows.push(row);
    }
    if (rows.length > max) {
      const rest = rows.splice(max), full = `${rows[max - 1]} ${rest.join(' ')}`;
      let last = full;
      while (last && !fits(`${last}…`)) last = last.slice(0, -1);
      // End on a whole word when one is close, rather than mid-word.
      const sp = last.lastIndexOf(' ');
      if (full[last.length] !== ' ' && sp > last.length * 0.6) last = last.slice(0, sp);
      rows[max - 1] = `${last.trimEnd()}…`;
    }
    return rows;
  }
  // A hand-drawn ring: a slightly wobbly circle that overshoots where it closes, the same each time for one seed.
  const ringPts = (cx, cy, r, seed = 0) => Array.from({ length: 34 }, (_, i) => {
    const a = -2.2 + (i / 30) * Math.PI * 2, k = 1 + 0.06 * Math.sin(i * 1.7 + seed) + (i > 28 ? 0.08 : 0);
    return [cx + Math.cos(a) * r * k, cy + Math.sin(a) * r * k];
  });
  // The pen's stroke (a dark edge so it reads on white, then the colour with a soft glow), drawn up to u of its length.
  function pen(c, pts, color, w = 2.2, u = 1) {
    const n = Math.max(2, Math.ceil(pts.length * clamp(u, 0, 1)));
    if (u <= 0) return;
    const path = new Path2D(); pts.slice(0, n).forEach((q, i) => (i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])));
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = EDGE; c.lineWidth = w + 2; c.stroke(path);
    c.shadowColor = rgba(color, 0.7); c.shadowBlur = 6; c.strokeStyle = color; c.lineWidth = w; c.stroke(path);
    c.restore();
  }

  // A pixel button like the drawings' chips (ink.js): filled is teal with dark ink, otherwise dark glass with a teal
  // edge and light ink. focus adds a bright ring, so the keyboard's choice shows; down presses it into its shadow.
  const CHIP_F = `700 11px ${MONO}`, INK_DARK = '#212320';
  const mix = (a, b, k) => `rgb(${hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * k)).join(',')})`;
  const chipW = (label) => Math.round(textW(label, CHIP_F) + 22);
  function chip(c, x, y, w, h, label, o = {}) {
    c.save();
    if (o.focus) { c.strokeStyle = HOT; c.lineWidth = 2; c.stroke(steppedPath(x - 3.5, y - 3.5, w + 7, h + 9, 6)); }
    if (o.down) c.translate(0, 2);
    c.fillStyle = o.filled ? mix(ACC, '#000000', 0.62) : 'rgba(0,0,0,0.45)'; c.fill(steppedPath(x, y + (o.down ? 1 : 3), w, h, 4));
    const face = steppedPath(x, y, w, h, 4);
    if (o.filled) {
      c.fillStyle = o.hover ? mix(ACC, '#ffffff', 0.3) : ACC; c.fill(face);
      c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(x + 4, y + 1, w - 8, 1.5); c.fillStyle = 'rgba(3,39,34,0.25)'; c.fillRect(x + 4, y + h - 2.5, w - 8, 1.5);
    } else {
      c.fillStyle = GLASS; c.fill(face);
      if (o.hover) { c.fillStyle = rgba(ACC, 0.16); c.fill(face); }
      c.strokeStyle = ACC; c.lineWidth = 1.5; c.stroke(face);
    }
    c.font = CHIP_F; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = o.filled ? INK_DARK : TEXT;
    c.fillText(String(label ?? ''), x + w / 2, y + h / 2 + 0.5);
    c.restore();
  }

  R.glass = { ACC, HOT, MID, DEEP, EDGE, GLASS, TEXT, DIM, CORAL, NOTE, MONO, rgba, stepped, steppedPath, chrome, textW, typed, wrapRows, ringPts, pen, chip, chipW, CHIP_H: 23 };
})();
