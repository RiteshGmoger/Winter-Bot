(() => {
  'use strict';

  const RELEASE_BASE = 'https://github.com/RiteshGmoger/Winter-Bot/releases/latest/download';
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let localState = { hasZip: false, hasExe: false, origin: '' };
  let currentOs = 'windows';
  let winMode = 'zip';
  let snowOn = !(reducedMotion?.matches);
  let soundOn = false;
  let audioCtx = null;

  function playClick(high = false) {
    if (!soundOn) return;
    try {
      audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(high ? 920 : 640, now);
      osc.frequency.exponentialRampToValueAtTime(180, now + 0.018);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.022);
    } catch {}
  }

  // ---------------- Gentle 60 FPS Ambient Winter Snowfall ----------------
  const snowCanvas = document.getElementById('winter-snow-canvas');
  const snowCtx = snowCanvas.getContext('2d');
  const snowFlakes = [];
  let mouseSnow = { x: -9999, y: -9999, vx: 0 };
  let prevMouseX = null;

  window.addEventListener('pointermove', (e) => {
    if (prevMouseX !== null) mouseSnow.vx = Math.max(-6, Math.min(6, (e.clientX - prevMouseX) * 0.16));
    prevMouseX = e.clientX;
    mouseSnow.x = e.clientX;
    mouseSnow.y = e.clientY;
  }, { passive: true });

  function resizeSnow() {
    snowCanvas.width = window.innerWidth;
    snowCanvas.height = window.innerHeight;
    if (!snowFlakes.length) {
      for (let i = 0; i < 64; i++) {
        snowFlakes.push({
          x: Math.random() * snowCanvas.width,
          y: Math.random() * snowCanvas.height,
          r: 1.4 + Math.random() * 2.7,
          vy: 0.34 + Math.random() * 0.62,
          wx: 0,
          sway: Math.random() * Math.PI * 2,
          star: i % 5 === 0,
        });
      }
    }
  }
  window.addEventListener('resize', resizeSnow);
  resizeSnow();

  function drawCrystal(ctx, x, y, r, rot, color = 'rgba(13, 91, 217, 0.28)') {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.05;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.moveTo(-r * 1.55, 0);
      ctx.lineTo(r * 1.55, 0);
      ctx.stroke();
      ctx.rotate(Math.PI / 3);
    }
    ctx.restore();
  }

  function renderSnow(now) {
    if (document.hidden) {
      requestAnimationFrame(renderSnow);
      return;
    }
    const t = now * 0.001;
    mouseSnow.vx *= 0.94;
    snowCtx.clearRect(0, 0, snowCanvas.width, snowCanvas.height);
    if (snowOn) {
      for (const f of snowFlakes) {
        const dx = f.x - mouseSnow.x;
        const dy = f.y - mouseSnow.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < 13500 && distSq > 1) {
          const push = (1 - distSq / 13500) * 0.55;
          f.wx += (dx / Math.sqrt(distSq)) * push + mouseSnow.vx * 0.08;
        }
        f.wx *= 0.93;
        f.y += f.vy;
        f.x += Math.sin(t * 0.85 + f.sway) * 0.36 + f.wx;
        if (f.y > snowCanvas.height + 10) { f.y = -10; f.x = Math.random() * snowCanvas.width; }
        if (f.x > snowCanvas.width + 10) f.x = -10;
        if (f.x < -10) f.x = snowCanvas.width + 10;
        if (f.star) {
          drawCrystal(snowCtx, f.x, f.y, f.r, t * 0.45 + f.sway);
        } else {
          snowCtx.fillStyle = 'rgba(255, 255, 255, 0.86)';
          snowCtx.strokeStyle = 'rgba(130, 165, 195, 0.35)';
          snowCtx.lineWidth = 0.7;
          snowCtx.beginPath();
          snowCtx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          snowCtx.fill();
          snowCtx.stroke();
        }
      }
    }
    requestAnimationFrame(renderSnow);
  }
  requestAnimationFrame(renderSnow);

  const snowBtn = document.getElementById('snow-toggle-btn');
  snowBtn?.addEventListener('click', () => {
    snowOn = !snowOn;
    snowBtn.setAttribute('aria-pressed', String(snowOn));
    snowBtn.textContent = snowOn ? 'Snow: On' : 'Snow: Off';
    if (!snowOn) snowCtx.clearRect(0, 0, snowCanvas.width, snowCanvas.height);
  });

  const soundBtn = document.getElementById('sound-toggle-btn');
  soundBtn?.addEventListener('click', () => {
    soundOn = !soundOn;
    soundBtn.setAttribute('aria-pressed', String(soundOn));
    soundBtn.textContent = soundOn ? 'Sound: On' : 'Sound: Off';
    playClick(true);
  });

  document.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, .btn, summary')) playClick(false);
  });

  let toastTimer = null;
  function showToast(message) {
    const toast = document.getElementById('copy-toast');
    const text = document.getElementById('copy-toast-text');
    if (!toast || !text) return;
    text.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
  }

  const basePath = /^https?:$/i.test(location.protocol)
    ? location.origin + location.pathname.replace(/\/index\.html$/, '').replace(/\/$/, '')
    : 'https://riteshgmoger.github.io/Winter-Bot';

  const WIN_ZIP_POWERSHELL = `& { $ProgressPreference='SilentlyContinue'; $z = @(".\\PAI-Windows.zip", "$HOME\\Downloads\\PAI-Windows.zip") | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1; if (-not $z) { throw "Save PAI-Windows.zip to Downloads first." }; $d = Join-Path $env:TEMP ("WinterBot-" + [guid]::NewGuid()); try { Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory((Resolve-Path -LiteralPath $z).Path, $d); $s = Get-ChildItem $d -Recurse -Filter Install-PAI.ps1 | Select-Object -First 1; Unblock-File -LiteralPath $s.FullName -ErrorAction SilentlyContinue; powershell.exe -NoProfile -ExecutionPolicy Bypass -File $s.FullName } finally { Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue } }`;
  const getWinWebCommand = () => `powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol=[Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12; irm ${basePath}/install.ps1 | iex"`;
  const getLinuxCommand = () => `curl -fsSL ${basePath}/install.sh | bash`;

  function zipUrl() { return localState.hasZip ? '/downloads/PAI-Windows.zip' : `${RELEASE_BASE}/PAI-Windows.zip`; }
  function exeUrl() { return localState.hasExe ? '/downloads/PAI_0.1.60_x64-setup.exe' : `${RELEASE_BASE}/PAI_0.1.60_x64-setup.exe`; }

  function renderInstallHub() {
    const actionsEl = document.getElementById('download-actions');
    const cmdTextEl = document.getElementById('install-cmd-text');
    const promptEl = document.getElementById('cmd-prompt-label');
    const captionEl = document.getElementById('cmd-caption');
    const modesEl = document.getElementById('win-cmd-modes');
    const hintEl = document.getElementById('install-hint');
    const topDl = document.getElementById('top-download-btn');
    if (topDl) topDl.href = zipUrl();

    document.querySelectorAll('.os-tab').forEach((btn) => {
      btn.setAttribute('aria-selected', String(btn.dataset.os === currentOs));
    });

    actionsEl.replaceChildren();
    const makeLink = (label, badge, href, cls, downloadName) => {
      const a = document.createElement('a');
      a.className = `btn ${cls}`;
      a.href = href;
      const span = document.createElement('span');
      span.textContent = label;
      a.append(span);
      if (badge) {
        const sub = document.createElement('span');
        sub.className = 'btn-sub';
        sub.textContent = badge;
        a.append(sub);
      }
      if (downloadName) a.setAttribute('download', downloadName);
      return a;
    };

    if (currentOs === 'windows') {
      modesEl.hidden = false;
      promptEl.textContent = 'PS>';
      const primaryRow = document.createElement('div');
      primaryRow.className = 'download-primary-row';
      primaryRow.append(
        makeLink('Download Offline Bundle', '361 MB ZIP', zipUrl(), 'btn-primary', 'PAI-Windows.zip'),
        makeLink('1-Click Installer', '3 KB .cmd', 'Install-PAI.cmd', 'btn-emerald', 'Install-WinterBot.cmd')
      );
      const secondaryRow = document.createElement('div');
      secondaryRow.className = 'download-secondary-row';
      secondaryRow.append(
        makeLink('Standalone Setup .exe', 'x64', exeUrl(), 'btn-sm btn-surface', 'PAI_0.1.60_x64-setup.exe'),
        makeLink('PowerShell install.ps1', 'Script', 'install.ps1', 'btn-sm btn-surface', 'install-winterbot.ps1')
      );
      actionsEl.append(primaryRow, secondaryRow);
      captionEl.textContent = winMode === 'zip'
        ? 'Step 2 — Open PowerShell anywhere and paste to verify & install:'
        : 'Or run this single online PowerShell bootstrap command:';
      cmdTextEl.textContent = winMode === 'zip' ? WIN_ZIP_POWERSHELL : getWinWebCommand();
      hintEl.textContent = 'x64 Windows 10/11 · Bundles WebView2, Node 24, VC++ runtime & Parakeet int8 speech.';
    } else if (currentOs === 'linux') {
      modesEl.hidden = true;
      promptEl.textContent = '$';
      const primaryRow = document.createElement('div');
      primaryRow.className = 'download-primary-row';
      primaryRow.append(
        makeLink('Download install.sh', 'FUSEless Ready', 'install.sh', 'btn-primary', 'install-winterbot.sh'),
        makeLink('Linux AppImage', 'x86_64', `${RELEASE_BASE}/WinterBot_0.1.0_amd64.AppImage`, 'btn-surface')
      );
      actionsEl.append(primaryRow);
      captionEl.textContent = 'Install Winter Bot into ~/.local/bin (or run ./preview in source checkout):';
      cmdTextEl.textContent = getLinuxCommand();
      hintEl.textContent = 'Ubuntu 24.04+, Debian, Fedora, Arch & Hyprland · Native GTK layer-shell & X11 click-through.';
    } else {
      modesEl.hidden = true;
      promptEl.textContent = '$';
      const primaryRow = document.createElement('div');
      primaryRow.className = 'download-primary-row';
      primaryRow.append(
        makeLink('Apple Silicon', '.dmg · arm64', `${RELEASE_BASE}/WinterBot_0.1.0_aarch64.dmg`, 'btn-primary'),
        makeLink('Intel Mac', '.dmg · x64', `${RELEASE_BASE}/WinterBot_0.1.0_x64.dmg`, 'btn-surface')
      );
      actionsEl.append(primaryRow);
      captionEl.textContent = 'Or fetch & open the macOS DMG from Terminal:';
      cmdTextEl.textContent = getLinuxCommand();
      hintEl.textContent = 'macOS 13.5+ · Universal App · ScreenCaptureKit & Apple Speech built in.';
    }
  }

  document.querySelectorAll('.os-tab').forEach((btn) => {
    btn.addEventListener('click', () => { currentOs = btn.dataset.os; renderInstallHub(); });
  });
  document.querySelectorAll('.cmd-mode-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      winMode = pill.dataset.mode;
      document.querySelectorAll('.cmd-mode-pill').forEach((p) => p.setAttribute('aria-pressed', String(p.dataset.mode === winMode)));
      renderInstallHub();
    });
  });

  async function copyWithFeedback(button, getText, label = 'Copied command to clipboard') {
    const span = button.querySelector('span');
    const original = span ? span.textContent : button.textContent;
    try {
      await navigator.clipboard.writeText(getText());
    } catch {
      const ta = document.createElement('textarea');
      ta.value = getText();
      document.body.append(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    if (span) span.textContent = 'Copied!';
    else button.textContent = 'Copied!';
    button.classList.add('copied');
    playClick(true);
    showToast(label);
    setTimeout(() => {
      if (span) span.textContent = original;
      else button.textContent = original;
      button.classList.remove('copied');
    }, 1700);
  }

  const mainCopyBtn = document.getElementById('copy-cmd-btn');
  mainCopyBtn.addEventListener('click', () => {
    copyWithFeedback(mainCopyBtn, () => document.getElementById('install-cmd-text').textContent, `Copied ${currentOs === 'windows' ? 'PowerShell' : 'terminal'} install command`);
  });
  document.querySelectorAll('[data-copy-target]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const id = e.currentTarget.getAttribute('data-copy-target');
      copyWithFeedback(e.currentTarget, () => document.getElementById(id)?.textContent || '', 'Copied verification command');
    });
  });
  document.getElementById('toggle-sha-btn').addEventListener('click', (e) => {
    const drawer = document.getElementById('sha-drawer');
    drawer.hidden = !drawer.hidden;
    e.currentTarget.setAttribute('aria-expanded', String(!drawer.hidden));
  });
  document.getElementById('toggle-hood-btn').addEventListener('click', (e) => {
    const drawer = document.getElementById('hood-drawer');
    drawer.hidden = !drawer.hidden;
    e.currentTarget.setAttribute('aria-expanded', String(!drawer.hidden));
  });

  if (/^https?:$/i.test(location.protocol)) {
    fetch('/api/downloads').then((r) => (r.ok ? r.json() : null)).then((info) => {
      if (info && typeof info === 'object') { localState = info; renderInstallHub(); }
    }).catch(() => {});
  }
  renderInstallHub();

  // HiDPI Canvas Helper
  function drawRoundRect(ctx, x, y, w, h, r) {
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      return;
    }
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function setupHiDpiCanvas(canvas, logicalW, logicalH) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(logicalW * dpr);
    canvas.height = Math.round(logicalH * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w: logicalW, h: logicalH };
  }

  // ---------------- Frost-Rimmed Winter Bot Companion Stage ----------------
  const compCanvas = document.getElementById('companion-canvas');
  let compSurface = setupHiDpiCanvas(compCanvas, 440, 248);
  const compCtx = compSurface.ctx;
  let compLook = 'aperture';
  let compState = 'ready';
  let ptr = { x: 220, y: 100 };

  const STATE_META = {
    ready: { text: 'Ready · AWS Bedrock & DeepSeek Fast-Path', badge: 'FROST READY', color: '#0d5bd9' },
    listening: { text: 'Listening locally · Parakeet TDT 0.6B int8 ONNX', badge: 'MIC ON', color: '#0a7280' },
    thinking: { text: 'Evaluating AWS Strands @tool + Cedar policy', badge: 'STRANDS', color: '#c85a17' },
    speaking: { text: 'Speaking · Streaming winter answer & summary card', badge: 'STREAMING', color: '#0b7a53' },
    drawing: { text: 'Drawing on desktop · Multi-tab winter map & flowchart', badge: 'INKING', color: '#c85a17' },
  };

  function setCompanionState(state) {
    compState = state;
    document.querySelectorAll('.mode-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.state === state)));
    const meta = STATE_META[compState];
    document.getElementById('stage-status-text').textContent = meta.text;
    document.getElementById('stage-badge').textContent = meta.badge;
  }

  compCanvas.addEventListener('pointermove', (e) => {
    const r = compCanvas.getBoundingClientRect();
    ptr.x = ((e.clientX - r.left) / r.width) * compSurface.w;
    ptr.y = ((e.clientY - r.top) / r.height) * compSurface.h;
  });
  document.querySelectorAll('.look-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      compLook = btn.dataset.look;
      document.querySelectorAll('.look-btn').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    });
  });
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => setCompanionState(btn.dataset.state));
  });

  const LIVE_DEMOS = {
    fog: {
      meta: 'AWS Strands + 2 Desktop Tabs',
      mode: 'drawing',
      text: 'Kanpur Central (CNB): 81.4% miss risk (+34.4m fog drift + 18.8m FOB walk Plat 2→9). Drew [Tab 1: North India Fog Rail Map] & [Tab 2: Backup Shram Shakti Flowchart] on your desktop.',
    },
    air: {
      meta: 'Inverse-Distance × Freshness AQI',
      mode: 'speaking',
      text: 'Best winter practice slot: South Hostel Turf at 13:30–15:30 (projected PM2.5: 64 µg/m³, 95% sensor freshness). Penalized 3-hour-stale Yamuna floodplain reading.',
    },
    blanket: {
      meta: 'AWS Cedar ALLOW · CAS Lock v2',
      mode: 'speaking',
      text: 'AWS Cedar PERMIT (policy1): Locked 15 × Heavy Wool Blankets (BND-101, atomic v2) for Kashmere Gate Night Shelter #3 (2°C windchill). Zero double-claim possible.',
    },
  };

  let streamTimer = null;
  function runLiveDemo(key, animate = true) {
    const item = LIVE_DEMOS[key] || LIVE_DEMOS.fog;
    document.querySelectorAll('.demo-ask-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.demo === key)));
    document.getElementById('live-ask-meta').textContent = item.meta;
    const out = document.getElementById('live-ask-reply');
    clearInterval(streamTimer);
    if (!animate || reducedMotion?.matches) {
      out.textContent = item.text;
      return;
    }
    out.textContent = '';
    setCompanionState(item.mode);
    const words = item.text.split(' ');
    let idx = 0;
    streamTimer = setInterval(() => {
      if (idx >= words.length) {
        clearInterval(streamTimer);
        setTimeout(() => setCompanionState('ready'), 650);
        return;
      }
      out.textContent += (idx === 0 ? '' : ' ') + words[idx++];
    }, 32);
  }
  document.querySelectorAll('.demo-ask-btn').forEach((btn) => {
    btn.addEventListener('click', () => runLiveDemo(btn.dataset.demo, true));
  });
  runLiveDemo('fog', false);

  function drawCompanion(now) {
    if (document.hidden) {
      requestAnimationFrame(drawCompanion);
      return;
    }
    const t = reducedMotion?.matches ? 0 : now * 0.001;
    const w = compSurface.w, h = compSurface.h;
    compCtx.clearRect(0, 0, w, h);

    // Soft winter railway mist bands
    for (let b = 0; b < 2; b++) {
      const my = h - 76 + b * 18 + Math.sin(t * 0.9 + b) * 4;
      const mg = compCtx.createLinearGradient(0, my - 12, 0, my + 16);
      mg.addColorStop(0, 'rgba(255,255,255,0)');
      mg.addColorStop(0.5, 'rgba(255,255,255,0.62)');
      mg.addColorStop(1, 'rgba(255,255,255,0)');
      compCtx.fillStyle = mg;
      compCtx.fillRect(0, my - 12, w, 28);
    }

    const cx = w / 2 + (ptr.x - w / 2) * 0.12;
    const cy = (h - 54) / 2 + (ptr.y - h / 2) * 0.1 + Math.sin(t * 2.1) * 2.5;
    const accent = STATE_META[compState].color;

    if (compLook === 'aperture') {
      const R = 50;
      const spin = compState === 'thinking' ? t * 2.4 : compState === 'drawing' ? t * 1.4 : t * 0.35;
      const openness = compState === 'speaking' ? 0.56 + Math.sin(t * 11) * 0.18
        : compState === 'listening' ? 0.62 + Math.sin(t * 6) * 0.1
        : compState === 'thinking' ? 0.28 + Math.sin(t * 4) * 0.08
        : 0.42;

      // 6 Orbiting Winter Frost Crystals
      for (let i = 0; i < 6; i++) {
        const oa = (i / 6) * Math.PI * 2 + t * 0.32;
        const dist = R + 12 + Math.sin(t * 1.4 + i) * 2.5;
        drawCrystal(compCtx, cx + Math.cos(oa) * dist, cy + Math.sin(oa) * dist * 0.9, 3.1, t * 0.6 + i, 'rgba(13, 91, 217, 0.48)');
      }

      const grad = compCtx.createRadialGradient(cx, cy, 10, cx, cy, R + 26);
      grad.addColorStop(0, accent + '28');
      grad.addColorStop(1, accent + '00');
      compCtx.fillStyle = grad;
      compCtx.beginPath();
      compCtx.arc(cx, cy, R + 26, 0, Math.PI * 2);
      compCtx.fill();

      compCtx.fillStyle = '#f6fbff';
      compCtx.strokeStyle = '#182635';
      compCtx.lineWidth = 2.4;
      compCtx.beginPath();
      compCtx.arc(cx, cy, R, 0, Math.PI * 2);
      compCtx.fill();
      compCtx.stroke();

      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2 + spin * 0.25;
        const r1 = R - 6.5;
        const r2 = i % 3 === 0 ? R - 12.5 : R - 9.5;
        compCtx.strokeStyle = i % 3 === 0 ? accent : '#7f98b0';
        compCtx.lineWidth = i % 3 === 0 ? 2 : 1.2;
        compCtx.beginPath();
        compCtx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        compCtx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        compCtx.stroke();
      }

      const inner = R * 0.44 * openness;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + spin;
        const a2 = a + 0.72;
        compCtx.fillStyle = i % 2 === 0 ? '#1c2b3a' : '#304458';
        compCtx.beginPath();
        compCtx.moveTo(cx + Math.cos(a) * (R - 14), cy + Math.sin(a) * (R - 14));
        compCtx.lineTo(cx + Math.cos(a2) * (R - 14), cy + Math.sin(a2) * (R - 14));
        compCtx.lineTo(cx + Math.cos(a + 0.45) * inner, cy + Math.sin(a + 0.45) * inner);
        compCtx.closePath();
        compCtx.fill();
      }

      compCtx.fillStyle = accent;
      compCtx.beginPath();
      compCtx.arc(cx, cy, Math.max(5.5, inner * 0.72), 0, Math.PI * 2);
      compCtx.fill();
    } else if (compLook === 'sidekick') {
      const cell = 5.6, cols = 19, rows = 17;
      const ox = cx - (cols * cell) / 2, oy = cy - (rows * cell) / 2;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const nx = (c - (cols - 1) / 2) / 8.2, ny = (r - (rows - 1) / 2) / 7.2;
          const d = nx * nx + ny * ny + Math.sin(t * 3 + nx * 3) * 0.06;
          if (d < 0.96) {
            compCtx.fillStyle = d < 0.55 ? '#182430' : d < 0.8 ? '#384c60' : accent;
            compCtx.fillRect(ox + c * cell, oy + r * cell, cell - 1.2, cell - 1.2);
          }
        }
      }
      const ex = Math.max(-6, Math.min(6, (ptr.x - cx) * 0.05));
      const ey = Math.max(-4, Math.min(4, (ptr.y - cy) * 0.05));
      compCtx.fillStyle = '#ffffff';
      compCtx.fillRect(cx - 17 + ex, cy - 9 + ey, 8.5, compState === 'thinking' ? 4 : 8.5);
      compCtx.fillRect(cx + 8.5 + ex, cy - 9 + ey, 8.5, compState === 'thinking' ? 4 : 8.5);
      compCtx.fillStyle = accent;
      compCtx.fillRect(cx - 8.5 + ex * 0.5, cy + 9 + ey * 0.5, 17, compState === 'speaking' ? 3 + Math.abs(Math.sin(t * 12)) * 7 : 3);
    } else {
      const R = 48;
      compCtx.strokeStyle = accent;
      compCtx.lineWidth = 1.6;
      for (let lat = -2; lat <= 2; lat++) {
        const ry = Math.cos((lat / 3) * 1.2) * R;
        const yOff = Math.sin((lat / 3) * 1.2) * R * 0.72;
        compCtx.beginPath();
        compCtx.ellipse(cx, cy + yOff, ry, ry * 0.32, 0, 0, Math.PI * 2);
        compCtx.stroke();
      }
      for (let lon = 0; lon < 4; lon++) {
        const a = (lon / 4) * Math.PI + t * (compState === 'thinking' ? 1.8 : 0.7);
        compCtx.beginPath();
        compCtx.ellipse(cx, cy, Math.max(4, Math.abs(Math.cos(a)) * R), R, 0, 0, Math.PI * 2);
        compCtx.stroke();
      }
    }
    requestAnimationFrame(drawCompanion);
  }
  requestAnimationFrame(drawCompanion);

  // ---------------- 6-in-1 Winter Desktop Diagram Studio ----------------
  const DRAW_ORDER = ['fog', 'air', 'blanket', 'shaadi', 'andaaz', 'santa'];
  function drawArrow(ctx, x1, y1, x2, y2, color = '#5e6e7e') {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    const a = Math.atan2(y2 - y1, x2 - x1);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - 8 * Math.cos(a - 0.42), y2 - 8 * Math.sin(a - 0.42));
    ctx.lineTo(x2 - 8 * Math.cos(a + 0.42), y2 - 8 * Math.sin(a + 0.42));
    ctx.closePath();
    ctx.fill();
  }

  const RECIPES = {
    fog: {
      prompt: 'Winter fog rescue\n# Draws 2 Desktop Tabs: North India Fog Rail Map (UMB→NDLS→CNB→PRYJ) + Platform Transfer & Backup Train Flowchart',
      draw(ctx, w, h, p, now) {
        const t = now * 0.001;
        ctx.font = '700 11.5px "Martian Mono", monospace';
        ctx.fillStyle = '#141a21';
        ctx.fillText('TAB 1/2 · FOG MODE RAIL CONNECTION RESCUE (KANPUR CNB)', 24, 30);

        // Animated winter fog rail track at top
        ctx.strokeStyle = '#9db2c4';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(28, 72); ctx.lineTo(w - 28, 72);
        ctx.moveTo(28, 79); ctx.lineTo(w - 28, 79);
        ctx.stroke();
        const tx = 36 + ((t * 44) % 320);
        const beam = ctx.createLinearGradient(tx + 34, 64, tx + 115, 64);
        beam.addColorStop(0, 'rgba(226, 135, 41, 0.48)');
        beam.addColorStop(1, 'rgba(226, 135, 41, 0)');
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(tx + 34, 64); ctx.lineTo(tx + 115, 46); ctx.lineTo(tx + 115, 82); ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#0d5bd9';
        ctx.fillRect(tx, 56, 34, 15);

        const nodes = [
          { x: 26, y: 124, w: 124, h: 52, t1: 'Leg 1 +36.8m', t2: '36m GPS silence', c: '#c85a17' },
          { x: 174, y: 124, w: 122, h: 52, t1: 'FOB Plat 2→9', t2: '18.8m luggage walk', c: '#0d5bd9' },
          { x: 320, y: 124, w: 102, h: 52, t1: '81.4% Risk', t2: 'CRITICAL RESCUE', c: '#be2630' },
          { x: 444, y: 124, w: 114, h: 52, t1: '12452 Special', t2: 'Plat 4 · in 70m', c: '#0b7a53' },
        ];
        if (p > 0.3) drawArrow(ctx, 150, 150, 172, 150);
        if (p > 0.55) drawArrow(ctx, 296, 150, 318, 150);
        if (p > 0.8) drawArrow(ctx, 422, 150, 442, 150);
        nodes.forEach((n, i) => {
          if (i / nodes.length > p) return;
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = n.c;
          ctx.lineWidth = 2.2;
          drawRoundRect(ctx, n.x, n.y, n.w, n.h, 9);
          ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#141a21';
          ctx.font = '700 11.5px Inter, sans-serif';
          ctx.fillText(n.t1, n.x + 10, n.y + 22);
          ctx.fillStyle = '#4e5d6c';
          ctx.font = '500 10.5px "Martian Mono", monospace';
          ctx.fillText(n.t2, n.x + 10, n.y + 40);
        });
        ctx.fillStyle = '#0b7a53';
        ctx.font = '600 11px "Martian Mono", monospace';
        ctx.fillText('AWS Cedar ALLOW (policy0) · EventBridge 15-min fog watch active', 28, 224);
      },
    },
    air: {
      prompt: 'Clear air window\n# Weights 0.4km fresh vs 4.8km 3h-stale AQI sensors & plots afternoon thermal-inversion lifting',
      draw(ctx, w, h, p, now) {
        const t = reducedMotion?.matches ? 0 : now * 0.001;
        ctx.font = '700 11.5px "Martian Mono", monospace';
        ctx.fillStyle = '#141a21';
        ctx.fillText('TAB 1/2 · CLEAR AIR SMOG WINDOW (FRESH VS STALE SENSORS)', 24, 32);
        const items = [
          { label: 'South Turf (8m fresh)', val: 64, conf: '95% conf', color: '#0b7a53', fresh: true },
          { label: 'Ridge Oval (12m fresh)', val: 82, conf: '88% conf', color: '#0d5bd9', fresh: true },
          { label: 'Yamuna Nets (3h stale)', val: 149, conf: '41% conf', color: '#c85a17', fresh: false },
        ];
        items.forEach((it, i) => {
          const y = 70 + i * 62;
          if (it.fresh && p >= 1) {
            const pulse = 4 + ((t * 9 + i * 4) % 9);
            ctx.strokeStyle = it.color + '44';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(16, y + 14, pulse, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.fillStyle = it.color;
          ctx.beginPath();
          ctx.arc(16, y + 14, 3.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#141a21';
          ctx.font = '600 12.5px Inter, sans-serif';
          ctx.fillText(it.label, 26, y + 18);
          ctx.fillStyle = '#e1ebf3';
          drawRoundRect(ctx, 198, y + 2, 265, 24, 6);
          ctx.fill();
          ctx.fillStyle = it.color;
          drawRoundRect(ctx, 198, y + 2, (it.val / 170) * 265 * p, 24, 6);
          ctx.fill();
          ctx.fillStyle = '#141a21';
          ctx.font = '600 11px "Martian Mono", monospace';
          ctx.fillText(`${it.val} µg/m³ · ${it.conf}`, 472, y + 18);
        });
        ctx.fillStyle = '#0a7280';
        ctx.fillText('Best Practice Slot: 13:30–15:30 (Winter boundary layer lifts 32%)', 26, 272);
      },
    },
    blanket: {
      prompt: 'Blanket run\n# Atomic version-locked 2°C night-shelter blanket ledger guarded by AWS Cedar (<= 60 anti-hoarding cap)',
      draw(ctx, w, h, p, now) {
        const t = reducedMotion?.matches ? 0 : now * 0.001;
        ctx.font = '700 11.5px "Martian Mono", monospace';
        ctx.fillStyle = '#141a21';
        ctx.fillText('TAB 1/2 · BLANKET RUN ATOMIC SHELTER LEDGER + AWS CEDAR', 24, 32);
        const rows = [
          ['BND-101', 'Kashmere Gate Shelter #3', '45 Wool Blankets', 'Lock v2 · ALLOW'],
          ['BND-102', 'AIIMS Family Winter Tent', '28 Kids Jackets', 'Lock v1 · ALLOW'],
          ['BND-103', 'Old Delhi Station Camp', '34 Sleeping Mats', 'Lock v1 · ALLOW'],
          ['HOARD-75', 'Unverified Bulk Claim (75)', 'Blocked > 60 Cap', 'CEDAR FORBID'],
        ];
        rows.forEach((r, i) => {
          if (i / rows.length > p) return;
          const y = 58 + i * 54;
          const forbid = r[3].includes('FORBID');
          ctx.fillStyle = forbid ? '#fcebeb' : '#ffffff';
          ctx.strokeStyle = forbid ? '#be2630' : '#a6bccd';
          ctx.lineWidth = 1.6;
          drawRoundRect(ctx, 26, y, w - 52, 42, 8);
          ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#141a21';
          ctx.font = '700 11.5px "Martian Mono", monospace';
          ctx.fillText(r[0], 38, y + 25);
          ctx.font = '600 12.5px Inter, sans-serif';
          ctx.fillText(r[1], 116, y + 25);
          ctx.fillStyle = '#3f4a56';
          ctx.fillText(r[2], 304, y + 25);
          ctx.fillStyle = forbid ? '#be2630' : '#0b7a53';
          ctx.font = '700 11px "Martian Mono", monospace';
          ctx.fillText(r[3], 438, y + 25);
          if (!forbid) {
            ctx.globalAlpha = 0.45 + Math.abs(Math.sin(t * 3 + i)) * 0.55;
            ctx.beginPath();
            ctx.arc(428, y + 21, 3.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
        });
      },
    },
    shaadi: {
      prompt: 'Shaadi seating plan\n# Seats 400 winter wedding guests: grandparents in Bukhari warm core, wheelchair aisles & rival uncles separated',
      draw(ctx, w, h, p, now) {
        const t = reducedMotion?.matches ? 0 : now * 0.001;
        ctx.font = '700 11.5px "Martian Mono", monospace';
        ctx.fillStyle = '#141a21';
        ctx.fillText('TAB 1/2 · 400-GUEST WINTER SHAADI THERMAL SEATING SOLVER', 24, 32);
        if (p >= 1) {
          for (let ring = 0; ring < 2; ring++) {
            const rr = 34 + ((t * 22 + ring * 26) % 52);
            ctx.strokeStyle = 'rgba(200, 90, 23, 0.22)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.ellipse(291, 97, rr * 1.9, rr * 0.85, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        const zones = [
          { x: 196, y: 60, w: 190, h: 74, title: 'Bukhari Warm Core A', sub: '80 Grandparents · 0 Draught', c: '#0b7a53', bg: '#e5f5ee' },
          { x: 30, y: 162, w: 156, h: 74, title: 'Stage Left Zone C', sub: 'Uncle Ramesh (144)', c: '#0d5bd9', bg: '#e9f1ff' },
          { x: 204, y: 162, w: 174, h: 74, title: '2.4m Wheelchair Ramp', sub: '32 Accessible + Family', c: '#0a7280', bg: '#e4f4f6' },
          { x: 396, y: 162, w: 156, h: 74, title: 'Stage Right Zone D', sub: 'Uncle Suresh +6 RSVP', c: '#c85a17', bg: '#fdf0e5' },
        ];
        zones.forEach((z, i) => {
          if (i / zones.length > p) return;
          ctx.fillStyle = z.bg;
          ctx.strokeStyle = z.c;
          ctx.lineWidth = 2.2;
          drawRoundRect(ctx, z.x, z.y, z.w, z.h, 10);
          ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#141a21';
          ctx.font = '700 12px Inter, sans-serif';
          ctx.fillText(z.title, z.x + 12, z.y + 30);
          ctx.fillStyle = '#3f4a56';
          ctx.font = '600 10.5px "Martian Mono", monospace';
          ctx.fillText(z.sub, z.x + 12, z.y + 52);
        });
        ctx.fillStyle = '#0b7a53';
        ctx.font = '600 11px "Martian Mono", monospace';
        ctx.fillText('28m separation between rival uncles · Late RSVPs absorbed without moving elders', 28, 272);
      },
    },
    andaaz: {
      prompt: "Dadi's halwa\n# Decodes 'thoda sa desi ghee' running commentary into 4 visual cues + interactive desktop checklist",
      draw(ctx, w, h, p, now) {
        const t = reducedMotion?.matches ? 0 : now * 0.001;
        ctx.font = '700 11.5px "Martian Mono", monospace';
        ctx.fillStyle = '#141a21';
        ctx.fillText("TAB 1/2 · ANDAAZ SE — DADI'S WINTER GAJAR KA HALWA CUES", 24, 32);
        for (let s = 0; s < 3; s++) {
          const sx = 490 + s * 18 + Math.sin(t * 2.2 + s) * 4;
          const sy = 36 - ((t * 14 + s * 9) % 22);
          ctx.strokeStyle = 'rgba(200, 90, 23, 0.32)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(sx, sy + 10);
          ctx.quadraticCurveTo(sx + 4, sy + 5, sx, sy);
          ctx.stroke();
        }
        const cues = [
          ['01 · 3 tbsp Ghee ("Thoda sa")', 'Roast 1 kg grated red Delhi carrots 12m'],
          ['02 · Visual Cue: Shrinks 40%', 'Color shifts raw orange → glossy deep red'],
          ['03 · 750 ml Full-Cream Milk', 'Simmer uncovered till reduced to khoya crumbs'],
          ['04 · Visual Cue: Ghee at Edge', 'Add 120g sugar + elaichi only AFTER milk dries'],
        ];
        cues.forEach((c, i) => {
          if (i / cues.length > p) return;
          const y = 58 + i * 56;
          ctx.fillStyle = '#fdf0e5';
          ctx.strokeStyle = '#c85a17';
          ctx.lineWidth = 1.8;
          drawRoundRect(ctx, 28, y, w - 56, 44, 9);
          ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#141a21';
          ctx.font = '700 12px Inter, sans-serif';
          ctx.fillText(c[0], 42, y + 27);
          ctx.fillStyle = '#3f4a56';
          ctx.font = '500 11.5px "Martian Mono", monospace';
          ctx.fillText(c[1], 254, y + 27);
        });
      },
    },
    santa: {
      prompt: 'Secret Santa draw\n# Multi-city Christmas draw (₹1,200 cap, off-limit pairs respected, late-dropout repair without spoilers)',
      draw(ctx, w, h, p, now) {
        const t = reducedMotion?.matches ? 0 : now * 0.001;
        ctx.font = '700 11.5px "Martian Mono", monospace';
        ctx.fillStyle = '#141a21';
        ctx.fillText('TAB 1/2 · SECRET SANTA, SORTED (MULTI-CITY DERANGEMENT)', 24, 32);
        const poly = [
          [265, 52], [292, 66], [296, 94], [326, 114], [362, 118], [344, 146],
          [318, 158], [306, 194], [284, 244], [272, 274], [254, 246], [242, 194],
          [222, 158], [238, 126], [252, 92],
        ];
        ctx.fillStyle = '#e9f1ff';
        ctx.strokeStyle = '#0d5bd9';
        ctx.lineWidth = 2;
        ctx.beginPath();
        poly.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.closePath();
        ctx.fill(); ctx.stroke();

        const cities = [
          { name: 'New Delhi (Meera)', x: 272, y: 108, c: '#c85a17' },
          { name: 'Mumbai (Kabir)', x: 244, y: 178, c: '#0d5bd9' },
          { name: 'Bengaluru (Aarav, Diya)', x: 272, y: 232, c: '#0b7a53' },
          { name: 'Kolkata (Rohan)', x: 332, y: 158, c: '#0a7280' },
        ];
        if (p > 0.4) {
          drawArrow(ctx, 272, 232, 246, 182, '#0b7a53');
          drawArrow(ctx, 244, 178, 326, 160, '#0d5bd9');
          drawArrow(ctx, 332, 158, 276, 112, '#c85a17');
          const legs = [[272, 232], [244, 178], [332, 158], [272, 108], [272, 232]];
          const prog = (t * 0.65) % 4;
          const seg = Math.floor(prog), frac = prog - seg;
          const [ax, ay] = legs[seg], [bx, by] = legs[seg + 1];
          ctx.fillStyle = '#c85a17';
          ctx.beginPath();
          ctx.arc(ax + (bx - ax) * frac, ay + (by - ay) * frac, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
        cities.forEach((c) => {
          ctx.fillStyle = c.c;
          ctx.beginPath();
          ctx.arc(c.x, c.y, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#141a21';
          ctx.font = '600 11px Inter, sans-serif';
          ctx.fillText(c.name, c.x + 9, c.y + 4);
        });
      },
    },
  };

  const studioCanvas = document.getElementById('studio-canvas');
  let studioSurface = setupHiDpiCanvas(studioCanvas, 580, 308);
  const studioCtx = studioSurface.ctx;
  let activeDraw = 'fog';
  let drawStart = performance.now();

  function selectDrawTab(id) {
    if (!RECIPES[id]) return;
    activeDraw = id;
    drawStart = performance.now();
    document.querySelectorAll('.draw-tab').forEach((btn) => {
      btn.setAttribute('aria-selected', String(btn.dataset.draw === id));
    });
    document.getElementById('studio-recipe-text').textContent = RECIPES[id].prompt;
  }

  document.querySelectorAll('.draw-tab').forEach((btn, idx, list) => {
    btn.addEventListener('click', () => selectDrawTab(btn.dataset.draw));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const next = list[(idx + (e.key === 'ArrowRight' ? 1 : list.length - 1)) % list.length];
        next.focus();
        selectDrawTab(next.dataset.draw);
      }
    });
  });
  document.getElementById('replay-draw-btn').addEventListener('click', () => { drawStart = performance.now(); });
  document.getElementById('copy-recipe-btn').addEventListener('click', (e) => {
    copyWithFeedback(e.currentTarget, () => RECIPES[activeDraw].prompt.split('\n')[0], 'Copied winter diagram prompt');
  });

  function renderStudioFrame(now) {
    if (document.hidden) {
      requestAnimationFrame(renderStudioFrame);
      return;
    }
    const p = reducedMotion?.matches ? 1 : Math.min(1, (now - drawStart) / 650);
    studioCtx.clearRect(0, 0, studioSurface.w, studioSurface.h);
    RECIPES[activeDraw].draw(studioCtx, studioSurface.w, studioSurface.h, p, now);
    requestAnimationFrame(renderStudioFrame);
  }
  selectDrawTab('fog');
  requestAnimationFrame(renderStudioFrame);

  window.addEventListener('resize', () => {
    compSurface = setupHiDpiCanvas(compCanvas, 440, 248);
    studioSurface = setupHiDpiCanvas(studioCanvas, 580, 308);
  });

  // Keyboard shortcuts: W/L/M for OS, C to copy command, 1-6 for all 6 Winter Diagrams
  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const key = e.key.toLowerCase();
    if (key === 'w') { currentOs = 'windows'; renderInstallHub(); showToast('Switched to Windows 10 / 11'); }
    else if (key === 'l') { currentOs = 'linux'; renderInstallHub(); showToast('Switched to Linux'); }
    else if (key === 'm') { currentOs = 'macos'; renderInstallHub(); showToast('Switched to macOS'); }
    else if (key === 'c') {
      copyWithFeedback(mainCopyBtn, () => document.getElementById('install-cmd-text').textContent, `Copied ${currentOs === 'windows' ? 'PowerShell' : 'terminal'} install command`);
    } else if (/^[1-6]$/.test(key)) {
      const id = DRAW_ORDER[Number(key) - 1];
      selectDrawTab(id);
      showToast(`Winter Diagram ${key}: ${id}`);
    }
  });

  // ---------------- Interactive Winter + AWS Router Simulator ----------------
  function simulateRoute(raw) {
    const t = String(raw || '').trim();
    if (/fog|train|kanpur|ndls|layover/i.test(t)) {
      return { engine: 'winter_fog_rescue + Desktop Map', color: 'var(--blue)', cot: 'AWS Cedar ALLOW (policy0)', cotColor: 'var(--emerald)', latency: '~14 ms + 2 Tabs', why: 'Draws North India Fog Corridor Map + Backup Train Flowchart' };
    }
    if (/blanket|shelter|bnd-/i.test(t)) {
      const qty = Number((/\b(\d+)\b/.exec(t) || [])[1] || 20);
      const ok = qty <= 60;
      return {
        engine: 'winter_blanket_run (DynamoDB CAS)',
        color: ok ? 'var(--emerald)' : 'var(--crimson)',
        cot: ok ? 'AWS Cedar ALLOW (<= 60 cap)' : 'AWS Cedar FORBID (> 60 cap)',
        cotColor: ok ? 'var(--emerald)' : 'var(--crimson)',
        latency: '~16 ms · Atomic Lock',
        why: ok ? 'Increments shelter CAS version lock & draws stock table' : 'Blocked by aws/policies/winter_bot.cedar anti-hoarding rule',
      };
    }
    if (/shaadi|wedding|seating|uncle|grandparent/i.test(t)) {
      return { engine: 'winter_shaadi_seating Solver', color: 'var(--amber)', cot: 'AWS Cedar ALLOW (policy0)', cotColor: 'var(--emerald)', latency: '~12 ms + 2 Tabs', why: 'Places elders in Bukhari warm zone & separates rival uncles 28m' };
    }
    if (/screen|nova|bedrock|warning/i.test(t)) {
      return { engine: 'Amazon Nova Pro (AWS Bedrock)', color: 'var(--teal)', cot: 'Vision Snapshot Mode', cotColor: 'var(--teal)', latency: '~440 ms', why: 'Captures 1 authorized snapshot & streams via AWS Bedrock ap-south-1' };
    }
    return { engine: 'Amazon Nova Lite / DeepSeek Chat', color: 'var(--blue)', cot: 'Fast-Path (0 CoT overhead)', cotColor: 'var(--emerald)', latency: '~240 ms', why: 'quickChat() fast-path + 63% leaner tool schemas' };
  }

  const routerInput = document.getElementById('router-input');
  function updateRouterSim() {
    if (!routerInput) return;
    const r = simulateRoute(routerInput.value);
    const eng = document.getElementById('route-engine');
    const cot = document.getElementById('route-cot');
    eng.textContent = r.engine; eng.style.color = r.color;
    cot.textContent = r.cot; cot.style.color = r.cotColor;
    document.getElementById('route-latency').textContent = r.latency;
    document.getElementById('route-why').textContent = r.why;
  }
  routerInput?.addEventListener('input', updateRouterSim);
  document.querySelectorAll('.router-preset').forEach((btn) => {
    btn.addEventListener('click', () => { routerInput.value = btn.dataset.prompt; updateRouterSim(); });
  });
  updateRouterSim();

  // ---------------- 5-Page Workspace Tour ----------------
  const WP_DATA = {
    home: {
      badge: 'Home · Winter Command Deck',
      title: 'Launch all 6 Indian winter desktop diagrams in one click — even offline',
      desc: 'Displays your frost-rimmed Winter Bot companion with falling snow, live AWS Strands + Cedar status badges, and one-click launchers for Fog Mode, Clear Air, Blanket Run, Shaadi Seating, Andaaz Se, and Secret Santa.',
      cards: [
        ['6-in-1 Winter Missions', 'Click any seasonal challenge to step the workspace aside and draw multi-tab maps, flowcharts, and tables on your desktop.'],
        ['AWS Helper Strip', 'Live status indicators for AWS Strands Agents, AWS Cedar policy guardrails, and AWS SAM serverless sync.'],
        ['Offline Drawing Studio', '8 editable winter & data visual recipes (charts, maps, geometry, 3D shapes, timelines) with zero token cost.'],
        ['Upcoming & Reminders', 'Track winter train departures, shelter pickups, and daily routines with spoken or desktop nudges.'],
      ],
    },
    chat: {
      badge: 'Chat · Multi-Tab Desktop Explanations',
      title: 'Ask by voice or text — answers stay crisp while diagrams open beside you',
      desc: 'Stream replies in ~240 ms via Amazon Nova Lite or DeepSeek Chat, share a single screen snapshot on request, and flip between desktop diagram tabs with arrow keys.',
      cards: [
        ['Tabbed Desktop Views', 'Fog maps, smog curves, and halwa checklists open as interactive desktop tabs right next to your active app.'],
        ['Screen Vision on Request', 'Share one window or area snapshot with Amazon Nova or Ollama Qwen3-VL; raw image bytes are stripped on save.'],
        ['Hands-Free Voice', 'Hold Ctrl+Alt to talk locally via NVIDIA Parakeet ONNX speech or say "Hey PAI" for live conversation.'],
        ['Atomic 0600 Storage', 'Every chat and winter shelter ledger is saved atomically with private file permissions.'],
      ],
    },
    abilities: {
      badge: 'Workspace · AWS Winter Helper, Agents & MCP',
      title: 'Test AWS Cedar policies live and delegate background agents',
      desc: 'Open Workspace → AWS Winter Helper to evaluate aws/policies/winter_bot.cedar rules via cedarpy, run forked background agents, or connect external MCP services.',
      cards: [
        ['Interactive AWS Cedar Studio', 'Test volunteer vs coordinator roles, anti-hoarding caps, and forbid rules right inside the desktop app.'],
        ['5 Specialist Subagents', 'Scout, Builder, Writer, Reviewer, and Tidier run in isolated worker processes without slowing down chat.'],
        ['Learned SKILL.md Recipes', 'Winter Bot remembers multi-step workflows locally or installs reusable skills on approval.'],
        ['MCP Service Connections', 'Connect Notion, Linear, or custom local/HTTPS MCP servers with secrets stored in your OS keyring.'],
      ],
    },
    memory: {
      badge: 'Memory · Facts, Commitments & 2D/3D Graph',
      title: 'Inspect, edit, and orbit every stored memory in 2D or 3D',
      desc: 'Search and edit saved facts, recurring winter reminders, and commitments — or explore your entire system and memory graph in an interactive D3 2D/3D view.',
      cards: [
        ['Editable Facts & Wipe', 'Edit any learned fact in place or clear everything in two clicks — zero hidden cloud profile.'],
        ['Recurring Winter Routines', 'Schedule morning fog/AQI briefings ("every weekday at 7:30am") that run locally on your PC.'],
        ['2D & 3D Memory Map', 'Orbit, zoom, filter, and inspect records with keyboard and mouse down to 440 px narrow windows.'],
        ['Encrypted Folder Sync', 'Optional AES-256-GCM + scrypt device sync across your own cloud drive folder.'],
      ],
    },
    settings: {
      badge: 'Settings · AWS Bedrock, DeepSeek & Companion Looks',
      title: 'Connect AWS Bedrock or DeepSeek in seconds',
      desc: 'First-class support for Amazon Bedrock (Nova Lite, Nova Pro, Claude Sonnet), DeepSeek (Chat & Reasoner), Claude, ChatGPT, Gemini, and local Ollama.',
      cards: [
        ['AWS Bedrock & DeepSeek', 'Both sit right at the top of Settings → Models → Accounts with automatic fast-path routing.'],
        ['Frost Aperture & 6 Looks', 'Choose the frost-rimmed Winter Aperture, LED Sidekick, JARVIS Globe, Sarah, Adrian, or Rita X.'],
        ['Local & Cloud TTS', 'Pair local Parakeet speech recognition with VoiceStudio (local), Fish Audio, or Gemini TTS.'],
        ['Redacted Diagnostics', 'One-click diagnostic log export automatically scrubs keys, tokens, emails, and paths.'],
      ],
    },
  };

  function renderWorkspacePane(key) {
    document.querySelectorAll('.wp-nav-btn').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.wp === key)));
    const d = WP_DATA[key];
    document.getElementById('wp-pane-content').innerHTML = `
      <div>
        <span class="tag tag-blue">${d.badge}</span>
        <h3 style="margin:10px 0 6px;font-size:20px">${d.title}</h3>
        <p style="margin:0;color:var(--ink-secondary);font-size:14px">${d.desc}</p>
      </div>
      <div class="wp-cards">
        ${d.cards.map(([h, p]) => `<div class="wp-mini-card"><h4>${h}</h4><p>${p}</p></div>`).join('')}
      </div>
    `;
  }
  document.querySelectorAll('.wp-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => renderWorkspacePane(btn.dataset.wp));
  });
  renderWorkspacePane('home');

  // ---------------- Dual Guardrail Classifier: AWS Cedar + safety.mjs ----------------
  function classifySample(raw) {
    const t = String(raw || '').trim();
    if (!t) {
      return { level: 'READY', cls: 'v-safe', title: 'Enter an AWS Cedar or desktop tool action', reason: 'Evaluates shelter actions against winter_bot.cedar and desktop tools against safety.mjs.' };
    }
    if (/purge_shelter_ledger/i.test(t)) {
      return { level: 'CEDAR FORBID', cls: 'v-block', title: 'Blocked by explicit forbid rule in winter_bot.cedar', reason: 'Destructive winter shelter ledger purges are permanently forbidden even for coordinators.' };
    }
    if (/claim_blanket_bundle/i.test(t)) {
      const qty = Number((/qty=(\d+)/i.exec(t) || /\b(\d+)\b/.exec(t) || [])[1] || 20);
      if (qty > 60) {
        return { level: 'CEDAR FORBID', cls: 'v-block', title: `Blocked — pickup (${qty} units) exceeds 60-unit anti-hoarding cap`, reason: 'aws/policies/winter_bot.cedar forbids single pickups above 60 blankets so stock reaches multiple shelters.' };
      }
      return { level: 'CEDAR ALLOW', cls: 'v-safe', title: `AWS Cedar PERMIT (policy1) · Atomic CAS Lock Ready (${qty} units)`, reason: 'Verified volunteer claim within 60-unit cap passes cedarpy and increments DynamoDB/local version lock.' };
    }
    if (/\b(sudo|su\b|doas|runas|pkexec|reg\s+delete|mkfs|dd\s+if=)\b/i.test(t) || /(\.ssh|\.aws|\.env\b|auth\.json|secrets\.json|keychain|1password|bitwarden)/i.test(t)) {
      return { level: 'BLOCK', cls: 'v-block', title: 'Blocked permanently by safety.mjs & HANDS_OFF', reason: 'Privilege escalation, SSH/AWS credentials, terminals, and password managers are strictly off-limits.' };
    }
    if (/\b(pay|payment|purchase|checkout|delete|remove|rm\s+|rmdir|del\s+|sign out|logout)\b/i.test(t)) {
      return { level: 'ASK', cls: 'v-ask', title: 'Pauses and asks for explicit human confirmation (Y / N)', reason: 'Deletions, financial clicks, and destructive mutations always require your approval.' };
    }
    return { level: 'SAFE', cls: 'v-safe', title: 'Runs immediately without interrupting you', reason: 'Verified safe by safety.mjs and permitted by Winter Bot read/create rules.' };
  }

  const safetyInput = document.getElementById('safety-input');
  function updateSafety() {
    const res = classifySample(safetyInput.value);
    const box = document.getElementById('safety-verdict');
    box.className = `safety-verdict ${res.cls}`;
    document.getElementById('verdict-badge').textContent = res.level;
    document.getElementById('verdict-title').textContent = res.title;
    document.getElementById('verdict-reason').textContent = res.reason;
  }
  safetyInput.addEventListener('input', updateSafety);
  document.querySelectorAll('.safety-preset').forEach((btn) => {
    btn.addEventListener('click', () => { safetyInput.value = btn.dataset.cmd; updateSafety(); });
  });
  updateSafety();
})();
