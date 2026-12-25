/* ============================================================
 * 数据层：本地优先 + 云端预留
 * ------------------------------------------------------------
 * 现在的默认实现是 LocalAdapter（浏览器 localStorage）。
 * 想接云端时，实现下面 CloudAdapter 注释里列出的 4 个方法，
 * 然后调用 Store.useAdapter(new CloudAdapter(...)) 即可，
 * 上层业务代码一行都不用改。
 * ============================================================ */

const Store = (() => {
  const KEY = 'pwb.state.v1';

  /** 默认数据（首次打开时的种子数据） */
  function defaultState() {
    const today = Utils.today();
    return {
      version: 1,
      settings: { name: '', theme: 'light', pomoMinutes: 25 },
      tasks: [
        { id: Utils.uid(), title: '欢迎使用个人工作平台 👋', done: false, priority: 'mid', due: today, project: '上手', createdAt: Date.now() },
        { id: Utils.uid(), title: '按 N 键快速新建一条任务', done: false, priority: 'low', due: '', project: '上手', createdAt: Date.now() + 1 },
        { id: Utils.uid(), title: '在「工具箱」里试试 JSON 格式化', done: false, priority: 'low', due: '', project: '上手', createdAt: Date.now() + 2 },
        { id: Utils.uid(), title: '去「设置」导出一次备份', done: false, priority: 'mid', due: '', project: '上手', createdAt: Date.now() + 3 }
      ],
      notes: [
        {
          id: Utils.uid(),
          title: '平台使用说明',
          content: [
            '# 个人工作平台',
            '',
            '一个纯本地、打开即用的个人效率工作台。',
            '',
            '## 快捷键',
            '- `N` 新建任务',
            '- `1`~`6` 切换页面',
            '- `Esc` 关闭弹窗',
            '',
            '## 数据存在哪',
            '所有数据保存在当前浏览器的 localStorage 里，不会上传。',
            '换电脑或清缓存前，记得到「设置 → 数据备份」导出一份 JSON。',
            '',
            '## 想接云端同步？',
            '数据层已经预留好适配器接口，改 `js/store.js` 里的 CloudAdapter 就行。'
          ].join('\n'),
          updatedAt: Date.now(),
          pinned: true
        }
      ],
      links: [
        { id: Utils.uid(), name: '腾讯文档', url: 'https://docs.qq.com' },
        { id: Utils.uid(), name: '邮箱', url: 'https://mail.qq.com' },
        { id: Utils.uid(), name: 'GitHub', url: 'https://github.com' }
      ],
      scratch: '',
      focusLog: {} // { 'YYYY-MM-DD': minutes }
    };
  }

  /* ---------------- 适配器：本地 ---------------- */
  const LocalAdapter = {
    name: 'local',
    label: '本地浏览器存储',
    load() {
      try {
        const raw = localStorage.getItem(KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (e) {
        console.warn('读取本地数据失败：', e);
        return null;
      }
    },
    save(state) {
      try {
        localStorage.setItem(KEY, JSON.stringify(state));
        return true;
      } catch (e) {
        console.error('保存失败（可能是存储空间已满）：', e);
        return false;
      }
    },
    clear() {
      localStorage.removeItem(KEY);
    }
  };

  /* ---------------- 适配器：云端（预留，未实现） ----------------
   * 需要实现的方法（签名与 LocalAdapter 保持一致）：
   *   async load()      -> Promise<state | null>   拉取全量状态
   *   async save(state) -> Promise<boolean>        推送全量状态
   *   async clear()     -> Promise<void>           清空云端数据
   *   label: string                                显示在侧边栏的名称
   * 接入后建议：启动时 load() 覆盖本地；每次 save() 之后做防抖上传。
   * ------------------------------------------------------------ */
  const CloudAdapter = {
    name: 'cloud',
    label: '云端同步（未接入）',
    async load() { throw new Error('CloudAdapter 尚未实现'); },
    async save() { throw new Error('CloudAdapter 尚未实现'); },
    async clear() { throw new Error('CloudAdapter 尚未实现'); }
  };

  let adapter = LocalAdapter;
  let state = null;
  const listeners = new Set();

  function emit() {
    listeners.forEach((fn) => {
      try { fn(state); } catch (e) { console.error(e); }
    });
  }

  function persist() {
    const ok = adapter.save(state);
    if (ok === false) Utils.toast('保存失败：本地存储可能已满，请先导出备份', 'error');
    return ok;
  }

  function init() {
    const loaded = adapter.load();
    state = loaded && loaded.version ? mergeDefaults(loaded) : defaultState();
    return state;
  }

  /** 兼容老版本缺字段的情况 */
  function mergeDefaults(s) {
    const d = defaultState();
    return {
      ...d,
      ...s,
      settings: { ...d.settings, ...(s.settings || {}) },
      tasks: Array.isArray(s.tasks) ? s.tasks : [],
      notes: Array.isArray(s.notes) ? s.notes : [],
      links: Array.isArray(s.links) ? s.links : [],
      focusLog: s.focusLog || {}
    };
  }

  function commit() {
    persist();
    emit();
  }

  return {
    init,
    get state() { return state; },
    get adapter() { return adapter; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    /** 切换适配器（预留入口） */
    useAdapter(next) { adapter = next; },

    /* ---- 任务 ---- */
    addTask(input) {
      const t = {
        id: Utils.uid(),
        title: (input.title || '').trim(),
        done: false,
        priority: input.priority || 'mid',
        due: input.due || '',
        project: (input.project || '').trim(),
        note: (input.note || '').trim(),
        createdAt: Date.now()
      };
      if (!t.title) return null;
      state.tasks.unshift(t);
      commit();
      return t;
    },
    updateTask(id, patch) {
      const t = state.tasks.find((x) => x.id === id);
      if (!t) return;
      Object.assign(t, patch);
      commit();
    },
    toggleTask(id) {
      const t = state.tasks.find((x) => x.id === id);
      if (!t) return;
      t.done = !t.done;
      t.doneAt = t.done ? Date.now() : null;
      commit();
    },
    removeTask(id) {
      state.tasks = state.tasks.filter((x) => x.id !== id);
      commit();
    },
    clearDoneTasks() {
      const before = state.tasks.length;
      state.tasks = state.tasks.filter((x) => !x.done);
      commit();
      return before - state.tasks.length;
    },

    /* ---- 笔记 ---- */
    addNote(title) {
      const n = { id: Utils.uid(), title: title || '未命名笔记', content: '', updatedAt: Date.now(), pinned: false };
      state.notes.unshift(n);
      commit();
      return n;
    },
    updateNote(id, patch, silent) {
      const n = state.notes.find((x) => x.id === id);
      if (!n) return;
      Object.assign(n, patch, { updatedAt: Date.now() });
      if (silent) persist(); else commit();
    },
    removeNote(id) {
      state.notes = state.notes.filter((x) => x.id !== id);
      commit();
    },

    /* ---- 快捷链接 ---- */
    addLink(name, url) {
      state.links.push({ id: Utils.uid(), name: name.trim(), url: url.trim() });
      commit();
    },
    removeLink(id) {
      state.links = state.links.filter((x) => x.id !== id);
      commit();
    },

    /* ---- 随手记 / 设置 / 专注 ---- */
    setScratch(text) { state.scratch = text; persist(); },
    setSetting(key, value, silent) {
      state.settings[key] = value;
      if (silent) persist(); else commit();
    },
    logFocus(minutes) {
      const d = Utils.today();
      state.focusLog[d] = (state.focusLog[d] || 0) + minutes;
      commit();
    },

    /* ---- 备份 ---- */
    exportJSON() { return JSON.stringify(state, null, 2); },
    importJSON(text) {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.tasks)) {
        throw new Error('文件格式不对：缺少 tasks 字段');
      }
      state = mergeDefaults(parsed);
      commit();
    },
    reset() {
      adapter.clear();
      state = defaultState();
      commit();
    }
  };
})();
