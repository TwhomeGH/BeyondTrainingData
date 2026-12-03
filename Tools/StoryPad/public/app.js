'use strict';

/* StoryPad 前端：單頁、無框架、無建置流程。
   目標瀏覽器是 iPad Safari，因此刻意避開需要 secure context 的 API
   （crypto.randomUUID、navigator.clipboard、File System Access）。 */

const $ = (sel) => document.querySelector(sel);

const S = {
  token: localStorage.getItem('sp_token') || '',
  tree: null,
  current: null,      // { path, hash, content, mtime }
  dirty: false,
  saving: false,
  composing: false,
  rev: 0,
  saveTimer: null,
  autosaveMs: 900,
  status: null,
  fontSize: Number(localStorage.getItem('sp_font') || 18),
  fontFamily: localStorage.getItem('sp_font_family') || 'system',
  lastSavedAt: 0,
};

const FILE = (path) => path.split('/').pop();

/* 桌機的判斷不只看寬度：iPad 横放也有 1180px，但主指標是 coarse。 */
const DESKTOP = matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine)');

/* 全部使用系統內建字型，不下載 webfont；同一組選項在 iPad 與 Windows 各自落到最接近的字。 */
const FONTS = {
  system: {
    label: '系統字體',
    hint: '黑體，最清晰',
    stack: '-apple-system, BlinkMacSystemFont, "PingFang TC", "Microsoft JhengHei", "Noto Sans TC", system-ui, sans-serif',
  },
  serif: {
    label: '明體',
    hint: '長文閱讀',
    stack: '"Noto Serif TC", "Source Han Serif TC", "Songti TC", "PMingLiU", "MingLiU", ui-serif, Georgia, serif',
  },
  kai: {
    label: '楷體',
    hint: '手稿感',
    stack: '"Kaiti TC", "BiauKai", "DFKai-SB", "Kaiti SC", "STKaiti", serif',
  },
};

function applyFontFamily(key) {
  const font = FONTS[key] ? key : 'system';
  S.fontFamily = font;
  document.documentElement.style.setProperty('--prose', FONTS[font].stack);
  localStorage.setItem('sp_font_family', font);
}

// ------------------------------------------------------------------ 網路

