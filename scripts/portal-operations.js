'use strict';
function operationsViews({ api, button, el, title, content, notice, run, isActive }) {
  const panel = (heading, description) => {
    const p = el('section', null, 'sc-panel');
    p.append(el('h3', heading));
    if (description) p.append(el('p', description, 'sc-muted'));
    return p;
  };
  const label = (name, node) => {
    const l = el('label', name, 'sc-setting-label');
    l.append(node);
    return l;
  };
  const input = (placeholder = '', type = 'text', value = '') => {
    const n = el('input');
    n.type = type;
    n.placeholder = placeholder;
    n.value = value;
    return n;
  };
  const select = (choices, value) => {
    const n = el('select');
    for (const [id, name] of choices) {
      const o = el('option', name);
      o.value = id;
      n.append(o);
    }
    if (value != null) n.value = value;
    return n;
  };
  const fmt = (v) => (v ? new Date(v).toLocaleString() : '—');
  const hours = (v) => (v == null ? '—' : (Number(v) / 3600).toFixed(1) + 'h');
  const metrics = (items) => {
    const grid = el('div', null, 'sc-grid');
    for (const [title, value] of items) {
      const stat = el('div', null, 'sc-stat');
      stat.append(el('strong', value ?? '—'), el('span', title, 'sc-muted'));
      grid.append(stat);
    }
    return grid;
  };
  const empty = (p, message) => p.append(el('p', message, 'sc-muted'));
  const chooseServer = (servers, current) =>
    select(
      servers.map((s) => [s.id, s.name]),
      current,
    );
  function pagination(parent, page, length, max, update) {
    const n = el('div', null, 'sc-actions'),
      prev = button('Previous', () => update(page - 1)),
      next = button('Next', () => update(page + 1));
    prev.disabled = page <= 1;
    next.disabled = length < max;
    n.append(prev, el('span', 'Page ' + page), next);
    parent.append(n);
  }
  function submit(form, text, fn) {
    const b = el('button', text);
    b.type = 'submit';
    form.append(b);
    form.onsubmit = (e) => {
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
    return b;
  }
  function searchForm(placeholder, value, fn) {
    const f = el('form'),
      q = input(placeholder, 'search', value);
    f.append(q);
    submit(f, 'Search', () => fn(q.value.trim()));
    return f;
  }
  function profileStats(p) {
    return metrics([
      ['Playtime', hours(p.playtime_seconds)],
      ['Kills', p.kills],
      ['Deaths', p.deaths],
      ['Last seen', fmt(p.last_seen)],
    ]);
  }
  let playerServer = '',
    playerQuery = '',
    playerPage = 1;
  async function players() {
    title('Player directory');
    const init = await api('playerDirectory', { data: null });
    if (!isActive('players')) return;
    if (!init.servers.length) {
      empty(content, 'No servers with analytics enabled.');
      return;
    }
    if (!init.servers.some((s) => s.id === playerServer)) playerServer = init.servers[0].id;
    const d = await api('playerDirectory', {
      data: { server: playerServer },
      query: playerQuery,
      page: playerPage,
    });
    if (!isActive('players')) return;
    const filters = panel(
      'Recorded Minecraft profiles',
      'Statistics are collected by StableCore, not estimates of unrecorded history.',
    );
    const server = chooseServer(d.servers, playerServer);
    server.onchange = () =>
      run(async () => {
        playerServer = server.value;
        playerPage = 1;
        await players();
      });
    filters.append(
      label('Server', server),
      searchForm('IGN, UUID or authorized Discord ID', playerQuery, async (q) => {
        playerQuery = q;
        playerPage = 1;
        await players();
      }),
    );
    content.append(filters);
    const list = panel('Players');
    for (const p of d.players) {
      const card = el('article', null, 'sc-setting-card');
      card.append(el('h4', p.name), el('small', p.uuid, 'sc-muted'), profileStats(p));
      if (d.canLink)
        card.append(
          el(
            'p',
            p.discord_id ? 'Discord: ' + p.discord_id + ' · ' + p.link_status : 'No Discord account linked',
            'sc-muted',
          ),
        );
      card.append(
        button('Player timeline', async () => {
          const record = await api('playerHistory', { data: { server: playerServer, uuid: p.uuid } });
          if (!isActive('players')) return;
          title(record.player.name);
          content.append(button('Back to directory', players), profileStats(record.player));
          const events = panel(
            'Recent player timeline',
            'Up to 30 retained events · ' + record.retentionDays + ' day retention',
          );
          for (const e of record.events) {
            events.append(
              el(
                'div',
                [fmt(e.occurred_at), e.kind, e.name, e.world, e.cause, e.killer ? 'Killer: ' + e.killer : '']
                  .filter(Boolean)
                  .join(' · '),
                'sc-setting-card',
              ),
            );
          }
          if (!record.events.length) empty(events, 'No retained events.');
          content.append(events);
        }),
      );
      list.append(card);
    }
    if (!d.players.length) empty(list, 'No matching players.');
    pagination(list, playerPage, d.players.length, 20, async (n) => {
      playerPage = n;
      await players();
    });
    content.append(list);
  }
  let inspectorServer = '';
  async function inspector() {
    title('Live player inspector');
    const d = await api('playerInspect', { data: null });
    if (!isActive('inspector')) return;
    if (!d.servers.length) {
      empty(content, 'No servers with inspection enabled.');
      return;
    }
    const p = panel(
      'Inspect an online player',
      'View-only snapshot of current player health, world, XP level and inventory slots. Requests are logged and rate limited.',
    );
    const form = el('form'),
      server = chooseServer(
        d.servers,
        d.servers.some((s) => s.id === inspectorServer) ? inspectorServer : d.servers[0]?.id,
      ),
      name = input('Exact Minecraft username'),
      result = el('section');
    name.required = true;
    name.maxLength = 32;
    form.append(label('Server', server), label('Player', name));
    submit(form, 'Inspect player', async () => {
      inspectorServer = server.value;
      const r = await api('playerInspect', { data: { server: server.value, name: name.value.trim() } });
      if (!isActive('inspector')) return;
      const a = r.player;
      result.replaceChildren(
        el('h3', a.name),
        el('small', 'Received ' + fmt(r.sampledAt), 'sc-muted'),
        metrics([
          ['Playtime', hours(a.playtime)],
          ['Kills', a.kills],
          ['Deaths', a.deaths],
          ['Health', a.live ? a.live.health + ' / ' + a.live.maxHealth : null],
          ['Level', a.live?.level],
          ['World', a.live?.world],
        ]),
      );
      if (a.live) {
        const inventory = panel('Inventory snapshot');
        for (const x of a.live.inventory) {
          const row = el('div', null, 'sc-row');
          row.append(el('span', 'Slot ' + x.slot + ' · ' + x.material), el('strong', '×' + x.amount));
          inventory.append(row);
        }
        if (!a.live.inventory.length) empty(inventory, 'No occupied slots returned.');
        result.append(inventory);
      } else empty(result, 'Live details were not returned.');
    });
    p.append(form);
    content.append(p, result);
  }
  let staffQuery = '',
    staffPage = 1;
  async function staffManagement() {
    title('Staff management');
    const d = await api('staffDirectory', { query: staffQuery, page: staffPage });
    if (!isActive('staffManagement')) return;
    const p = panel(
      'Staff directory',
      d.canSearch
        ? 'Find current staff by exact Discord member ID or recently recorded activity.'
        : 'Your own activity and strike totals.',
    );
    if (d.canSearch)
      p.append(
        searchForm('Discord member ID', staffQuery, async (q) => {
          staffQuery = q;
          staffPage = 1;
          await staffManagement();
        }),
      );
    for (const m of d.rows) {
      const row = el('div', null, 'sc-row'),
        col = el('div'),
        name = el('strong', m.name),
        av = el('img', null, 'sc-message-avatar');
      av.src = m.avatar;
      av.alt = '';
      name.prepend(av);
      col.append(name, el('p', m.rank + ' · ' + m.id, 'sc-muted'));
      row.append(
        col,
        button('View profile', () => staffDetail(m.id, d)),
      );
      p.append(row);
    }
    if (!d.rows.length) empty(p, 'No matching staff member.');
    if (d.canSearch && !staffQuery)
      pagination(p, staffPage, d.hasMore ? 20 : 0, 20, async (n) => {
        staffPage = n;
        await staffManagement();
      });
    content.append(p);
    if (d.canMovement && d.movementRoles.length) {
      const hire = panel('Hire staff', 'Assign a configured staff role to a manageable Discord member.');
      const form = el('form'),
        target = input('Discord member ID'),
        to = select(d.movementRoles.map((r) => [r.id, r.name])),
        reason = input('Reason');
      target.required = true;
      reason.required = true;
      form.append(label('Member ID', target), label('Staff role', to), label('Reason', reason));
      submit(form, 'Hire staff', async () => {
        if (!confirm('Assign this staff role to ' + target.value + '?')) return;
        await api('staffMovementWrite', {
          data: {
            type: 'hire',
            target: target.value.trim(),
            to: to.value,
            reason: reason.value,
            confirm: true,
          },
        });
        await staffManagement();
        notice('Staff movement recorded.');
      });
      hire.append(form);
      content.append(hire);
    }
  }
  async function staffDetail(id, directory) {
    const d = await api('staffDetail', { data: { target: id } });
    if (!isActive('staffManagement')) return;
    title(d.member.name);
    content.append(
      button('Back to staff directory', staffManagement),
      el('p', d.member.rank + ' · ' + id, 'sc-muted'),
    );
    if (d.activity) {
      const p = panel('Staff activity', 'Counts reflect recorded activity. Message totals are UTC-based.');
      p.append(
        metrics([
          ['Messages today', d.activity.messages?.today],
          ['Messages this month', d.activity.messages?.month],
          ['Messages all time', d.activity.messages?.total],
          ['Verified Minecraft playtime', hours(d.activity.playtime)],
          ...d.activity.tickets.map((x) => ['Ticket ' + x.action, x.count]),
        ]),
      );
      content.append(p);
    }
    if (d.strikeCounts)
      content.append(
        metrics([
          ['Total strikes', d.strikeCounts.total],
          ['Active strikes', d.strikeCounts.active],
        ]),
      );
    const refresh = () => staffDetail(id, directory);
    if (d.canStrike) {
      const p = panel('Staff strikes', 'Private disciplinary records.');
      for (const x of d.strikes) {
        const item = el('details', null, 'sc-setting-card');
        item.append(
          el(
            'summary',
            x.reason +
              ' · ' +
              (x.removed ? 'Revoked' : x.expires && x.expires <= Date.now() ? 'Expired' : 'Active'),
          ),
          el('p', 'Issued by ' + x.actor + ' · ' + fmt(x.createdAt)),
          el('p', 'Evidence: ' + x.evidence),
          el('p', 'Expires: ' + (x.expires ? fmt(x.expires) : 'Never')),
        );
        if (x.review) item.append(el('p', 'Review: ' + x.review));
        if (d.canManage && !x.removed)
          item.append(
            button('Revoke strike', async () => {
              const reason = prompt('Reason for revocation');
              if (!reason?.trim() || !confirm('Revoke this strike?')) return;
              await api('staffStrikeWrite', {
                data: { kind: 'revoke', target: id, id: x.id, reason, confirm: true },
              });
              await refresh();
              notice('Strike revoked.');
            }),
          );
        p.append(item);
      }
      if (!d.strikes.length) empty(p, 'No strike records.');
      if (d.canManage) {
        const form = el('form'),
          reason = input('Reason'),
          evidence = el('textarea'),
          days = input('Expiry in days', 'number', '0');
        reason.required = true;
        evidence.required = true;
        days.required = true;
        days.min = '0';
        days.max = '365';
        form.append(
          label('Reason', reason),
          label('Evidence', evidence),
          label('Expiry days (0 = permanent)', days),
        );
        submit(form, 'Issue strike', async () => {
          if (!confirm('Issue a disciplinary strike to ' + d.member.name + '?')) return;
          await api('staffStrikeWrite', {
            data: {
              kind: 'add',
              target: id,
              reason: reason.value,
              evidence: evidence.value,
              days: Number(days.value),
              confirm: true,
            },
          });
          await refresh();
          notice('Strike recorded.');
        });
        p.append(form);
      }
      content.append(p);
    }
    if (d.canMovement) {
      const p = panel('Staff rank history');
      for (const x of d.movements)
        p.append(
          el(
            'div',
            x.type + ' · ' + x.from + ' → ' + x.to + ' · ' + x.reason + ' · ' + fmt(x.time),
            'sc-setting-card',
          ),
        );
      if (!d.movements.length) empty(p, 'No recorded movements.');
      const current = directory.movementRoles.filter((r) => d.member.roleIds.includes(r.id));
      if (d.canManage && current.length) {
        const form = el('form'),
          type = select(['promote', 'demote', 'resign', 'fire'].map((x) => [x, x])),
          from = select(current.map((r) => [r.id, r.name])),
          to = select([]),
          reason = input('Reason'),
          toLabel = label('New role', to),
          go = () => {
            const old = current.find((r) => r.id === from.value);
            to.replaceChildren();
            for (const r of directory.movementRoles.filter(
              (r) =>
                !d.member.roleIds.includes(r.id) &&
                (type.value === 'promote' ? r.position > old.position : r.position < old.position),
            )) {
              const o = el('option', r.name);
              o.value = r.id;
              to.append(o);
            }
            toLabel.hidden = ['resign', 'fire'].includes(type.value);
          };
        reason.required = true;
        type.onchange = go;
        from.onchange = go;
        go();
        form.append(label('Movement', type), label('Current role', from), toLabel, label('Reason', reason));
        submit(form, 'Apply rank movement', async () => {
          const change = {
            type: type.value,
            target: id,
            from: from.value,
            reason: reason.value,
            confirm: true,
          };
          if (['promote', 'demote'].includes(type.value)) {
            if (!to.value) throw Error('Choose an eligible role');
            change.to = to.value;
          }
          if (!confirm('Apply this Discord rank change?')) return;
          await api('staffMovementWrite', { data: change });
          await staffManagement();
          notice('Staff movement recorded.');
        });
        p.append(form);
      }
      content.append(p);
    }
  }
  let reportServer = '',
    reportStatus = 'open',
    reportPage = 1;
  async function gameReports() {
    title('Minecraft reports');
    const init = await api('gameReportDirectory', { data: null });
    if (!isActive('gameReports')) return;
    if (!init.servers.length) {
      empty(content, 'No enabled report servers.');
      return;
    }
    if (!init.servers.some((s) => s.id === reportServer)) reportServer = init.servers[0].id;
    const d = await api('gameReportDirectory', {
      data: { server: reportServer, status: reportStatus },
      page: reportPage,
    });
    if (!isActive('gameReports')) return;
    const p = panel(
        'StableCore report queue',
        'Review native StableCore reports. LightBans reports are observed separately; resolving a report does not punish a player.',
      ),
      server = chooseServer(d.servers, reportServer),
      state = select(
        ['open', 'resolved', 'all'].map((x) => [x, x]),
        reportStatus,
      );
    server.onchange = state.onchange = () =>
      run(async () => {
        reportServer = server.value;
        reportStatus = state.value;
        reportPage = 1;
        await gameReports();
      });
    p.append(label('Server', server), label('Status', state));
    content.append(p);
    const list = panel('Reports');
    for (const x of d.rows) {
      const r = el('article', null, 'sc-setting-card');
      r.append(
        el('h4', '#' + x.id + ' · ' + x.target),
        el('p', x.status + ' · Reporter: ' + x.reporter + ' · ' + fmt(x.created_at), 'sc-muted'),
        el('p', x.reason),
      );
      if (x.resolution)
        r.append(
          el('p', 'Resolution: ' + x.resolution),
          el('small', 'Reviewed by ' + x.reviewed_by + ' · ' + fmt(x.reviewed_at), 'sc-muted'),
        );
      if (x.status === 'open')
        r.append(
          button('Resolve report', async () => {
            const resolution = prompt('Resolution notes');
            if (!resolution?.trim() || !confirm('Resolve report #' + x.id + '?')) return;
            await api('gameReportResolve', {
              data: { server: reportServer, id: x.id, resolution, confirm: true },
            });
            await gameReports();
            notice('Report resolved.');
          }),
        );
      list.append(r);
    }
    if (!d.rows.length) empty(list, 'No matching reports.');
    pagination(list, reportPage, d.rows.length, 20, async (n) => {
      reportPage = n;
      await gameReports();
    });
    content.append(list);
  }
  let caseQuery = '',
    casePage = 1;
  async function discordCases() {
    title('Discord moderation');
    const d = await api('discordCaseDirectory', { query: caseQuery, page: casePage });
    if (!isActive('discordCases')) return;
    const p = panel(
      'Discord case history',
      'Cases from StableCore Discord moderation. External LightBans observations are separate.',
    );
    p.append(
      searchForm('Exact Discord target ID', caseQuery, async (q) => {
        caseQuery = q;
        casePage = 1;
        await discordCases();
      }),
    );
    content.append(p);
    if (d.available.length) {
      const action = panel(
          'Moderation action',
          'Uses the bot’s existing hierarchy, permission, moderation policies and configured game synchronization. No action is automatically triggered by Grim flags.',
        ),
        form = el('form'),
        target = input('Discord user ID'),
        kind = select(d.available.map((k) => [k, k])),
        reason = input('Reason'),
        duration = input('Duration seconds', 'number', '3600'),
        durationLabel = label('Duration (seconds)', duration),
        sync = () => {
          durationLabel.hidden = !['timeout', 'tempban'].includes(kind.value);
          duration.required = !durationLabel.hidden;
        };
      target.required = true;
      reason.required = true;
      duration.min = '1';
      duration.max = '31536000';
      kind.onchange = sync;
      sync();
      form.append(
        label('Target user ID', target),
        label('Action', kind),
        label('Reason', reason),
        durationLabel,
      );
      submit(form, 'Apply moderation action', async () => {
        const data = { target: target.value.trim(), kind: kind.value, reason: reason.value, confirm: true };
        if (!durationLabel.hidden) data.seconds = Number(duration.value);
        if (
          !confirm(
            'Apply ' +
              data.kind +
              ' to ' +
              data.target +
              '? Configured escalation or game synchronization may also apply.',
          )
        )
          return;
        const r = await api('discordModerationWrite', { data });
        await discordCases();
        notice('Case #' + r.caseId + ' · ' + r.status);
      });
      action.append(form);
      content.append(action);
    }
    const cases = panel('Cases');
    for (const x of d.rows) {
      const r = el('article', null, 'sc-setting-card');
      r.append(
        el('h4', '#' + x.case_id + ' · ' + x.action + ' · ' + x.status),
        el('p', 'Target: ' + x.target_id + ' · Actor: ' + x.actor_id + ' · ' + fmt(x.created_at), 'sc-muted'),
        el('p', x.reason),
        el('p', 'Points: ' + (x.points ?? 0) + ' · Expires: ' + fmt(x.expires_at), 'sc-muted'),
      );
      cases.append(r);
    }
    if (!d.rows.length) empty(cases, 'No matching cases.');
    pagination(cases, casePage, d.rows.length, 20, async (n) => {
      casePage = n;
      await discordCases();
    });
    content.append(cases);
  }
  return { players, inspector, staffManagement, gameReports, discordCases };
}
