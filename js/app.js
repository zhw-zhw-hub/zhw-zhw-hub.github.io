/* ============================================================
 * 主应用：路由 + 各页面视图
 * ============================================================ */

const App = (() => {
  const { esc, icon, today, fmtDate, diffDays, weekday, addDays, markdown } = Utils;

  const NAV = [
    { id: 'today', name: '今日', icon: 'home', key: '1' },
    { id: 'tasks', name: '任务', icon: 'check', key: '2' },
    { id: 'calendar', name: '日历', icon: 'calendar', key: '3' },
    { id: 'notes', name: '笔记', icon: 'note', key: '4' },
    { id: 'tools', name: '工具箱', icon: 'tool', key: '5' },
    { id: 'ai', name: 'AI 助手', icon: 'chat', key: '6' },
    { id: 'settings', name: '设置', icon: 'settings', key: '7' }
  ];

  /* 界面局部状态（不入库） */
  const ui = {
    route: 'today',
    taskFilter: { status: 'open', project: 'all', q: '' },
    taskView: 'list',
    calMonth: today().slice(0, 7),
    calSelected: today(),
    noteId: null,
    noteQuery: '',
    notePreview: false,
    toolId: null
  };

  /* 番茄钟运行态 */
  const pomo = { remain: 0, total: 0, running: false, timer: null, taskTitle: '' };

  /* 仓库同步状态（由根目录 sync-status.json 提供） */
  let syncInfo = null;
  let syncStatus = 'loading';

  function fmtSyncTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function loadSyncStatus(showLoading) {
    if (showLoading) {
      syncStatus = 'loading';
      if (ui.route === 'settings') render();
    }
    fetch('sync-status.json?t=' + Date.now(), { cache: 'no-store' })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d) => {
        if (!d || !Array.isArray(d.repos)) throw new Error('invalid');
        syncInfo = d;
        syncStatus = 'ready';
        if (ui.route === 'today' || ui.route === 'settings') render();
      })
      .catch(() => {
        syncInfo = null;
        syncStatus = 'local';
        if (ui.route === 'today' || ui.route === 'settings') render();
      });
  }

  /* ================= 启动 ================= */
  function init() {
    Store.init();
    applyTheme(Store.state.settings.theme);
    Store.subscribe(() => render());
    render();
    bindGlobalKeys();
    loadSyncStatus(false);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
  }

  /* ================= 渲染外壳 ================= */
  function render() {
    const s = Store.state;
    const open = s.tasks.filter((t) => !t.done);
    const root = document.getElementById('app');

    root.innerHTML = `
      <div class="app">
        <aside class="sidebar">
          <div class="brand">
            <div class="brand-logo">${icon.target}</div>
            <div>
              <div class="brand-name">工作平台</div>
              <div class="brand-sub">${esc(s.settings.name || 'Personal Workbench')}</div>
            </div>
          </div>
          <nav class="nav">
            ${NAV.map((n) => `
              <button class="nav-item ${ui.route === n.id ? 'active' : ''}" data-route="${n.id}" title="${n.name}（${n.key}）">
                ${icon[n.icon]}
                <span>${n.name}</span>
                ${n.id === 'tasks' && open.length ? `<span class="nav-badge">${open.length}</span>` : ''}
              </button>
            `).join('')}
          </nav>
          <div class="sidebar-foot">
            <div class="storage-chip">
              <span class="dot"></span>
              <span>${esc(Store.adapter.label || Store.adapter.name)}</span>
            </div>
          </div>
        </aside>
        <main class="main">
          <div class="content" id="view"></div>
        </main>
      </div>
      <div id="modal-root"></div>
    `;

    const view = document.getElementById('view');
    const html = views[ui.route](s);
    view.innerHTML = html;
    afterRender[ui.route] && afterRender[ui.route](view, s);
  }

  const views = {};
  const afterRender = {};

  function go(route) {
    if (!views[route]) return;
    ui.route = route;
    if (route !== 'tools') ui.toolId = null;
    render();
    window.scrollTo({ top: 0 });
  }

  /* ================= 通用片段 ================= */
  const PRIORITY = { high: '高', mid: '中', low: '低' };
  const PRIORITY_ORDER = { high: 0, mid: 1, low: 2 };

  function dueInfo(due) {
    if (!due) return null;
    const d = diffDays(due, today());
    if (d < 0) return { cls: 'due-over', text: `逾期 ${-d} 天` };
    if (d === 0) return { cls: 'due-today', text: '今天' };
    if (d === 1) return { cls: 'due-soon', text: '明天' };
    if (d <= 7) return { cls: '', text: `${d} 天后` };
    return { cls: '', text: fmtDate(due) };
  }

  function sortTasks(list) {
    return [...list].sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      const pa = PRIORITY_ORDER[a.priority] ?? 1, pb = PRIORITY_ORDER[b.priority] ?? 1;
      if (a.due && b.due && a.due !== b.due) return a.due < b.due ? -1 : 1;
      if (a.due && !b.due) return -1;
      if (!a.due && b.due) return 1;
      if (pa !== pb) return pa - pb;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  function taskRow(t, compact = false) {
    const due = dueInfo(t.due);
    return `
      <div class="task ${t.done ? 'done' : ''}" data-id="${t.id}">
        <input type="checkbox" class="check" data-toggle="${t.id}" ${t.done ? 'checked' : ''} aria-label="完成">
        <div class="task-body">
          <div class="task-title">${esc(t.title)}</div>
          <div class="task-meta">
            <span class="tag p-${t.priority}">${PRIORITY[t.priority] || '中'}</span>
            ${due ? `<span class="tag ${due.cls}">${due.text}</span>` : ''}
            ${t.project ? `<span class="tag">${esc(t.project)}</span>` : ''}
          </div>
          ${!compact && t.note ? `<div class="task-note">${esc(t.note)}</div>` : ''}
        </div>
        <div class="task-actions">
          <button class="btn btn-ghost btn-icon btn-sm" data-edit="${t.id}" title="编辑">${icon.edit}</button>
          <button class="btn btn-ghost btn-icon btn-sm" data-del="${t.id}" title="删除">${icon.trash}</button>
        </div>
      </div>
    `;
  }

  function empty(text, iconName = 'inbox') {
    return `<div class="empty">${icon[iconName] || icon.inbox}${esc(text)}</div>`;
  }

  /* ================= 今日 ================= */
  views.today = (s) => {
    const t = today();
    const open = s.tasks.filter((x) => !x.done);
    const dueToday = open.filter((x) => x.due && diffDays(x.due, t) <= 0);
    const doneToday = s.tasks.filter((x) => x.done && x.doneAt && new Date(x.doneAt).toDateString() === new Date().toDateString());
    const focusMin = s.focusLog[t] || 0;
    const focusGoal = 120;
    const todayList = sortTasks(open.filter((x) => !x.due || diffDays(x.due, t) <= 0)).slice(0, 8);

    return `
      <div class="page-head">
        <div>
          <h1 class="page-title">${Utils.greeting()}${s.settings.name ? '，' + esc(s.settings.name) : ''}</h1>
          <div class="page-sub">${fmtDate(t)} · ${weekday(t)} · ${dueToday.length ? `今天有 ${dueToday.length} 项到期` : '今天没有到期任务'}${syncInfo ? `<button class="sync-chip" data-route="settings" title="查看同步状态">${icon.check}已同步 ${esc(fmtSyncTime(syncInfo.lastSync))}</button>` : ''}</div>
        </div>
        <div class="page-actions">
          <button class="btn" data-act="new-note">${icon.note}写笔记</button>
          <button class="btn btn-primary" data-act="new-task">${icon.plus}新建任务</button>
        </div>
      </div>

      <div class="stat-grid">
        <div class="stat">
          <div class="stat-label">${icon.check}待办</div>
          <div class="stat-value">${open.length}<small>项</small></div>
          <div class="stat-foot">${dueToday.length ? `${dueToday.length} 项今天到期` : '今天无到期'}</div>
        </div>
        <div class="stat">
          <div class="stat-label">${icon.star}今日完成</div>
          <div class="stat-value">${doneToday.length}<small>项</small></div>
          <div class="stat-foot">${s.tasks.length ? `完成率 ${Math.round((s.tasks.filter((x) => x.done).length / s.tasks.length) * 100)}%` : '—'}</div>
        </div>
        <div class="stat">
          <div class="stat-label">${icon.clock}专注时长</div>
          <div class="stat-value">${focusMin}<small>分钟</small></div>
          <div class="stat-foot">目标 ${focusGoal} 分钟 · ${Math.min(100, Math.round((focusMin / focusGoal) * 100))}%</div>
        </div>
        <div class="stat">
          <div class="stat-label">${icon.note}笔记</div>
          <div class="stat-value">${s.notes.length}<small>篇</small></div>
          <div class="stat-foot">${s.links.length} 个快捷链接</div>
        </div>
      </div>

      <div class="grid-2">
        <div class="stack">
          <section class="card">
            <div class="card-head">
              <h2 class="card-title">${icon.check}今日待办</h2>
              <div class="card-tools">
                <button class="btn btn-sm btn-ghost" data-route="tasks">查看全部 →</button>
              </div>
            </div>
            <form class="quick-add" data-form="quick-task">
              <input class="input" name="title" placeholder="添加今天要做的事，回车保存…" autocomplete="off">
              <select class="select" name="priority" style="width:92px">
                <option value="high">高</option>
                <option value="mid" selected>中</option>
                <option value="low">低</option>
              </select>
              <button class="btn btn-primary" type="submit">添加</button>
            </form>
            <div class="task-list">
              ${todayList.length ? todayList.map((x) => taskRow(x)).join('') : empty('今天清空了，去做点有意义的事吧')}
            </div>
          </section>

          <section class="card">
            <div class="card-head">
              <h2 class="card-title">${icon.edit}随手记</h2>
              <div class="card-tools"><span class="setting-desc" id="scratch-hint"></span></div>
            </div>
            <textarea class="textarea scratch" id="scratch" placeholder="临时想到什么就丢这里，自动保存…">${esc(s.scratch)}</textarea>
          </section>
        </div>

        <div class="stack">
          <section class="card">
            <div class="card-head">
              <h2 class="card-title">${icon.clock}专注计时</h2>
              <div class="card-tools">
                <select class="select" id="pomo-minutes" style="width:86px;height:26px;font-size:12px">
                  ${[15, 25, 45, 60].map((m) => `<option value="${m}" ${s.settings.pomoMinutes === m ? 'selected' : ''}>${m} 分钟</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="pomo">
              <div class="pomo-ring" id="pomo-ring" style="--p:0">
                <div class="pomo-time" id="pomo-time">${Utils.fmtClock(s.settings.pomoMinutes * 60)}</div>
                <div class="pomo-label" id="pomo-label">准备开始</div>
              </div>
              <div class="pomo-actions">
                <button class="btn btn-primary" id="pomo-toggle">${icon.play}开始</button>
                <button class="btn" id="pomo-reset">${icon.reset}重置</button>
              </div>
              <div class="pomo-task" id="pomo-task"></div>
            </div>
          </section>

          <section class="card">
            <div class="card-head">
              <h2 class="card-title">${icon.link}常用链接</h2>
              <div class="card-tools">
                <button class="btn btn-sm btn-ghost" data-act="new-link">${icon.plus}添加</button>
              </div>
            </div>
            ${s.links.length ? `
              <div class="link-grid">
                ${s.links.map((l) => `
                  <a class="link-item" href="${esc(l.url)}" target="_blank" rel="noopener" title="${esc(l.url)}">
                    <span class="link-fav">${esc((l.name || '?').slice(0, 1))}</span>
                    <span class="link-name">${esc(l.name)}</span>
                    <button class="link-del" data-del-link="${l.id}" title="删除">×</button>
                  </a>
                `).join('')}
              </div>
            ` : empty('还没有链接，点右上角添加', 'link')}
          </section>
        </div>
      </div>
    `;
  };

  afterRender.today = (view) => {
    // 快速添加任务
    view.querySelector('[data-form="quick-task"]').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target;
      const title = f.title.value.trim();
      if (!title) return;
      Store.addTask({ title, priority: f.priority.value, due: today() });
      Utils.toast('已添加到今日待办');
    });

    // 随手记自动保存
    const scratch = view.querySelector('#scratch');
    const hint = view.querySelector('#scratch-hint');
    const save = Utils.debounce(() => {
      Store.setScratch(scratch.value);
      hint.textContent = '已自动保存';
      setTimeout(() => (hint.textContent = ''), 1500);
    }, 500);
    scratch.addEventListener('input', save);

    // 番茄钟
    bindPomo(view);

    // 链接删除
    view.querySelectorAll('[data-del-link]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        Store.removeLink(btn.dataset.delLink);
      });
    });
  };

  /* ---------- 番茄钟 ---------- */
  function bindPomo(view) {
    const sel = view.querySelector('#pomo-minutes');
    if (!view.querySelector('#pomo-ring')) return;

    const minutes = Store.state.settings.pomoMinutes || 25;
    if (!pomo.total) pomo.total = minutes * 60;
    if (!pomo.remain) pomo.remain = pomo.total;

    // 每次都重新查询 DOM：计时中发生重渲染也能继续刷新
    const paint = () => {
      const ring = document.querySelector('#pomo-ring');
      if (!ring) return;
      const timeEl = document.querySelector('#pomo-time');
      const labelEl = document.querySelector('#pomo-label');
      const toggle = document.querySelector('#pomo-toggle');
      const taskEl = document.querySelector('#pomo-task');
      const p = pomo.total ? ((pomo.total - pomo.remain) / pomo.total) * 100 : 0;
      ring.style.setProperty('--p', p.toFixed(1));
      if (timeEl) timeEl.textContent = Utils.fmtClock(pomo.remain);
      if (labelEl) labelEl.textContent = pomo.running ? '专注中…' : pomo.remain === pomo.total ? '准备开始' : '已暂停';
      if (toggle) toggle.innerHTML = pomo.running ? `${icon.pause}暂停` : `${icon.play}${pomo.remain === pomo.total ? '开始' : '继续'}`;
      if (taskEl) taskEl.textContent = pomo.taskTitle ? `专注：${pomo.taskTitle}` : '';
    };
    paint();

    const finish = () => {
      clearInterval(pomo.timer);
      pomo.running = false;
      const done = Math.round(pomo.total / 60);
      pomo.remain = pomo.total;
      pomo.taskTitle = '';
      Store.logFocus(done); // 会触发重渲染
      Utils.toast(`专注完成 ${done} 分钟，休息一下 ☕`);
    };

    view.querySelector('#pomo-toggle').addEventListener('click', () => {
      if (pomo.running) {
        clearInterval(pomo.timer);
        pomo.running = false;
        paint();
        return;
      }
      if (!pomo.taskTitle) {
        const first = sortTasks(Store.state.tasks.filter((t) => !t.done))[0];
        pomo.taskTitle = first ? first.title : '';
      }
      pomo.running = true;
      clearInterval(pomo.timer);
      pomo.timer = setInterval(() => {
        pomo.remain -= 1;
        if (pomo.remain <= 0) return finish();
        paint();
      }, 1000);
      paint();
    });

    view.querySelector('#pomo-reset').addEventListener('click', () => {
      clearInterval(pomo.timer);
      pomo.running = false;
      pomo.total = (Store.state.settings.pomoMinutes || 25) * 60;
      pomo.remain = pomo.total;
      pomo.taskTitle = '';
      paint();
    });

    sel.addEventListener('change', () => {
      const m = Number(sel.value);
      clearInterval(pomo.timer);
      pomo.running = false;
      pomo.total = m * 60;
      pomo.remain = pomo.total;
      pomo.taskTitle = '';
      Store.setSetting('pomoMinutes', m); // 触发重渲染
    });
  }

  /* ================= 任务 ================= */
  views.tasks = (s) => {
    const f = ui.taskFilter;
    const projects = [...new Set(s.tasks.map((t) => t.project).filter(Boolean))];
    const kw = f.q.trim().toLowerCase();

    let list = s.tasks.filter((t) => {
      if (f.status === 'open' && t.done) return false;
      if (f.status === 'done' && !t.done) return false;
      if (f.project !== 'all' && t.project !== f.project) return false;
      if (kw && !(`${t.title} ${t.note || ''} ${t.project || ''}`.toLowerCase().includes(kw))) return false;
      return true;
    });
    list = sortTasks(list);

    const openCount = s.tasks.filter((t) => !t.done).length;
    const doneCount = s.tasks.length - openCount;

    return `
      <div class="page-head">
        <div>
          <h1 class="page-title">任务</h1>
          <div class="page-sub">${openCount} 项待办 · ${doneCount} 项已完成</div>
        </div>
        <div class="page-actions">
          <div class="seg">
            <button class="${ui.taskView === 'list' ? 'active' : ''}" data-taskview="list">${icon.list} 列表</button>
            <button class="${ui.taskView === 'board' ? 'active' : ''}" data-taskview="board">${icon.board} 看板</button>
          </div>
          <button class="btn btn-primary" data-act="new-task">${icon.plus}新建任务</button>
        </div>
      </div>

      <div class="toolbar">
        <div class="seg">
          <button class="${f.status === 'open' ? 'active' : ''}" data-status="open">待办</button>
          <button class="${f.status === 'done' ? 'active' : ''}" data-status="done">已完成</button>
          <button class="${f.status === 'all' ? 'active' : ''}" data-status="all">全部</button>
        </div>
        <select class="select" id="f-project">
          <option value="all">全部项目</option>
          ${projects.map((p) => `<option value="${esc(p)}" ${f.project === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}
        </select>
        <input class="input" id="f-q" placeholder="搜索任务…" value="${esc(f.q)}">
        ${doneCount ? `<button class="btn btn-ghost btn-sm" data-act="clear-done" style="margin-left:auto">${icon.trash}清除已完成</button>` : ''}
      </div>

      ${ui.taskView === 'board' ? boardHtml(list) : listHtml(list, f)}
    `;
  };

  function listHtml(list, f) {
    if (!list.length) return `<section class="card">${empty(f.q || f.project !== 'all' ? '没有匹配的任务' : '还没有任务，按 N 新建一条')}</section>`;

    if (f.status === 'done' || f.status === 'all') {
      const open = list.filter((t) => !t.done);
      const done = list.filter((t) => t.done);
      return `
        ${open.length ? `<section class="card"><div class="group-title" style="padding-top:0">待办 <span class="count">${open.length}</span></div><div class="task-list">${open.map((t) => taskRow(t)).join('')}</div></section>` : ''}
        ${done.length ? `<section class="card" style="margin-top:14px"><div class="group-title" style="padding-top:0">已完成 <span class="count">${done.length}</span></div><div class="task-list">${done.map((t) => taskRow(t)).join('')}</div></section>` : ''}
      `;
    }

    // 待办按时间分组
    const groups = [
      { name: '已逾期', items: [], cls: 'due-over' },
      { name: '今天', items: [], cls: 'due-today' },
      { name: '明天', items: [], cls: 'due-soon' },
      { name: '本周内', items: [] },
      { name: '以后', items: [] },
      { name: '未排期', items: [] }
    ];
    const t0 = today();
    for (const t of list) {
      if (!t.due) { groups[5].items.push(t); continue; }
      const d = diffDays(t.due, t0);
      if (d < 0) groups[0].items.push(t);
      else if (d === 0) groups[1].items.push(t);
      else if (d === 1) groups[2].items.push(t);
      else if (d <= 7) groups[3].items.push(t);
      else groups[4].items.push(t);
    }
    return `
      <section class="card">
        ${groups.filter((g) => g.items.length).map((g, i) => `
          <div class="group-title" style="${i === 0 ? 'padding-top:0' : ''}">
            ${g.name} <span class="count">${g.items.length}</span>
          </div>
          <div class="task-list">${g.items.map((t) => taskRow(t)).join('')}</div>
        `).join('')}
      </section>
    `;
  }

  function boardHtml(list) {
    const cols = [
      { id: 'todo', name: '待办', color: 'var(--muted)', items: list.filter((t) => !t.done) },
      { id: 'doing', name: '进行中', color: 'var(--accent)', items: [] },
      { id: 'done', name: '已完成', color: 'var(--success)', items: list.filter((t) => t.done) }
    ];
    return `
      <div class="board">
        ${cols.map((c) => `
          <div class="board-col" data-col="${c.id}">
            <div class="board-col-head">
              <span class="col-dot" style="background:${c.color}"></span>${c.name}
              <span class="count">${c.items.length}</span>
            </div>
            ${c.items.map((t) => `
              <div class="card-task" draggable="true" data-card="${t.id}">
                <div style="display:flex;gap:8px;align-items:flex-start">
                  <input type="checkbox" class="check" data-toggle="${t.id}" ${t.done ? 'checked' : ''}>
                  <div style="flex:1;min-width:0">
                    <div class="task-title ${t.done ? 'done' : ''}" style="${t.done ? 'color:var(--muted);text-decoration:line-through' : ''}">${esc(t.title)}</div>
                    <div class="task-meta">
                      <span class="tag p-${t.priority}">${PRIORITY[t.priority] || '中'}</span>
                      ${t.due ? `<span class="tag ${(dueInfo(t.due) || {}).cls || ''}">${(dueInfo(t.due) || {}).text || ''}</span>` : ''}
                      ${t.project ? `<span class="tag">${esc(t.project)}</span>` : ''}
                    </div>
                  </div>
                </div>
              </div>
            `).join('') || `<div class="empty" style="padding:18px 8px">拖任务到这里</div>`}
          </div>
        `).join('')}
      </div>
    `;
  }

  afterRender.tasks = (view) => {
    view.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', () => {
      ui.taskFilter.status = b.dataset.status; render();
    }));
    view.querySelectorAll('[data-taskview]').forEach((b) => b.addEventListener('click', () => {
      ui.taskView = b.dataset.taskview; render();
    }));
    const pj = view.querySelector('#f-project');
    if (pj) pj.addEventListener('change', () => { ui.taskFilter.project = pj.value; render(); });
    const q = view.querySelector('#f-q');
    if (q) {
      q.addEventListener('input', Utils.debounce(() => {
        ui.taskFilter.q = q.value;
        const pos = q.selectionStart;
        render();
        const nq = document.querySelector('#f-q');
        if (nq) { nq.focus(); nq.setSelectionRange(pos, pos); }
      }, 250));
    }

    // 看板拖拽：完成/未完成切换
    if (ui.taskView === 'board') {
      let dragId = null;
      view.querySelectorAll('[data-card]').forEach((card) => {
        card.addEventListener('dragstart', () => { dragId = card.dataset.card; card.classList.add('dragging'); });
        card.addEventListener('dragend', () => card.classList.remove('dragging'));
      });
      view.querySelectorAll('.board-col').forEach((col) => {
        col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('drag-over'); });
        col.addEventListener('dragleave', () => col.classList.remove('drag-over'));
        col.addEventListener('drop', (e) => {
          e.preventDefault();
          col.classList.remove('drag-over');
          if (!dragId) return;
          const wantDone = col.dataset.col === 'done';
          const t = Store.state.tasks.find((x) => x.id === dragId);
          if (t && t.done !== wantDone) Store.toggleTask(dragId);
          dragId = null;
        });
      });
    }
  };

  /* ================= 日历 ================= */
  views.calendar = (s) => {
    const [y, m] = ui.calMonth.split('-').map(Number);
    const first = new Date(y, m - 1, 1);
    const startOffset = (first.getDay() + 6) % 7; // 周一开头
    const daysInMonth = new Date(y, m, 0).getDate();
    const cells = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    while (cells.length % 7) cells.push(null);

    const byDate = {};
    for (const t of s.tasks) if (t.due) (byDate[t.due] = byDate[t.due] || []).push(t);

    const sel = ui.calSelected;
    const selTasks = sortTasks(byDate[sel] || []);

    return `
      <div class="page-head">
        <div>
          <h1 class="page-title">日历</h1>
          <div class="page-sub">按截止日期查看任务</div>
        </div>
        <div class="page-actions">
          <button class="btn" data-cal="prev">${icon.arrowLeft}上月</button>
          <button class="btn" data-cal="today">今天</button>
          <button class="btn" data-cal="next">下月</button>
        </div>
      </div>

      <div class="cal-wrap">
        <section class="card">
          <div class="cal-head"><div class="cal-month">${y} 年 ${m} 月</div></div>
          <div class="cal-grid">
            ${['一', '二', '三', '四', '五', '六', '日'].map((d) => `<div class="cal-dow">${d}</div>`).join('')}
            ${cells.map((d) => {
              if (!d) return `<div class="cal-day outside" style="visibility:hidden"></div>`;
              const items = sortTasks(byDate[d] || []);
              const cls = [d === today() ? 'today' : '', d === sel ? 'selected' : ''].join(' ');
              return `
                <div class="cal-day ${cls}" data-day="${d}">
                  <div class="cal-day-num"><span>${Number(d.slice(8))}</span>${items.length ? `<span>${items.length}</span>` : ''}</div>
                  ${items.slice(0, 2).map((t) => `<div class="cal-chip p-${t.priority} ${t.done ? 'done' : ''}">${esc(t.title)}</div>`).join('')}
                  ${items.length > 2 ? `<div class="cal-more">+${items.length - 2} 项</div>` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <h2 class="card-title">${icon.calendar}${fmtDate(sel)} · ${weekday(sel)}</h2>
            <div class="card-tools">
              <button class="btn btn-sm btn-primary" data-act="new-task-on" data-date="${sel}">${icon.plus}添加</button>
            </div>
          </div>
          <div class="task-list">
            ${selTasks.length ? selTasks.map((t) => taskRow(t)).join('') : empty('这天没有安排')}
          </div>
        </section>
      </div>
    `;
  };

  afterRender.calendar = (view) => {
    view.querySelectorAll('[data-day]').forEach((el) => el.addEventListener('click', () => {
      ui.calSelected = el.dataset.day;
      ui.calMonth = el.dataset.day.slice(0, 7);
      render();
    }));
    const shift = (n) => {
      const [y, m] = ui.calMonth.split('-').map(Number);
      const d = new Date(y, m - 1 + n, 1);
      ui.calMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      render();
    };
    view.querySelector('[data-cal="prev"]').addEventListener('click', () => shift(-1));
    view.querySelector('[data-cal="next"]').addEventListener('click', () => shift(1));
    view.querySelector('[data-cal="today"]').addEventListener('click', () => {
      ui.calMonth = today().slice(0, 7); ui.calSelected = today(); render();
    });
  };

  /* ================= 笔记 ================= */
  views.notes = (s) => {
    const kw = ui.noteQuery.trim().toLowerCase();
    const list = s.notes
      .filter((n) => !kw || `${n.title} ${n.content}`.toLowerCase().includes(kw))
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0));

    let cur = s.notes.find((n) => n.id === ui.noteId);
    if (!cur && list.length) { cur = list[0]; ui.noteId = cur.id; }

    return `
      <div class="page-head">
        <div>
          <h1 class="page-title">笔记</h1>
          <div class="page-sub">${s.notes.length} 篇 · 支持 Markdown</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" data-act="new-note">${icon.plus}新建笔记</button>
        </div>
      </div>

      <div class="notes-wrap">
        <div class="card" style="padding:12px">
          <input class="input" id="note-q" placeholder="搜索笔记…" value="${esc(ui.noteQuery)}" style="margin-bottom:10px">
          <div class="note-list">
            ${list.length ? list.map((n) => `
              <div class="note-item ${cur && cur.id === n.id ? 'active' : ''}" data-note="${n.id}">
                <div class="note-item-title">${n.pinned ? '📌 ' : ''}${esc(n.title || '未命名笔记')}</div>
                <div class="note-item-excerpt">${esc((n.content || '').replace(/[#*`>\-]/g, '').slice(0, 60) || '空笔记')}</div>
                <div class="note-item-foot">${Utils.relTime(n.updatedAt)}</div>
              </div>
            `).join('') : empty('没有笔记', 'note')}
          </div>
        </div>

        <div class="card">
          ${cur ? `
            <div class="note-editor">
              <div style="display:flex;gap:8px;align-items:center">
                <input class="input note-title-input" id="note-title" value="${esc(cur.title)}" placeholder="笔记标题">
                <button class="btn btn-ghost btn-icon" id="note-pin" title="${cur.pinned ? '取消置顶' : '置顶'}">${icon.pin}</button>
                <button class="btn btn-ghost btn-icon" id="note-preview-toggle" title="${ui.notePreview ? '编辑' : '预览'}">${ui.notePreview ? icon.edit : icon.eye}</button>
                <button class="btn btn-ghost btn-icon" id="note-del" title="删除">${icon.trash}</button>
              </div>
              ${ui.notePreview
                ? `<div class="note-preview" id="note-preview">${markdown(cur.content)}</div>`
                : `<textarea class="textarea note-body" id="note-body" placeholder="开始写… 支持 Markdown（# 标题、**粗体**、- 列表、\`代码\`）">${esc(cur.content)}</textarea>`}
              <div class="setting-desc" id="note-hint"></div>
            </div>
          ` : empty('左边选一篇，或新建一篇', 'note')}
        </div>
      </div>
    `;
  };

  afterRender.notes = (view) => {
    const q = view.querySelector('#note-q');
    if (q) q.addEventListener('input', Utils.debounce(() => {
      ui.noteQuery = q.value;
      const pos = q.selectionStart;
      render();
      const nq = document.querySelector('#note-q');
      if (nq) { nq.focus(); nq.setSelectionRange(pos, pos); }
    }, 250));

    view.querySelectorAll('[data-note]').forEach((el) => el.addEventListener('click', () => {
      ui.noteId = el.dataset.note; ui.notePreview = false; render();
    }));

    if (!ui.noteId) return;
    const hint = view.querySelector('#note-hint');
    const flash = () => {
      if (!hint) return;
      hint.textContent = '已自动保存';
      setTimeout(() => (hint.textContent = ''), 1500);
    };
    const title = view.querySelector('#note-title');
    const body = view.querySelector('#note-body');
    const saveTitle = Utils.debounce((v) => { Store.updateNote(ui.noteId, { title: v }, true); flash(); refreshListTitle(v); }, 400);
    const saveBody = Utils.debounce((v) => { Store.updateNote(ui.noteId, { content: v }, true); flash(); }, 400);
    if (title) title.addEventListener('input', () => saveTitle(title.value));
    if (body) body.addEventListener('input', () => saveBody(body.value));

    function refreshListTitle(v) {
      const item = view.querySelector(`[data-note="${ui.noteId}"] .note-item-title`);
      if (item) item.textContent = v || '未命名笔记';
    }

    const pin = view.querySelector('#note-pin');
    if (pin) pin.addEventListener('click', () => {
      const n = Store.state.notes.find((x) => x.id === ui.noteId);
      Store.updateNote(ui.noteId, { pinned: !n.pinned });
    });
    const pv = view.querySelector('#note-preview-toggle');
    if (pv) pv.addEventListener('click', () => { ui.notePreview = !ui.notePreview; render(); });
    const del = view.querySelector('#note-del');
    if (del) del.addEventListener('click', () => {
      confirmModal('删除这篇笔记？', '删除后无法恢复。', () => {
        const id = ui.noteId; ui.noteId = null; Store.removeNote(id);
      });
    });
  };

  /* ================= 设置 ================= */
  views.settings = (s) => {
    const st = s.settings;
    return `
      <div class="page-head">
        <div>
          <h1 class="page-title">设置</h1>
          <div class="page-sub">个人信息、外观、数据备份</div>
        </div>
      </div>

      <div class="settings-grid">
        <section class="card">
          <div class="card-head"><h2 class="card-title">${icon.settings}基础</h2></div>
          <div class="field">
            <label>你的称呼（显示在首页问候语）</label>
            <input class="input" id="set-name" value="${esc(st.name)}" placeholder="例如：小明">
          </div>
          <div class="setting-row">
            <div class="setting-info">
              <div class="setting-name">深色模式</div>
              <div class="setting-desc">跟随你的偏好，随时切换</div>
            </div>
            <button class="btn" id="set-theme">${st.theme === 'dark' ? icon.sun : icon.moon}${st.theme === 'dark' ? '切到浅色' : '切到深色'}</button>
          </div>
          <div class="setting-row">
            <div class="setting-info">
              <div class="setting-name">专注时长</div>
              <div class="setting-desc">番茄钟单次时长</div>
            </div>
            <select class="select" id="set-pomo" style="width:110px">
              ${[15, 25, 45, 60].map((m) => `<option value="${m}" ${st.pomoMinutes === m ? 'selected' : ''}>${m} 分钟</option>`).join('')}
            </select>
          </div>
        </section>

        <section class="card">
          <div class="card-head"><h2 class="card-title">${icon.download}数据备份</h2></div>
          <div class="setting-row">
            <div class="setting-info">
              <div class="setting-name">导出备份</div>
              <div class="setting-desc">把全部数据存成 JSON 文件</div>
            </div>
            <button class="btn" id="btn-export">${icon.download}导出</button>
          </div>
          <div class="setting-row">
            <div class="setting-info">
              <div class="setting-name">导入恢复</div>
              <div class="setting-desc">用备份文件覆盖当前数据</div>
            </div>
            <button class="btn" id="btn-import">${icon.upload}导入</button>
            <input type="file" id="file-import" accept=".json,application/json" hidden>
          </div>
          <div class="setting-row">
            <div class="setting-info">
              <div class="setting-name">清空数据</div>
              <div class="setting-desc">删除全部任务、笔记和链接，不可恢复</div>
            </div>
            <button class="btn btn-danger" id="btn-reset">${icon.trash}清空</button>
          </div>
        </section>

        <section class="card">
          <div class="card-head"><h2 class="card-title">${icon.link}存储位置</h2></div>
          <div class="setting-row">
            <div class="setting-info">
              <div class="setting-name">当前：${esc(Store.adapter.label || Store.adapter.name)}</div>
              <div class="setting-desc">数据只保存在这台电脑的浏览器里，不会上传</div>
            </div>
            <span class="tag">本地优先</span>
          </div>
          <div class="setting-row">
            <div class="setting-info">
              <div class="setting-name">云端同步</div>
              <div class="setting-desc">接口已预留：实现 <code>js/store.js</code> 里的 CloudAdapter 后即可开启多设备同步</div>
            </div>
            <span class="tag">未接入</span>
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <h2 class="card-title">${icon.link}同步状态</h2>
            <button class="btn btn-sm btn-ghost" id="btn-sync-refresh">刷新</button>
          </div>
          ${syncInfo ? `
            <div class="sync-summary">
              <span class="dot"></span>
              <div class="setting-info">
                <div class="setting-name">代码已同步到 ${syncInfo.repos.length} 个位置</div>
                <div class="setting-desc">最近同步：${esc(fmtSyncTime(syncInfo.lastSync))}</div>
              </div>
              <span class="tag">正常</span>
            </div>
            <div class="sync-links">
              ${syncInfo.repos.map((r) => `
                <a class="sync-link" href="${esc(r.url)}" target="_blank" rel="noopener">
                  <span class="sync-name">${esc(r.name)}</span>
                  <span class="sync-url">${esc(r.url.replace(/^https?:\/\//, ''))}</span>
                  <span class="sync-arrow">↗</span>
                </a>
              `).join('')}
            </div>
            <div class="sync-note">任务、笔记与链接仅保存在本机浏览器，不随代码同步；换设备请用「导出备份」。</div>
          ` : `
            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-name">${syncStatus === 'loading' ? '正在读取同步状态…' : '本地运行模式'}</div>
                <div class="setting-desc">${syncStatus === 'loading' ? '请稍候' : '直接双击打开 index.html 时无法读取仓库信息；在线预览可显示完整同步状态。'}</div>
              </div>
              <span class="tag">${syncStatus === 'loading' ? '读取中' : '本地'}</span>
            </div>
          `}
        </section>

        <section class="card">
          <div class="card-head"><h2 class="card-title">${icon.key}快捷键</h2></div>
          <div class="setting-row"><div class="setting-info"><div class="setting-name">新建任务</div></div><span class="kbd">N</span></div>
          <div class="setting-row"><div class="setting-info"><div class="setting-name">切换页面</div></div><span><span class="kbd">1</span> ~ <span class="kbd">7</span></span></div>
          <div class="setting-row"><div class="setting-info"><div class="setting-name">关闭弹窗</div></div><span class="kbd">Esc</span></div>
        </section>
      </div>
    `;
  };

  afterRender.settings = (view) => {
    const name = view.querySelector('#set-name');
    name.addEventListener('input', Utils.debounce(() => {
      const v = name.value.trim();
      Store.setSetting('name', v, true);
      const brand = document.querySelector('.brand-sub');
      if (brand) brand.textContent = v || 'Personal Workbench';
    }, 400));
    view.querySelector('#set-theme').addEventListener('click', () => {
      const next = Store.state.settings.theme === 'dark' ? 'light' : 'dark';
      Store.setSetting('theme', next);
      applyTheme(next);
    });
    view.querySelector('#set-pomo').addEventListener('change', (e) => {
      Store.setSetting('pomoMinutes', Number(e.target.value));
      Utils.toast('已保存');
    });
    view.querySelector('#btn-export').addEventListener('click', () => {
      const blob = new Blob([Store.exportJSON()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `工作平台备份-${today()}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      Utils.toast('备份已导出');
    });
    const file = view.querySelector('#file-import');
    view.querySelector('#btn-import').addEventListener('click', () => file.click());
    file.addEventListener('change', () => {
      const f = file.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          Store.importJSON(String(reader.result));
          Utils.toast('导入成功');
        } catch (e) {
          Utils.toast('导入失败：' + e.message, 'error');
        }
      };
      reader.readAsText(f);
    });
    view.querySelector('#btn-reset').addEventListener('click', () => {
      confirmModal('确定清空所有数据？', '任务、笔记、链接都会被删除且无法恢复。建议先导出备份。', () => {
        Store.reset();
        Utils.toast('已恢复到初始状态');
      });
    });
    const refresh = view.querySelector('#btn-sync-refresh');
    if (refresh) refresh.addEventListener('click', () => loadSyncStatus(true));
  };

  /* ================= 弹窗 ================= */
  function openModal(title, bodyHtml, onMount) {
    const root = document.getElementById('modal-root');
    root.innerHTML = `
      <div class="modal-mask" id="modal-mask">
        <div class="modal" role="dialog" aria-modal="true">
          <div class="modal-head">
            <h3 class="modal-title">${esc(title)}</h3>
            <button class="btn btn-ghost btn-icon modal-close" data-close>${icon.x}</button>
          </div>
          ${bodyHtml}
        </div>
      </div>
    `;
    const mask = root.querySelector('#modal-mask');
    mask.addEventListener('mousedown', (e) => { if (e.target === mask) closeModal(); });
    root.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeModal));
    onMount && onMount(root.querySelector('.modal'));
    const first = root.querySelector('input, textarea, select');
    if (first) first.focus();
  }
  function closeModal() {
    const root = document.getElementById('modal-root');
    if (root) root.innerHTML = '';
  }

  function confirmModal(title, desc, onOk) {
    openModal(title, `
      <div class="setting-desc" style="font-size:13px">${esc(desc)}</div>
      <div class="modal-foot">
        <button class="btn" data-close>取消</button>
        <button class="btn btn-danger" id="ok">确认</button>
      </div>
    `, (m) => m.querySelector('#ok').addEventListener('click', () => { closeModal(); onOk(); }));
  }

  function taskModal(task, presetDate) {
    const editing = !!task;
    const t = task || { title: '', priority: 'mid', due: presetDate || '', project: '', note: '' };
    openModal(editing ? '编辑任务' : '新建任务', `
      <form id="task-form">
        <div class="field">
          <label>要做什么</label>
          <input class="input" name="title" value="${esc(t.title)}" placeholder="例如：完成周报" required>
        </div>
        <div class="row">
          <div class="field">
            <label>优先级</label>
            <select class="select" name="priority">
              <option value="high" ${t.priority === 'high' ? 'selected' : ''}>高</option>
              <option value="mid" ${t.priority === 'mid' ? 'selected' : ''}>中</option>
              <option value="low" ${t.priority === 'low' ? 'selected' : ''}>低</option>
            </select>
          </div>
          <div class="field">
            <label>截止日期</label>
            <input class="input" type="date" name="due" value="${esc(t.due)}">
          </div>
          <div class="field">
            <label>项目 / 分类</label>
            <input class="input" name="project" value="${esc(t.project || '')}" placeholder="可选" list="project-list">
            <datalist id="project-list">
              ${[...new Set(Store.state.tasks.map((x) => x.project).filter(Boolean))].map((p) => `<option value="${esc(p)}">`).join('')}
            </datalist>
          </div>
        </div>
        <div class="field">
          <label>备注</label>
          <textarea class="textarea" name="note" placeholder="可选">${esc(t.note || '')}</textarea>
        </div>
        <div class="modal-foot">
          ${editing ? `<button type="button" class="btn btn-danger" id="del-task" style="margin-right:auto">${icon.trash}删除</button>` : ''}
          <button type="button" class="btn" data-close>取消</button>
          <button type="submit" class="btn btn-primary">${editing ? '保存' : '创建'}</button>
        </div>
      </form>
    `, (m) => {
      m.querySelector('#task-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const f = e.target;
        const data = {
          title: f.title.value.trim(),
          priority: f.priority.value,
          due: f.due.value,
          project: f.project.value.trim(),
          note: f.note.value.trim()
        };
        if (!data.title) return;
        if (editing) Store.updateTask(task.id, data);
        else Store.addTask(data);
        closeModal();
        Utils.toast(editing ? '已保存' : '任务已创建');
      });
      const del = m.querySelector('#del-task');
      if (del) del.addEventListener('click', () => { closeModal(); Store.removeTask(task.id); });
    });
  }

  function linkModal() {
    openModal('添加常用链接', `
      <form id="link-form">
        <div class="field"><label>名称</label><input class="input" name="name" placeholder="例如：腾讯文档" required></div>
        <div class="field"><label>网址</label><input class="input" name="url" placeholder="https://" required></div>
        <div class="modal-foot">
          <button type="button" class="btn" data-close>取消</button>
          <button type="submit" class="btn btn-primary">添加</button>
        </div>
      </form>
    `, (m) => m.querySelector('#link-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target;
      let url = f.url.value.trim();
      if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
      Store.addLink(f.name.value, url);
      closeModal();
    }));
  }

  /* ================= 全局事件 ================= */
  function bindGlobalKeys() {
    document.addEventListener('click', (e) => {
      const routeBtn = e.target.closest('[data-route]');
      if (routeBtn) { go(routeBtn.dataset.route); return; }

      const toggle = e.target.closest('[data-toggle]');
      if (toggle) { Store.toggleTask(toggle.dataset.toggle); return; }

      const edit = e.target.closest('[data-edit]');
      if (edit) {
        const t = Store.state.tasks.find((x) => x.id === edit.dataset.edit);
        if (t) taskModal(t);
        return;
      }
      const del = e.target.closest('[data-del]');
      if (del) { Store.removeTask(del.dataset.del); Utils.toast('任务已删除'); return; }

      const act = e.target.closest('[data-act]');
      if (act) {
        const a = act.dataset.act;
        if (a === 'new-task') taskModal(null);
        else if (a === 'new-task-on') taskModal(null, act.dataset.date);
        else if (a === 'new-note') { const n = Store.addNote('未命名笔记'); ui.noteId = n.id; ui.notePreview = false; go('notes'); }
        else if (a === 'new-link') linkModal();
        else if (a === 'clear-done') {
          const n = Store.clearDoneTasks();
          Utils.toast(`已清除 ${n} 项已完成任务`);
        }
        return;
      }

      if (e.target.closest('[data-tool]')) {
        ui.toolId = e.target.closest('[data-tool]').dataset.tool;
        render();
      }
      if (e.target.closest('[data-tool-back]')) { ui.toolId = null; render(); }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { closeModal(); return; }
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.toLowerCase() === 'n') { e.preventDefault(); taskModal(null); return; }
      const nav = NAV.find((n) => n.key === e.key);
      if (nav) go(nav.id);
    });
  }

  return { init, go, render, ui, pomo, openModal, closeModal, taskRow, sortTasks, dueInfo, empty, views, afterRender };
})();

document.addEventListener('DOMContentLoaded', App.init);
