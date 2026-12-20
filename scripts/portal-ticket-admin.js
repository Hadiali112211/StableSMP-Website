'use strict';
function ticketAdminViews({ api, button, el, title, content, notice, run, isActive, goTo, canOpen }) {
  const panel = (name, desc) => {
    const p = el('section', null, 'sc-panel');
    p.append(el('h3', name));
    if (desc) p.append(el('p', desc, 'sc-muted'));
    return p;
  };
  const field = (name, node) => {
    const l = el('label', name);
    l.append(node);
    return l;
  };
  const input = (v = '', type = 'text') => {
    const n = el('input');
    n.type = type;
    n.value = v ?? '';
    if (type === 'number') n.step = 'any';
    return n;
  };
  const select = (values, v) => {
    const n = el('select');
    for (const x of values) {
      const o = el('option', x);
      o.value = x;
      n.append(o);
    }
    n.value = String(v);
    return n;
  };
  function control(v, options) {
    if (options) return { node: select(options, v), read: (n) => n.value };
    if (typeof v === 'boolean')
      return { node: select(['true', 'false'], v), read: (n) => n.value === 'true' };
    if (typeof v === 'number')
      return {
        node: input(v, 'number'),
        read: (n) => {
          if (n.value === '') throw Error('Number required');
          return Number(n.value);
        },
      };
    return { node: input(v), read: (n) => n.value };
  }
  function editor(parent, values, options = {}) {
    const items = [];
    for (const [k, v] of Object.entries(values)) {
      const c = control(v, options[k]);
      parent.append(field(k, c.node));
      items.push([k, c]);
    }
    return () => Object.fromEntries(items.map(([k, c]) => [k, c.read(c.node)]));
  }
  function submit(f, label, fn) {
    const b = el('button', label);
    b.type = 'submit';
    f.append(b);
    f.onsubmit = (e) => {
      e.preventDefault();
      run(async () => {
        b.disabled = true;
        try {
          await fn();
        } finally {
          b.disabled = false;
        }
      });
    };
  }
  async function ticketSettings() {
    title('Ticket settings');
    const logs = el('div', null, 'sc-actions');
    if (canOpen('logs')) logs.append(button('Ticket logs', () => goTo('logs', 'tickets.manage')));
    if (canOpen('logRouting')) logs.append(button('Ticket log routing', () => goTo('logRouting', 'tickets')));
    content.append(logs);
    const d = await api('ticketSettings');
    if (!isActive('ticketSettings')) return;
    const p = panel(
        'Lifecycle and AI',
        'The Discord bot uses these same settings. Review private transcript channel ACLs. External AI providers receive question text and retrieved knowledge; credentials and source crawling remain configured outside this page.',
      ),
      f = el('form'),
      { ai, ...rest } = d.settings,
      read = editor(f, rest);
    f.append(el('h4', 'AI assistant'));
    const aiForm = el('div'),
      readAI = editor(aiForm, ai, { provider: ['retrieval', 'openai', 'anthropic'] });
    if (!d.canAI) for (const n of aiForm.querySelectorAll('input,select')) n.disabled = true;
    f.append(aiForm);
    submit(f, 'Save ticket settings', async () => {
      const value = { ...read(), ai: readAI() };
      if (
        !confirm(
          'Apply these settings? Reduced retention may permanently remove older archived conversations.',
        )
      )
        return;
      await api('ticketSettingsWrite', {
        data: { kind: 'settings', expected: d.settings, value, confirm: true },
      });
      await ticketSettings();
      notice('Ticket settings saved.');
    });
    p.append(f);
    content.append(p);
    const categories = panel(
      'Support categories',
      'Customize ticket title, opening form, priority, staff role IDs, parent channel and AI usage. Existing tickets retain their category snapshot; changes affect newly opened tickets.',
    );
    const blank = {
      title: 'New category',
      description: 'How can we help?',
      emoji: 'tickets',
      parentId: '',
      staffRoles: [],
      questions: [{ id: 'reason', label: 'How can we help?', required: true, max: 500 }],
      priority: 'normal',
      maxOpen: 1,
      ai: false,
      name: 'ticket-{id}',
      open: false,
    };
    function category(id, c, isNew = false) {
      const box = el('details', null, 'sc-setting-card');
      box.append(el('summary', isNew ? 'Add category' : c.title + ' · ' + (c.open ? 'Open' : 'Closed')));
      const form = el('form'),
        idInput = input(id);
      idInput.disabled = !isNew;
      if (isNew) form.append(field('Category key (lowercase)', idInput));
      const { staffRoles, questions, ...basic } = c,
        read = editor(form, basic, { priority: ['low', 'normal', 'high', 'urgent'] }),
        roles = input(staffRoles.join(', ')),
        qArea = el('div');
      form.append(
        field('Staff Discord role IDs (comma-separated)', roles),
        el('h4', 'Ticket form questions'),
        qArea,
      );
      function addQuestion(q) {
        const row = el('div', null, 'sc-setting-card'),
          id = input(q.id),
          label = input(q.label),
          required = select(['true', 'false'], q.required),
          max = input(q.max, 'number');
        row.append(
          field('Question ID', id),
          field('Label', label),
          field('Required', required),
          field('Maximum length', max),
          button('Remove question', async () => row.remove()),
        );
        qArea.append(row);
        row.read = () => ({
          id: id.value.trim(),
          label: label.value,
          required: required.value === 'true',
          max: Number(max.value),
        });
      }
      questions.forEach(addQuestion);
      form.append(
        button('Add question', async () => {
          if (qArea.children.length >= 5) throw Error('Discord supports at most five form questions');
          addQuestion({ id: '', label: '', required: true, max: 500 });
        }),
      );
      submit(form, 'Save category', async () => {
        const value = {
          ...read(),
          staffRoles: roles.value
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
          questions: [...qArea.children].map((x) => x.read()),
        };
        if (!confirm('Save this category for future tickets?')) return;
        await api('ticketSettingsWrite', {
          data: {
            kind: 'category',
            key: idInput.value.trim(),
            expected: isNew ? null : c,
            value,
            confirm: true,
          },
        });
        await ticketSettings();
        notice('Category saved.');
      });
      box.append(form);
      categories.append(box);
    }
    Object.entries(d.categories).forEach(([id, c]) => category(id, c));
    category('', blank, true);
    content.append(categories);
    if (d.canAI) {
      const area = panel(
        'AI knowledge base',
        'Manual FAQs are shared with Discord. Imported website passages must be managed via the existing knowledge reload workflow.',
      );
      content.append(area);
      await faq(area, 1);
    }
  }
  async function faq(area, page) {
    const d = await api('ticketFaq', { page });
    if (!isActive('ticketSettings') || !area.isConnected) return;
    area.replaceChildren(
      el('h3', 'AI knowledge base'),
      el('p', 'Edit manual FAQs used by the assistant.', 'sc-muted'),
    );
    function entry(x) {
      const f = el('form'),
        name = input(x.name),
        body = el('textarea'),
        source = input(x.source);
      name.required = true;
      name.maxLength = 80;
      body.required = true;
      body.maxLength = 20000;
      body.value = x.content || '';
      f.append(field('Name', name), field('Answer / knowledge', body), field('Source', source));
      submit(f, 'Save FAQ', async () => {
        if (!confirm('Save this knowledge entry?')) return;
        await api('ticketFaqWrite', {
          data: { kind: 'save', name: name.value, content: body.value, source: source.value, confirm: true },
        });
        await faq(area, page);
        notice('FAQ saved.');
      });
      if (x.name) {
        name.disabled = true;
        f.append(
          button('Remove FAQ', async () => {
            if (!confirm('Remove ' + x.name + '?')) return;
            await api('ticketFaqWrite', { data: { kind: 'remove', name: x.name, confirm: true } });
            await faq(area, page);
          }),
        );
      }
      return f;
    }
    for (const x of d.rows) {
      const details = el('details');
      details.append(el('summary', x.name), entry(x));
      area.append(details);
    }
    const add = el('details');
    add.append(el('summary', 'Add manual FAQ'), entry({ name: '', content: '', source: '' }));
    area.append(add);
    const prev = button('Previous', () => faq(area, page - 1)),
      next = button('Next', () => faq(area, page + 1));
    prev.disabled = page <= 1;
    next.disabled = d.rows.length < 20;
    area.append(prev, next);
  }
  let days = 30,
    scope = 'mine';
  async function ticketMetrics() {
    title('Ticket analytics');
    const d = await api('ticketMetrics', { data: { days, scope } });
    if (!isActive('ticketMetrics')) return;
    const p = panel(
      'Recorded staff activity',
      'Ticket claims, transfers, close/reopen operations and deduplicated staff replies recorded by StableCore. Older reply counts are not backfilled.',
    );
    const range = select(['7', '30', '90'], days),
      who = select(d.canTeam ? ['mine', 'team'] : ['mine'], scope);
    range.onchange = who.onchange = () =>
      run(async () => {
        days = Number(range.value);
        scope = who.value;
        await ticketMetrics();
      });
    p.append(field('Days', range), field('Scope', who));
    const groups = new Map();
    for (const x of d.rows) {
      if (!groups.has(x.actor_id)) groups.set(x.actor_id, []);
      groups.get(x.actor_id).push(x);
    }
    for (const [id, rows] of groups) {
      const card = panel(id);
      for (const x of rows) {
        const r = el('div', null, 'sc-row');
        r.append(
          el('strong', x.action),
          el('span', x.count + ' actions · ' + x.tickets + ' distinct tickets'),
        );
        card.append(r);
      }
      p.append(card);
    }
    if (!d.rows.length) p.append(el('p', 'No recorded ticket activity for this period.', 'sc-muted'));
    if (d.limited) p.append(el('p', 'Result capped at 500 activity groups. Narrow the period.', 'sc-muted'));
    content.append(p);
  }
  return { ticketSettings, ticketMetrics };
}
