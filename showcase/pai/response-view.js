// Use the desktop reply parser and build only known elements. Model text never becomes HTML.
Companion.responseView = function responseView(text, open, copy) {
  const node = (tag, ...children) => {
    const element = document.createElement(tag);
    if (['p', 'li', 'th', 'td', 'h3', 'h4', 'h5', 'h6'].includes(tag)) element.dir = 'auto';
    element.append(...children.flat());
    return element;
  };
  function inline(spans) {
    return spans.map((s) => {
      if (s.t === 'text') return s.s;
      if (s.t === 'a') {
        const a = node('a', inline(s.c));
        a.href = s.href;
        a.addEventListener('click', (e) => {
          e.preventDefault();
          open(s.href);
        });
        return a;
      }
      return node(
        s.t === 'code' ? 'code' : s.t === 'b' ? 'strong' : s.t === 'i' ? 'em' : 's',
        s.c ? inline(s.c) : s.s,
      );
    });
  }
  function block(b) {
    if (b.t === 'hr') return node('hr');
    if (b.t === 'code') {
      const button = node('button', 'Copy');
      button.type = 'button';
      button.onclick = () => copy(b.s, button);
      const code = node('code', b.s);
      if (window.hljs && hljs.getLanguage(b.lang)) {
        code.className = 'language-' + b.lang;
        hljs.highlightElement(code);
      }
      return node('figure', node('figcaption', b.lang || 'Code', button), node('pre', code));
    }
    if (b.t === 'table') {
      const row = (cells, tag) =>
        node(
          'tr',
          cells.map((cell) => node(tag, inline(cell))),
        );
      const wrap = node(
        'div',
        node(
          'table',
          node('thead', row(b.head, 'th')),
          node(
            'tbody',
            b.rows.map((r) => row(r, 'td')),
          ),
        ),
      );
      wrap.className = 'table-wrap';
      return wrap;
    }
    if (b.t === 'ol' || b.t === 'ul') {
      const list = node(
        b.t,
        b.items.map((i) => node('li', inline(i.c), i.sub ? block(i.sub) : '')),
      );
      if (b.t === 'ol') list.start = b.start;
      return list;
    }
    if (b.t === 'quote') return node('blockquote', b.c.map(block));
    if (b.t === 'src') return node('p', node('strong', 'Sources '), inline(b.c));
    return node(b.t === 'h' ? 'h' + Math.min(b.level + 2, 6) : 'p', inline(b.c));
  }
  return node('div', Companion.md.blocks(text).map(block));
};
