// A single Canvas 2D optical assembly for the workspace, setup and native companion.
(() => {
  const turn = Math.PI * 2;
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let signal = 'idle',
    expires = 0, since = 0, input = 0;
  const setInputLevel = (level) => { input = Math.min(1, Math.max(0, Number(level) || 0)); };
  const set = (state, ms = 0) => {
    if (state !== signal) { since = performance.now(); input = 0; }
    signal = state;
    expires = ms ? performance.now() + ms : 0;
  };
  function state(pose) {
    if (Companion.voiceOut?.playing()) return 'speaking';
    if (expires && expires < performance.now()) set('idle');
    if (signal !== 'idle') return signal;
    return { listen: 'listening', think: 'thinking', talk: 'speaking' }[pose?.mode] || 'idle';
  }
  // Cached housing includes only static light and material. Moving blades are drawn at native resolution.
  let housing;
  function buildHousing() {
    const surface = document.createElement('canvas');
    surface.width = surface.height = 512;
    const c = surface.getContext('2d');
    c.translate(256, 244);
    c.scale(204, 204);
    const circle = (r, fill, y = 0) => {
      c.fillStyle = fill;
      c.beginPath();
      c.arc(0, y, r, 0, turn);
      c.fill();
    };
    function alloy(stops) {
      const g = c.createLinearGradient(-0.8, -0.95, 0.72, 0.95);
      stops.forEach(([p, col]) => g.addColorStop(p, col));
      return g;
    }
    circle(
      1.03,
      alloy([
        [0, '#9fb6cc'],
        [0.32, '#1d2b3a'],
        [0.52, '#4f6880'],
        [0.8, '#16222e'],
        [1, '#7591ab'],
      ]),
      0.085,
    );
    circle(
      1.025,
      alloy([
        [0, '#f6fbff'],
        [0.25, '#96aec4'],
        [0.39, '#e5f0fa'],
        [0.5, '#738ca3'],
        [0.8, '#3a4e61'],
        [1, '#cde0f0'],
      ]),
    );
    circle(
      0.992,
      alloy([
        [0, '#c4d8ea'],
        [0.32, '#e8f3fc'],
        [0.64, '#758ea6'],
        [1, '#b5cce0'],
      ]),
    );
    for (let j = 0; j < 13; j++) {
      c.strokeStyle = j % 2 ? '#ffffff28' : '#2628253a';
      c.lineWidth = 0.0024;
      c.beginPath();
      c.arc(0, 0, 0.99 - j * 0.006, 0, turn);
      c.stroke();
    }
    circle(0.9, '#343634');
    circle(0.889, '#b8bbb5');
    circle(
      0.874,
      alloy([
        [0, '#151716'],
        [0.45, '#3b3d3b'],
        [0.75, '#252725'],
        [1, '#151615'],
      ]),
    );
    for (let j = 0; j < 72; j++) {
      const a = (j * turn) / 72,
        r = j % 6 === 0 ? 0.752 : 0.807;
      c.strokeStyle = j % 12 === 0 ? '#7cc4ff' : j % 6 === 0 ? '#d8ebfa' : '#839ab0';
      c.lineWidth = j % 6 === 0 ? 0.011 : 0.006;
      c.beginPath();
      c.moveTo(Math.sin(a) * r, -Math.cos(a) * r);
      c.lineTo(Math.sin(a) * 0.843, -Math.cos(a) * 0.843);
      c.stroke();
    }
    circle(0.72, '#8ba6bf');
    circle(0.707, '#0f1922');
    circle(0.68, '#4a6278');
    return surface;
  }
  const modes = {
    idle: [0.25, 0.02, 0.008, 1.5, '#7cc6ff'],
    listening: [0.39, 0.09, 0.015, 2, '#6be4c8'],
    thinking: [0.21, 0.48, 0.016, 3, '#f2b06d'],
    speaking: [0.35, 0.12, 0.014, 4, '#8ad4ff'],
    working: [0.28, 0.68, 0.024, 3, '#69c2ff'],
    searching: [0.33, 0.32, 0.013, 2, '#7ce0d3'],
    executing: [0.19, 0.82, 0.014, 4, '#f5b971'],
    approval: [0.46, 0, 0.018, 3, '#ffd18f'],
    success: [0.5, 0.08, 0.005, 2, '#7ee8b8'],
    error: [0.14, 0, 0.006, 2, '#ffb2b7'],
  };
  function drawFrostCrystal(c, cx, cy, rad, angle, alpha) {
    c.save();
    c.translate(cx, cy);
    c.rotate(angle);
    c.globalAlpha *= alpha;
    c.strokeStyle = '#8ecbff';
    c.lineWidth = rad * 0.22;
    c.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      c.beginPath();
      c.moveTo(-rad, 0);
      c.lineTo(rad, 0);
      c.stroke();
      c.rotate(Math.PI / 3);
    }
    c.restore();
  }
  function draw(c, x, y, r, mode = 'idle', seconds = 0, level = 0) {
    if (!c || r <= 0) return;
    const reduced = !!motion?.matches, time = reduced ? 0 : seconds;
    const [base, speed, pulse, rate, tint] = modes[mode] || modes.idle;
    const voice = Math.min(1, Math.max(0, level || 0));
    const opening = base + (reduced ? 0 : voice * 0.15 + Math.sin(time * rate) * pulse);
    const rotation = mode === 'searching' ? Math.sin(time * 1.4) * 0.65 : time * speed;
    // Orbiting winter snow crystals around the companion
    if (!reduced && r >= 26) {
      for (let i = 0; i < 6; i++) {
        const orbitA = (i / 6) * turn + time * 0.28 + (i % 2 ? 0.15 : -0.15);
        const dist = r * (1.13 + Math.sin(time * 1.2 + i * 1.7) * 0.05);
        drawFrostCrystal(c, x + Math.cos(orbitA) * dist, y + Math.sin(orbitA) * dist * 0.88, Math.max(2.4, r * 0.052), time * 0.5 + i, 0.52);
      }
    }
    c.save();
    c.translate(x, y);
    c.rotate(-0.2);
    c.scale(r, r * 0.86);
    housing ||= buildHousing();
    c.drawImage(housing, -256 / 204, -244 / 204, 512 / 204, 512 / 204);
    c.save();
    c.beginPath();
    c.arc(0, 0, 0.665, 0, turn);
    c.clip();
    c.fillStyle = '#0d0f0e';
    c.fillRect(-1, -1, 2, 2);
    c.rotate(rotation);
    const blades = 8,
      sector = turn / blades;
    for (let j = 0; j < blades; j++) {
      c.save();
      c.rotate(j * sector);
      const blade = c.createLinearGradient(-0.1, -0.75, 0.45, 0.1);
      blade.addColorStop(0, '#8fa6bc');
      blade.addColorStop(0.5, '#51677c');
      blade.addColorStop(1, '#2a3948');
      c.fillStyle = blade;
      c.strokeStyle = '#131d27';
      c.lineWidth = 0.009;
      c.beginPath();
      c.moveTo(0, -opening);
      c.lineTo(0.65, -0.64);
      c.arc(0, 0, 0.91, -0.78, -0.78 + sector);
      c.lineTo(Math.sin(sector) * opening, -Math.cos(sector) * opening);
      c.closePath();
      c.fill();
      c.stroke();
      c.restore();
    }
    c.restore();
    if (mode !== 'idle') {
      c.save();
      c.strokeStyle = tint;
      c.lineCap = 'round';
      c.lineWidth = 0.022;
      c.globalAlpha *= 0.48 + (reduced ? 0 : 0.14 * Math.sin(time * rate) + voice * 0.27);
      const active = ['working', 'thinking', 'searching', 'executing'].includes(mode);
      const start = -turn / 4 + (active && !reduced ? time * (mode === 'searching' ? 2.4 : speed * 2.75) : 0);
      const sweep = active ? 0.8 : mode === 'speaking' || mode === 'listening' ? 1.35 + (reduced ? 0 : voice * 2.1) : turn;
      c.beginPath();
      c.arc(0, 0, 0.72, start, start + sweep);
      c.stroke();
      if (active) {
        c.globalAlpha *= 0.52;
        c.beginPath();
        c.arc(0, 0, 0.72, start + Math.PI, start + Math.PI + sweep / 2);
        c.stroke();
      }
      c.restore();
    }
    const successAge = (performance.now() - since) / 520;
    if (mode === 'success' && signal === mode && !motion?.matches && successAge < 1) {
      c.save();
      c.globalAlpha *= 0.8 * (1 - successAge);
      c.strokeStyle = tint;
      c.lineWidth = 0.028;
      c.beginPath();
      c.arc(0, 0, 0.35 + 0.49 * (1 - (1 - successAge) ** 2), 0, turn);
      c.stroke();
      c.restore();
    }
    if (mode === 'approval' || mode === 'success' || mode === 'error') {
      c.strokeStyle = tint;
      c.lineCap = 'round';
      c.lineWidth = 0.035;
      c.beginPath();
      if (mode === 'success') {
        c.moveTo(-0.13, 0);
        c.lineTo(-0.045, 0.09);
        c.lineTo(0.15, -0.12);
      } else if (mode === 'approval') {
        c.moveTo(-0.07, -0.1);
        c.lineTo(-0.07, 0.1);
        c.moveTo(0.07, -0.1);
        c.lineTo(0.07, 0.1);
      } else {
        c.moveTo(0, -0.08);
        c.lineTo(0, 0.03);
        c.moveTo(0, 0.085);
        c.lineTo(0, 0.09);
      }
      c.stroke();
    }
    c.restore();
  }
  // The capsule's small lens uses a simplified silhouette of the desktop Bubble.
  function drawBubble(c, x, y, radius, seconds, level = 0) {
    const time = motion?.matches ? 0 : seconds;
    const breath = 1 + Math.sin(time * 3) * 0.035;
    c.save();
    c.translate(x, y);
    c.scale(radius * breath, radius / breath);
    const fill = c.createRadialGradient(-0.32, -0.45, 0.06, 0, 0, 1);
    fill.addColorStop(0, '#f5f6f1');
    fill.addColorStop(0.66, '#bfc2ba');
    fill.addColorStop(1, '#686c65');
    c.beginPath();
    c.ellipse(0, 0, 0.93, 0.86, 0, 0, turn);
    c.fillStyle = fill;
    c.fill();
    c.fillStyle = '#222420';
    for (const side of [-1, 1]) {
      c.beginPath();
      c.ellipse(side * 0.27, -0.13, 0.095, 0.15, 0, 0, turn);
      c.fill();
    }
    c.beginPath();
    c.ellipse(0, 0.22, 0.15, 0.055 + (motion?.matches ? 0 : level * 0.14), 0, 0, turn);
    c.fill();
    c.restore();
  }
  Companion.instrument = { draw, drawBubble, set, state, setInputLevel, inputLevel: () => input };
})();