async function api(pathname, { method = 'GET', query, body } = {}) {
  const url = new URL(pathname, location.origin);
  for (const [k, v] of Object.entries(query || {})) {
    if (v != null) url.searchParams.set(k, v);
  }
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(S.token ? { 'X-StoryPad-Token': S.token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new Error('連不到伺服器（iPad 與電腦是否在同一個 Wi-Fi？）');
  }
  if (res.status === 401) {
    S.token = '';
    localStorage.removeItem('sp_token');
    showPair('配對已失效，請重新輸入配對碼');
    throw new Error('需要重新配對');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 409) {
    const err = new Error(data.error || '內容衝突');
    err.status = 409;
    err.data = data;
    throw err;
  }
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function showPair(message) {
  $('#pair').hidden = false;
  $('#pair-error').hidden = !message;
  $('#pair-error').textContent = message || '';
  setTimeout(() => $('#pair-code').focus(), 120);
}

// ------------------------------------------------------------------ 啟動

async function boot() {
  const fromUrl = new URL(location.href).searchParams.get('k');
  if (fromUrl) {
    S.token = fromUrl;
    localStorage.setItem('sp_token', fromUrl);
    history.replaceState(null, '', location.pathname);
  }

  try {
    await api('/api/whoami');
  } catch (err) {
    if (String(err.message).includes('配對')) return;
    console.error(err);
  }

  document.documentElement.style.setProperty('--editor-size', `${S.fontSize}px`);
  applyFontFamily(S.fontFamily);
  applyTheme();
  await refreshStatus();
  await loadTree();
  if (DESKTOP.matches && !S.current) $('#view-empty').hidden = false;
}

async function refreshStatus() {
  try {
    S.status = await api('/api/status');
    S.autosaveMs = S.status.config.autosaveMs || 900;
    renderFooter();
    updatePendingBadge();
  } catch {}
}

// ------------------------------------------------------------------ 清單

function relTime(ms) {
  const diff = Date.now() - ms;
  const min = Math.round(diff / 60000);
  if (min < 1) return '剛剛';
  if (min < 60) return `${min} 分前`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} 小時前`;
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function flatten(tree) {
  const all = [];
  for (const dir of tree.dirs) for (const f of dir.files) all.push(f);
  for (const f of tree.rootFiles) all.push(f);
  return all;
}

function fileRow(file, onClick, showDir = false) {
  const btn = document.createElement('button');
  btn.className = 'file-row';
  btn.dataset.path = file.path;
  const name = document.createElement('span');
  name.className = 'name';
  name.textContent = FILE(file.path);
  const meta = document.createElement('span');
  meta.className = 'meta';
  const dir = file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/')) : '';
  meta.textContent = showDir && dir ? `${dir} · ${relTime(file.mtime)}` : relTime(file.mtime);
  btn.append(name, meta);
  btn.addEventListener('click', onClick);
  return btn;
}

function markActiveRow() {
  const current = S.current?.path || '';
  document.querySelectorAll('.file-row').forEach((row) => {
    row.classList.toggle('active', Boolean(current) && row.dataset.path === current);
  });
}

async function loadTree() {
  const tree = await api('/api/tree');
  S.tree = tree;
  $('#repo-name').textContent = tree.root ? `· ${tree.root}` : '';
  renderRecent();
  renderTree();
  markActiveRow();
}

function renderRecent() {
  const block = $('#recent-block');
  block.textContent = '';
  if (!S.tree) return;
  const recent = flatten(S.tree).sort((a, b) => b.mtime - a.mtime).slice(0, 8);
  if (!recent.length) return;
  const h = document.createElement('h2');
  h.className = 'section-title';
  h.textContent = '最近編輯';
  block.append(h);
  for (const f of recent) block.append(fileRow(f, () => openFile(f.path), true));
}

function renderTree() {
  const block = $('#tree-block');
  block.textContent = '';
  if (!S.tree) return;

  if (S.tree.rootFiles.length) {
    const h = document.createElement('h2');
    h.className = 'section-title';
    h.textContent = '專案根目錄';
    block.append(h);
    for (const f of S.tree.rootFiles) block.append(fileRow(f, () => openFile(f.path)));
  }

  for (const dir of S.tree.dirs) {
    if (!dir.files.length) continue;
    const head = document.createElement('h2');
    head.className = 'section-title';
    head.textContent = dir.name;
    const count = document.createElement('span');
    count.className = 'muted';
    count.textContent = ` ${dir.count}`;
    head.append(count);
    block.append(head);
    for (const f of dir.files.sort((a, b) => a.path.localeCompare(b.path))) {
      block.append(fileRow(f, () => openFile(f.path)));
    }
  }

  if (!S.tree.rootFiles.length && !S.tree.dirs.some((d) => d.files.length)) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = '還沒有任何 Markdown。按右上角「＋」建立第一個檔案。';
    block.append(empty);
  }
}

function renderFooter() {
  const footer = $('#list-footer');
  footer.textContent = '';
  if (!S.status) return;

  const git = S.status.git || {};
  const pending = S.status.pending || [];

  const line = document.createElement('div');
  if (!git.enabled) {
    line.textContent = `自動 commit 停用：${git.reason || '未啟用'}`;
  } else if (pending.length) {
    const min = Math.min(...pending.map((p) => p.minutesLeft));
    line.textContent = `待 commit ${pending.length} 個檔案，最快 ${min} 分後`;
  } else {
    line.textContent = `自動 commit：閒置 ${S.status.config.idleMinutes} 分（分支 ${git.branch}）`;
  }
  footer.append(line);

  if (git.enabled) {
    const btn = document.createElement('button');
    btn.textContent = pending.length ? '立即 commit' : '已經是最新';
    btn.disabled = !pending.length;
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        const r = await api('/api/commit', { method: 'POST', body: {} });
        toast(r.committed?.length ? `已 commit ${r.committed.length} 個檔案` : '沒有需要 commit 的變更');
        await refreshStatus();
      } catch (err) {
        toast(err.message);
      }
    });
    footer.append(btn);
  }
}

// ------------------------------------------------------------------ 搜尋

let searchTimer = null;
$('#search').addEventListener('input', () => {
  const q = $('#search').value.trim();
  clearTimeout(searchTimer);
  if (!q) {
    $('#search-block').hidden = true;
    $('#recent-block').hidden = false;
    $('#tree-block').hidden = false;
    return;
  }
  searchTimer = setTimeout(() => runSearch(q), 280);
});

async function runSearch(q) {
  const block = $('#search-block');
  block.hidden = false;
  $('#recent-block').hidden = true;
  $('#tree-block').hidden = true;
  block.textContent = '';
  const h = document.createElement('h2');
  h.className = 'section-title';
  h.textContent = `搜尋「${q}」`;
  block.append(h);
  try {
    const { results } = await api('/api/search', { query: { q } });
    if (!results.length) {
      const p = document.createElement('p');
      p.className = 'empty';
      p.textContent = '沒有符合的內容。';
      block.append(p);
      return;
    }
    for (const r of results) {
      const btn = document.createElement('button');
      btn.className = 'search-hit';
      const where = document.createElement('span');
      where.className = 'where';
      where.textContent = `${r.path} · 第 ${r.line} 行`;
      const snippet = document.createElement('span');
      snippet.className = 'snippet';
      snippet.textContent = r.text;
      btn.append(where, snippet);
      btn.addEventListener('click', () => {
        $('#search').value = '';
        $('#search-block').hidden = true;
        $('#recent-block').hidden = false;
        $('#tree-block').hidden = false;
        openFile(r.path);
      });
      block.append(btn);
    }
  } catch (err) {
    toast(err.message);
  }
}

// ------------------------------------------------------------------ 編輯

async function openFile(path) {
  if (S.dirty) {
    await saveNow({ silent: true });
    if (S.dirty) return; // 有衝突時先處理完，不要切換檔案
  }
  let f;
  try {
    f = await api('/api/file', { query: { path } });
  } catch (err) {
    return toast(err.message);
  }
  S.current = { path: f.path, hash: f.hash, content: f.content, mtime: f.mtime };
  S.dirty = false;
  S.rev = 0;
  markActiveRow();

  $('#editor-title').textContent = FILE(path);
  if (DESKTOP.matches) {
    $('#view-list').hidden = false;
    $('#view-empty').hidden = true;
  } else {
    $('#view-list').hidden = true;
  }
  $('#view-editor').hidden = false;
  $('#view-preview').hidden = true;

  const ta = $('#editor');
  ta.value = f.content;
  ta.style.fontSize = `${S.fontSize}px`;
  updateCount();
  setBadge('saved');

  requestAnimationFrame(() => {
    ta.scrollTop = Number(localStorage.getItem(`sp_scroll:${path}`) || 0);
    ta.focus({ preventScroll: true });
  });
  updatePendingBadge();
  maybeRestoreDraft(path, f);
}

function setBadge(kind, text) {
  const badge = $('#save-state');
  badge.className = `badge ${kind}`;
  if (text) return (badge.textContent = text);
  const map = { saved: '已儲存', saving: '儲存中…', dirty: '未儲存', pending: '等待 commit' };
  badge.textContent = map[kind] || kind;
}

function updatePendingBadge() {
  if (!S.current || !S.status) return;
  if (S.dirty || S.saving) return;
  const mine = (S.status.pending || []).find((p) => p.path === S.current.path);
  if (mine) setBadge('pending', `等待 commit（剩 ${mine.minutesLeft} 分）`);
}

const draftKey = (path) => `sp_draft:${path}`;

function persistDraft() {
  if (!S.current) return;
  try {
    localStorage.setItem(
      draftKey(S.current.path),
      JSON.stringify({ text: $('#editor').value, ts: Date.now(), baseHash: S.current.hash }),
    );
  } catch {}
}

function maybeRestoreDraft(path, serverFile) {
  let draft = null;
  try {
    draft = JSON.parse(localStorage.getItem(draftKey(path)) || 'null');
  } catch {}
  if (!draft || !draft.text || draft.text === serverFile.content) return;

  openSheet('發現未送出的草稿', (body) => {
    const p = document.createElement('p');
    p.textContent = `有一份 ${new Date(draft.ts).toLocaleString('zh-TW', { hour12: false })} 的草稿與目前檔案不同，可能是上次連線中斷留下的。`;
    body.append(p);
  }, [
    { label: '丟棄草稿', onClick: () => { localStorage.removeItem(draftKey(path)); closeSheet(); } },
    {
      label: '載入草稿', primary: true,
      onClick: () => {
        $('#editor').value = draft.text;
        S.dirty = true;
        S.rev++;
        updateCount();
        setBadge('dirty');
        closeSheet();
        scheduleSave();
      },
    },
  ]);
}

function updateCount() {
  const text = $('#editor').value;
  const cjk = (text.match(/[\u3400-\u4dbf\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
  const words = (text.replace(/[\u3400-\u4dbf\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g, ' ')
    .match(/[A-Za-z0-9_'’-]+/g) || []).length;
  $('#char-count').textContent = `${cjk.toLocaleString()} 字 · ${words.toLocaleString()} 詞`;
}

function scheduleSave() {
  clearTimeout(S.saveTimer);
  S.saveTimer = setTimeout(() => {
    if (!S.composing) saveNow();
  }, S.autosaveMs);
}

async function saveNow({ silent = false } = {}) {
  if (!S.current || !S.dirty || S.saving) return;
  clearTimeout(S.saveTimer);
  const ta = $('#editor');
  const text = ta.value;
  const revAtSave = S.rev;
  const path = S.current.path;
  const baseHash = S.current.hash;

  S.saving = true;
  if (!silent) setBadge('saving');

  try {
    const r = await api('/api/file', {
      method: 'PUT',
      body: { path, content: text, baseHash },
    });
    S.current.hash = r.hash;
    S.current.content = text;
    S.lastSavedAt = Date.now();
    if (S.rev === revAtSave) {
      S.dirty = false;
      localStorage.removeItem(draftKey(path));
      setBadge('saved', `已儲存 ${new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })}`);
    }
    refreshStatus();
  } catch (err) {
    if (err.status === 409) {
      setBadge('dirty');
      showConflict(err.data);
    } else {
      setBadge('dirty');
      persistDraft();
      toast(`儲存失敗：${err.message}`);
    }
  } finally {
    S.saving = false;
    if (S.dirty) scheduleSave();
  }
}

function showConflict(data) {
  persistDraft();
  openSheet('檔案已被其他來源修改', (body) => {
    const p = document.createElement('p');
    p.textContent = '這份檔案在你編輯期間被電腦端或 agent 改過。選一個處理方式，三步都不會默默蓋掉內容。';
    body.append(p);
    const pre = document.createElement('div');
    pre.className = 'md';
    pre.append(renderMarkdown(data.currentContent || '', data.path));
    pre.style.maxHeight = '38dvh';
    pre.style.overflow = 'auto';
    body.append(pre);
  }, [
    {
      label: '載入新版',
      onClick: () => {
        S.current.hash = data.currentHash;
        S.current.content = data.currentContent;
        $('#editor').value = data.currentContent;
        S.dirty = false;
        S.rev++;
        updateCount();
        setBadge('saved');
        localStorage.removeItem(draftKey(S.current.path));
        closeSheet();
        refreshStatus();
      },
    },
    {
      label: '以我的覆寫',
      onClick: async () => {
        closeSheet();
        S.current.hash = data.currentHash;
        S.dirty = true;
        S.rev++;
        await saveNow();
        toast('已用你的版本覆寫');
      },
    },
    {
      label: '另存新檔', primary: true,
      onClick: () => {
        closeSheet();
        askSaveAs($('#editor').value);
      },
    },
  ]);
}

function askSaveAs(content) {
  const base = FILE(S.current.path).replace(/\.md$/i, '');
  const dir = S.current.path.includes('/') ? S.current.path.slice(0, S.current.path.lastIndexOf('/')) : '';
  const dirs = dirChoices();
  if (dir && !dirs.includes(dir)) dirs.push(dir);

  openSheet('另存新檔', (body) => {
    body.append(field('資料夾', 'select', dir, (sel) => {
      sel.id = 'saveas-dir';
      for (const name of dirs) {
        const o = document.createElement('option');
        o.value = name;
        const label = name === '' ? '/（根目錄）' : name;
        o.textContent = dirExists(name) ? label : `${label}（尚未建立）`;
        if (name === dir) o.selected = true;
        sel.append(o);
      }
    }));
    body.append(field('檔名', 'input', `${base}-複本.md`, (input) => { input.id = 'saveas-name'; }));
    body.append(pathPreviewNode('saveas-path'));
  }, [
    { label: '取消', onClick: closeSheet },
    {
      label: '建立', primary: true,
      onClick: async () => {
        const rel = composeDocPath($('#saveas-dir').value, $('#saveas-name').value);
        if (!rel) return toast('請輸入檔名');
        try {
          await api('/api/file', { method: 'POST', body: { path: rel, content } });
          closeSheet();
          await loadTree();
          openFile(rel);
          toast('已另存');
        } catch (err) {
          toast(err.message);
        }
      },
    },
  ]);

  const update = () => {
    const rel = composeDocPath($('#saveas-dir').value, $('#saveas-name').value);
    $('#saveas-path').textContent = rel ? `將建立：${rel}` : '請輸入檔名';
  };
  $('#saveas-dir').addEventListener('change', update);
  $('#saveas-name').addEventListener('input', update);
  update();
}

// ------------------------------------------------------------------ 預覽

function normalizePosix(p) {
  const out = [];
  for (const part of p.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}

const ALLOWED_TAGS = new Set([
  'P', 'BR', 'HR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'STRONG', 'B', 'EM', 'I', 'DEL', 'S', 'CODE', 'PRE', 'BLOCKQUOTE',
  'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD',
  'A', 'IMG', 'INPUT', 'SPAN', 'DIV', 'SUP', 'SUB',
]);
const ALLOWED_ATTR = new Set([
  'href', 'src', 'alt', 'title', 'class', 'colspan', 'rowspan', 'align', 'type', 'checked', 'disabled',
]);

function safeUrl(value) {
  return /^(https?:|mailto:|#|\/|\.)/i.test(value) && !/^javascript:/i.test(value);
}

function sanitize(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  const drop = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!ALLOWED_TAGS.has(node.tagName)) {
      drop.push(node);
      continue;
    }
    for (const attr of [...node.attributes]) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || !ALLOWED_ATTR.has(name)) {
        node.removeAttribute(attr.name);
      } else if ((name === 'href' || name === 'src') && !safeUrl(attr.value)) {
        node.removeAttribute(attr.name);
      }
    }
    if (node.tagName === 'A') {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
  }
  for (const n of drop) n.remove();
}

function decorateCallouts(root) {
  for (const bq of root.querySelectorAll('blockquote')) {
    const first = bq.querySelector('p');
    if (!first) continue;
    const m = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/.exec(first.textContent || '');
    if (!m) continue;
    bq.classList.add('callout');
    first.textContent = first.textContent.replace(/^\[![A-Z]+\]\s*/, '');
    const label = document.createElement('span');
    label.className = 'callout-label';
    label.textContent = m[1];
    bq.insertBefore(label, bq.firstChild);
  }
}

function rewriteImages(root, basePath) {
  const dir = basePath.includes('/') ? basePath.slice(0, basePath.lastIndexOf('/')) : '';
  for (const img of root.querySelectorAll('img')) {
    const src = img.getAttribute('src') || '';
    if (!src || /^(https?:|data:|blob:|\/media)/i.test(src)) continue;
    const rel = normalizePosix(dir ? `${dir}/${src}` : src);
    img.setAttribute('src', `/media?path=${encodeURIComponent(rel)}${S.token ? `&k=${encodeURIComponent(S.token)}` : ''}`);
  }
}

function wrapTables(root) {
  for (const table of [...root.querySelectorAll('table')]) {
    const wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    table.replaceWith(wrap);
    wrap.append(table);
  }
}

function renderMarkdown(text, basePath) {
  const frag = document.createElement('template');
  if (window.marked) {
    frag.innerHTML = window.marked.parse(text, { gfm: true, breaks: false });
  } else {
    const pre = document.createElement('pre');
    pre.textContent = text;
    frag.content.append(pre);
  }
  sanitize(frag.content);
  decorateCallouts(frag.content);
  wrapTables(frag.content);
  rewriteImages(frag.content, basePath || '');
  return frag.content;
}

function showPreview(text, title, sub) {
  $('#preview-title').textContent = title;
  $('#preview-sub').textContent = sub || '';
  const body = $('#preview-body');
  body.textContent = '';
  body.append(renderMarkdown(text, S.current?.path || title));
  body.scrollTop = 0;
  $('#view-preview').hidden = false;
  if (DESKTOP.matches) $('#view-editor').hidden = true;
}

function closePreview() {
  $('#view-preview').hidden = true;
  if (!DESKTOP.matches) return;
  if (S.current) $('#view-editor').hidden = false;
  else $('#view-empty').hidden = false;
}

// ------------------------------------------------------------------ 服務

let servicesTimer = null;
/** 啟動中旗標活在 JS，不被輪詢的重繪洗掉。 */
let servicesStarting = false;
/** 建立一次、之後只換文字：整塊重建會讓畫面毎次閃一下，也會把日誌的滾動位置洗掉。 */
const servicesUi = {
  built: false,
  spDot: null, spDetail: null,
  comfyDot: null, comfyDetail: null, comfyBtn: null,
  log: null, lastLog: '',
  pairCode: null, pairMeta: null, pairFallback: null, pairBtn: null,
};

function fmtBytes(bytes) {
  if (!bytes) return '';
  const gb = bytes / 1024 / 1024 / 1024;
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  return `${Math.round(bytes / 1024 / 1024)} MB`;
}

function buildServicesDom() {
  const body = $('#services-body');
  if (servicesUi.built) return;
  body.textContent = '';

  const row = (name) => {
    const wrap = document.createElement('div');
    wrap.className = 'service-row';
    const dot = document.createElement('span');
    dot.className = 'service-dot off';
    const info = document.createElement('div');
    info.className = 'service-info';
    const title = document.createElement('span');
    title.className = 'service-name';
    title.textContent = name;
    const sub = document.createElement('span');
    sub.className = 'muted small';
    info.append(title, sub);
    wrap.append(dot, info);
    return { wrap, dot, sub };
  };

  const sp = row('StoryPad');
  servicesUi.spDot = sp.dot;
  servicesUi.spDetail = sp.sub;
  body.append(sp.wrap);

  const comfy = row('ComfyUI');
  servicesUi.comfyDot = comfy.dot;
  servicesUi.comfyDetail = comfy.sub;
  const btn = document.createElement('button');
  btn.addEventListener('click', onComfyToggle);
  comfy.wrap.append(btn);
  servicesUi.comfyBtn = btn;
  body.append(comfy.wrap);

  const log = document.createElement('pre');
  log.className = 'log-box';
  log.textContent = '（目前沒有輸出）';
  servicesUi.log = log;
  body.append(log);

  const pairBox = document.createElement('div');
  pairBox.className = 'pair-code-box';
  const code = document.createElement('div');
  code.className = 'pair-code';
  const meta = document.createElement('div');
  meta.className = 'muted small';
  const fallback = document.createElement('div');
  fallback.className = 'muted small';
  fallback.textContent = '配對碼只在電腦上顯示（用 127.0.0.1 開啟本頁）。';
  fallback.hidden = true;
  const btn2 = document.createElement('button');
  btn2.textContent = '重新產生';
  btn2.addEventListener('click', async () => {
    try {
      await api('/api/pair/new', { method: 'POST' });
      toast('已產生新的配對碼');
      await refreshServices();
    } catch (err) {
      toast(err.message);
    }
  });
  pairBox.append(code, meta, btn2, fallback);
  servicesUi.pairCode = code;
  servicesUi.pairMeta = meta;
  servicesUi.pairBtn = btn2;
  servicesUi.pairFallback = fallback;
  body.append(pairBox);

  const devHead = document.createElement('h3');
  devHead.className = 'section-title';
  devHead.textContent = '已配對裝置';
  const devList = document.createElement('div');
  servicesUi.devices = devList;
  body.append(devHead, devList);

  const hint = document.createElement('p');
  hint.className = 'muted small service-hint';
  hint.textContent = '啟動 ComfyUI 約需 20–40 秒（載入模型另計）。停止會終止整個程序樹，正在生成的工作會中斷。';
  body.append(hint);

  servicesUi.built = true;
}

function setText(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}

async function onComfyToggle() {
  const btn = servicesUi.comfyBtn;
  const running = btn.dataset.running === '1';
  const isStarting = !running;
  if (isStarting) servicesStarting = true;
  btn.disabled = true;
  btn.textContent = isStarting ? '啟動中…' : '停止中…';
  try {
    await api(isStarting ? '/api/services/comfy/start' : '/api/services/comfy/stop', { method: 'POST' });
    toast(isStarting ? 'ComfyUI 已就緒' : 'ComfyUI 已停止');
  } catch (err) {
    toast(err.message);
  } finally {
    servicesStarting = false;
  }
  await refreshServices();
}

async function openServices() {
  $('#view-services').hidden = false;
  buildServicesDom();
  await refreshServices();
  // 只在服務視圖開著時輪詢；關掉就停，不要在背景一直打。
  clearInterval(servicesTimer);
  servicesTimer = setInterval(refreshServices, 5000);
}

function closeServices() {
  $('#view-services').hidden = true;
  clearInterval(servicesTimer);
  servicesTimer = null;
}

async function refreshServices() {
  let data;
  try {
    data = await api('/api/services');
  } catch {
    setText($('#services-sub'), '');
    return;
  }

  setText($('#services-sub'), `設定：${data.configFile}`);

  const sp = data.storypad;
  servicesUi.spDot.className = `service-dot ${sp.running ? 'on' : 'off'}`;
  setText(servicesUi.spDetail, `port ${sp.port} · v${sp.version} · 自啟：${sp.autostart ? '開' : '關'}`);

  const comfy = data.comfyui;
  servicesUi.comfyDot.className = `service-dot ${comfy.running ? 'on' : 'off'}`;
  const vram = comfy.running && comfy.vramTotal
    ? ` · VRAM ${fmtBytes(comfy.vramTotal - (comfy.vramFree || 0))} / ${fmtBytes(comfy.vramTotal)}`
    : '';
  setText(
    servicesUi.comfyDetail,
    comfy.running
      ? `執行中 · port ${comfy.port}${vram}`
      : comfy.pathsOk
        ? `已停止 · port ${comfy.port}`
        : '已停止 · 設定檔路徑不存在',
  );

  const btn = servicesUi.comfyBtn;
  const starting = servicesStarting || comfy.starting;
  btn.dataset.running = comfy.running ? '1' : '0';
  btn.className = comfy.running ? '' : 'primary';
  btn.disabled = starting || !comfy.pathsOk;
  const label = starting ? '啟動中…' : comfy.running ? '停止' : '啟動';
  if (btn.textContent !== label) btn.textContent = label;

  // 日誌：內容没變就不動 DOM；使用者往上滾時不要把他拉回最底。
  try {
    const log = await api('/api/services/comfy/log', { query: { lines: 30 } });
    const text = log.lines.length ? log.lines.join('\n') : '（目前沒有輸出）';
    if (text !== servicesUi.lastLog) {
      const pre = servicesUi.log;
      const atBottom = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 8;
      pre.textContent = text;
      servicesUi.lastLog = text;
      if (atBottom) pre.scrollTop = pre.scrollHeight;
    }
  } catch {}

  // 配對碼：只在電腦（127.0.0.1）顯示。
  let isLocal = false;
  try {
    const info = await api('/api/pair/code');
    isLocal = true;
    servicesUi.pairCode.hidden = false;
    servicesUi.pairMeta.hidden = false;
    servicesUi.pairBtn.hidden = false;
    servicesUi.pairFallback.hidden = true;
    setText(servicesUi.pairCode, info.code);
    setText(
      servicesUi.pairMeta,
      `剩 ${Math.max(0, Math.floor(info.expiresInSeconds / 60))} 分 ${info.expiresInSeconds % 60} 秒 · 已配對 ${info.devices}/${info.maxDevices} 台${info.legacy ? ' · 另有 1 個舊憑證' : ''}`,
    );
  } catch {
    servicesUi.pairCode.hidden = true;
    servicesUi.pairMeta.hidden = true;
    servicesUi.pairBtn.hidden = true;
    servicesUi.pairFallback.hidden = false;
  }

  await renderDeviceList(isLocal);
}

/** 裝置清單＋待核准請求。核准／撤銷只給本機按。 */
async function renderDeviceList(isLocal) {
  let data;
  try {
    data = await api('/api/devices');
  } catch {
    return;
  }

  const box = servicesUi.devices;
  box.textContent = '';

  if (!data.devices.length && !data.pending.length && !data.legacySharedToken) {
    const p = document.createElement('div');
    p.className = 'muted small';
    p.textContent = '還沒有任何裝置配對。';
    box.append(p);
    return;
  }

  for (const p of data.pending) {
    const row = document.createElement('div');
    row.className = 'device-row pending';
    const info = document.createElement('div');
    info.className = 'device-info';
    const name = document.createElement('span');
    name.className = 'device-name';
    name.textContent = `${p.label} 要求配對`;
    const sub = document.createElement('span');
    sub.className = 'muted small';
    sub.textContent = `${p.ip} · ${relTime(Date.parse(p.requestedAt))}`;
    info.append(name, sub);
    row.append(info);

    if (isLocal) {
      const acts = document.createElement('div');
      acts.className = 'device-actions';
      const mk = (label, onClick, primary) => {
        const b = document.createElement('button');
        b.textContent = label;
        if (primary) b.className = 'primary';
        b.addEventListener('click', onClick);
        return b;
      };
      acts.append(
        mk('允許', async () => {
          try { await api('/api/devices/approve', { method: 'POST', body: { id: p.id } }); toast('已允許這台裝置'); } catch (e) { toast(e.message); }
          await refreshServices();
        }, true),
        mk('允許 24 小時', async () => {
          try { await api('/api/devices/approve', { method: 'POST', body: { id: p.id, mode: 'temp' } }); toast('已允許 24 小時'); } catch (e) { toast(e.message); }
          await refreshServices();
        }),
        mk('拒絕', async () => {
          try { await api('/api/devices/reject', { method: 'POST', body: { id: p.id } }); toast('已拒絕'); } catch (e) { toast(e.message); }
          await refreshServices();
        }),
      );
      row.append(acts);
    }
    box.append(row);
  }

  if (data.legacySharedToken) {
    const row = document.createElement('div');
    row.className = 'device-row';
    const info = document.createElement('div');
    info.className = 'device-info';
    const name = document.createElement('span');
    name.className = 'device-name';
    name.textContent = '舊版共用憑證';
    const sub = document.createElement('span');
    sub.className = 'muted small';
    sub.textContent = '改版前發出的 token，仍可用但無法單獨撤銷。建議重新配對後停用它。';
    info.append(name, sub);
    row.append(info);
    if (isLocal) {
      const b = document.createElement('button');
      b.textContent = '停用';
      b.addEventListener('click', async () => {
        if (!confirm('停用後，還在用舊 token 的裝置會立刻被要求重新配對。\n\n建議：先在平板上用新的配對碼加入，成功後再按停用。\n\n確定停用？')) return;
        try { await api('/api/devices/disable-legacy', { method: 'POST' }); toast('已停用舊憑證'); } catch (e) { toast(e.message); }
        await refreshServices();
      });
      row.append(b);
    }
    box.append(row);
  } else if (isLocal) {
    // 停用後要能開回來，否則停錯就沒救。
    const row = document.createElement('div');
    row.className = 'device-row';
    const info = document.createElement('div');
    info.className = 'device-info';
    const name = document.createElement('span');
    name.className = 'device-name';
    name.textContent = '舊版共用憑證（已停用）';
    const sub = document.createElement('span');
    sub.className = 'muted small';
    sub.textContent = '舊裝置必須用配對碼重新加入。';
    info.append(name, sub);
    const b = document.createElement('button');
    b.textContent = '重新啟用';
    b.addEventListener('click', async () => {
      try { await api('/api/devices/enable-legacy', { method: 'POST' }); toast('已重新啟用舊憑證'); } catch (e) { toast(e.message); }
      await refreshServices();
    });
    row.append(info, b);
    box.append(row);
  }

  for (const d of data.devices) {    const row = document.createElement('div');
    row.className = 'device-row';
    const info = document.createElement('div');
    info.className = 'device-info';
    const name = document.createElement('span');
    name.className = 'device-name';
    name.textContent = d.label + (d.temporary ? '（臨時）' : '');
    const sub = document.createElement('span');
    sub.className = 'muted small';
    const last = d.lastSeen ? relTime(Date.parse(d.lastSeen)) : '未使用';
    sub.textContent = d.temporary
      ? `最後使用 ${last} · 到期 ${new Date(d.expiresAt).toLocaleString('zh-TW', { hour12: false })}`
      : `最後使用 ${last}`;
    info.append(name, sub);
    row.append(info);

    if (isLocal) {
      const b = document.createElement('button');
      b.textContent = '撤銷';
      b.addEventListener('click', async () => {
        if (!confirm(`確定撤銷「${d.label}」？這台裝置會立刻失去存取權。`)) return;
        try { await api('/api/devices/revoke', { method: 'POST', body: { id: d.id } }); toast('已撤銷'); } catch (e) { toast(e.message); }
        await refreshServices();
      });
      row.append(b);
    }
    box.append(row);
  }
}


// ------------------------------------------------------------------ 成品

function mediaUrl(path) {
  return `/media?path=${encodeURIComponent(path)}`;
}

function thumbUrl(path, width = 320) {
  return `/thumb?path=${encodeURIComponent(path)}&w=${width}`;
}

/** 成品是獨立視圖（overlay），不是疊在編輯器上的卡片。 */
async function openAssets() {
  $('#view-assets').hidden = false;
  await renderAssets();
}

function closeAssets() {
  $('#view-assets').hidden = true;
  $('#assets-body').textContent = '';
}

function assetSection(title, meta) {
  const sec = document.createElement('section');
  sec.className = 'assets-section';
  const h = document.createElement('h2');
  h.className = 'assets-head';
  h.textContent = title;
  if (meta) {
    const m = document.createElement('span');
    m.className = 'muted small';
    m.textContent = meta;
    h.append(m);
  }
  sec.append(h);
  return sec;
}

function assetRow({ poster, title, sub, note, chip, onClick }) {
  const row = document.createElement('button');
  row.className = 'shot-row';
  row.type = 'button';

  if (poster) {
    const img = document.createElement('img');
    img.className = 'shot-poster';
    img.loading = 'lazy';
    img.alt = '';
    img.src = thumbUrl(poster, 240);
    row.append(img);
  } else {
    const ph = document.createElement('span');
    ph.className = 'shot-poster empty';
    ph.textContent = '—';
    row.append(ph);
  }

  const info = document.createElement('span');
  info.className = 'shot-info';
  const line1 = document.createElement('span');
  line1.className = 'shot-title';
  line1.textContent = title;
  info.append(line1);
  if (sub) {
    const line2 = document.createElement('span');
    line2.className = 'muted small';
    line2.textContent = sub;
    info.append(line2);
  }
  if (note) {
    const line3 = document.createElement('span');
    line3.className = 'muted small shot-note';
    line3.textContent = note;
    info.append(line3);
  }
  row.append(info);

  if (chip) {
    const c = document.createElement('span');
    c.className = 'chip ok';
    c.textContent = '已渲出';
    row.append(c);
  }

  if (onClick) row.addEventListener('click', onClick);
  else row.disabled = true;
  return row;
}

/** 把播放器放進同一個視圖（不是再疊一層）。 */
function showPlayer(path, title, sub, details) {
  const body = $('#assets-body');
  body.textContent = '';
  body.dataset.player = '1';
  $('#assets-title').textContent = title;
  $('#assets-sub').textContent = sub || '';

  const wrap = document.createElement('div');
  wrap.className = 'player-wrap';
  const video = document.createElement('video');
  video.className = 'player-video';
  video.controls = true;
  video.autoplay = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = mediaUrl(path);
  wrap.append(video);
  body.append(wrap);

  // 手機上影片下方會空一大塊，把這顆鏡頭的資訊放在那裡，而不是留白。
  if (details && details.length) {
    const list = document.createElement('dl');
    list.className = 'player-meta';
    for (const [key, value] of details) {
      if (!value) continue;
      const dt = document.createElement('dt');
      dt.textContent = key;
      const dd = document.createElement('dd');
      dd.textContent = value;
      list.append(dt, dd);
    }
    body.append(list);
  }
}

async function renderAssets() {
  const body = $('#assets-body');
  body.textContent = '';
  body.dataset.player = '';
  $('#assets-title').textContent = '成品';
  $('#assets-sub').textContent = '載入中…';

  let data;
  try {
    data = await api('/api/assets');
  } catch (err) {
    $('#assets-sub').textContent = '';
    return toast(err.message);
  }
  S.assets = data;

  const t = data.totals;
  $('#assets-sub').textContent = `${t.renderedShots} / ${t.plannedShots} 顆 · ${t.renderedSeconds}s / ${t.plannedSeconds}s`;

  // 整片：最新的一支粗剪
  if (data.cut) {
    const sec = assetSection('整片');
    sec.append(assetRow({
      poster: data.cut.path,
      title: data.cut.name,
      sub: `${data.cut.dir} · ${relTime(data.cut.mtime)}`,
      onClick: () => showPlayer(data.cut.path, data.cut.name, data.cut.dir),
    }));
    body.append(sec);
  }

  // 依場景分組，不要把 22 顆攤成一長排
  const byScene = new Map();
  for (const shot of data.shots) {
    const key = shot.scene || '未分類';
    if (!byScene.has(key)) byScene.set(key, []);
    byScene.get(key).push(shot);
  }

  for (const [scene, shots] of byScene) {
    const done = shots.filter((s) => s.status === 'rendered').length;
    const sec = assetSection(scene, `${done}/${shots.length}`);
    for (const shot of shots) {
      const sub = [
        shot.seconds ? `${shot.seconds}s` : '',
        shot.status === 'rendered' ? '' : '計畫中',
        shot.qa?.mean != null ? `QA ${shot.qa.mean}` : '',
      ].filter(Boolean).join(' · ');
      sec.append(assetRow({
        poster: shot.video || null,
        title: shot.id,
        sub,
        note: shot.status === 'rendered' ? null : shot.note,
        chip: shot.status === 'rendered',
        onClick: shot.video
          ? () => showPlayer(shot.video, shot.id, shot.scene, [
              ['長度', shot.seconds ? `${shot.seconds} 秒` : ''],
              ['QA', shot.qa?.mean != null ? `平均 ${shot.qa.mean}／最大 ${shot.qa.max}` : ''],
              ['目錄', shot.dir || ''],
              ['狀態', shot.verdict || '未驗收'],
            ])
          : null,
      }));
    }
    body.append(sec);
  }

  // 素材資料夾
  const others = data.groups.filter((g) => !g.files.some((f) => f.media === 'video') && g.files.length);
  if (others.length) {
    const sec = assetSection('素材', `${others.length} 個資料夾`);
    for (const g of others) {
      const btn = document.createElement('button');
      btn.className = 'asset-group';
      btn.type = 'button';

      const thumb = document.createElement('img');
      thumb.className = 'group-thumb';
      thumb.loading = 'lazy';
      thumb.alt = '';
      thumb.src = thumbUrl(g.files[0].path, 160);

      const text = document.createElement('span');
      text.className = 'group-text';
      text.textContent = g.dir;

      const count = document.createElement('span');
      count.className = 'muted small';
      const tally = { adopt: 0, candidate: 0, reject: 0 };
      for (const f of g.files) if (f.verdict && tally[f.verdict] != null) tally[f.verdict]++;
      const marked = tally.adopt + tally.candidate + tally.reject;
      count.textContent = marked
        ? `採用 ${tally.adopt} · 備選 ${tally.candidate} · 淘汰 ${tally.reject}`
        : `${g.fileCount} 張`;

      btn.append(thumb, text, count);
      btn.addEventListener('click', () => showGroup(g));
      sec.append(btn);
    }
    body.append(sec);
  }
}

/** 一個資料夾的圖片縮圖牆。 */
const VERDICT_LABEL = { adopt: '採用', candidate: '備選', reject: '淘汰' };

function showGroup(group) {
  openSheet(group.label, (body) => {
    const grid = document.createElement('div');
    grid.className = 'thumb-grid';
    group.files.forEach((file, index) => {
      const btn = document.createElement('button');
      btn.className = 'thumb';
      if (file.verdict) btn.dataset.verdict = file.verdict;

      const img = document.createElement('img');
      img.loading = 'lazy';
      img.alt = file.name;
      img.src = thumbUrl(file.path, 320);
      btn.append(img);

      if (file.verdict) {
        const badge = document.createElement('span');
        badge.className = `thumb-badge ${file.verdict}`;
        badge.textContent = VERDICT_LABEL[file.verdict];
        btn.append(badge);
      }

      btn.addEventListener('click', () => showImage(group, index));
      grid.append(btn);
    });
    body.append(grid);
  }, [{ label: '關閉', onClick: closeSheet }]);
}

/** 單張全尺寸檢視，可左右翻，並就地標記判定。 */
function showImage(group, index) {
  const file = group.files[index];
  openSheet(file.name, (body) => {
    const img = document.createElement('img');
    img.className = 'image-view';
    img.src = mediaUrl(file.path);
    img.alt = file.name;
    body.append(img);

    const meta = document.createElement('div');
    meta.className = 'muted small';
    meta.textContent = `${index + 1} / ${group.files.length} · ${Math.round(file.bytes / 1024)} KB`;
    body.append(meta);

    if (file.verdictNote) {
      const note = document.createElement('div');
      note.className = 'muted small';
      note.textContent = file.verdictNote;
      body.append(note);
    }

    // 就地標記：寫進同資料夾的 status.json，不動檔案本身。
    const bar = document.createElement('div');
    bar.className = 'verdict-bar';
    for (const [value, label] of Object.entries(VERDICT_LABEL)) {
      const b = document.createElement('button');
      b.textContent = label;
      b.className = 'verdict-btn';
      if (file.verdict === value) b.classList.add('on');
      b.addEventListener('click', async () => {
        try {
          await api('/api/verdict', { method: 'POST', body: { path: file.path, verdict: value } });
          file.verdict = value;
          toast(`已標記為${label}`);
          showImage(group, index);
        } catch (err) {
          toast(err.message);
        }
      });
      bar.append(b);
    }
    body.append(bar);
  }, [
    { label: '上一張', onClick: () => showImage(group, (index - 1 + group.files.length) % group.files.length) },
    { label: '下一張', onClick: () => showImage(group, (index + 1) % group.files.length) },
    { label: '返回', onClick: () => showGroup(group) },
  ]);
}

// ------------------------------------------------------------------ 版本

async function showVersions() {
  if (!S.current) return;
  let data;
  try {
    data = await api('/api/versions', { query: { path: S.current.path } });
  } catch (err) {
    return toast(err.message);
  }
  openSheet('版本紀錄', (body) => {
    if (!data.versions.length) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = '這個檔案還沒有快照。第一次儲存後就會開始記錄。';
      body.append(p);
      return;
    }
    const p = document.createElement('p');
    p.className = 'muted small';
    p.textContent = '每次儲存都會留一份，保留最近 40 份。點一個版本預覽。';
    body.append(p);
    for (const v of data.versions) {
      const btn = document.createElement('button');
      btn.className = 'version-row';
      const when = document.createElement('span');
      when.className = 'when';
      when.textContent = new Date(v.ts).toLocaleString('zh-TW', {
        month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
      });
      const size = document.createElement('span');
      size.className = 'size';
      size.textContent = `${(v.cjk ?? 0).toLocaleString()} 字 · ${(v.words ?? 0).toLocaleString()} 詞`;
      btn.append(when, size);
      btn.addEventListener('click', () => openVersion(data.path, v));
      body.append(btn);
    }
  }, [{ label: '關閉', onClick: closeSheet }]);
}

async function openVersion(path, version) {
  let data;
  try {
    data = await api('/api/version', { query: { path, file: version.file } });
  } catch (err) {
    return toast(err.message);
  }
  openSheet(`版本 ${new Date(version.ts).toLocaleString('zh-TW', { hour12: false })}`, (body) => {
    const box = document.createElement('div');
    box.className = 'md';
    box.style.maxHeight = '46dvh';
    box.style.overflow = 'auto';
    box.append(renderMarkdown(data.content, path));
    body.append(box);
  }, [
    { label: '返回', onClick: showVersions },
    {
      label: '另存新檔',
      onClick: () => { closeSheet(); askSaveAs(data.content); },
    },
    {
      label: '還原此版本', primary: true,
      onClick: async () => {
        try {
          const r = await api('/api/restore', {
            method: 'POST',
            body: { path, file: version.file, baseHash: S.current?.hash },
          });
          S.current.hash = r.hash;
          $('#editor').value = data.content;
          S.current.content = data.content;
          S.dirty = false;
          S.rev++;
          updateCount();
          setBadge('saved');
          localStorage.removeItem(draftKey(path));
          closeSheet();
          toast('已還原。這個動作本身也留了快照，可以再反悔。');
          refreshStatus();
        } catch (err) {
          if (err.status === 409) {
            closeSheet();
            showConflict(err.data);
          } else {
            toast(err.message);
          }
        }
      },
    },
  ]);
}

// ------------------------------------------------------------------ 新增

function dirChoices() {
  const existing = new Set((S.tree?.dirs || []).map((d) => d.name));
  const all = S.tree?.availableDirs?.length ? S.tree.availableDirs : [...existing];
  return ['', ...all];
}

function dirExists(name) {
  if (!name) return true;
  return (S.tree?.dirs || []).some((d) => d.name === name);
}

/** 把「資料夾 + 使用者輸入的檔名」組成最終路徑；沒寫 .md 就自動補。 */
function composeDocPath(dir, rawName) {
  const name = String(rawName || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!name) return '';
  const withExt = name.toLowerCase().endsWith('.md') ? name : `${name}.md`;
  return dir ? `${dir}/${withExt}` : withExt;
}

function pathPreviewNode(id) {
  const p = document.createElement('p');
  p.className = 'path-preview';
  p.id = id;
  p.textContent = '請輸入檔名';
  return p;
}

function field(labelText, kind, value, setup) {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  const label = document.createElement('label');
  label.textContent = labelText;
  const input = document.createElement(kind);
  if (kind === 'select') {
    input.value = value;
  } else {
    input.value = value;
    input.type = 'text';
  }
  if (setup) setup(input);
  wrap.append(label, input);
  return wrap;
}

async function showNew() {
  if (!S.tree) await loadTree();
  let templates = [];
  try {
    templates = (await api('/api/templates')).templates;
  } catch {}

  // 預設跟目前開啟的檔案同一個資料夾；沒開檔才用 Story。
  const currentDir = S.current
    ? (S.current.path.includes('/') ? S.current.path.slice(0, S.current.path.lastIndexOf('/')) : '')
    : 'Story';
  const dirs = dirChoices();
  if (currentDir && !dirs.includes(currentDir)) dirs.push(currentDir);

  openSheet('新增 Markdown', (body) => {
    body.append(field('資料夾', 'select', currentDir, (sel) => {
      sel.id = 'new-dir';
      for (const name of dirs) {
        const o = document.createElement('option');
        o.value = name;
        const label = name === '' ? '/（根目錄）' : name;
        o.textContent = dirExists(name) ? label : `${label}（尚未建立）`;
        if (name === currentDir) o.selected = true;
        sel.append(o);
      }
    }));
    body.append(field('檔名', 'input', '', (input) => {
      input.id = 'new-name';
      input.placeholder = '例如 第一集大綱.md';
      input.autocapitalize = 'off';
    }));
    body.append(pathPreviewNode('new-path'));
    body.append(field('範本', 'select', '', (sel) => {
      sel.id = 'new-template';
      const none = document.createElement('option');
      none.value = '';
      none.textContent = '空白';
      sel.append(none);
      for (const t of templates) {
        const o = document.createElement('option');
        o.value = t.id;
        o.textContent = t.name;
        sel.append(o);
      }
    }));
  }, [
    { label: '取消', onClick: closeSheet },
    {
      label: '建立', primary: true,
      onClick: async () => {
        const rel = composeDocPath($('#new-dir').value, $('#new-name').value);
        const templateId = $('#new-template').value;
        if (!rel) return toast('請輸入檔名');
        let content = '';
        if (templateId) {
          try {
            content = (await api('/api/template', { query: { id: templateId } })).content;
            content = content.replace(/\{\{title\}\}/g, FILE(rel).replace(/\.md$/i, ''));
          } catch {}
        }
        try {
          await api('/api/file', { method: 'POST', body: { path: rel, content } });
          closeSheet();
          await loadTree();
          openFile(rel);
        } catch (err) {
          toast(err.message);
        }
      },
    },
  ]);

  const update = () => {
    const rel = composeDocPath($('#new-dir').value, $('#new-name').value);
    $('#new-path').textContent = rel ? `將建立：${rel}` : '請輸入檔名';
  };
  $('#new-dir').addEventListener('change', update);
  $('#new-name').addEventListener('input', update);
  $('#new-name').focus();
  update();
}

// ------------------------------------------------------------------ 選單

function showMenu() {
  if (!S.current) return;
  openSheet(FILE(S.current.path), (body) => {
    const p = document.createElement('p');
    p.className = 'muted small';
    p.textContent = S.current.path;
    body.append(p);
  }, [
    {
      label: '重新命名',
      onClick: () => askRename(),
    },
    {
      label: '刪除',
      onClick: () => askDelete(),
    },
    {
      label: '字體',
      onClick: () => showFontSheet(),
    },
    {
      label: '字級重置',
      onClick: () => {
        S.fontSize = 18;
        localStorage.setItem('sp_font', '18');
        $('#editor').style.fontSize = '18px';
        closeSheet();
      },
    },
  ]);
}

function askRename() {
  const path = S.current.path;
  const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
  openSheet('重新命名', (body) => {
    body.append(field('新檔名', 'input', FILE(path), (input) => {
      input.id = 'rename-name';
      input.autocapitalize = 'off';
    }));
    body.append(pathPreviewNode('rename-path'));
  }, [
    { label: '取消', onClick: closeSheet },
    {
      label: '改名', primary: true,
      onClick: async () => {
        const to = composeDocPath(dir, $('#rename-name').value);
        if (!to) return toast('請輸入檔名');
        if (to === path) return closeSheet();
        try {
          await api('/api/rename', { method: 'POST', body: { from: path, to } });
          const oldScroll = localStorage.getItem(`sp_scroll:${path}`);
          if (oldScroll != null) localStorage.setItem(`sp_scroll:${to}`, oldScroll);
          S.current.path = to;
          $('#editor-title').textContent = FILE(to);
          closeSheet();
          await loadTree();
          toast(`已改名為 ${FILE(to)}`);
        } catch (err) {
          toast(err.message);
        }
      },
    },
  ]);

  const update = () => {
    const rel = composeDocPath(dir, $('#rename-name').value);
    $('#rename-path').textContent = rel ? `將改名為：${rel}` : '請輸入檔名';
  };
  $('#rename-name').addEventListener('input', update);
  update();
}

function askDelete() {
  const path = S.current.path;
  openSheet('刪除檔案', (body) => {
    const p = document.createElement('p');
    p.textContent = `「${FILE(path)}」會被移到 StoryPad 的回收區（Tools/StoryPad/.state/trash），也留了一份快照，可以救回。`;
    body.append(p);
  }, [
    { label: '取消', onClick: closeSheet },
    {
      label: '刪除',
      onClick: async () => {
        try {
          await api('/api/file', { method: 'DELETE', query: { path, ack: 1 } });
          closeSheet();
          backToList();
          await loadTree();
          toast('已移到回收區');
        } catch (err) {
          toast(err.message);
        }
      },
    },
  ]);
}

// ------------------------------------------------------------------ 面板

function openSheet(title, build, actions) {
  $('#sheet-title').textContent = title;
  const body = $('#sheet-body');
  body.textContent = '';
  build(body);
  const bar = $('#sheet-actions');
  bar.textContent = '';
  for (const a of actions || []) {
    const btn = document.createElement('button');
    btn.textContent = a.label;
    if (a.primary) btn.className = 'primary';
    btn.addEventListener('click', a.onClick);
    bar.append(btn);
  }
  $('#sheet').hidden = false;
}

function closeSheet() {
  $('#sheet').hidden = true;
}

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 2600);
}

// ------------------------------------------------------------------ 導覽

function backToList() {
  $('#view-editor').hidden = true;
  $('#view-preview').hidden = true;
  $('#view-list').hidden = false;
  S.current = null;
  markActiveRow();
  if (DESKTOP.matches) $('#view-empty').hidden = false;
}

async function leaveEditor() {
  if (S.dirty) {
    await saveNow({ silent: true });
    if (S.dirty) return;
  }
  backToList();
  loadTree();
}

// ------------------------------------------------------------------ 事件

$('#btn-back').addEventListener('click', leaveEditor);
$('#btn-preview-close').addEventListener('click', closePreview);
$('#btn-new').addEventListener('click', showNew);
$('#btn-assets').addEventListener('click', openAssets);
$('#btn-services').addEventListener('click', openServices);
$('#btn-services-back').addEventListener('click', closeServices);
$('#btn-services-refresh').addEventListener('click', refreshServices);
$('#btn-assets-back').addEventListener('click', () => {
  // 播放中按返回 → 回鏡頭清單；清單按返回 → 關掉成品視圖
  if ($('#assets-body').dataset.player === '1') renderAssets();
  else closeAssets();
});
$('#btn-menu').addEventListener('click', showMenu);
$('#btn-versions').addEventListener('click', showVersions);
$('#btn-preview').addEventListener('click', () => {
  showPreview($('#editor').value, '預覽', FILE(S.current?.path || ''));
});
$('#sheet-close').addEventListener('click', closeSheet);
$('#sheet').addEventListener('click', (e) => { if (e.target === $('#sheet')) closeSheet(); });

$('#btn-font-up').addEventListener('click', () => setFont(S.fontSize + 1));
$('#btn-font-down').addEventListener('click', () => setFont(S.fontSize - 1));

function setFont(size) {
  S.fontSize = Math.min(26, Math.max(15, size));
  localStorage.setItem('sp_font', String(S.fontSize));
  $('#editor').style.fontSize = `${S.fontSize}px`;
}

function showFontSheet() {
  openSheet('字體', (body) => {
    for (const [key, font] of Object.entries(FONTS)) {
      const row = document.createElement('button');
      row.className = 'font-row';
      if (key === S.fontFamily) row.dataset.current = '1';
      const sample = document.createElement('span');
      sample.className = 'font-sample';
      sample.style.fontFamily = font.stack;
      sample.textContent = '她的心意，不在訓練資料裡。';
      const meta = document.createElement('span');
      meta.className = 'font-meta';
      meta.textContent = key === S.fontFamily ? `${font.label} · 使用中` : `${font.label} · ${font.hint}`;
      row.append(sample, meta);
      row.addEventListener('click', () => {
        applyFontFamily(key);
        closeSheet();
        toast(`字體：${font.label}`);
      });
      body.append(row);
    }
  }, [{ label: '關閉', onClick: closeSheet }]);
}

function applyTheme() {
  const saved = localStorage.getItem('sp_theme');
  if (saved === 'light' || saved === 'dark') {
    document.documentElement.dataset.theme = saved;
  } else {
    delete document.documentElement.dataset.theme;
  }
}

$('#btn-theme').addEventListener('click', () => {
  const current = localStorage.getItem('sp_theme')
    || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const next = current === 'dark' ? 'light' : 'dark';
  localStorage.setItem('sp_theme', next);
  document.documentElement.dataset.theme = next;
});

const editorEl = $('#editor');
editorEl.addEventListener('input', () => {
  S.rev++;
  S.dirty = true;
  setBadge('dirty');
  updateCount();
  persistDraft();
  scheduleSave();
});
editorEl.addEventListener('compositionstart', () => { S.composing = true; });
editorEl.addEventListener('compositionend', () => {
  S.composing = false;
  scheduleSave();
});

let scrollTimer = null;
editorEl.addEventListener('scroll', () => {
  if (!S.current) return;
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => {
    localStorage.setItem(`sp_scroll:${S.current.path}`, String(editorEl.scrollTop));
  }, 300);
});

document.addEventListener('keydown', (e) => {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 's') {
    e.preventDefault();
    saveNow();
    return;
  }
  if (mod && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    $('#search').focus();
    $('#search').select();
    return;
  }
  if (e.key === 'Escape') {
    if (!$('#sheet').hidden) return closeSheet();
    if (!$('#view-preview').hidden) return closePreview();
    if (document.activeElement === $('#search')) $('#search').blur();
  }
});

/* 視窗跨過断點時，把「哪一欄要看得到」重新對齊。 */
function syncLayout() {
  const hasDoc = Boolean(S.current);
  if (DESKTOP.matches) {
    $('#view-list').hidden = false;
    $('#view-empty').hidden = hasDoc;
    if (hasDoc) $('#view-editor').hidden = !$('#view-preview').hidden;
  } else {
    $('#view-empty').hidden = true;
    if (hasDoc) {
      $('#view-list').hidden = true;
      $('#view-editor').hidden = false;
    } else {
      $('#view-list').hidden = false;
      $('#view-editor').hidden = true;
    }
  }
}
if (DESKTOP.addEventListener) DESKTOP.addEventListener('change', syncLayout);

function flushOnHide() {
  if (!S.current || !S.dirty) return;
  const body = JSON.stringify({
    path: S.current.path,
    content: editorEl.value,
    baseHash: S.current.hash,
  });
  fetch(`/api/file?k=${encodeURIComponent(S.token)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-StoryPad-Token': S.token },
    body,
    keepalive: true,
  }).catch(() => {});
}

