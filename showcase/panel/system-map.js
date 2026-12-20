// A local view of the sidecar's snapshot. D3 lays out the tree once, then the camera projects it.
(() => {
  const stamp = (ms) => (Number.isFinite(ms) && ms > 0 ? new Date(ms).toLocaleString() : '');
  const initialCamera = { yaw: -0.22, pitch: 0.12, zoom: 1, x: 0, y: 0 };
  const camera = { ...initialCamera };
  const view = { scope: 'Memory', group: '', query: '', page: 0, selected: '', flat: false };
  const pageSize = 7, height = 350;
  const tones = { Facts: 'mint', Commitments: 'blue', Reminders: 'amber', Storage: 'red',
    Models: 'blue', Connections: 'mint', Skills: 'violet', Agents: 'amber', Routines: 'violet', Activity: 'blue', Diagnostics: 'red' };
  const searchKey = (text) => text.normalize('NFC').toLocaleLowerCase().trim();
  const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));

  function branches(state, scope) {
    const file = (state.memoryFolder || '~/PAI/Data') + '/memory.json';
    const entry = (id, title, fields, error = false, edit = null) => ({ id, title, fields, error, edit });
    if (scope === 'Memory') {
      const section = (name, collection, records) => ({
        name,
        fields: { Collection: collection, Storage: file, Records: records.length },
        records: records.map((r) =>
          entry(
            name + '/' + r.id,
            r.text,
            {
              Type: name,
              ID: r.id,
              Storage: file,
              Collection: collection,
              Created: stamp(r.createdAt),
              Updated: stamp(r.updatedAt),
              'Last used in context': stamp(r.usedAt),
              Due: r.when,
              Status: name === 'Facts' ? '' : r.overdue ? 'Overdue' : 'Open',
              Recurrence: r.recurrence ?? r.repeat,
            },
            false,
            name === 'Facts' && r.editable !== false && !state.memoryIssue ? r : null,
          ),
        ),
      });
      const storageIssue = state.memoryIssue
        ? [
            {
              name: 'Storage',
              fields: { Storage: file },
              records: [
                entry(
                  'storage/issue',
                  'Storage needs attention',
                  { Storage: file, Issue: state.memoryIssue },
                  true,
                ),
              ],
            },
          ]
        : [];
      return [
        ...storageIssue,
        section('Facts', 'facts', state.facts),
        section(
          'Commitments',
          'commitments',
          state.commitments.filter((r) => r.kind !== 'reminder'),
        ),
        section(
          'Reminders',
          'commitments',
          state.commitments.filter((r) => r.kind === 'reminder'),
        ),
      ];
    }
    const model = state.model;
    const groups = [
      {
        name: 'Models',
        fields: { Role: 'Configured model routes' },
        records: [
          ...(model
            ? [
                entry('default', model.name, {
                  Route: 'Default',
                  Provider: model.providerLabel,
                  Model: model.id,
                }),
              ]
            : []),
          ...(state.hybrid?.active
            ? [
                entry('active', state.hybrid.active, {
                  Route: 'In use for this request',
                  Model: state.hybrid.active,
                }),
              ]
            : []),
          ...(state.hybrid?.on
            ? state.hybrid.jobs
                .filter((j) => j.value)
                .map((j) => entry('route/' + j.kind, j.label, { Route: 'Hybrid', Model: j.value }))
            : []),
          ...(state.fallbacks?.on
            ? state.fallbacks.slots.flatMap((v, i) =>
                v ? [entry('backup/' + i, 'Backup ' + (i + 1), { Route: 'Fallback', Model: v })] : [],
              )
            : []),
        ],
      },
      {
        name: 'Connections',
        fields: { Role: 'Configured MCP servers' },
        records: (state.connections || []).map((x) =>
          entry(
            'connection/' + x.name,
            x.name,
            {
              Status: x.state,
              Enabled: x.enabled ? 'Yes' : 'No',
              Approval: state.trustAll ? 'always' : x.trust,
              Tools: x.toolCount,
            },
            x.state === 'error',
          ),
        ),
      },
      {
        name: 'Skills',
        fields: { Role: 'Locally available instructions' },
        records: (state.skills || []).map((s) =>
          entry('skill/' + s.slug, s.name, {
            Description: s.description,
            Identifier: s.slug,
            'Used in current request': state.busy ? (s.used ? 'Yes' : 'No') : 'No active request',
          }),
        ),
      },
      {
        name: 'Agents',
        fields: { Role: 'Recent background runs' },
        records: (state.workers || []).map((w, i) =>
          entry(
            'worker/' + (w.id || w.started + '-' + i),
            w.title,
            {
              Status: w.state,
              Started: stamp(w.started),
              Ended: stamp(w.ended),
              'Latest step': w.step,
              Turns: w.turns,
            },
            w.state === 'failed',
          ),
        ),
      },
      {
        name: 'Routines',
        fields: { Role: 'Scheduled work' },
        records: (state.jobs || []).map((j) =>
          entry(
            'job/' + j.id,
            j.title,
            {
              Status: j.paused ? 'Paused' : 'Scheduled',
              'Next run': j.next,
              'Last run': j.last,
              Repeat: j.repeat,
            },
            j.bad,
          ),
        ),
      },
      {
        name: 'Activity',
        fields: { Role: 'Recent events in this application session' },
        records: (state.recent || []).map((a) =>
          entry(
            'event/' + a.at + '/' + a.kind + '/' + a.text,
            a.text,
            {
              Time: stamp(a.at),
              Type: { bad: 'Failed operation', did: 'Operation', ask: 'Request' }[a.kind] || a.kind,
            },
            a.kind === 'bad',
          ),
        ),
      },
    ];
    if (state.problem)
      groups.unshift({
        name: 'Diagnostics',
        fields: { Role: 'Most recently reported problem' },
        records: [
          entry(
            'problem/' + state.problem.at,
            state.problem.code,
            {
              Source: state.problem.area,
              Time: stamp(state.problem.at),
              Summary: state.problem.text,
              Status: 'Last reported error',
            },
            true,
          ),
        ],
      });
    return groups;
  }

  function svg(tag, attrs, content) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (content != null) n.textContent = content;
    return n;
  }
  window.Companion.systemMap = (state, el, edit) => {
    const btn = (label, run, attrs = {}) => el('button', {
      className: 'px btn ghost', type: 'button', ...attrs, on: { click: run },
    }, label);
    const root = el('section', { className: 'graph', 'aria-label': 'Relationship map' });
    const plot = svg('svg', { role: 'group', 'aria-label': 'Map canvas', 'aria-describedby': 'map-guidance', tabindex: 0, 'data-k': 'map-canvas' });
    const stage = el('div', { className: 'memory-map' }, plot);
    const inspect = el('aside', { className: 'node-inspector', 'aria-label': 'Selected node', 'aria-live': 'polite' });
    const results = el('span', { role: 'status' });
    const previous = btn('Previous', () => page(-1), { 'data-k': 'map-prev' });
    const next = btn('Next', () => page(1), { 'data-k': 'map-next' });
    const pages = el('div', { className: 'graph-pages' }, results, previous, next);
    const help = el('small', { id: 'map-guidance' });
    const filter = el('input', {
      type: 'search', value: view.query, placeholder: 'Search records…', 'aria-label': 'Search map', 'data-k': 'map-search',
    });
    const category = el('select', { 'aria-label': 'Filter by category', 'data-k': 'map-category' });
    const scopeButtons = ['Memory', 'System'].map((name) => btn(name, () => {
      if (name === view.scope) return;
      Object.assign(view, { scope: name, group: '', query: '', page: 0, selected: '' });
      filter.value = '';
      Object.assign(camera, initialCamera);
      draw();
    }, { 'data-k': 'map-' + name }));
    const projections = ['2D', '3D'].map((name) => btn(name, () => {
      view.flat = name === '2D';
      Object.assign(camera, initialCamera);
      draw();
    }, { 'aria-label': name + ' view', 'data-k': 'map-' + name }));
    const reset = () => { Object.assign(camera, initialCamera); position(); };
    const zoomOut = btn('−', () => zoom(1 / 1.2), { 'aria-label': 'Zoom out', 'data-k': 'map-out' });
    const zoomIn = btn('+', () => zoom(1.2), { 'aria-label': 'Zoom in', 'data-k': 'map-in' });
    stage.append(el('div', { className: 'map-camera', role: 'group', 'aria-label': 'Camera controls' }, zoomOut, zoomIn,
      btn('Reset', reset, { 'aria-label': 'Reset view', 'data-k': 'map-reset' })));
    root.append(
      el('div', { className: 'map-toolbar' },
        el('div', { className: 'map-segment', role: 'group', 'aria-label': 'Map scope' }, scopeButtons),
        el('div', { className: 'map-search' }, category, filter),
        el('div', { className: 'map-segment', role: 'group', 'aria-label': 'Projection' }, projections)),
      el('div', { className: 'map-layout' }, el('div', { className: 'map-main' }, stage, el('div', { className: 'map-caption' }, help, pages)), inspect));

    let nodes = [], edges = [], width = 740, drag, lastDrag = -Infinity, lastSelection;
    const groups = () => branches(state, view.scope);
    const dim = (node) => {
      const compact = width < 520;
      if (node.depth === 0) return compact ? 94 : 110;
      if (node.depth === 1) return Math.max(74, Math.min(138, width * (compact ? 0.29 : 0.21)));
      return Math.max(104, Math.min(232, width * (compact ? 0.52 : 0.34)));
    };
    function layout(tree) {
      const compact = width < 520;
      const padding = 57, upper = compact ? 79 : 27;
      window.d3.tree().nodeSize([1, 1]).separation(() => 1)(tree);
      const leaves = tree.leaves(), low = leaves[0].x, high = leaves.at(-1).x;
      const gap = high === low ? 0 : Math.min(55, (height - upper - padding) / (high - low));
      const middle = (height - padding + upper) / 2;
      for (const node of nodes) {
        const x = width * (compact ? [0.22, 0.20, 0.70] : [0.14, 0.39, 0.76])[node.depth];
        const y = compact && !node.depth ? 33 : middle + (node.x - (low + high) / 2) * gap;
        const z = node.depth ? (node.x - (low + high) / 2) * 10 + (node.depth === 2 ? 10 : -12) : -35;
        node.xyz = [x - width / 2, y - height / 2, z];
      }
    }
    function position() {
      const flat = view.flat;
      const cy = flat ? 1 : Math.cos(camera.yaw), sy = flat ? 0 : Math.sin(camera.yaw);
      const cp = flat ? 1 : Math.cos(camera.pitch), sp = flat ? 0 : Math.sin(camera.pitch);
      for (const node of nodes) {
        const [x, y, z] = node.xyz, depth = -x * sy + z * cy;
        const k = flat ? camera.zoom : (camera.zoom * 850) / (850 - (y * sp + depth * cp));
        const px = width / 2 + (x * cy + z * sy) * k + camera.x;
        const py = height / 2 + (y * cp - depth * sp) * k + camera.y;
        const scale = clamp(k, 0.65, 1.75);
        node.projected = [px, py, (node.width / 2) * scale];
        node.shape.setAttribute('transform', `translate(${px} ${py}) scale(${scale})`);
      }
      for (const [parent, child, edge] of edges) {
        const [px, py, pw] = parent.projected, [cx, ey, cw] = child.projected;
        if (width < 520 && !parent.depth) {
          const y = py + (ey - py) * 0.55;
          edge.setAttribute('d', `M ${px} ${py} C ${px} ${y} ${cx} ${y} ${cx} ${ey}`);
        } else {
          const dir = cx > px ? 1 : -1;
          const gap = Math.abs(cx - px), a = px + dir * Math.min(pw, gap / 3), b = cx - dir * Math.min(cw, gap / 3);
          const mid = (a + b) / 2;
          edge.setAttribute('d', `M ${a} ${py} C ${mid} ${py} ${mid} ${ey} ${b} ${ey}`);
        }
      }
      zoomOut.disabled = camera.zoom <= 0.62;
      zoomIn.disabled = camera.zoom >= 2.3;
    }
    function select(node, focus = false) {
      view.selected = node.data.id;
      for (const other of nodes) {
        other.shape.setAttribute('aria-pressed', String(other === node));
        other.shape.setAttribute('tabindex', other === node ? '0' : '-1');
      }
      const { title, fields, error, edit: record, tone } = node.data;
      const model = JSON.stringify([view.selected, fields]);
      if (lastSelection !== model) {
        lastSelection = model;
        const list = el('dl', {});
        for (const [key, val] of Object.entries(fields)) {
          if (val != null && val !== '' && typeof val !== 'object') list.append(el('dt', {}, key), el('dd', { dir: 'auto' }, String(val)));
        }
        inspect.dataset.tone = tone;
        inspect.replaceChildren(el('div', { className: 'inspection-title' },
          el('h3', { dir: 'auto' }, title), error && el('span', { className: 'map-problem' }, 'Needs attention')),
        list, ...(record ? [btn('Edit fact', () => edit(record), { 'data-k': 'map-edit' })] : []));
      }
      if (focus) node.shape.focus();
    }
    function page(step) {
      const active = document.activeElement;
      view.page += step;
      view.selected = '';
      reset();
      draw();
      if (active?.disabled) (step > 0 ? previous : next).focus();
    }
    function draw() {
      const current = groups();
      if (!current.some((g) => g.name === view.group)) view.group = '';
      const categoryKey = current.map((g) => g.name).join('|');
      if (category.dataset.categories !== categoryKey) {
        category.dataset.categories = categoryKey;
        category.replaceChildren(el('option', { value: '' }, 'All categories'), ...current.map((g) => el('option', { value: g.name }, g.name)));
      }
      category.value = view.group;
      const query = searchKey(view.query);
      const matches = current.filter((g) => !view.group || g.name === view.group).flatMap((g) => g.records
        .filter((r) => searchKey([r.title, g.name, r.error ? 'error failed' : '', ...Object.values(r.fields)].join(' ')).includes(query))
        .map((r) => ({ ...r, group: g })));
      const total = Math.max(1, Math.ceil(matches.length / pageSize));
      view.page = clamp(view.page, 0, total - 1);
      const from = view.page * pageSize;
      const rows = matches.slice(from, from + pageSize);
      results.textContent = matches.length ? `${from + 1}–${from + rows.length} of ${matches.length}` : query ? 'No matching records' : 'No records in this view';
      previous.hidden = next.hidden = total === 1;
      previous.disabled = view.page === 0;
      next.disabled = view.page === total - 1;
      scopeButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(['Memory', 'System'][i] === view.scope)));
      projections.forEach((b, i) => b.setAttribute('aria-pressed', String((i === 0) === view.flat)));
      plot.classList.toggle('flat', view.flat);
      help.textContent = view.flat ? 'Drag to pan. Tab to a node to explore.' : 'Drag to rotate. Tab to a node to explore.';

      const fields = view.scope === 'Memory' ? {
        Records: state.facts.length + state.commitments.length,
        Storage: (state.memoryFolder || '~/PAI/Data') + '/memory.json',
      } : { Status: state.status.text, 'Default model': state.model?.name || 'Unconfigured' };
      const children = current.flatMap((group) => {
        const tone = tones[group.name];
        const children = rows.filter((row) => row.group === group).map((row) => ({ ...row, tone }));
        if (!children.length && (query || matches.length || (view.group && group.name !== view.group))) return [];
        return [{ id: 'group/' + group.name, title: group.name, tone, fields: { ...group.fields, Records: group.records.length }, children }];
      });
      const tree = window.d3.hierarchy({ id: view.scope, title: view.scope, tone: 'neutral', fields, children });
      nodes = [];
      tree.eachBefore((node) => nodes.push(node));
      const wires = svg('g', { 'aria-hidden': 'true' });
      edges = tree.links().map(({ source, target }) => {
        const edge = svg('path', { class: 'spatial-wire' + (target.data.error ? ' has-error' : ''), 'data-tone': target.data.tone });
        wires.append(edge);
        return [source, target, edge];
      });
      for (const node of nodes) {
        const data = node.data;
        node.shape = svg('g', {
          class: 'spatial-node ' + ['hub', 'branch', 'leaf'][node.depth] + (data.error ? ' has-error' : ''),
          role: 'button', 'aria-label': data.title, 'data-node': data.id, 'data-k': 'node-' + data.id, 'data-tone': data.tone,
        });
        node.rect = svg('rect', { y: -16, height: 32, rx: 10 });
        node.dot = svg('circle', { cy: 0, r: 3 });
        node.text = svg('text', { y: 4, dir: 'auto' }, data.title);
        node.shape.append(svg('title', {}, data.title), node.rect, node.dot, node.text);
        node.shape.addEventListener('click', () => { if (performance.now() - lastDrag > 160) select(node, true); });
        node.shape.addEventListener('keydown', (event) => {
          const index = nodes.indexOf(node);
          const other = { ArrowLeft: node.parent, ArrowRight: node.children?.[0], ArrowUp: nodes[index - 1], ArrowDown: nodes[index + 1], Home: nodes[0], End: nodes.at(-1) }[event.key];
          if (other || event.key === 'Enter' || event.key === ' ') {
            event.preventDefault(); event.stopPropagation(); select(other || node, true);
          }
        });
      }
      plot.replaceChildren(wires, ...nodes.map((node) => node.shape));
      measure();
      select(nodes.find((node) => node.data.id === view.selected) ?? tree);
    }
    function measure() {
      const current = stage.clientWidth;
      if (current) width = current;
      plot.setAttribute('viewBox', `0 0 ${width} ${height}`);
      for (const node of nodes) {
        const w = node.width = dim(node);
        node.rect.setAttribute('x', -w / 2);
        node.rect.setAttribute('width', w);
        node.dot.setAttribute('cx', 12 - w / 2);
        node.text.setAttribute('x', 22 - w / 2);
        const chars = Array.from(node.data.title);
        const visible = Math.max(7, Math.floor((w - 32) / 6.2));
        node.text.textContent = chars.length > visible ? chars.slice(0, visible - 1).join('') + '…' : node.data.title;
        node.text.removeAttribute('textLength');
        if (plot.isConnected && node.text.getComputedTextLength() > w - 31) {
          node.text.setAttribute('textLength', w - 31);
          node.text.setAttribute('lengthAdjust', 'spacingAndGlyphs');
        }
      }
      if (!nodes.length) return;
      layout(nodes[0]);
      position();
    }
    function zoom(factor) { camera.zoom = clamp(camera.zoom * factor, 0.62, 2.3); position(); }
    function move(dx, dy, pan) {
      if (view.flat || pan) {
        camera.x = clamp(camera.x + dx, -width, width);
        camera.y = clamp(camera.y + dy, -height, height);
      } else {
        camera.yaw = clamp(camera.yaw + dx * 0.008, -1.25, 1.25);
        camera.pitch = clamp(camera.pitch + dy * 0.005, -0.85, 0.85);
      }
      position();
    }
    plot.addEventListener('pointerdown', (event) => {
      if (event.button === 0) drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    });
    plot.addEventListener('pointermove', (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      if (!drag.moved) { plot.setPointerCapture(event.pointerId); stage.classList.add('dragging'); }
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: true };
      move(dx, dy, event.shiftKey);
    });
    const release = () => { if (drag?.moved) lastDrag = performance.now(); drag = null; stage.classList.remove('dragging'); };
    plot.addEventListener('pointerup', release);
    plot.addEventListener('pointercancel', release);
    plot.addEventListener('lostpointercapture', release);
    plot.addEventListener('pointerleave', () => { if (!drag?.moved) release(); });
    plot.addEventListener('wheel', (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoom(Math.exp(-event.deltaY * 0.003));
    }, { passive: false });
    plot.addEventListener('keydown', (event) => {
      const delta = { ArrowLeft: [-18, 0], ArrowRight: [18, 0], ArrowUp: [0, -18], ArrowDown: [0, 18] }[event.key];
      if (delta && event.target === plot) { event.preventDefault(); move(...delta, event.shiftKey); }
      if (['+', '=', '-', '0'].includes(event.key)) { event.preventDefault(); if (event.key === '0') reset(); else zoom(event.key === '-' ? 1 / 1.2 : 1.2); }
    });
    filter.addEventListener('input', () => { view.query = filter.value; view.page = 0; view.selected = ''; draw(); });
    category.addEventListener('change', () => { view.group = category.value; view.page = 0; view.selected = ''; reset(); draw(); });
    draw();
    // The panel can replace the map while its page is open. Measure once after attaching and on its own resizes.
    const observer = new ResizeObserver(() => { if (root.isConnected) measure(); else observer.disconnect(); });
    observer.observe(stage);
    return root;
  };
})();
