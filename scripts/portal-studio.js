'use strict';
function studioViews({ api, button, el, title, content, notice, run, isActive }) {
  const clone = (x) => JSON.parse(JSON.stringify(x)),
    card = () => ({
      title: '',
      description: '',
      fields: [],
      author: '',
      footer: '',
      timestamp: false,
      color: '#19b5d4',
    }),
    blank = () => ({
      mode: 'container',
      content: '',
      cards: [card()],
      blocks: [],
      layout: [{ type: 'text', text: '## New panel\nWrite your message here.' }],
      buttons: [],
      tags: [],
    });
  let directory,
    assets = [],
    branding = {},
    name = '',
    revision = 0,
    doc = blank(),
    publications = [],
    dirty = false,
    selected = 0,
    cardIndex = 0,
    media = false,
    tab = 'design',
    drag = -1,
    previewOverride = null;
  let stage, inspector, outline, caption, saveBtn;
  const active = () => isActive('embedStudio');
  const opts = (pairs, v) => {
    const n = el('select');
    for (const [value, label] of pairs) {
      const o = el('option', label);
      o.value = value;
      n.append(o);
    }
    n.value = String(v ?? '');
    return n;
  };
  const field = (label, n) => {
    const l = el('label', label, 'studio-field');
    l.append(n);
    return l;
  };
  const input = (v = '', type = 'text') => {
    const n = el('input');
    n.type = type;
    n.value = v ?? '';
    return n;
  };
  function mark() {
    dirty = true;
    previewOverride = null;
    if (caption)
      caption.textContent = (revision ? 'Revision ' + revision : 'New draft') + ' · Unsaved changes';
    if (saveBtn) saveBtn.disabled = false;
    renderPreview();
  }
  const textEditor = (parent, label, obj, key, { type = 'text', optional = false, max } = {}) => {
    const n = type === 'textarea' ? el('textarea') : input('', type);
    n.value = obj[key] ?? '';
    if (max) n.maxLength = max;
    if (type === 'number') n.step = '1';
    n.oninput = () => {
      if (optional && !n.value) delete obj[key];
      else obj[key] = type === 'number' ? Number(n.value) : n.value;
      mark();
    };
    parent.append(field(label, n));
    return n;
  };
  function pick(parent, label, obj, key, values, onchange) {
    const n = opts(values, obj[key]);
    n.onchange = () => {
      obj[key] = n.value;
      onchange?.();
      mark();
    };
    parent.append(field(label, n));
    return n;
  }
  function toggle(parent, label, obj, key) {
    const n = el('input');
    n.type = 'checkbox';
    n.checked = !!obj[key];
    n.onchange = () => {
      obj[key] = n.checked;
      mark();
    };
    const l = el('label', null, 'studio-check');
    l.append(n, el('span', label));
    parent.append(l);
  }
  function roles(parent, obj, key = 'requiredRoles') {
    const n = input((obj[key] || []).join(', '));
    n.oninput = () => {
      obj[key] = n.value
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
      mark();
    };
    parent.append(field('Required Discord role IDs (any)', n));
  }
  function icon(key) {
    const im = el('img');
    im.src = '/assets/studio-emojis/' + (/^[a-zA-Z0-9_]{2,32}$/.test(key) ? key : 'info') + '.png';
    im.alt = '';
    im.className = 'studio-emoji';
    im.onerror = () => im.replaceWith(document.createTextNode('◇'));
    return im;
  }
  function section(heading) {
    const p = el('section', null, 'studio-section');
    p.append(el('h4', heading));
    return p;
  }
  function setState(data) {
    name = data.name;
    revision = data.revision;
    doc = clone(data.document);
    doc.layout ??= [];
    doc.blocks ??= [];
    doc.buttons ??= [];
    doc.tags ??= [];
    publications = data.publications ?? [];
    dirty = false;
    selected = 0;
    cardIndex = 0;
    previewOverride = null;
    tab = 'design';
    draw();
  }
  function discard() {
    return !dirty || confirm('Discard unsaved changes?');
  }
  async function loadTemplate(n) {
    if (!discard()) return;
    const d = await api('studioTemplate', { data: { name: n } });
    if (active()) setState(d);
  }
  function newTemplate() {
    if (!discard()) return;
    name = '';
    revision = 0;
    doc = blank();
    publications = [];
    dirty = true;
    selected = 0;
    cardIndex = 0;
    previewOverride = null;
    tab = 'design';
    draw();
  }
  function normalized() {
    return clone(doc);
  }
  async function save(asCopy = false) {
    let target = name;
    if (asCopy || !target) {
      target = prompt(
        'Template name (lowercase letters, numbers, hyphens or underscores)',
        asCopy ? name + '-copy' : '',
      );
      if (!target) return;
    }
    if (!/^[a-z0-9_-]{1,28}$/.test(target)) throw Error('Invalid template name');
    if (
      !confirm(
        'Save ' +
          target +
          ' as a new revision? Previously published interactive controls may require republishing.',
      )
    )
      return;
    const r = await api('studioSave', {
      data: { name: target, document: normalized(), expected: asCopy ? 0 : revision, confirm: true },
    });
    if (!active()) return;
    directory = await api('studioDirectory');
    const saved = await api('studioTemplate', { data: { name: target } });
    if (active()) {
      setState(saved);
      notice('Saved ' + target + ' · revision ' + r.revision);
    }
  }
  async function validate() {
    const r = await api('studioPreview', {
      data: { name: name || 'draft', document: normalized(), expected: revision },
    });
    if (!active()) return;
    previewOverride = r.preview;
    renderPreview();
    notice('Valid native Discord payload. Preview uses sample variables and disables actions.');
  }
  function download() {
    const u = URL.createObjectURL(
      new Blob([JSON.stringify(normalized(), null, 2)], { type: 'application/json' }),
    );
    const a = el('a');
    a.href = u;
    a.download = (name || 'stablecore-template') + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
  }
  function importFile(file) {
    return run(async () => {
      if (!file || !discard()) return;
      if (file.size > 500000) throw Error('JSON import limit is 500 KB');
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        throw Error('Import a StableCore template JSON object');
      const r = await api('studioPreview', { data: { name: 'import', document: parsed, expected: 0 } });
      if (!active()) return;
      doc = {
        ...blank(),
        ...parsed,
        layout: parsed.layout ?? [],
        blocks: parsed.blocks ?? [],
        buttons: parsed.buttons ?? [],
        tags: parsed.tags ?? [],
        cards: (parsed.cards ?? [{}]).map((c) => ({ ...card(), ...c, fields: c.fields ?? [] })),
      };
      name = '';
      revision = 0;
      publications = [];
      dirty = true;
      selected = 0;
      cardIndex = 0;
      previewOverride = r.preview;
      draw();
      notice('Imported as a new unsaved draft.');
    });
  }
  function switchMode() {
    if (
      !confirm(
        'Switch rendering mode? Conversion is lossy: dropdowns, extra images, separators, timestamps and classic metadata may be removed. Export JSON first if needed. Review before saving.',
      )
    )
      return;
    if (doc.mode === 'container') {
      if (doc.layout.length) {
        const text = doc.layout
          .filter((e) => e.type === 'text' || e.type === 'section')
          .map((e) => e.text)
          .join('\n\n');
        doc.cards = [
          {
            ...card(),
            color: doc.cards[0]?.color,
            description: text.slice(0, 4096),
            image: doc.layout.find((e) => e.type === 'image')?.url,
            thumbnail: doc.layout.find((e) => e.type === 'section')?.thumbnail,
          },
        ];
        doc.layout = [];
        doc.blocks = [];
      }
      doc.mode = 'classic';
      cardIndex = 0;
    } else {
      if (doc.cards.length > 1 && !confirm('Only the first classic card can be converted. Continue?')) return;
      doc.mode = 'container';
      doc.content = '';
      doc.cards = doc.cards.slice(0, 1);
      convertLegacy(false);
    }
    selected = 0;
    mark();
    drawDesign();
  }
  function convertLegacy(ask = true) {
    if (ask && !confirm('Convert the existing fixed-layout card to ordered Components V2 blocks?')) return;
    const c = doc.cards[0] || card(),
      arr = [];
    if (c.image) arr.push({ type: 'image', url: c.image, description: '' });
    let used = false;
    function addText(v) {
      if (!v) return;
      for (let i = 0; i < v.length; i += 1600) {
        const t = v.slice(i, i + 1600);
        if (!used && c.thumbnail) {
          arr.push({ type: 'section', text: t, thumbnail: c.thumbnail });
          used = true;
        } else arr.push({ type: 'text', text: t });
      }
    }
    [
      c.author,
      c.title ? '## ' + c.title : '',
      c.description,
      ...doc.blocks,
      ...(c.fields || []).map((f) => '**' + f.name + '**\n' + f.value),
      c.footer ? '-# ' + c.footer : '',
    ]
      .filter(Boolean)
      .forEach((v, i) => {
        if (i) arr.push({ type: 'separator', size: 'small', divider: true });
        addText(v);
      });
    for (let i = 0; i < doc.buttons.length; i += 5)
      arr.push({ type: 'buttons', ids: doc.buttons.slice(i, i + 5).map((b) => b.id) });
    doc.layout = arr.length ? arr : [{ type: 'text', text: 'New panel' }];
    doc.blocks = [];
    doc.cards = [{ ...card(), color: c.color }];
    selected = 0;
    mark();
    if (ask) drawDesign();
  }
  function newButton() {
    let i = 1;
    while (doc.buttons.some((b) => b.id === 'button-' + i)) i++;
    const b = {
      id: 'button-' + i,
      label: 'New button',
      style: 'secondary',
      action: 'reply',
      value: name || 'welcome',
      requiredRoles: [],
      cooldown: 3,
      once: false,
      disabled: false,
      confirm: false,
    };
    doc.buttons.push(b);
    return b;
  }
  function addBlock(kind) {
    if (doc.layout.length >= 25) throw Error('Maximum 25 layout elements');
    let x;
    if (kind === 'text') x = { type: 'text', text: 'New text' };
    if (kind === 'separator') x = { type: 'separator', size: 'small', divider: true };
    if (kind === 'image')
      x = { type: 'image', url: assets.find((a) => a.kind === 'banner')?.url || '', description: '' };
    if (kind === 'section')
      x = {
        type: 'section',
        text: 'Text with thumbnail',
        thumbnail: assets.find((a) => a.kind === 'thumbnail')?.url || '',
      };
    if (kind === 'buttons') {
      if (doc.buttons.length >= directory.maxButtons) throw Error('Button limit reached');
      x = { type: 'buttons', ids: [newButton().id] };
    }
    if (kind === 'select') {
      let n = 1;
      while (doc.layout.some((e) => e.type === 'select' && e.id === 'menu-' + n)) n++;
      x = {
        type: 'select',
        id: 'menu-' + n,
        placeholder: 'Choose an option',
        options: [{ label: 'View information', target: name || 'welcome', description: '' }],
        requiredRoles: [],
        cooldown: 3,
      };
    }
    doc.layout.push(x);
    selected = doc.layout.length - 1;
    mark();
    drawDesign();
  }
  function reorder(from, to) {
    if (from < 0 || to < 0 || from >= doc.layout.length || to >= doc.layout.length || from === to) return;
    doc.layout.splice(to, 0, doc.layout.splice(from, 1)[0]);
    selected = to;
    mark();
    drawDesign();
  }
  function removeBlock(i) {
    if (doc.layout.length === 1) {
      notice('Keep at least one layout element.');
      return;
    }
    const x = doc.layout[i];
    if (x.type === 'buttons') doc.buttons = doc.buttons.filter((b) => !x.ids.includes(b.id));
    doc.layout.splice(i, 1);
    selected = Math.max(0, Math.min(i, doc.layout.length - 1));
    mark();
    drawDesign();
  }
  function emojiPicker(parent, obj, key, isText = false) {
    const wrap = el('div', null, 'studio-emoji-picker'),
      search = input(),
      list = el('div', null, 'studio-emoji-grid');
    search.placeholder = 'Search pixel emoji';
    function drawList() {
      list.replaceChildren();
      const q = search.value.toLowerCase();
      for (const e of directory.emojis.filter((e) => e.key.includes(q)).slice(0, 80)) {
        const b = button('', async () => {
          if (isText) obj[key] = (obj[key] || '') + ' {emoji:' + e.key + '}';
          else obj[key] = e.key;
          mark();
          drawInspector();
        });
        b.title = e.key + ' · ' + (e.uploaded ? 'Application emoji' : 'Fallback or guild override');
        b.setAttribute('aria-label', e.key);
        b.append(icon(e.key));
        list.append(b);
      }
    }
    search.oninput = drawList;
    drawList();
    wrap.append(search, list);
    if (!isText) {
      const clear = button('Clear emoji', async () => {
        delete obj[key];
        mark();
        drawInspector();
      });
      wrap.append(clear);
    }
    parent.append(wrap);
  }
  function mediaPicker(parent, obj, key) {
    const mediaSelect = opts(
      [
        ['', 'Choose a linked asset'],
        ...assets.map((a) => [a.url, a.name + ' · ' + a.kind]),
        ...(branding.banner ? [[branding.banner, 'Configured server banner']] : []),
        ...(branding.icon ? [[branding.icon, 'Configured server icon']] : []),
      ],
      '',
    );
    mediaSelect.onchange = () => {
      if (mediaSelect.value) obj[key] = mediaSelect.value;
      mark();
      drawInspector();
    };
    parent.append(field('Insert linked asset', mediaSelect));
    textEditor(parent, 'HTTPS image URL', obj, key, { max: 2048, optional: false });
  }
  function buttonEditor(parent, b, onRemove) {
    const p = section(b.label || 'Button');
    textEditor(p, 'Button label', b, 'label', { max: 80 });
    const idField = input(b.id);
    idField.onchange = () => {
      const old = b.id;
      if (
        !/^[a-z0-9_-]{1,28}$/.test(idField.value) ||
        doc.buttons.some((x) => x !== b && x.id === idField.value)
      ) {
        notice('Invalid or duplicate button ID');
        idField.value = old;
        return;
      }
      b.id = idField.value;
      for (const e of doc.layout) if (e.type === 'buttons') e.ids = e.ids.map((x) => (x === old ? b.id : x));
      mark();
      drawInspector();
    };
    p.append(field('Persistent button ID', idField));
    pick(
      p,
      'Action',
      b,
      'action',
      [
        'link',
        'reply',
        'role_add',
        'role_remove',
        'role_toggle',
        'form',
        'help',
        'ticket',
        'verify',
        ...(b.action === 'application' ? ['application'] : []),
      ].map((x) => [x, x]),
      () => {
        b.style = b.action === 'link' ? 'link' : 'secondary';
        drawInspector();
      },
    );
    pick(
      p,
      'Style',
      b,
      'style',
      (b.action === 'link' ? ['link'] : ['primary', 'secondary', 'success', 'danger']).map((x) => [x, x]),
    );
    textEditor(
      p,
      b.action === 'link' ? 'Destination URL' : 'Action target (template, form, role ID, category)',
      b,
      'value',
      { max: 2048 },
    );
    textEditor(p, 'Emoji key', b, 'emoji', { optional: true, max: 32 });
    emojiPicker(p, b, 'emoji');
    roles(p, b);
    textEditor(p, 'Cooldown seconds', b, 'cooldown', { type: 'number' });
    for (const k of ['once', 'disabled', 'confirm']) toggle(p, k, b, k);
    p.append(
      button('Remove button', async () => {
        onRemove();
        mark();
        drawDesign();
      }),
    );
    parent.append(p);
  }
  function drawInspector() {
    inspector.replaceChildren(el('h3', 'Properties'));
    if (doc.mode === 'classic' || !doc.layout.length) {
      const c = doc.cards[cardIndex] || doc.cards[0];
      if (!c) return;
      const fields = section('Card properties');
      for (const k of ['title', 'description', 'author', 'footer'])
        textEditor(fields, k, c, k, { type: k === 'description' || k === 'footer' ? 'textarea' : 'text' });
      textEditor(fields, 'Color', c, 'color', { optional: true });
      toggle(fields, 'Timestamp', c, 'timestamp');
      for (const k of ['image', 'thumbnail', 'authorIcon', 'footerIcon', 'authorUrl'])
        textEditor(fields, k, c, k, { optional: true });
      inspector.append(fields);
      const fs = section('Fields');
      for (const f of c.fields) {
        const row = section('Field');
        textEditor(row, 'Name', f, 'name');
        textEditor(row, 'Value', f, 'value', { type: 'textarea' });
        toggle(row, 'Inline', f, 'inline');
        row.append(
          button('Remove field', async () => {
            c.fields = c.fields.filter((x) => x !== f);
            mark();
            drawInspector();
          }),
        );
        fs.append(row);
      }
      fs.append(
        button('Add field', async () => {
          if (c.fields.length >= 25) throw Error('Field limit reached');
          c.fields.push({ name: 'Field', value: 'Value', inline: false });
          mark();
          drawInspector();
        }),
      );
      inspector.append(fs);
      if (doc.mode === 'classic')
        textEditor(inspector, 'Message content', doc, 'content', { type: 'textarea' });
      else {
        const block = section('Legacy text blocks');
        doc.blocks.forEach((v, i) => {
          const n = el('textarea');
          n.value = v;
          n.oninput = () => {
            doc.blocks[i] = n.value;
            mark();
          };
          block.append(n);
        });
        inspector.append(block);
      }
      for (const b of doc.buttons)
        buttonEditor(inspector, b, () => {
          doc.buttons = doc.buttons.filter((x) => x !== b);
        });
      inspector.append(
        button('Add button', async () => {
          if (doc.buttons.length >= directory.maxButtons) throw Error('Button limit reached');
          newButton();
          mark();
          drawInspector();
        }),
      );
      return;
    }
    const selectedBlock = doc.layout[selected];
    const color = section('Panel accent');
    textEditor(color, 'Hex color', doc.cards[0], 'color', { optional: true });
    inspector.append(color);
    if (!selectedBlock) {
      inspector.append(el('p', 'Add an element to start.', 'sc-muted'));
      return;
    }
    const x = selectedBlock,
      p = section(x.type === 'section' ? 'Text with thumbnail' : x.type);
    if (x.type === 'text' || x.type === 'section') {
      textEditor(p, 'Discord Markdown / variables', x, 'text', { type: 'textarea', max: 1600 });
      emojiPicker(p, x, 'text', true);
      if (x.type === 'section') mediaPicker(p, x, 'thumbnail');
    }
    if (x.type === 'image') {
      mediaPicker(p, x, 'url');
      textEditor(p, 'Image description', x, 'description', { max: 256 });
    }
    if (x.type === 'separator') {
      pick(p, 'Spacing', x, 'size', [
        ['small', 'Small'],
        ['large', 'Large'],
      ]);
      toggle(p, 'Visible divider', x, 'divider');
    }
    if (x.type === 'buttons') {
      for (const id of x.ids) {
        const b = doc.buttons.find((b) => b.id === id);
        if (b)
          buttonEditor(p, b, () => {
            x.ids = x.ids.filter((y) => y !== b.id);
            doc.buttons = doc.buttons.filter((y) => y !== b);
            if (!x.ids.length) {
              if (doc.layout.length === 1) doc.layout[0] = { type: 'text', text: 'New panel' };
              else doc.layout.splice(selected, 1);
              selected = Math.min(selected, doc.layout.length - 1);
            }
          });
      }
      p.append(
        button('Add button to row', async () => {
          if (x.ids.length >= 5 || doc.buttons.length >= directory.maxButtons)
            throw Error('Button limit reached');
          x.ids.push(newButton().id);
          mark();
          drawInspector();
        }),
      );
    }
    if (x.type === 'select') {
      textEditor(p, 'Menu ID', x, 'id', { max: 28 });
      textEditor(p, 'Placeholder', x, 'placeholder', { max: 150 });
      roles(p, x);
      textEditor(p, 'Cooldown seconds', x, 'cooldown', { type: 'number' });
      for (const o of x.options) {
        const option = section('Option');
        textEditor(option, 'Label', o, 'label');
        textEditor(option, 'Reply template name', o, 'target');
        textEditor(option, 'Description', o, 'description');
        textEditor(option, 'Emoji key', o, 'emoji', { optional: true });
        emojiPicker(option, o, 'emoji');
        option.append(
          button('Remove option', async () => {
            x.options = x.options.filter((y) => y !== o);
            mark();
            drawInspector();
          }),
        );
        p.append(option);
      }
      p.append(
        button('Add option', async () => {
          if (x.options.length >= 25) throw Error('Option limit reached');
          x.options.push({ label: 'New option', target: 'welcome', description: '' });
          mark();
          drawInspector();
        }),
      );
    }
    inspector.append(p);
  }
  // Safe local Markdown approximation. No innerHTML or executable imported content.
  function markdown(text) {
    const box = el('div', null, 'studio-md');
    let fenced = false;
    for (const line of String(text || '').split('\n')) {
      if (line.startsWith('```')) {
        fenced = !fenced;
        continue;
      }
      let tag = 'p',
        value = line;
      if (fenced) tag = 'pre';
      else if (line.startsWith('## ')) {
        tag = 'h3';
        value = line.slice(3);
      } else if (line.startsWith('# ')) {
        tag = 'h2';
        value = line.slice(2);
      } else if (line.startsWith('-# ')) {
        tag = 'small';
        value = line.slice(3);
      } else if (line.startsWith('> ')) {
        tag = 'blockquote';
        value = line.slice(2);
      }
      const n = el(tag);
      for (const piece of value.split(/(\{emoji:[A-Za-z0-9_]+\}|\*\*[^*]+\*\*|`[^`]+`)/g)) {
        if (piece.startsWith('{emoji:')) n.append(icon(piece.slice(7, -1)));
        else if (piece.startsWith('**') && piece.endsWith('**')) n.append(el('strong', piece.slice(2, -2)));
        else if (piece.startsWith('`') && piece.endsWith('`')) n.append(el('code', piece.slice(1, -1)));
        else n.append(document.createTextNode(piece));
      }
      box.append(n);
    }
    return box;
  }
  function picture(url, cls = 'studio-image') {
    const wrap = el('div', null, cls);
    if (media) {
      try {
        const u = new URL(url);
        if (u.protocol === 'https:' && !u.username && !u.password) {
          const img = el('img');
          img.src = u.href;
          img.referrerPolicy = 'no-referrer';
          img.alt = 'Image preview';
          img.onerror = () => wrap.replaceChildren(el('small', 'Image unavailable'));
          wrap.append(img);
          return wrap;
        }
      } catch { /* Invalid URL: retain placeholder. */ }
    }
    wrap.append(el('span', url ? 'Image preview disabled' : 'Choose an image URL', 'sc-muted'));
    return wrap;
  }
  function chooseBlock(node, i) {
    node.classList.add('studio-preview-element');
    if (i === selected) node.classList.add('selected');
    node.onclick = () => {
      selected = i;
      drawDesign();
    };
    return node;
  }
  function renderPreview() {
    if (!stage) return;
    stage.replaceChildren();
    const head = el('div', null, 'studio-message-head'),
      logo = el('img');
    logo.src = '/assets/brand/logo.png';
    logo.alt = '';
    head.append(
      logo,
      el('strong', 'StableCore'),
      el('span', 'APP', 'studio-app-tag'),
      el('small', 'Preview', 'sc-muted'),
    );
    stage.append(head);
    const container = el('div', null, 'studio-preview');
    const color = doc.cards[0]?.color;
    if (/^#[a-fA-F0-9]{6}$/.test(color || '')) container.style.borderLeftColor = color;
    stage.append(container);
    const previewButton = (b) => {
      const n = el('span', b.label, 'studio-preview-button ' + b.style);
      if (b.emoji) n.prepend(icon(b.emoji));
      return n;
    };
    if (doc.mode === 'container' && doc.layout.length) {
      doc.layout.forEach((x, i) => {
        let n = el('div');
        if (x.type === 'text') n.append(markdown(x.text));
        if (x.type === 'section') {
          n.className = 'studio-preview-section';
          n.append(markdown(x.text), picture(x.thumbnail, 'studio-thumbnail'));
        }
        if (x.type === 'separator') {
          n.className = 'studio-separator ' + x.size;
          if (x.divider) n.append(el('hr'));
        }
        if (x.type === 'image') n.append(picture(x.url));
        if (x.type === 'buttons') {
          n.className = 'studio-preview-buttons';
          for (const id of x.ids) {
            const b = doc.buttons.find((x) => x.id === id);
            if (b) n.append(previewButton(b));
          }
        }
        if (x.type === 'select') {
          const select = opts([['', x.placeholder], ...x.options.map((o, i) => [String(i), o.label])], '');
          select.onclick = (e) => e.stopPropagation();
          select.onchange = () => notice('Preview only; no Discord action was executed.');
          n.append(select);
        }
        container.append(chooseBlock(n, i));
      });
    } else {
      if (doc.content) container.append(markdown(doc.content));
      for (const c of doc.cards) {
        const n = el('div', null, 'studio-card-preview');
        if (c.image && doc.mode === 'container') n.append(picture(c.image));
        if (c.author) n.append(el('small', c.author));
        if (c.title) n.append(el('h3', c.title));
        if (c.thumbnail) {
          const row = el('div', null, 'studio-preview-section');
          row.append(markdown(c.description), picture(c.thumbnail, 'studio-thumbnail'));
          n.append(row);
        } else n.append(markdown(c.description));
        if (doc.mode === 'container') for (const b of doc.blocks) n.append(markdown(b));
        for (const f of c.fields) n.append(el('strong', f.name), markdown(f.value));
        if (c.image && doc.mode === 'classic') n.append(picture(c.image));
        if (c.footer) n.append(el('small', c.footer));
        container.append(n);
      }
      const row = el('div', null, 'studio-preview-buttons');
      doc.buttons.forEach((b) => row.append(previewButton(b)));
      container.append(row);
    }
    if (previewOverride) {
      const details = el('details', null, 'studio-section');
      details.append(
        el('summary', 'Validated native Discord payload'),
        el('pre', JSON.stringify(previewOverride, null, 2)),
      );
      stage.append(details);
    }
  }
  function drawDesign() {
    if (!outline || !active()) return;
    outline.replaceChildren(el('h3', doc.mode === 'container' ? 'Elements' : 'Embed cards'));
    if (doc.mode === 'container' && doc.layout.length) {
      for (let i = 0; i < doc.layout.length; i++) {
        const x = doc.layout[i],
          row = el('div', null, 'studio-layer' + (selected === i ? ' selected' : ''));
        row.draggable = true;
        row.ondragstart = (e) => {
          drag = i;
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', String(i));
        };
        row.ondragover = (e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
        };
        row.ondrop = (e) => {
          e.preventDefault();
          if (drag >= 0) reorder(drag, i);
          drag = -1;
        };
        row.ondragend = () => {
          drag = -1;
        };
        const text = button('⠿ ' + x.type, async () => {
          selected = i;
          drawDesign();
        });
        const up = button('↑', async () => reorder(i, i - 1)),
          down = button('↓', async () => reorder(i, i + 1)),
          remove = button('×', async () => removeBlock(i));
        up.disabled = i === 0;
        down.disabled = i === doc.layout.length - 1;
        up.setAttribute('aria-label', 'Move up');
        down.setAttribute('aria-label', 'Move down');
        remove.setAttribute('aria-label', 'Remove element');
        row.append(text, up, down, remove);
        outline.append(row);
      }
      const add = el('div', null, 'studio-add');
      for (const [kind, label] of [
        ['text', 'Text'],
        ['separator', 'Separator'],
        ['image', 'Image'],
        ['section', 'Thumbnail section'],
        ['buttons', 'Button row'],
        ['select', 'Dropdown'],
      ])
        add.append(button('+ ' + label, async () => addBlock(kind)));
      outline.append(add);
    } else {
      if (doc.mode === 'container')
        outline.append(button('Convert to ordered V2', async () => convertLegacy()));
      else {
        doc.cards.forEach((c, i) =>
          outline.append(
            button(c.title || 'Card ' + (i + 1), async () => {
              cardIndex = i;
              drawDesign();
            }),
          ),
        );
        outline.append(
          button('+ Add card', async () => {
            if (doc.cards.length >= 10) throw Error('Card limit reached');
            doc.cards.push(card());
            cardIndex = doc.cards.length - 1;
            mark();
            drawDesign();
          }),
        );
        if (doc.cards.length > 1)
          outline.append(
            button('Remove selected card', async () => {
              doc.cards.splice(cardIndex, 1);
              cardIndex = 0;
              mark();
              drawDesign();
            }),
          );
      }
    }
    drawInspector();
    renderPreview();
  }
  async function history(parent, page = 1) {
    if (!revision) {
      parent.append(el('p', 'Save a template to create revision history.'));
      return;
    }
    const d = await api('studioHistory', { data: { name }, page });
    if (!active() || !parent.isConnected) return;
    parent.replaceChildren(el('h3', 'Revision history'));
    for (const r of d.rows) {
      const row = el('div', null, 'sc-row');
      row.append(
        el(
          'span',
          'Revision ' + r.revision + ' · ' + new Date(r.created_at).toLocaleString() + ' · ' + r.actor_id,
        ),
        button('Restore', async () => {
          if (!discard() || !confirm('Restore revision ' + r.revision + ' as a new revision?')) return;
          await api('studioRestore', {
            data: { name, expected: revision, revision: r.revision, confirm: true },
          });
          setState(await api('studioTemplate', { data: { name } }));
          notice('Previous revision restored. Republish affected messages.');
        }),
      );
      parent.append(row);
    }
    const prev = button('Previous', () => history(parent, page - 1)),
      next = button('Next', () => history(parent, page + 1));
    prev.disabled = page === 1;
    next.disabled = !d.hasMore;
    parent.append(prev, next);
  }
  function publish(parent) {
    parent.append(
      el('h3', 'Discord publications'),
      el(
        'p',
        'Publish a saved revision or explicitly update an existing tracked bot message. Saving does not silently replace public panels.',
        'sc-muted',
      ),
    );
    if (!revision || dirty) {
      parent.append(el('p', 'Save the current draft before publishing.'));
      return;
    }
    if (!directory.canSend) {
      parent.append(el('p', 'Publishing permission is not available.'));
      return;
    }
    const ch = opts([['', 'Choose channel'], ...directory.channels.map((c) => [c.id, '#' + c.name])], '');
    parent.append(
      field('Discord channel', ch),
      button('Publish new message', async () => {
        if (!ch.value) throw Error('Choose a channel');
        if (!confirm('Publish this revision to the selected Discord channel?')) return;
        const r = await api('studioPublish', {
          data: { name, expected: revision, channelId: ch.value, confirm: true },
        });
        const saved = await api('studioTemplate', { data: { name } });
        publications = saved.publications;
        parent.replaceChildren();
        publish(parent);
        notice('Published message ' + r.messageId);
      }),
    );
    for (const p of publications) {
      const r = el('div', null, 'sc-row');
      r.append(
        el('span', p.channel_id + ' · ' + p.message_id + ' · revision ' + p.revision),
        button('Update message', async () => {
          if (!confirm('Replace this tracked message with the current saved revision?')) return;
          await api('studioPublish', {
            data: {
              name,
              expected: revision,
              channelId: p.channel_id,
              messageId: p.message_id,
              confirm: true,
            },
          });
          publications = (await api('studioTemplate', { data: { name } })).publications;
          parent.replaceChildren();
          publish(parent);
          notice('Tracked message updated.');
        }),
      );
      parent.append(r);
    }
  }
  async function drawAssets(parent) {
    parent.replaceChildren(
      el('h3', 'Linked asset library'),
      el(
        'p',
        'Save HTTPS image URLs for reuse. Files remain at their original host; use stable URLs, not expiring attachments.',
        'sc-muted',
      ),
    );
    const f = el('form'),
      n = input(),
      url = input(),
      kind = opts(
        ['banner', 'image', 'thumbnail'].map((x) => [x, x]),
        'image',
      ),
      desc = input();
    f.append(
      field('Asset name', n),
      field('HTTPS URL', url),
      field('Type', kind),
      field('Description', desc),
      el('button', 'Save asset'),
    );
    f.onsubmit = (e) => {
      e.preventDefault();
      run(async () => {
        if (!confirm('Save this linked asset?')) return;
        await api('studioAssetWrite', {
          data: {
            kind: 'save',
            name: n.value,
            url: url.value,
            assetType: kind.value,
            description: desc.value,
            confirm: true,
          },
        });
        const d = await api('studioAssets');
        assets = d.rows;
        branding = d.branding;
        await drawAssets(parent);
      });
    };
    parent.append(f);
    for (const a of assets) {
      const row = el('div', null, 'sc-row');
      row.append(
        el('span', a.name + ' · ' + a.kind),
        button('Remove asset', async () => {
          if (!confirm('Remove the library pointer? Existing templates retain its URL.')) return;
          await api('studioAssetWrite', { data: { kind: 'remove', name: a.name, confirm: true } });
          assets = (await api('studioAssets')).rows;
          await drawAssets(parent);
        }),
      );
      parent.append(row);
    }
    const e = section('Registered pixel emoji keys');
    for (const x of directory.emojis) {
      const r = el('span', null, 'studio-emoji-chip');
      r.append(icon(x.key), el('small', x.key));
      e.append(r);
    }
    parent.append(e);
  }
  async function logBindings(parent) {
    parent.replaceChildren(
      el('h3', 'Feature log styling'),
      el(
        'p',
        'Bind a saved template containing {body} to a specific log event. Actual log details remain in the log store; buttons and menus are stripped. Existing configured role pings take precedence.',
        'sc-muted',
      ),
    );
    if (!directory.canLogs) {
      parent.append(el('p', 'Log administration permission required.'));
      return;
    }
    const d = await api('studioLogBindings');
    if (!active() || !parent.isConnected) return;
    const search = input(),
      area = el('div');
    search.placeholder = 'Search log event';
    function show() {
      area.replaceChildren();
      for (const event of d.events.filter((e) => e.id.includes(search.value.toLowerCase())).slice(0, 100)) {
        const row = el('div', null, 'sc-row'),
          select = opts(
            [['', 'Inherit existing defaults'], ...directory.items.map((x) => [x.name, x.name])],
            event.template ?? '',
          );
        row.append(
          el('span', event.id + (event.hasPing ? ' · role ping configured' : '')),
          select,
          button('Apply', async () => {
            if (!confirm('Change the presentation for ' + event.id + '?')) return;
            await api('studioLogBind', {
              data: { event: event.id, name: select.value || null, confirm: true },
            });
            await logBindings(parent);
            notice('Log template binding saved.');
          }),
        );
        area.append(row);
      }
    }
    search.oninput = show;
    parent.append(search, area);
    show();
  }
  function draw() {
    if (!active()) return;
    title('Embed Studio');
    const workspace = el('div', null, 'studio-workspace'),
      library = el('aside', null, 'studio-library'),
      main = el('div', null, 'studio-main');
    workspace.append(library, main);
    content.append(workspace);
    library.append(
      el('h3', 'Templates'),
      button('+ New template', async () => newTemplate()),
    );
    const search = input(),
      list = el('div');
    search.placeholder = 'Search templates';
    function renderList() {
      list.replaceChildren();
      for (const x of directory.items.filter((x) => x.name.includes(search.value.toLowerCase()))) {
        const b = button(x.name + ' · v' + x.revision, () => loadTemplate(x.name));
        if (name === x.name) b.classList.add('selected');
        list.append(b);
      }
    }
    search.oninput = renderList;
    renderList();
    library.append(search, list);
    const toolbar = el('div', null, 'studio-toolbar'),
      head = el('div');
    head.append(el('h2', name || 'Untitled template'));
    caption = el(
      'p',
      (revision ? 'Revision ' + revision : 'New draft') + (dirty ? ' · Unsaved changes' : ''),
      'sc-muted',
    );
    head.append(caption);
    toolbar.append(head);
    const buttons = el('div', null, 'studio-toolbar-actions');
    saveBtn = button('Save revision', () => save());
    saveBtn.classList.add('studio-primary');
    buttons.append(
      saveBtn,
      button('Save as…', () => save(true)),
      button('Validate', validate),
      button('Export JSON', async () => download()),
    );
    const file = input('', 'file');
    file.accept = '.json,application/json';
    file.hidden = true;
    file.onchange = () => importFile(file.files[0]);
    buttons.append(
      button('Import JSON', async () => file.click()),
      file,
    );
    if (revision)
      buttons.append(
        button('Delete template', async () => {
          if (!confirm('Delete template? Existing posts remain, and this name stays reserved.')) return;
          await api('studioDelete', { data: { name, expected: revision, confirm: true } });
          directory = await api('studioDirectory');
          dirty = false;
          newTemplate();
        }),
      );
    toolbar.append(buttons);
    main.append(toolbar);
    const tabs = el('div', null, 'studio-tabs');
    for (const [key, label] of [
      ['design', 'Design'],
      ['publish', 'Publish'],
      ['history', 'History'],
      ['assets', 'Assets & emojis'],
      ['logs', 'Log bindings'],
    ]) {
      const b = button(label, async () => {
        tab = key;
        draw();
      });
      if (tab === key) b.classList.add('selected');
      tabs.append(b);
    }
    main.append(tabs);
    if (tab === 'design') {
      const modes = el('div', null, 'studio-mode');
      modes.append(
        el('span', doc.mode === 'container' ? 'Components V2' : 'Classic embed'),
        button('Switch mode', async () => switchMode()),
      );
      const imgCheck = el('input');
      imgCheck.type = 'checkbox';
      imgCheck.checked = media;
      imgCheck.onchange = () => {
        media = imgCheck.checked;
        renderPreview();
      };
      const l = el('label', null, 'studio-check');
      l.append(imgCheck, el('span', 'Load external images'));
      modes.append(l);
      main.append(modes);
      const grid = el('div', null, 'studio-designer');
      outline = el('div', null, 'studio-outline');
      stage = el('div', null, 'studio-stage');
      inspector = el('div', null, 'studio-inspector');
      grid.append(outline, stage, inspector);
      main.append(grid);
      drawDesign();
    } else {
      const area = el('section', null, 'sc-panel');
      main.append(area);
      if (tab === 'publish') publish(area);
      if (tab === 'history') run(() => history(area));
      if (tab === 'assets') run(() => drawAssets(area));
      if (tab === 'logs') run(() => logBindings(area));
    }
  }
  async function embedStudio() {
    title('Embed Studio');
    const [d, a] = await Promise.all([api('studioDirectory'), api('studioAssets')]);
    if (!active()) return;
    directory = d;
    assets = a.rows;
    branding = a.branding;
    draw();
  }
  return { embedStudio };
}
