'use strict';
function automationViews({ api, button, el, title, content, notice, isActive }) {
  const active = () => isActive('automation'),
    copy = (x) => JSON.parse(JSON.stringify(x));
  const fresh = () => ({
    name: '',
    description: '',
    enabled: false,
    trigger: { type: 'command' },
    channels: [],
    roles: [],
    cooldown: 15,
    actions: [{ type: 'text', text: 'Hello {username}!' }],
  });
  let data,
    rule = fresh(),
    revision = 0,
    dirty = false,
    drag = -1,
    search = '',
    preview = null,
    sampleText = '',
    sampleChannel = '';
  const select = (values, value) => {
    const n = el('select');
    for (const [id, label] of values) {
      const o = el('option', label);
      o.value = id;
      n.append(o);
    }
    n.value = value ?? '';
    return n;
  };
  const field = (n, input) => {
    const l = el('label', n, 'studio-field');
    l.append(input);
    return l;
  };
  const inp = (value, type = 'text') => {
    const i = el('input');
    i.type = type;
    i.value = value;
    return i;
  };
  const mark = () => {
    dirty = true;
    preview = null;
    const m = document.getElementById('automation-state');
    if (m) m.textContent = 'Unsaved changes';
    const p = document.getElementById('automation-preview');
    if (p) p.replaceChildren(el('p', 'Run a new simulation to preview these changes.', 'sc-muted'));
  };
  const textField = (label, obj, key, kind = 'text', max = 160) => {
    const n = kind === 'textarea' ? el('textarea') : inp(obj[key], kind);
    n.value = obj[key] ?? '';
    n.maxLength = max;
    n.oninput = () => {
      obj[key] = kind === 'number' ? Number(n.value) : n.value;
      mark();
    };
    return field(label, n);
  };
  function pick(label, obj, key, options, redraw = false) {
    const n = select(options, obj[key]);
    n.onchange = () => {
      obj[key] = n.value;
      mark();
      if (redraw) draw();
    };
    return field(label, n);
  }
  function discard() {
    return !dirty || confirm('Discard unsaved workflow changes?');
  }
  function choose(row) {
    if (!discard()) return;
    rule = copy(row.rule);
    revision = row.revision;
    dirty = false;
    preview = null;
    draw();
  }
  function newRule() {
    if (!discard()) return;
    rule = fresh();
    revision = 0;
    dirty = true;
    preview = null;
    draw();
  }
  function collection(label, key, available) {
    const section = el('div', null, 'automation-condition'),
      chosen = el('div', null, 'automation-tags'),
      n = select([['', 'Select ' + label.toLowerCase()], ...available.map((x) => [x.id, x.name])], '');
    section.append(el('h4', label), chosen, n);
    for (const id of rule[key]) {
      const x = available.find((x) => x.id === id),
        b = button((x?.name || id) + ' ×', async () => {
          rule[key] = rule[key].filter((v) => v !== id);
          mark();
          draw();
        });
      b.setAttribute('aria-label', 'Remove ' + (x?.name || id));
      chosen.append(b);
    }
    n.onchange = () => {
      if (n.value && !rule[key].includes(n.value)) {
        if (rule[key].length >= 20) {
          notice('Maximum 20 selections');
          return;
        }
        rule[key].push(n.value);
        mark();
        draw();
      }
    };
    return section;
  }
  function move(from, to) {
    if (from < 0 || to < 0 || to >= rule.actions.length || from === to) return;
    rule.actions.splice(to, 0, rule.actions.splice(from, 1)[0]);
    mark();
    draw();
  }
  async function refresh() {
    data = await api('automationDirectory');
  }
  async function save() {
    if (!/^[a-z0-9_-]{1,28}$/.test(rule.name)) throw Error('Choose a valid lowercase workflow name');
    if (!confirm((rule.enabled ? 'Enable and ' : '') + 'save this workflow revision?')) return;
    const r = await api('automationSave', { data: { rule, expected: revision, confirm: true } });
    await refresh();
    if (!active()) return;
    revision = r.revision;
    dirty = false;
    preview = null;
    draw();
    notice('Saved ' + rule.name + ' · revision ' + revision);
  }
  async function simulate() {
    if (!sampleChannel) throw Error('Choose a sample channel');
    const result = await api('automationPreview', {
      data: { rule, expected: revision, sample: { channelId: sampleChannel, text: sampleText } },
    });
    if (!active()) return;
    preview = result;
    draw();
    notice('Simulation completed. No messages were sent.');
  }
  function draw() {
    if (!active() || !data) return;
    title('Automations & custom commands');
    const root = el('div', null, 'studio-workspace automation-workspace'),
      side = el('aside', null, 'studio-library'),
      main = el('div', null, 'studio-main');
    root.append(side, main);
    content.append(root);
    side.append(
      el('h3', 'Workflows'),
      el('p', data.rows.length + ' / ' + data.maxRules, 'sc-muted'),
      button('+ New workflow', async () => newRule()),
    );
    const query = inp(search),
      list = el('div');
    query.placeholder = 'Search workflows';
    function show() {
      list.replaceChildren();
      for (const r of data.rows.filter((x) => x.rule.name.includes(search.toLowerCase()))) {
        const b = button(r.rule.name + ' · ' + (r.rule.enabled ? 'On' : 'Paused'), async () => choose(r));
        if (rule.name === r.rule.name && revision) b.classList.add('selected');
        list.append(b);
      }
    }
    query.oninput = () => {
      search = query.value;
      show();
    };
    show();
    side.append(query, list);
    const top = el('div', null, 'studio-toolbar'),
      left = el('div');
    left.append(el('h2', rule.name || 'New workflow'));
    const state = el(
      'p',
      dirty ? 'Unsaved changes' : revision ? 'Revision ' + revision : 'Draft',
      'sc-muted',
    );
    state.id = 'automation-state';
    left.append(state);
    const controls = el('div', null, 'studio-toolbar-actions'),
      saveButton = button('Save workflow', save);
    saveButton.classList.add('studio-primary');
    controls.append(saveButton);
    if (revision)
      controls.append(
        button('Delete', async () => {
          if (!confirm('Delete this workflow permanently? Its name remains reserved.')) return;
          await api('automationDelete', { data: { name: rule.name, expected: revision, confirm: true } });
          await refresh();
          if (!active()) return;
          rule = fresh();
          revision = 0;
          dirty = false;
          preview = null;
          draw();
          notice('Workflow deleted.');
        }),
      );
    top.append(left, controls);
    main.append(top);
    const general = el('section', null, 'sc-panel automation-general'),
      nameField = textField('Workflow name', rule, 'name', 'text', 28);
    nameField.querySelector('input').disabled = !!revision;
    general.append(
      nameField,
      textField('Description', rule, 'description', 'text', 160),
      textField('Cooldown per member (seconds, 5–86400)', rule, 'cooldown', 'number', 8),
    );
    const enabled = el('input');
    enabled.type = 'checkbox';
    enabled.checked = rule.enabled;
    enabled.onchange = () => {
      rule.enabled = enabled.checked;
      mark();
    };
    const toggle = el('label', null, 'studio-check');
    toggle.append(enabled, el('span', 'Enabled when saved'));
    general.append(toggle);
    main.append(general);
    const chain = el('div', null, 'automation-flow'),
      trigger = el('section', null, 'automation-node'),
      conditions = el('section', null, 'automation-node'),
      actions = el('section', null, 'automation-node');
    trigger.append(el('h3', 'Trigger'));
    const type = select(
      [
        ['command', 'Custom command'],
        ['message', 'Matching message'],
        ['join', 'Member joins'],
      ],
      rule.trigger.type,
    );
    type.onchange = () => {
      rule.trigger =
        type.value === 'command'
          ? { type: 'command' }
          : type.value === 'message'
            ? { type: 'message', match: 'contains', text: 'hello' }
            : { type: 'join', channelId: '' };
      if (type.value === 'join') rule.channels = [];
      mark();
      draw();
    };
    trigger.append(field('When', type));
    if (rule.trigger.type === 'command')
      trigger.append(
        el(
          'p',
          'Use your configured prefix + workflow name, or /custom run name. Built-in commands always take precedence.',
          'sc-muted',
        ),
      );
    if (rule.trigger.type === 'message') {
      trigger.append(
        pick('Match', rule.trigger, 'match', [
          ['exact', 'Exact match'],
          ['contains', 'Contains text'],
          ['starts', 'Starts with'],
        ]),
        textField('Trigger text', rule.trigger, 'text', 'text', 100),
        el(
          'p',
          'Message triggers must specify channels. Bot messages and prefix commands are ignored.',
          'sc-muted',
        ),
      );
    }
    if (rule.trigger.type === 'join')
      trigger.append(
        pick('Welcome destination', rule.trigger, 'channelId', [
          ['', 'Choose channel'],
          ...data.channels.map((c) => [c.id, '#' + c.name]),
        ]),
      );
    conditions.append(
      el('h3', 'Conditions'),
      el(
        'p',
        'All condition groups must pass. Within each group, matching any selected item is enough.',
        'sc-muted',
      ),
    );
    if (rule.trigger.type !== 'join') conditions.append(collection('Channels', 'channels', data.channels));
    conditions.append(collection('Required roles', 'roles', data.roles));
    actions.append(
      el('h3', 'Actions'),
      el('p', 'Run in order. Up to three sends; errors stop the workflow.', 'sc-muted'),
    );
    rule.actions.forEach((a, i) => {
      const node = el('div', null, 'automation-step');
      node.draggable = true;
      node.ondragstart = (e) => {
        drag = i;
        e.dataTransfer.setData('text/plain', String(i));
        e.dataTransfer.effectAllowed = 'move';
      };
      node.ondragover = (e) => e.preventDefault();
      node.ondrop = (e) => {
        e.preventDefault();
        if (drag >= 0) move(drag, i);
        drag = -1;
      };
      node.ondragend = () => {
        drag = -1;
      };
      const head = el('div', null, 'automation-step-head');
      head.append(el('strong', '⠿ ' + (i + 1) + ' · ' + (a.type === 'text' ? 'Text reply' : 'Saved embed')));
      const up = button('↑', async () => move(i, i - 1)),
        down = button('↓', async () => move(i, i + 1)),
        remove = button('Remove', async () => {
          if (rule.actions.length === 1) return;
          rule.actions.splice(i, 1);
          mark();
          draw();
        });
      up.disabled = i === 0;
      down.disabled = i === rule.actions.length - 1;
      remove.disabled = rule.actions.length === 1;
      up.setAttribute('aria-label', 'Move step up');
      down.setAttribute('aria-label', 'Move step down');
      head.append(up, down, remove);
      node.append(head);
      const t = select(
        [
          ['text', 'Text reply'],
          ['embed', 'Saved Embed Studio template'],
        ],
        a.type,
      );
      t.onchange = () => {
        rule.actions[i] =
          t.value === 'text' ? { type: 'text', text: 'Hello {username}!' } : { type: 'embed', template: '' };
        mark();
        draw();
      };
      node.append(field('Action', t));
      if (a.type === 'text') {
        node.append(
          textField('Response', a, 'text', 'textarea', 1700),
          el(
            'small',
            'Variables: {username}, {user}, {server}, {channel}, {memberCount}, {args}',
            'sc-muted',
          ),
        );
      } else
        node.append(
          pick('Saved template', a, 'template', [
            ['', 'Choose template'],
            ...data.templates.map((x) => [x.name, x.name + ' · v' + x.revision]),
          ]),
          el('small', 'Actions and buttons in the saved template are stripped.', 'sc-muted'),
        );
      actions.append(node);
    });
    const add = button('+ Add action', async () => {
      if (rule.actions.length >= 3) return;
      rule.actions.push({ type: 'text', text: 'New message' });
      mark();
      draw();
    });
    add.disabled = rule.actions.length >= 3;
    actions.append(add);
    chain.append(
      trigger,
      el('div', '↓', 'automation-arrow'),
      conditions,
      el('div', '↓', 'automation-arrow'),
      actions,
    );
    main.append(chain);
    const sandbox = el('section', null, 'sc-panel automation-sandbox');
    sandbox.append(
      el('h3', 'Dry-run simulation'),
      el(
        'p',
        'Evaluate using your current Discord roles and sample values. Nothing is posted or executed.',
        'sc-muted',
      ),
    );
    const channel = select(
        [['', 'Choose sample channel'], ...data.channels.map((x) => [x.id, '#' + x.name])],
        sampleChannel,
      ),
      text = inp(sampleText);
    channel.onchange = () => {
      sampleChannel = channel.value;
      preview = null;
      draw();
    };
    text.oninput = () => {
      sampleText = text.value;
      preview = null;
      const p = document.getElementById('automation-preview');
      if (p) p.replaceChildren();
    };
    text.maxLength = 500;
    sandbox.append(
      field('Sample channel', channel),
      field('Sample text / arguments', text),
      button('Run simulation', simulate),
    );
    const output = el('div');
    output.id = 'automation-preview';
    if (preview) {
      output.append(
        el('strong', preview.matched ? 'Conditions matched' : 'Conditions did not match'),
        el(
          'p',
          preview.enabled ? 'Workflow is enabled in this draft.' : 'Workflow is paused in this draft.',
          'sc-muted',
        ),
      );
      for (const [i, p] of preview.payloads.entries()) {
        output.append(el('h4', 'Step ' + (i + 1)));
        if (p.content) output.append(el('pre', p.content));
        if (p.components || p.embeds) {
          const detail = el('details');
          detail.append(el('summary', 'Rendered Discord payload'), el('pre', JSON.stringify(p, null, 2)));
          output.append(detail);
        }
      }
    }
    sandbox.append(output);
    main.append(sandbox);
  }
  async function automation() {
    title('Automations');
    await refresh();
    if (active()) draw();
  }
  return { automation };
}
