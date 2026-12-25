/* ============================================================
 * 工具箱：全部在浏览器本地计算，不上传任何内容
 * 每个工具：{ id, name, desc, icon, render() -> html, mount(root) }
 * ============================================================ */

const Tools = (() => {
  const { esc, icon, copy, toast } = Utils;

  const list = [];
  const add = (tool) => list.push(tool);

  /* ---------- 1. JSON 格式化 ---------- */
  add({
    id: 'json',
    name: 'JSON 格式化',
    desc: '美化、压缩、校验 JSON',
    icon: 'code',
    render: () => `
      <div class="tool-bar">
        <button class="btn btn-primary" data-j="pretty">格式化</button>
        <button class="btn" data-j="min">压缩</button>
        <button class="btn" data-j="check">校验</button>
        <button class="btn btn-ghost" data-j="copy">复制结果</button>
        <button class="btn btn-ghost" data-j="clear">清空</button>
      </div>
      <div class="tool-panel">
        <div class="tool-io">
          <label>输入</label>
          <textarea class="textarea mono" id="j-in" style="min-height:280px" placeholder='{"name":"张三","list":[1,2,3]}'></textarea>
        </div>
        <div class="tool-io">
          <label>输出</label>
          <div class="output" id="j-out" style="min-height:280px"></div>
        </div>
      </div>
    `,
    mount(root) {
      const input = root.querySelector('#j-in');
      const out = root.querySelector('#j-out');
      const show = (text, err) => { out.textContent = text; out.classList.toggle('err', !!err); };
      const parse = () => {
        const raw = input.value.trim();
        if (!raw) { show('请先输入 JSON', true); return null; }
        try { return JSON.parse(raw); }
        catch (e) { show('JSON 有误：' + e.message, true); return undefined; }
      };
      root.querySelectorAll('[data-j]').forEach((b) => b.addEventListener('click', () => {
        const a = b.dataset.j;
        if (a === 'clear') { input.value = ''; show(''); return; }
        if (a === 'copy') { if (out.textContent) copy(out.textContent); return; }
        const v = parse();
        if (v === null || v === undefined) return;
        if (a === 'pretty') show(JSON.stringify(v, null, 2));
        else if (a === 'min') show(JSON.stringify(v));
        else show('✅ JSON 合法');
      }));
    }
  });

  /* ---------- 2. 文本统计 ---------- */
  add({
    id: 'count',
    name: '字数统计',
    desc: '字符、词、行、段落',
    icon: 'text',
    render: () => `
      <div class="tool-panel single">
        <div class="tool-io">
          <label>粘贴或输入文本</label>
          <textarea class="textarea" id="c-in" style="min-height:220px" placeholder="在这里输入…"></textarea>
        </div>
      </div>
      <div class="kv-list" style="margin-top:14px" id="c-out"></div>
    `,
    mount(root) {
      const input = root.querySelector('#c-in');
      const out = root.querySelector('#c-out');
      const run = () => {
        const t = input.value;
        const cjk = (t.match(/[\u4e00-\u9fa5]/g) || []).length;
        const words = (t.replace(/[\u4e00-\u9fa5]/g, ' ').match(/[A-Za-z0-9_'-]+/g) || []).length;
        const lines = t ? t.split('\n').length : 0;
        const paras = t.split(/\n\s*\n/).filter((p) => p.trim()).length;
        const items = [
          ['总字符', t.length],
          ['不含空格', t.replace(/\s/g, '').length],
          ['中文字数', cjk],
          ['英文单词', words],
          ['行数', lines],
          ['段落', paras],
          ['阅读约', Math.max(1, Math.ceil((cjk + words) / 300)) + ' 分钟']
        ];
        out.innerHTML = items.map(([k, v]) => `<div class="kv"><div class="kv-k">${k}</div><div class="kv-v">${v}</div></div>`).join('');
      };
      input.addEventListener('input', run);
      run();
    }
  });

  /* ---------- 3. 时间戳转换 ---------- */
  add({
    id: 'ts',
    name: '时间戳转换',
    desc: '时间戳 ↔ 日期时间',
    icon: 'clockTool',
    render: () => `
      <div class="tool-bar">
        <span class="setting-desc">当前时间戳（秒）：<strong id="ts-now"></strong></span>
        <button class="btn btn-sm" data-t="copy">复制</button>
      </div>
      <div class="tool-panel">
        <div class="tool-io">
          <label>时间戳 → 日期</label>
          <input class="input" id="ts-in" placeholder="例如 1766563200 或 1766563200000">
          <div class="output" id="ts-out"></div>
        </div>
        <div class="tool-io">
          <label>日期 → 时间戳</label>
          <input class="input" type="datetime-local" id="ts-date" step="1">
          <div class="output" id="ts-out2"></div>
        </div>
      </div>
    `,
    mount(root) {
      const nowEl = root.querySelector('#ts-now');
      const tick = () => (nowEl.textContent = Math.floor(Date.now() / 1000));
      tick();
      const timer = setInterval(() => { if (!document.body.contains(nowEl)) return clearInterval(timer); tick(); }, 1000);

      root.querySelector('[data-t="copy"]').addEventListener('click', () => copy(nowEl.textContent));

      const input = root.querySelector('#ts-in');
      const out = root.querySelector('#ts-out');
      input.addEventListener('input', () => {
        const v = Number(input.value.trim());
        if (!input.value.trim() || Number.isNaN(v)) { out.textContent = ''; return; }
        const ms = v < 1e11 ? v * 1000 : v;
        const d = new Date(ms);
        if (Number.isNaN(d.getTime())) { out.textContent = '无效的时间戳'; out.classList.add('err'); return; }
        out.classList.remove('err');
        out.textContent = `本地时间：${d.toLocaleString('zh-CN', { hour12: false })}\nUTC：${d.toISOString()}\n单位：${v < 1e11 ? '秒' : '毫秒'}`;
      });

      const dateIn = root.querySelector('#ts-date');
      const out2 = root.querySelector('#ts-out2');
      dateIn.addEventListener('input', () => {
        if (!dateIn.value) { out2.textContent = ''; return; }
        const ms = new Date(dateIn.value).getTime();
        if (Number.isNaN(ms)) { out2.textContent = '无效的日期'; return; }
        out2.textContent = `秒：${Math.floor(ms / 1000)}\n毫秒：${ms}`;
      });
    }
  });

  /* ---------- 4. 文本对比 ---------- */
  add({
    id: 'diff',
    name: '文本对比',
    desc: '按行比较两段文本差异',
    icon: 'diff',
    render: () => `
      <div class="tool-panel">
        <div class="tool-io">
          <label>文本 A（旧）</label>
          <textarea class="textarea mono" id="d-a" style="min-height:220px" placeholder="旧内容"></textarea>
        </div>
        <div class="tool-io">
          <label>文本 B（新）</label>
          <textarea class="textarea mono" id="d-b" style="min-height:220px" placeholder="新内容"></textarea>
        </div>
      </div>
      <div class="tool-bar" style="margin-top:12px"><button class="btn btn-primary" id="d-run">对比</button></div>
      <div class="output" id="d-out" style="min-height:120px"></div>
    `,
    mount(root) {
      const a = root.querySelector('#d-a');
      const b = root.querySelector('#d-b');
      const out = root.querySelector('#d-out');
      root.querySelector('#d-run').addEventListener('click', () => {
        const A = a.value.split('\n'), B = b.value.split('\n');
        // LCS 动态规划
        const n = A.length, m = B.length;
        const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
        for (let i = n - 1; i >= 0; i--)
          for (let j = m - 1; j >= 0; j--)
            dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
        const rows = [];
        let i = 0, j = 0, add = 0, del = 0;
        while (i < n && j < m) {
          if (A[i] === B[j]) { rows.push(`<span>  ${esc(A[i])}</span>`); i++; j++; }
          else if (dp[i + 1][j] >= dp[i][j + 1]) { rows.push(`<span class="diff-del">- ${esc(A[i])}</span>`); del++; i++; }
          else { rows.push(`<span class="diff-add">+ ${esc(B[j])}</span>`); add++; j++; }
        }
        while (i < n) { rows.push(`<span class="diff-del">- ${esc(A[i++])}</span>`); del++; }
        while (j < m) { rows.push(`<span class="diff-add">+ ${esc(B[j++])}</span>`); add++; }
        out.innerHTML = `<div style="color:var(--muted);margin-bottom:6px">新增 ${add} 行 · 删除 ${del} 行</div>${rows.join('')}` || '<span style="color:var(--muted)">两段文本完全相同</span>';
      });
    }
  });

  /* ---------- 5. 编码转换 ---------- */
  add({
    id: 'codec',
    name: '编码转换',
    desc: 'Base64 / URL 编解码',
    icon: 'hash',
    render: () => `
      <div class="tool-bar">
        <div class="seg" id="k-mode">
          <button class="active" data-m="b64">Base64</button>
          <button data-m="url">URL</button>
        </div>
        <button class="btn btn-primary" data-k="encode">编码 →</button>
        <button class="btn" data-k="decode">← 解码</button>
        <button class="btn btn-ghost" data-k="swap">交换</button>
      </div>
      <div class="tool-panel">
        <div class="tool-io">
          <label>原文</label>
          <textarea class="textarea mono" id="k-a" style="min-height:220px" placeholder="在这里输入"></textarea>
        </div>
        <div class="tool-io">
          <label>结果</label>
          <textarea class="textarea mono" id="k-b" style="min-height:220px" placeholder="结果会出现在这里"></textarea>
        </div>
      </div>
    `,
    mount(root) {
      const a = root.querySelector('#k-a');
      const b = root.querySelector('#k-b');
      let mode = 'b64';
      root.querySelectorAll('[data-m]').forEach((btn) => btn.addEventListener('click', () => {
        mode = btn.dataset.m;
        root.querySelectorAll('[data-m]').forEach((x) => x.classList.toggle('active', x === btn));
      }));
      const b64enc = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
      const b64dec = (s) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
      root.querySelectorAll('[data-k]').forEach((btn) => btn.addEventListener('click', () => {
        const act = btn.dataset.k;
        if (act === 'swap') { const t = a.value; a.value = b.value; b.value = t; return; }
        try {
          if (mode === 'b64') b.value = act === 'encode' ? b64enc(a.value) : b64dec(a.value.trim());
          else b.value = act === 'encode' ? encodeURIComponent(a.value) : decodeURIComponent(a.value);
        } catch (e) {
          toast('转换失败：输入内容不合法', 'error');
        }
      }));
    }
  });

  /* ---------- 6. 密码生成 ---------- */
  add({
    id: 'pwd',
    name: '密码生成',
    desc: '本地生成高强度随机密码',
    icon: 'key',
    render: () => `
      <div class="tool-panel single">
        <div class="tool-io">
          <label>长度：<strong id="p-len-v">16</strong></label>
          <input type="range" id="p-len" min="6" max="64" value="16">
          <div style="display:flex;gap:14px;flex-wrap:wrap;margin:6px 0">
            <label><input type="checkbox" id="p-up" checked> 大写字母</label>
            <label><input type="checkbox" id="p-low" checked> 小写字母</label>
            <label><input type="checkbox" id="p-num" checked> 数字</label>
            <label><input type="checkbox" id="p-sym" checked> 符号</label>
          </div>
          <div class="tool-bar" style="margin:4px 0 0">
            <button class="btn btn-primary" id="p-gen">生成</button>
            <button class="btn" id="p-copy">复制</button>
          </div>
          <div class="output" id="p-out" style="font-size:16px;min-height:52px"></div>
        </div>
      </div>
    `,
    mount(root) {
      const out = root.querySelector('#p-out');
      const len = root.querySelector('#p-len');
      const lenV = root.querySelector('#p-len-v');
      const gen = () => {
        let chars = '';
        if (root.querySelector('#p-up').checked) chars += 'ABCDEFGHJKLMNPQRSTUVWXYZ';
        if (root.querySelector('#p-low').checked) chars += 'abcdefghijkmnpqrstuvwxyz';
        if (root.querySelector('#p-num').checked) chars += '23456789';
        if (root.querySelector('#p-sym').checked) chars += '!@#$%^&*-_=+?';
        if (!chars) { out.textContent = '至少勾选一种字符'; return; }
        const arr = new Uint32Array(Number(len.value));
        crypto.getRandomValues(arr);
        out.textContent = Array.from(arr, (x) => chars[x % chars.length]).join('');
      };
      len.addEventListener('input', () => { lenV.textContent = len.value; gen(); });
      ['#p-up', '#p-low', '#p-num', '#p-sym'].forEach((s) => root.querySelector(s).addEventListener('change', gen));
      root.querySelector('#p-gen').addEventListener('click', gen);
      root.querySelector('#p-copy').addEventListener('click', () => out.textContent && copy(out.textContent));
      gen();
    }
  });

  /* ---------- 7. 颜色转换 ---------- */
  add({
    id: 'color',
    name: '颜色转换',
    desc: 'HEX ↔ RGB 互转',
    icon: 'palette',
    render: () => `
      <div class="tool-panel">
        <div class="tool-io">
          <label>HEX</label>
          <input class="input" id="c-hex" value="#3B6CFF" placeholder="#3B6CFF">
        </div>
        <div class="tool-io">
          <label>RGB</label>
          <input class="input" id="c-rgb" value="rgb(59, 108, 255)" placeholder="rgb(59, 108, 255)">
        </div>
      </div>
      <div style="display:flex;gap:14px;align-items:center;margin-top:14px">
        <div class="color-swatch" id="c-sw"></div>
        <div class="setting-desc" id="c-info"></div>
      </div>
    `,
    mount(root) {
      const hex = root.querySelector('#c-hex');
      const rgb = root.querySelector('#c-rgb');
      const sw = root.querySelector('#c-sw');
      const info = root.querySelector('#c-info');
      const apply = (r, g, b) => {
        const h = '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
        sw.style.background = h;
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        const l = (max + min) / 2 / 255;
        const d = max - min;
        const s = d === 0 ? 0 : d / (255 - Math.abs(max + min - 255));
        let hue = 0;
        if (d !== 0) {
          if (max === r) hue = ((g - b) / d) % 6;
          else if (max === g) hue = (b - r) / d + 2;
          else hue = (r - g) / d + 4;
          hue = Math.round(hue * 60);
          if (hue < 0) hue += 360;
        }
        info.textContent = `HSL：hsl(${hue}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
        return h;
      };
      hex.addEventListener('input', () => {
        const m = hex.value.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
        if (!m) return;
        let v = m[1];
        if (v.length === 3) v = v.split('').map((c) => c + c).join('');
        const [r, g, b] = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16));
        rgb.value = `rgb(${r}, ${g}, ${b})`;
        apply(r, g, b);
      });
      rgb.addEventListener('input', () => {
        const m = rgb.value.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
        if (!m) return;
        const [r, g, b] = [m[1], m[2], m[3]].map((x) => Math.min(255, Number(x)));
        hex.value = apply(r, g, b);
      });
      hex.dispatchEvent(new Event('input'));
    }
  });

  /* ---------- 工具箱视图注册到 App ---------- */
  function registerView() {
    App.views.tools = () => {
      if (App.ui.toolId) {
        const t = list.find((x) => x.id === App.ui.toolId);
        return `
          <div class="page-head">
            <div>
              <h1 class="page-title">${esc(t.name)}</h1>
              <div class="page-sub">${esc(t.desc)} · 本地计算，不联网</div>
            </div>
            <div class="page-actions">
              <button class="btn" data-tool-back>${icon.arrowLeft}返回工具箱</button>
            </div>
          </div>
          <section class="card">${t.render()}</section>
        `;
      }
      return `
        <div class="page-head">
          <div>
            <h1 class="page-title">工具箱</h1>
            <div class="page-sub">${list.length} 个小工具 · 全部在浏览器本地运行</div>
          </div>
        </div>
        <div class="tool-grid">
          ${list.map((t) => `
            <button class="tool-card" data-tool="${t.id}">
              <div class="tool-icon">${icon[t.icon] || icon.tool}</div>
              <div class="tool-name">${esc(t.name)}</div>
              <div class="tool-desc">${esc(t.desc)}</div>
            </button>
          `).join('')}
        </div>
      `;
    };
    App.afterRender.tools = (view) => {
      if (!App.ui.toolId) return;
      const t = list.find((x) => x.id === App.ui.toolId);
      if (t && t.mount) t.mount(view);
    };
  }

  return { list, registerView };
})();

Tools.registerView();