document.addEventListener('pagehide', flushOnHide);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushOnHide();
  else refreshStatus();
});

// 配對
$('#btn-pair').addEventListener('click', async () => {
  const code = $('#pair-code').value.replace(/\D/g, '');
  if (code.length !== 6) {
    $('#pair-error').hidden = false;
    $('#pair-error').textContent = '請輸入 6 位數字';
    return;
  }
  try {
    const res = await fetch('/api/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    const data = await res.json().catch(() => ({}));

    // 202 = 已達裝置上限，等電腦端核准
    if (res.status === 202 && data.pending) {
      $('#pair-error').hidden = false;
      $('#pair-error').textContent = `已達 ${data.maxDevices} 台上限，已送出請求——請在電腦的 StoryPad 服務頁核准這台裝置。`;
      await waitForApproval(data.requestId);
      return;
    }

    if (!res.ok) throw new Error(data.error || '配對失敗');
    S.token = data.token;
    localStorage.setItem('sp_token', data.token);
    $('#pair').hidden = true;
    history.replaceState(null, '', location.pathname);
    await boot();
  } catch (err) {
    $('#pair-error').hidden = false;
    $('#pair-error').textContent = err.message;
  }
});

/** 等待電腦端核准：每 2 秒問一次，最多 3 分鐘。 */
async function waitForApproval(requestId) {
  const deadline = Date.now() + 3 * 60 * 1000;
  while (Date.now() < deadline) {
    await new Promise((r) => { setTimeout(r, 2000); });
    try {
      const res = await fetch('/api/pair/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.status === 'approved' && data.token) {
        S.token = data.token;
        localStorage.setItem('sp_token', data.token);
        $('#pair').hidden = true;
        history.replaceState(null, '', location.pathname);
        await boot();
        return;
      }
      if (data.status === 'rejected' || data.status === 'unknown') {
        $('#pair-error').textContent = '這台裝置沒有被允許，請重新取得配對碼。';
        return;
      }
    } catch {}
  }
  $('#pair-error').textContent = '等待核准逾時，請重新輸入配對碼。';
}
$('#pair-code').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('#btn-pair').click();
});

setInterval(() => { if (document.visibilityState === 'visible') refreshStatus(); }, 20000);

boot().catch((err) => {
  console.error(err);
  toast(err.message);
});
