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
  const preview = $('#journal-preview');
  const previewToggle = $('#journal-preview-toggle');
  const files = $('#journal-files');
  const thumbs = $('#journal-thumbs');
  const symbols = $('#journal-symbols');
  const viewer = $('#journal-viewer');
  const editorAlert = editor.querySelector('[role=alert]');
  const labels = { life: '日常', thought: '想法' };
  const messages = {
    bad_key: '密钥不正确，请重新输入。',
    slow_down: '尝试次数过多，请稍等一分钟再登录。',
    expired: '登录已过期，请重新登录。',
    missing: '这条随记已被删除。',
    conflict: '这条随记已在其他页面更新，请先复制要保留的文字，再刷新页面。',
    content: '请输入 1 至 3000 个字符。',
    image: '图片无效，请重新选择图片。',
    size: '内容过大，请减少图片数量。',
    upload: '图片上传未完成，内容仍在，请重试。',
    unconfigured: '随记暂未开放，请稍后再来。',
    unavailable: '暂时无法连接随记服务，请稍后再试。'
  };
  const time = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
  });

  // The optional HttpOnly cookie is checked by the server. Never cache tokens or drafts.
  let token = '';
  let author = false;
  let authRevision = 0;
  let images = [];
  let processing = false;
  let items = [];
  let formulaLibrary;
  let firstPage = window.__journalFirstPage;
  let filter = 'all';
  let cursor = null;
  let revision = 0;
  let editing;
  let requestId;
  let saving = false;

  async function request(params = '', body) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), body?.images?.length ? 45000 : 10000);
    try {
      const headers = {};
      if (body) {
        headers['Content-Type'] = 'application/json';
        if (token) headers.Authorization = 'Bearer ' + token;
      }
      const early = params === '?kind=all' && firstPage;
      if (early) firstPage = null;
      const response = await (early || fetch(window.__journalUrl + params, {
        method: body ? 'POST' : 'GET', headers, body: JSON.stringify(body),
        credentials: 'include', redirect: 'error', signal: controller.signal
      }));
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

  function session(value, restored = false) {
    authRevision++;
    token = value;
    author = !!value || restored;
    login.hidden = author;
    backup.hidden = logout.hidden = compose.hidden = !author;
    feed.querySelectorAll('.journal-actions').forEach(group => { group.hidden = !author; });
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
        updateItem(item, true);
      } catch (error) {
        notice.textContent = error.message;
        notice.scrollIntoView({ block: 'center' });
      } finally {
        remove.disabled = false;
      }
    };
    actions.append(edit, remove);
    actions.hidden = !author;
    article.dataset.id = item.id;
    article.append(meta, renderBody(item), actions);
    return article;
  }

  const cacheKey = kind => 'dmh-journal-v2:' + kind;
  function cachePage() {
    try {
      localStorage.setItem(cacheKey(filter), JSON.stringify({
        expires: Date.now() + 3600000, items: items.slice(0, 20), next: items.length > 20 ? items[19].id : cursor
      }));
    } catch { /* Browsers may disable storage. */ }
  }

  function displayPage(page, append = false) {
    items = append ? items.concat(page.items) : page.items;
    cursor = page.next;
    const nodes = page.items.map(entry);
    if (append) feed.append(...nodes);
    else feed.replaceChildren(...nodes);
    showControls();
  }

  function showControls() {
    more.textContent = '加载更多';
    more.hidden = !cursor;
    empty.hidden = !!items.length;
    empty.querySelector('p').textContent = filter === 'all' ? '还没有随记。' : '还没有「' + labels[filter] + '」随记。';
    notice.textContent = '';
  }

  function updateItem(item, deleted = false) {
    ++revision;
    try {
      for (const kind of ['all', 'life', 'thought']) localStorage.removeItem(cacheKey(kind));
    } catch { /* Storage is optional. */ }
    if (!deleted && filter !== 'all' && filter !== item.kind) {
      select(item.kind, item);
      return;
    }
    const index = items.findIndex(row => row.id === item.id);
    if (index < 0 && !deleted) {
      items.unshift(item);
      feed.prepend(entry(item));
    } else if (index >= 0 && deleted) {
      items.splice(index, 1);
      feed.children[index].remove();
    } else if (index >= 0) {
      items[index] = item;
      feed.children[index].replaceWith(entry(item));
    }
    showControls();
    cachePage();
    if (!items.length && cursor) load(cursor);
    if (!deleted && index < 0) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function load(before = null, pending = null) {
    const current = ++revision;
    const loginState = authRevision;
    const query = new URLSearchParams({ kind: filter });
    if (before) query.set('before', before);
    else {
      let cached;
      try {
        const page = JSON.parse(localStorage.getItem(cacheKey(filter)));
        if (page?.expires > Date.now() && Array.isArray(page.items)) cached = page;
      } catch { /* Start without a cache. */ }
      displayPage(cached || { items: pending ? [pending] : [], next: null });
    }
    more.hidden = true;
    if (!items.length) {
      empty.hidden = true;
      notice.textContent = '正在加载…';
    }
    try {
      const page = await request('?' + query);
      if (current !== revision) return;
      if (loginState === authRevision && !token) session('', page.author === true);
      if (before || JSON.stringify(items) !== JSON.stringify(page.items)) displayPage(page, !!before);
      else {
        cursor = page.next;
        showControls();
      }
      cachePage();
    } catch (error) {
      if (current !== revision) return;
      notice.textContent = items.length && !before ? '正在显示上次保存的列表，暂时无法更新。' : error.message;
      cursor = before;
      more.textContent = '重新加载';
      more.hidden = false;
    }
  }

  function select(kind, pending) {
    filter = kind;
    for (const button of filters.children) {
      button.setAttribute('aria-pressed', String(button.dataset.kind === filter));
    }
    return load(null, pending);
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
      const data = await request('', { action: 'login', key: password.value.trim(), remember: $('#journal-remember').checked });
      if (!auth.open) return;
      session(data.token);
      auth.close();
      editorAlert.textContent = '';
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

  function loadMath() {
    if (!formulaLibrary) {
      formulaLibrary = new Promise((resolve, reject) => {
        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = '/lib/journal-math/katex.min.css';
        const js = document.createElement('script');
        js.src = '/lib/journal-math/katex.min.js';
        js.onload = () => resolve(window.katex);
        js.onerror = () => { formulaLibrary = null; reject(new Error('math')); };
        document.head.append(css, js);
      });
    }
    return formulaLibrary;
  }

  function mathNode(source) {
    const block = source.startsWith('$$');
    const size = block ? 2 : 1;
    const target = element('span', source, block ? 'journal-equation' : 'journal-inline');
    loadMath().then(katex => {
      if (!target.isConnected) return;
      katex.render(source.slice(size, -size), target, {
        displayMode: block, trust: false, throwOnError: true, maxExpand: 200, maxSize: 12
      });
    }).catch(() => {
      target.textContent = source;
      target.classList.add('journal-unrendered');
      target.title = '暂时无法显示此公式，请检查写法或刷新重试';
    });
    return target;
  }

  function picture(row, local) {
    const source = local && row.data ? 'data:image/jpeg;base64,' + row.data : row.url;
    if (!row.data && !/^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\/journal\/[a-z0-9-]+\.jpg$/i.test(source)) return null;
    if (row.data && !local) return null;
    const img = new Image(row.width, row.height);
    img.alt = '随记图片 ' + row.slot;
    img.loading = local ? 'eager' : 'lazy';
    img.decoding = 'async';
    img.src = source;
    return img;
  }

  function renderBody(item, local = false) {
    const body = element('p', '', 'journal-text');
    let offset = 0;
    const tokens = /【图片([1-6])】|(?<!\\)\$\$[\s\S]+?(?<!\\)\$\$|(?<![\\$])\$(?![\s$])(?:\\.|[^$\n\\])+(?<!\s)\$/g;
    for (const match of item.text.matchAll(tokens)) {
      const [source, slot] = match;
      let node;
      if (slot) {
        const row = item.images?.find(row => row.slot === Number(slot));
        const img = row && picture(row, local);
        if (!img) continue;
        node = element('button', '', 'journal-photo');
        node.type = 'button';
        node.append(img);
        node.onclick = () => {
          viewer.querySelector('img').src = img.src;
          viewer.showModal();
        };
      } else if (item.format === 'math') {
        node = mathNode(source);
      } else continue;
      body.append(item.text.slice(offset, match.index), node);
      offset = match.index + source.length;
    }
    body.append(item.text.slice(offset));
    return body;
  }

  viewer.onclick = () => viewer.close();
  viewer.onclose = () => viewer.querySelector('img').removeAttribute('src');

  function insert(value, selectFrom = 0, selectTo = 0) {
    const start = draft.selectionStart;
    if (draft.value.length - draft.selectionEnd + start + value.length > draft.maxLength) {
      throw Error('字数达到上限，请先缩短正文。');
    }
    draft.setRangeText(value, start, draft.selectionEnd, 'end');
    if (selectTo) draft.setSelectionRange(start + selectFrom, start + selectTo);
    draft.focus();
    count();
  }

  function showSymbols(show) {
    symbols.hidden = !show;
    $('#journal-formula').setAttribute('aria-expanded', String(show));
  }

  $('#journal-formula').onclick = () => showSymbols(symbols.hidden);
  for (const button of symbols.querySelectorAll('button')) {
    button.onclick = () => {
      const selected = draft.value.slice(draft.selectionStart, draft.selectionEnd);
      const delimiter = button.hasAttribute('data-display') ? '$$' : '$';
      const formula = selected || button.dataset.formula;
      try {
        insert(delimiter + formula + delimiter, delimiter.length, delimiter.length + formula.length);
        showSymbols(false);
      } catch (error) { editorAlert.textContent = error.message; }
    };
  }

  function marker(slot) {
    return '【图片' + slot + '】';
  }

  function showThumbs() {
    thumbs.replaceChildren();
    thumbs.hidden = images.length === 0 || !preview.hidden;
    for (const row of images) {
      const thumb = element('div', '', 'journal-thumb');
      const remove = element('button', '×');
      remove.type = 'button';
      remove.setAttribute('aria-label', '移除图片' + row.slot);
      remove.onclick = () => {
        if (processing || saving) return;
        images = images.filter(image => image !== row);
        draft.value = draft.value.replaceAll(marker(row.slot), '');
        showThumbs();
        count();
      };
      thumb.append(picture(row, true), element('span', '图 ' + row.slot), remove);
      thumbs.append(thumb);
    }
  }

  async function compress(file) {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) {
      throw Error('请选择 20 MB 以内的 JPG、PNG 或 WebP 图片。');
    }
    const img = new Image();
    const url = URL.createObjectURL(file);
    try {
      img.src = url;
      await img.decode();
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { alpha: false });
      let scale = Math.min(1, 1920 / Math.max(img.naturalWidth, img.naturalHeight));
      for (let i = 0; i < 7; i++) {
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', i ? 0.82 : 0.88));
        if (blob && blob.size <= 480 * 1024) {
          const data = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(',')[1]);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
          return { width: canvas.width, height: canvas.height, data };
        }
        scale *= 0.78;
      }
    } catch { /* Show one actionable error, without filenames. */ }
    finally { URL.revokeObjectURL(url); }
    throw Error('无法处理这张图片，请试试较小的 JPG 或 PNG。');
  }

  async function addPhotos(list) {
    if (saving || processing || !list.length || !preview.hidden) return;
    if (images.length + list.length > 6) {
      editorAlert.textContent = '每条随记最多插入 6 张图片。';
      return;
    }
    editorAlert.textContent = '';
    processing = true;
    count();
    try {
      for (const file of list) {
        const compressed = await compress(file);
        const slot = [1, 2, 3, 4, 5, 6].find(n => !images.some(row => row.slot === n));
        insert(marker(slot));
        images.push({ ...compressed, slot });
        showThumbs();
      }
    } catch (error) {
      editorAlert.textContent = error.message;
    } finally {
      processing = false;
      count();
    }
  }

  $('#journal-image').onclick = () => files.click();
  files.onchange = () => {
    addPhotos(Array.from(files.files));
    files.value = '';
  };
  draft.onpaste = event => {
    const photos = Array.from(event.clipboardData.files).filter(f => f.type.startsWith('image/'));
    if (photos.length) {
      event.preventDefault();
      addPhotos(photos);
    }
  };
  draft.ondragover = event => {
    if (event.dataTransfer.types.includes('Files')) event.preventDefault();
  };
  draft.ondrop = event => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    addPhotos(Array.from(event.dataTransfer.files));
  };

  function setPreview(show) {
    showSymbols(false);
    draft.hidden = show;
    preview.hidden = !show;
    previewToggle.textContent = show ? '继续写' : '预览';
    previewToggle.setAttribute('aria-pressed', String(show));
    preview.replaceChildren();
    if (show) preview.append(renderBody({ text: draft.value || '还没写下内容。', images, format: 'math' }, true));
    showThumbs();
    count();
  }
  previewToggle.onclick = () => {
    setPreview(preview.hidden);
    if (preview.hidden) draft.focus();
  };

  function count() {
    $('output').textContent = draft.value.length + ' / 3000';
    save.disabled = saving || processing || !draft.value.trim();
    save.textContent = processing ? '处理图片…' : saving ? '正在保存…' : editing ? '保存修改' : '公开发布';
    draft.readOnly = saving || processing;
    $('#journal-image').disabled = $('#journal-formula').disabled = saving || processing || !preview.hidden;
    previewToggle.disabled = saving || processing;
    for (const input of symbols.querySelectorAll('button')) input.disabled = saving || processing;
  }

  function openEditor(item) {
    editing = item;
    images = Array.from(item?.images || []);
    requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
    $('#journal-editor-title').textContent = item ? '编辑随记' : '写随记';
    editor.querySelector('[role=alert]').textContent = '';
    editor.querySelector('form').elements.kind.value = item?.kind || (filter === 'thought' ? 'thought' : 'life');
    draft.value = item?.text || '';
    setPreview(false);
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
    if (saving || processing || (changed() && !confirm('放弃未保存的内容？'))) event.preventDefault();
  };
  editor.onclose = () => {
    images = [];
    preview.replaceChildren();
    thumbs.replaceChildren();
    draft.value = '';
  };
  editor.querySelector('[data-cancel]').onclick = () => {
    if (editor.dispatchEvent(new Event('cancel', { cancelable: true }))) editor.close();
  };
  auth.querySelector('[data-cancel]').onclick = () => auth.close();
  draft.oninput = count;
  editor.onsubmit = async event => {
    event.preventDefault();
    if (saving || processing || !draft.value.trim()) return;
    if (!author) return showLogin();
    if (images.some(row => !draft.value.includes(marker(row.slot)))) {
      editorAlert.textContent = '正文中缺少图片标记。请恢复标记，或点缩略图上的 × 移除图片。';
      return;
    }
    const kind = event.target.elements.kind.value;
    const operation = editing ? { action: 'edit', id: editing.id, version: editing.version } : { action: 'publish', requestId };
    saving = true;
    draft.readOnly = true;
    for (const input of event.target.elements.kind) input.disabled = true;
    count();
    const alert = editor.querySelector('[role=alert]');
    alert.textContent = '';
    try {
      const { item } = await request('', { ...operation, kind, text: draft.value, images, format: 'math' });
      if (item.text !== draft.value.trim() || item.kind !== kind) {
        alert.textContent = '上一版已发布。请复制当前文字，再打开已发布的随记进行编辑。';
        await load();
        return;
      }
      editor.close();
      draft.value = '';
      updateItem(item);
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
