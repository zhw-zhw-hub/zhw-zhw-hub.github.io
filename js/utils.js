/* ============================================================
 * 工具函数：日期 / 文本 / 图标 / Markdown / Toast
 * ============================================================ */

const Utils = (() => {
  const pad = (n) => String(n).padStart(2, '0');

  /* ---------- 日期 ---------- */
  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function parseDate(s) {
    if (!s) return null;
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function fmtDate(s) {
    const d = parseDate(s);
    if (!d) return '';
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }
  function addDays(s, n) {
    const d = parseDate(s);
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  /** a - b，单位天 */
  function diffDays(a, b) {
    const da = parseDate(a), db = parseDate(b);
    return Math.round((da - db) / 86400000);
  }
  function weekday(s) {
    const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return names[parseDate(s).getDay()];
  }
  function greeting() {
    const h = new Date().getHours();
    if (h < 6) return '夜深了';
    if (h < 11) return '早上好';
    if (h < 14) return '中午好';
    if (h < 18) return '下午好';
    return '晚上好';
  }
  function fmtClock(sec) {
    const m = Math.floor(sec / 60), s = sec % 60;
    return `${pad(m)}:${pad(s)}`;
  }
  function relTime(ts) {
    if (!ts) return '';
    const diff = Date.now() - ts;
    const min = Math.floor(diff / 60000);
    if (min < 1) return '刚刚';
    if (min < 60) return `${min} 分钟前`;
    const h = Math.floor(min / 60);
    if (h < 24) return `${h} 小时前`;
    const d = Math.floor(h / 24);
    if (d < 30) return `${d} 天前`;
    return new Date(ts).toLocaleDateString('zh-CN');
  }

  /* ---------- 基础 ---------- */
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function debounce(fn, wait = 300) {
    let t;
    return (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), wait);
    };
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('已复制到剪贴板');
    } catch (e) {
      // file:// 下 clipboard 可能不可用，降级处理
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      toast('已复制到剪贴板');
    }
  }

  /* ---------- Toast ---------- */
  function toast(msg, type = 'ok') {
    let wrap = document.getElementById('toast-wrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'toast-wrap';
      wrap.className = 'toast-wrap';
      document.body.appendChild(wrap);
    }
    const el = document.createElement('div');
    el.className = 'toast';
    if (type === 'error') el.style.background = 'var(--danger)';
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => el.remove(), 2400);
  }

  /* ---------- 极简 Markdown ---------- */
  function inlineMd(text) {
    return esc(text)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
      .replace(/~~([^~]+)~~/g, '<del>$1</del>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  }
  function markdown(src) {
    const lines = String(src || '').split('\n');
    const out = [];
    let inCode = false, listType = null, para = [];

    const flushPara = () => {
      if (para.length) { out.push(`<p>${inlineMd(para.join(' '))}</p>`); para = []; }
    };
    const closeList = () => {
      if (listType) { out.push(`</${listType}>`); listType = null; }
    };

    for (const raw of lines) {
      const line = raw.replace(/\s+$/, '');

      if (line.trim().startsWith('```')) {
        flushPara(); closeList();
        if (inCode) { out.push('</code></pre>'); inCode = false; }
        else { out.push('<pre><code>'); inCode = true; }
        continue;
      }
      if (inCode) { out.push(esc(raw) + '\n'); continue; }

      if (!line.trim()) { flushPara(); closeList(); continue; }

      const h = line.match(/^(#{1,3})\s+(.*)$/);
      if (h) { flushPara(); closeList(); out.push(`<h${h[1].length}>${inlineMd(h[2])}</h${h[1].length}>`); continue; }

      if (/^(-{3,}|\*{3,})$/.test(line.trim())) { flushPara(); closeList(); out.push('<hr>'); continue; }

      if (/^>\s?/.test(line)) {
        flushPara(); closeList();
        out.push(`<blockquote>${inlineMd(line.replace(/^>\s?/, ''))}</blockquote>`);
        continue;
      }

      const ul = line.match(/^\s*[-*+]\s+(.*)$/);
      const ol = line.match(/^\s*\d+\.\s+(.*)$/);
      if (ul || ol) {
        flushPara();
        const want = ul ? 'ul' : 'ol';
        if (listType !== want) { closeList(); out.push(`<${want}>`); listType = want; }
        let item = (ul || ol)[1];
        item = item.replace(/^\[ \]\s*/, '☐ ').replace(/^\[x\]\s*/i, '☑ ');
        out.push(`<li>${inlineMd(item)}</li>`);
        continue;
      }

      closeList();
      para.push(line.trim());
    }
    flushPara(); closeList();
    if (inCode) out.push('</code></pre>');
    return out.join('\n');
  }

  /* ---------- 图标（线性风格，24 网格） ---------- */
  const P = (d, extra = '') =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${extra}<path d="${d}"/></svg>`;

  const icon = {
    home: P('M3 10.5 12 3l9 7.5M5.5 9v10.5h13V9'),
    check: P('M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11'),
    calendar: P('M8 2v4M16 2v4M3 9h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z'),
    note: P('M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5'),
    tool: P('M14.7 6.3a4 4 0 0 0 5.3 5.3l-9.6 9.6a2.1 2.1 0 0 1-3-3l9.6-9.6z'),
    settings: P('M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', '<path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.9-1.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    plus: P('M12 5v14M5 12h14'),
    trash: P('M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6'),
    edit: P('M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z'),
    clock: P('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2'),
    play: P('M7 4.5v15l12-7.5z'),
    pause: P('M8 5v14M16 5v14'),
    reset: P('M3 12a9 9 0 1 0 3-6.7M3 4v5h5'),
    link: P('M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7'),
    x: P('M18 6 6 18M6 6l12 12'),
    search: P('M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3'),
    pin: P('M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3z'),
    download: P('M12 3v12M7 11l5 5 5-5M4 20h16'),
    upload: P('M12 16V4M7 9l5-5 5 5M4 20h16'),
    fire: P('M12 22c4 0 7-2.7 7-6.5 0-3.6-3-5.5-4-8.5-.5 2-2 3-3 3 0-3-1-5-2-7-1 3-5 5.5-5 10.5C5 19.3 8 22 12 22z'),
    inbox: P('M3 13h5l2 3h4l2-3h5M5 4h14l2 9v7H3v-7z'),
    code: P('M16 18l6-6-6-6M8 6l-6 6 6 6M14 4l-4 16'),
    text: P('M4 6h16M4 12h16M4 18h10'),
    hash: P('M4 9h16M4 15h16M10 3 8 21M16 3l-2 18'),
    clockTool: P('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2'),
    key: P('M15 7a4 4 0 1 1-3.9 5H8v3H5v3H2v-4l7.1-7.1A4 4 0 0 1 15 7z'),
    diff: P('M6 3v12M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9v3a3 3 0 0 1-3 3h-3M6 15V9'),
    palette: P('M12 21a9 9 0 1 1 0-18c5 0 9 3.6 9 8 0 2.5-2 4-4 4h-2a2 2 0 0 0-1.5 3.3A1.8 1.8 0 0 1 12 21z', '<circle cx="7.5" cy="10.5" r="1"/><circle cx="12" cy="7.5" r="1"/><circle cx="16.5" cy="10.5" r="1"/>'),
    board: P('M4 4h5v16H4zM10 4h5v10h-5zM16 4h4v13h-4z'),
    list: P('M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01'),
    star: P('M12 3l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.9 6.1 21l1.2-6.5L2.5 9.9 9.1 9z'),
    arrowLeft: P('M19 12H5M11 6l-6 6 6 6'),
    sun: P('M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v3M12 20v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M1 12h3M20 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1'),
    moon: P('M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'),
    eye: P('M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z', '<circle cx="12" cy="12" r="3"/>'),
    target: P('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', '<circle cx="12" cy="12" r="1"/>'),
    chat: P('M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5z')
  };

  return {
    today, parseDate, fmtDate, addDays, diffDays, weekday, greeting, fmtClock, relTime,
    uid, esc, debounce, copy, toast, markdown, icon
  };
})();
