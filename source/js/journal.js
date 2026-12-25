(() => {
  'use strict';

  const $ = selector => document.querySelector('.journal ' + selector);
  const login = $('#journal-login');
  const logout = $('#journal-logout');
  const compose = $('#journal-new');
  const backup = $('#journal-export');
  const auth = $('#journal-auth');
  const password = $('#journal-key');
  const editor = $('#journal-editor');
  const draft = $('textarea');
  const save = $('#journal-editor .journal-primary');
  const notice = $('#journal-notice');
  const feed = $('#journal-feed');
  const empty = $('#journal-empty');
  const more = $('#journal-more');
  const filters = $('.journal-filters');
  const labels = { life: '日常', thought: '想法' };
  const messages = {
    bad_key: '密钥不正确，请重新输入。',
    slow_down: '尝试次数过多，请稍等一分钟再登录。',
    expired: '登录已过期，请重新登录。',
    missing: '这条随记已被删除。',
    conflict: '这条随记已在其他页面更新，请先复制要保留的文字，再刷新页面。',
    content: '请输入 1 至 3000 个字符。',
    unconfigured: '随记暂未开放，请稍后再来。',
    unavailable: '暂时无法连接随记服务，请稍后再试。'
  };
  const time = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
  });

  // Keep the session only for this page. Never persist a key or a draft on the shared origin.
  let token = '';
  let filter = 'all';
  let cursor = null;
  let revision = 0;
  let editing;
  let requestId;
  let saving = false;

  async function request(params = '', body) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const headers = {};
      if (body) {
        headers['Content-Type'] = 'application/json';
        if (token) headers.Authorization = 'Bearer ' + token;
      }
      const response = await fetch(window.__BLOG_AI_CONFIG__.apiBaseUrl + '/api/journal' + params, {
        method: body ? 'POST' : 'GET', headers, body: JSON.stringify(body),
        credentials: 'omit', redirect: 'error', signal: controller.signal
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      return data;
    } catch (error) {
      const code = Object.hasOwn(messages, error.message) ? error.message : 'unavailable';
      if (code === 'expired') {
        session('');
        showLogin();
      }
      throw new Error(messages[code]);
    } finally {
      clearTimeout(timeout);
    }
  }

  function session(value) {
    token = value;
    login.hidden = !!value;
    backup.hidden = logout.hidden = compose.hidden = !value;
    feed.querySelectorAll('.journal-actions').forEach(group => { group.hidden = !value; });
  }

  function element(tag, text, className) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function entry(item) {
    const article = element('article', '', 'journal-entry');
    const meta = element('div', '', 'journal-meta');
    const stamp = element('time', time.format(item.createdAt));
    stamp.dateTime = new Date(item.createdAt).toISOString();
    meta.append(element('span', labels[item.kind], 'journal-' + item.kind), stamp);
    if (item.version > 1) meta.append(element('small', '已编辑'));
    const actions = element('div', '', 'journal-actions');
    const edit = element('button', '编辑');
    const remove = element('button', '删除');
    edit.onclick = () => openEditor(item);
    remove.onclick = async () => {
      if (!confirm('永久删除这条随记？删除后无法恢复。')) return;
      remove.disabled = true;
      try {
        await request('', { action: 'delete', id: item.id, version: item.version });
        await load();
      } catch (error) {
        notice.textContent = error.message;
        notice.scrollIntoView({ block: 'center' });
      } finally {
        remove.disabled = false;
      }
    };
    actions.append(edit, remove);
    actions.hidden = !token;
    article.append(meta, element('p', item.text), actions);
    return article;
  }

  async function load(before = null) {
    const current = ++revision;
    const query = new URLSearchParams({ kind: filter });
    if (before) query.set('before', before);
    else feed.replaceChildren();
    cursor = before;
    empty.hidden = more.hidden = true;
    notice.textContent = '正在加载…';
    try {
      const page = await request('?' + query);
      if (current !== revision) return;
      feed.append(...page.items.map(entry));
      cursor = page.next;
      more.textContent = '加载更多';
      more.hidden = !cursor;
      empty.hidden = !!feed.childElementCount;
      empty.querySelector('p').textContent = filter === 'all' ? '还没有随记。' : '还没有「' + labels[filter] + '」随记。';
      notice.textContent = '';
    } catch (error) {
      if (current !== revision) return;
      notice.textContent = error.message;
      more.textContent = '重新加载';
      more.hidden = false;
    }
  }

  function select(kind) {
    filter = kind;
    for (const button of filters.children) {
      button.setAttribute('aria-pressed', String(button.dataset.kind === filter));
    }
    return load();
  }

  function showLogin() {
    auth.querySelector('[role=alert]').textContent = '';
    auth.showModal();
  }

  login.onclick = showLogin;
  auth.onclose = () => { password.value = ''; };
  auth.onsubmit = async event => {
    event.preventDefault();
    const submit = auth.querySelector('.journal-primary');
    if (submit.disabled) return;
    submit.disabled = true;
    auth.querySelector('[role=alert]').textContent = '';
    try {
      const data = await request('', { action: 'login', key: password.value.trim() });
      if (!auth.open) return;
      session(data.token);
      auth.close();
      if (!editor.open) await load();
    } catch (error) {
      auth.querySelector('[role=alert]').textContent = error.message;
      password.select();
    } finally {
      submit.disabled = false;
    }
  };
  logout.onclick = async () => {
    logout.disabled = true;
    try {
      await request('', { action: 'logout' });
      session('');
      notice.textContent = '已退出写作。';
    } catch (error) {
      notice.textContent = error.message;
    } finally {
      logout.disabled = false;
    }
  };

  function count() {
    $('output').textContent = draft.value.length + ' / 3000';
    save.disabled = saving || !draft.value.trim();
  }

  function openEditor(item) {
    editing = item;
    requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
    $('#journal-editor-title').textContent = item ? '编辑随记' : '写随记';
    save.textContent = item ? '保存修改' : '公开发布';
    editor.querySelector('[role=alert]').textContent = '';
    editor.querySelector('form').elements.kind.value = item?.kind || (filter === 'thought' ? 'thought' : 'life');
    draft.value = item?.text || '';
    count();
    editor.showModal();
  }

  const changed = () => editor.open && (draft.value !== (editing?.text || '') ||
    editing && editing.kind !== editor.querySelector('form').elements.kind.value);
  window.addEventListener('beforeunload', event => {
    if (changed()) {
      event.preventDefault();
      event.returnValue = true;
    }
  });
  editor.oncancel = event => {
    if (saving || (changed() && !confirm('放弃未保存的内容？'))) event.preventDefault();
  };
  editor.querySelector('[data-cancel]').onclick = () => {
    if (editor.dispatchEvent(new Event('cancel', { cancelable: true }))) editor.close();
  };
  auth.querySelector('[data-cancel]').onclick = () => auth.close();
  draft.oninput = count;
  editor.onsubmit = async event => {
    event.preventDefault();
    if (saving || !draft.value.trim()) return;
    if (!token) return showLogin();
    const kind = event.target.elements.kind.value;
    const operation = editing ? { action: 'edit', id: editing.id, version: editing.version } : { action: 'publish', requestId };
    saving = true;
    draft.readOnly = true;
    for (const input of event.target.elements.kind) input.disabled = true;
    count();
    const alert = editor.querySelector('[role=alert]');
    alert.textContent = '';
    try {
      const { item } = await request('', { ...operation, kind, text: draft.value });
      if (item.text !== draft.value.trim() || item.kind !== kind) {
        alert.textContent = '上一版已发布。请复制当前文字，再打开已发布的随记进行编辑。';
        await load();
        return;
      }
      editor.close();
      draft.value = '';
      await select(filter === 'all' ? filter : kind);
    } catch (error) {
      alert.textContent = error.message;
    } finally {
      saving = false;
      draft.readOnly = false;
      for (const input of event.target.elements.kind) input.disabled = false;
      count();
    }
  };

  compose.onclick = () => openEditor();
  backup.onclick = async () => {
    backup.disabled = true;
    notice.textContent = '正在整理全部随记…';
    try {
      const items = [];
      let next = null;
      do {
        const page = await request(next ? '?before=' + encodeURIComponent(next) : '');
        items.push(...page.items);
        next = page.next;
      } while (next);
      if (!items.length) {
        notice.textContent = '还没有可导出的随记。';
        return;
      }
      const exportedAt = new Date().toISOString();
      const file = new Blob([JSON.stringify({ exportedAt, items }, null, 2)], { type: 'application/json' });
      const link = document.createElement('a');
      link.download = 'journal-' + exportedAt.slice(0, 10) + '.json';
      link.href = URL.createObjectURL(file);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      notice.textContent = '已生成 ' + items.length + ' 条随记的备份。';
    } catch (error) {
      notice.textContent = error.message;
    } finally {
      backup.disabled = false;
    }
  };
  more.onclick = () => load(cursor);
  for (const button of filters.children) button.onclick = () => select(button.dataset.kind);
  session('');
  load();
})();
