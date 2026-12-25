/* ============================================================
 * AI 助手：OpenAI 兼容 API（浏览器直连）
 * ------------------------------------------------------------
 * 支持 DeepSeek / Kimi / 通义千问 / 任意 OpenAI 兼容端点。
 * 配置（含 API Key）与对话存独立 localStorage 键，不进入 Store，
 * 因此不会出现在「导出备份」里，也不受「清空数据」影响。
 * ============================================================ */

const AI = (() => {
  const { esc, icon, markdown, toast, uid } = Utils;
  const KEY = 'pwb.ai.v1';

  const PROVIDERS = {
    modelscope: {
      name: '魔搭 ModelScope（每日免费）',
      base: 'https://api-inference.modelscope.cn/v1',
      model: 'Qwen/Qwen3.8-Flash-Next',
      models: [
        'deepseek-ai/DeepSeek-V4.1-Flash-1214',
        'deepseek-ai/DeepSeek-V4-Pro',
        'Qwen/Qwen4-35B-A3B',
        'Qwen/Qwen3.8-Flash-Next',
        'ZhipuAI/GLM-4.7-Flash',
        'ZhipuAI/GLM-5.2'
      ],
      docs: 'https://modelscope.cn/my/myaccesstoken'
    },
    siliconflow: {
      name: '硅基流动（免费模型）',
      base: 'https://api.siliconflow.cn/v1',
      model: 'THUDM/GLM-Z1-9B-0414',
      models: ['THUDM/GLM-Z1-9B-0414', 'tencent/Hunyuan-MT-7B'],
      docs: 'https://cloud.siliconflow.cn/account/ak'
    },
    deepseek: {
      name: 'DeepSeek',
      base: 'https://api.deepseek.com',
      model: 'deepseek-flash',
      models: ['deepseek-flash', 'deepseek-v4-pro'],
      docs: 'https://platform.deepseek.com/api_keys'
    },
    moonshot: {
      name: 'Kimi（月之暗面）',
      base: 'https://api.moonshot.cn/v1',
      model: 'moonshot-v1-8k',
      models: ['moonshot-v1-8k', 'moonshot-v1-32k', 'moonshot-v1-128k'],
      docs: 'https://platform.moonshot.cn/console/api-keys'
    },
    dashscope: {
      name: '通义千问（阿里云）',
      base: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-plus',
      models: ['qwen-plus', 'qwen-turbo', 'qwen-max'],
      docs: 'https://bailian.console.aliyun.com/'
    },
    custom: {
      name: '自定义（OpenAI 兼容）',
      base: '',
      model: '',
      models: [],
      docs: ''
    }
  };

  /* 按工作内容自动路由：仅当所选服务商的模型列表包含目标模型时生效 */
  const AUTO_ROUTES = [
    { label: '复杂推理 / 代码 / 方案', model: 'deepseek-ai/DeepSeek-V4.1-Flash-1214',
      re: /(代码|编程|debug|报错|异常|架构|方案|设计|推理|证明|数学|算法|分析|对比|评估|重构|优化|正则|sql|api|脚本|函数|策略)/i },
    { label: '写作 / 润色 / 总结', model: 'Qwen/Qwen4-35B-A3B',
      re: /(润色|改写|撰写|写一段|写篇|总结|摘要|提纲|大纲|邮件|周报|文案|翻译|纪要|续写|长文)/i },
    { label: '日常问答', model: 'Qwen/Qwen3.8-Flash-Next', re: null }
  ];

  function pickModel(text) {
    const p = PROVIDERS[cfg.provider];
    if (!cfg.autoModel || !p || !p.models.length) return cfg.model.trim();
    const hit = AUTO_ROUTES.find((r) => r.re && r.re.test(text));
    const target = (hit || AUTO_ROUTES[AUTO_ROUTES.length - 1]).model;
    return p.models.includes(target) ? target : cfg.model.trim();
  }

  function defaults() {
    return {
      provider: 'modelscope',
      base: PROVIDERS.modelscope.base,
      model: PROVIDERS.modelscope.model,
      apiKey: '',
      withTasks: true,
      autoModel: true,
      messages: []
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? { ...defaults(), ...JSON.parse(raw) } : defaults();
    } catch (e) {
      return defaults();
    }
  }

  let cfg = load();
  let controller = null;
  let streaming = false;

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(cfg)); }
    catch (e) { toast('保存 AI 配置失败', 'error'); }
  }

  /* 本机一次性配置：?ai_key=... 写入后立刻从地址栏清除，不留历史记录 */
  (function importKeyFromURL() {
    try {
      const u = new URL(location.href);
      const k = u.searchParams.get('ai_key');
      if (!k) return;
      const p = u.searchParams.get('ai_provider');
      if (p && PROVIDERS[p]) {
        cfg.provider = p;
        cfg.base = PROVIDERS[p].base;
        cfg.model = PROVIDERS[p].model;
      }
      cfg.apiKey = k.trim();
      save();
      u.searchParams.delete('ai_key');
      u.searchParams.delete('ai_provider');
      history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
    } catch (e) {}
  })();

  function endpoint(path) {
    return cfg.base.replace(/\/+$/, '') + path;
  }

  function httpError(status, detail) {
    const d = detail ? `（${detail.slice(0, 140)}）` : '';
    if (status === 401) return 'API Key 无效或已过期，请检查后重填';
    if (status === 402) return '账户余额不足，请去服务商控制台充值';
    if (status === 403) return '没有权限访问该模型，请检查 Key 与模型名' + d;
    if (status === 404) return '接口或模型不存在，请检查 Base URL 和模型名' + d;
    if (status === 429) return '请求过于频繁或额度用尽，稍后再试' + d;
    return `请求失败（${status}）${d}`;
  }

  /** 把当前未完成任务作为可选上下文注入 */
  function systemPrompt() {
    let p = '你是用户个人工作平台里的 AI 助手。回答用中文，简洁务实，直接给可执行的建议，不冗长寒暄。';
    if (cfg.withTasks && Store.state && Array.isArray(Store.state.tasks)) {
      const open = Store.state.tasks.filter((t) => !t.done).slice(0, 20);
      if (open.length) {
        p += '\n\n【当前未完成任务，仅供上下文参考】\n' +
          open.map((t) => `- ${t.title}${t.due ? `（截止 ${t.due}）` : ''}${t.priority === 'high' ? ' [高优先]' : ''}`).join('\n');
      }
    }
    return p;
  }

  function buildMessages() {
    const hist = cfg.messages.filter((m) => m.role === 'user' || m.role === 'assistant').slice(-20);
    return [{ role: 'system', content: systemPrompt() }, ...hist.map((m) => ({ role: m.role, content: m.content }))];
  }

  async function testConnection() {
    if (!cfg.apiKey) { toast('请先填写 API Key', 'error'); return; }
    try {
      const res = await fetch(endpoint('/chat/completions'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.apiKey.trim() },
        body: JSON.stringify({ model: cfg.model.trim(), messages: [{ role: 'user', content: '回复 OK' }], max_tokens: 8, stream: false })
      });
      if (!res.ok) {
        let detail = '';
        try { const j = await res.json(); detail = j.error?.message || j.message || ''; } catch (e) {}
        throw new Error(httpError(res.status, detail));
      }
      toast(`连接正常：${cfg.model.trim()}`);
    } catch (e) {
      toast('测试失败：' + (e.message || '网络不可达'), 'error');
    }
  }

  async function streamReply(onDelta, signal, modelOverride) {
    const model = (modelOverride || cfg.model).trim();
    const res = await fetch(endpoint('/chat/completions'), {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.apiKey.trim() },
      body: JSON.stringify({ model, messages: buildMessages(), stream: true, temperature: 0.7 })
    });
    if (!res.ok) {
      let detail = '';
      try { const j = await res.json(); detail = j.error?.message || j.message || ''; } catch (e) {}
      throw new Error(httpError(res.status, detail));
    }
    if (!res.body || !res.body.getReader) {
      const j = await res.json();
      const text = j.choices?.[0]?.message?.content || '';
      onDelta(text);
      return text;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buf = '', full = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        const t = line.trim();
        if (!t.startsWith('data:')) continue;
        const data = t.slice(5).trim();
        if (data === '[DONE]') return full;
        try {
          const j = JSON.parse(data);
          const delta = j.choices?.[0]?.delta?.content;
          if (delta) { full += delta; onDelta(full); }
        } catch (e) {}
      }
    }
    return full;
  }

  /* ================= 视图 ================= */
  function view(s) {
    const p = PROVIDERS[cfg.provider] || PROVIDERS.custom;
    const hasKey = !!cfg.apiKey;
    const quick = [
      '帮我按优先级排一下今天要做的事',
      '把下面这段话润色得更简洁：',
      '用大白话解释一个技术概念'
    ];
    return `
      <div class="page-head">
        <div>
          <h1 class="page-title">AI 助手</h1>
          <div class="page-sub">OpenAI 兼容接口 · 浏览器直连服务商 · Key 只存本机</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-sm" id="ai-test">${icon.check}测试连接</button>
          <button class="btn btn-sm btn-ghost" id="ai-clear">${icon.trash}清空对话</button>
        </div>
      </div>

      <section class="card ai-config">
        <div class="ai-config-grid">
          <div class="field" style="margin:0">
            <label>服务商</label>
            <select class="select" id="ai-provider">
              ${Object.entries(PROVIDERS).map(([id, v]) =>
                `<option value="${id}" ${cfg.provider === id ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}
            </select>
          </div>
          <div class="field" style="margin:0">
            <label>模型</label>
            <input class="input" id="ai-model" value="${esc(cfg.model)}" placeholder="选择服务商后自动填入" list="ai-models">
            <datalist id="ai-models">${p.models.map((m) => `<option value="${esc(m)}"></option>`).join('')}</datalist>
          </div>
          <div class="field" style="margin:0">
            <label>API Key ${hasKey ? '<span class="ai-ok">· 已保存</span>' : ''}</label>
            <div class="ai-key-row">
              <input class="input" id="ai-key" type="password" autocomplete="off"
                placeholder="${hasKey ? '已保存，留空则不修改' : '粘贴 API Key'}" value="">
              <button class="btn btn-sm" id="ai-key-show" title="显示/隐藏">${icon.eye}</button>
            </div>
          </div>
          <div class="ai-config-actions">
            <button class="btn btn-primary" id="ai-save">保存</button>
            ${hasKey ? '<button class="btn btn-ghost btn-sm" id="ai-key-del">删除 Key</button>' : ''}
            ${p.docs ? `<a class="ai-docs" href="${esc(p.docs)}" target="_blank" rel="noopener">申请 Key ↗</a>` : ''}
          </div>
        </div>
        <div class="field" style="margin:10px 0 0">
          <label>Base URL ${cfg.provider === 'custom' ? '（自定义必填）' : '（一般无需改动）'}</label>
          <input class="input mono" id="ai-base" value="${esc(cfg.base)}" placeholder="https://api.example.com/v1">
        </div>
        <div class="ai-security">
          ${icon.key} Key 仅保存在当前浏览器 localStorage，请求由浏览器直连服务商，不经过任何中转服务器；不随「导出备份」外泄。
        </div>
      </section>

      <section class="card ai-chat">
        <div class="ai-toolbar">
          <label class="ai-check"><input type="checkbox" id="ai-auto-model" ${cfg.autoModel ? 'checked' : ''}> 按内容自动选模型</label>
          <label class="ai-check"><input type="checkbox" id="ai-with-tasks" ${cfg.withTasks ? 'checked' : ''}> 带上未完成任务作为上下文</label>
          <span class="ai-count">${cfg.messages.length ? Math.ceil(cfg.messages.length / 2) + ' 轮对话' : '新对话'}</span>
        </div>
        <div class="chat-body" id="ai-body">
          ${cfg.messages.length ? cfg.messages.map((m) => chatBubble(m)).join('') : `
            <div class="chat-empty">
              <div class="chat-empty-icon">${icon.chat}</div>
              <div class="chat-empty-title">问点什么吧</div>
              <div class="chat-empty-sub">先用上面的服务商申请 Key 并保存，也可以直接点下面试试</div>
              <div class="chat-quick">
                ${quick.map((q) => `<button class="chat-quick-btn" data-quick="${esc(q)}">${esc(q)}</button>`).join('')}
              </div>
            </div>
          `}
        </div>
        <div class="chat-input-wrap">
          <textarea class="textarea" id="ai-input" rows="2" placeholder="输入问题…（Enter 发送，Shift+Enter 换行）"></textarea>
          <div class="chat-input-bar">
            <span class="ai-hint">${hasKey ? (cfg.autoModel ? '自动选模型 · ' : '') + esc(p.name) + ' · ' + esc(cfg.model) : '未配置 API Key，发送前请先保存'}</span>
            <div class="chat-input-actions">
              <button class="btn btn-sm btn-ghost" id="ai-stop" hidden>${icon.pause}停止</button>
              <button class="btn btn-primary btn-sm" id="ai-send">${icon.play}发送</button>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function chatBubble(m) {
    const who = m.role === 'user' ? '我' : 'AI';
    return `
      <div class="chat-msg ${m.role}">
        <div class="chat-who">${who}</div>
        <div class="chat-content">${m.role === 'user' ? esc(m.content).replace(/\n/g, '<br>') : markdown(m.content)}</div>
      </div>
    `;
  }

  /* ================= 事件挂载 ================= */
  function mount(view) {
    const $ = (sel) => view.querySelector(sel);
    const body = $('#ai-body');
    const input = $('#ai-input');
    const send = $('#ai-send');
    const stop = $('#ai-stop');

    const scrollBottom = () => { body.scrollTop = body.scrollHeight; };
    scrollBottom();

    const readConfig = () => {
      const pid = $('#ai-provider').value;
      const p = PROVIDERS[pid] || PROVIDERS.custom;
      cfg.provider = pid;
      cfg.base = $('#ai-base').value.trim() || p.base;
      cfg.model = $('#ai-model').value.trim() || p.model;
      const k = $('#ai-key').value.trim();
      if (k) cfg.apiKey = k;
      cfg.withTasks = $('#ai-with-tasks').checked;
      cfg.autoModel = $('#ai-auto-model').checked;
      save();
    };

    $('#ai-provider').addEventListener('change', (e) => {
      const p = PROVIDERS[e.target.value] || PROVIDERS.custom;
      $('#ai-base').value = p.base;
      $('#ai-model').value = p.model;
      $('#ai-models').innerHTML = p.models.map((m) => `<option value="${esc(m)}"></option>`).join('');
      readConfig();
      App.render();
    });
    $('#ai-save').addEventListener('click', () => {
      readConfig();
      Utils.toast(cfg.apiKey ? '已保存，可以开始对话' : '配置已保存，还需填写 API Key');
      App.render();
    });
    $('#ai-key-show').addEventListener('click', () => {
      const k = $('#ai-key');
      k.type = k.type === 'password' ? 'text' : 'password';
    });
    const delKey = $('#ai-key-del');
    if (delKey) delKey.addEventListener('click', () => {
      cfg.apiKey = '';
      save();
      Utils.toast('API Key 已删除');
      App.render();
    });
    $('#ai-test').addEventListener('click', () => { readConfig(); testConnection(); });
    $('#ai-with-tasks').addEventListener('change', () => { cfg.withTasks = $('#ai-with-tasks').checked; save(); });
    $('#ai-auto-model').addEventListener('change', () => { cfg.autoModel = $('#ai-auto-model').checked; save(); });
    $('#ai-clear').addEventListener('click', () => {
      if (streaming) return;
      if (!cfg.messages.length) { Utils.toast('对话已是空的'); return; }
      cfg.messages = [];
      save();
      App.render();
      Utils.toast('对话已清空');
    });

    view.querySelectorAll('[data-quick]').forEach((b) => b.addEventListener('click', () => {
      input.value = b.dataset.quick;
      input.focus();
    }));

    const setBusy = (busy) => {
      streaming = busy;
      send.hidden = busy;
      stop.hidden = !busy;
      input.disabled = busy;
    };

    async function sendMessage() {
      const text = input.value.trim();
      if (!text || streaming) return;
      if (!cfg.apiKey || !cfg.model || !cfg.base) {
        Utils.toast('请先填写并保存服务商、模型与 API Key', 'error');
        return;
      }
      input.value = '';
      if (!cfg.messages.length) {
        body.innerHTML = '';
      }
      cfg.messages.push({ id: uid(), role: 'user', content: text, ts: Date.now() });
      const assistant = { id: uid(), role: 'assistant', content: '', ts: Date.now() };
      cfg.messages.push(assistant);
      save();
      body.insertAdjacentHTML('beforeend', chatBubble(cfg.messages[cfg.messages.length - 2]));
      body.insertAdjacentHTML('beforeend', chatBubble(assistant));
      const last = body.querySelector('.chat-msg.assistant:last-child .chat-content');
      scrollBottom();
      setBusy(true);

      controller = new AbortController();
      const model = pickModel(text);
      const hint = $('.ai-hint');
      if (hint) hint.textContent = (cfg.autoModel ? '自动 · ' : '') + model;
      const onDelta = (delta) => {
        assistant.content = delta;
        last.innerHTML = markdown(delta);
        scrollBottom();
      };
      try {
        let full;
        try {
          full = await streamReply(onDelta, controller.signal, model);
        } catch (e) {
          const p = PROVIDERS[cfg.provider] || PROVIDERS.custom;
          const fb = p.models.includes(AUTO_ROUTES[AUTO_ROUTES.length - 1].model)
            ? AUTO_ROUTES[AUTO_ROUTES.length - 1].model : cfg.model.trim();
          if (cfg.autoModel && model !== fb && /请求过于频繁|429|过载|Overloaded|不可达/.test(e.message || '')) {
            if (hint) hint.textContent = '自动降级 · ' + fb;
            assistant.content = '';
            full = await streamReply(onDelta, controller.signal, fb);
          } else {
            throw e;
          }
        }
        if (!full) assistant.content = '（没有收到回复内容）';
        save();
        last.innerHTML = markdown(assistant.content);
      } catch (e) {
        if (e.name === 'AbortError') {
          assistant.content = assistant.content ? assistant.content + '\n\n_（已停止）_' : '（已停止）';
        } else {
          assistant.content = `⚠️ ${e.message || '请求失败'}`;
          Utils.toast(assistant.content, 'error');
        }
        save();
        last.innerHTML = markdown(assistant.content);
      } finally {
        controller = null;
        setBusy(false);
        scrollBottom();
        input.focus();
      }
    }

    send.addEventListener('click', sendMessage);
    stop.addEventListener('click', () => { if (controller) controller.abort(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        sendMessage();
      }
    });
  }

  function registerView() {
    App.views.ai = view;
    App.afterRender.ai = mount;
  }

  return { PROVIDERS, registerView, streamReply, pickModel, get config() { return cfg; } };
})();

AI.registerView();
