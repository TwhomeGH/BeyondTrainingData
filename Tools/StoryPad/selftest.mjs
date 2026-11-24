#!/usr/bin/env node
/**
 * StoryPad 整合測試：在暫存目錄建立一個獨立 repo，跑完整 API 流程。
 *
 *   node Tools/StoryPad/selftest.mjs
 *
 * 不碰真正的專案內容與 .state；所有東西都在系統暫存目錄下，結束即刪除。
 */

import fsp from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import httpMod from 'node:http';
import { fileURLToPath } from 'node:url';

const TOOL_DIR = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.join(TOOL_DIR, 'server.mjs');

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? `\n      ${detail}` : ''}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const base = await fsp.mkdtemp(path.join(os.tmpdir(), 'storypad-test-'));
  const root = path.join(base, 'repo');
  const state = path.join(base, 'state');
  await fsp.mkdir(path.join(root, 'Story'), { recursive: true });
  await fsp.mkdir(path.join(root, 'Docs'), { recursive: true });
  await fsp.writeFile(path.join(root, 'Story', 'A.md'), '# A\n\nhello world\n', 'utf8');
  await fsp.writeFile(path.join(root, 'TODO.md'), '- [ ] test\n', 'utf8');

  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'StoryPad Test');
  git('add', '-A');
  git('commit', '-qm', 'init');

  const child = spawn(process.execPath, [SERVER, '--root', root, '--state', state, '--port', '0', '--no-open', '--no-local-trust'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let child2 = null;
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));

  const portFile = path.join(state, 'port');
  for (let i = 0; i < 100; i++) {
    if (fs.existsSync(portFile)) break;
    await sleep(100);
  }
  const port = Number(await fsp.readFile(portFile, 'utf8').catch(() => '0'));
  check('伺服器啟動並寫出 port', port > 0, log.slice(-400));

  const token = (await fsp.readFile(path.join(state, 'token'), 'utf8')).trim();
  const baseUrl = `http://127.0.0.1:${port}`;

  const call = async (pathname, { method = 'GET', body, auth = true, raw = false } = {}) => {
    const res = await fetch(baseUrl + pathname, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(auth ? { 'X-StoryPad-Token': token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = raw ? await res.text() : await res.json().catch(() => ({}));
    return { status: res.status, data };
  };

  try {
    check('health 免認證', (await call('/api/health', { auth: false })).data.app === 'storypad');
    check('未帶 token 被拒', (await call('/api/tree', { auth: false })).status === 401);
    const traversal = await call('/api/file?path=' + encodeURIComponent('../secret.md'));
    check('路徑穿越被拒', traversal.status === 400 || traversal.status === 403, `status=${traversal.status}`);
    check('非 md 被拒', (await call('/api/file?path=' + encodeURIComponent('Story/x.txt'))).status === 403);

    const tree = await call('/api/tree');
    check('清單包含 Story/A.md', tree.data.dirs.some((d) => d.files.some((f) => f.path === 'Story/A.md')));

    const v1 = await call('/api/file?path=' + encodeURIComponent('Story/A.md'));
    check('讀取檔案帶 hash', !!v1.data.hash && v1.data.content.includes('hello world'));

    const saved = await call('/api/file', {
      method: 'PUT',
      body: { path: 'Story/A.md', content: '# A\n\nhello world\n\nsecond line\n', baseHash: v1.data.hash },
    });
    check('儲存成功並回傳新 hash', saved.status === 200 && saved.data.hash !== v1.data.hash);

    const stale = await call('/api/file', {
      method: 'PUT',
      body: { path: 'Story/A.md', content: 'oops', baseHash: v1.data.hash },
    });
    check('過期 baseHash 回 409 且帶現況', stale.status === 409 && stale.data.currentContent.includes('second line'));

    const versions = await call('/api/versions?path=' + encodeURIComponent('Story/A.md'));
    check('每次儲存留下快照', versions.data.versions.length >= 1);

    const created = await call('/api/file', {
      method: 'POST',
      body: { path: 'Docs/New.md', content: '# New\n\nneedle-here\n' },
    });
    check('新增檔案', created.status === 201);

    const renamed = await call('/api/rename', { method: 'POST', body: { from: 'Docs/New.md', to: 'Docs/Renamed.md' } });
    check('重新命名', renamed.status === 200 && renamed.data.to === 'Docs/Renamed.md');
    check('改名後快照跟著走', (await call('/api/versions?path=' + encodeURIComponent('Docs/Renamed.md'))).data.versions.length >= 1);

    const search = await call('/api/search?q=needle-here');
    check('全文搜尋', search.data.results.some((r) => r.path === 'Docs/Renamed.md'));

    const before = await call('/api/file?path=' + encodeURIComponent('Story/A.md'));
    const restored = await call('/api/restore', {
      method: 'POST',
      body: { path: 'Story/A.md', file: versions.data.versions[0].file, baseHash: before.data.hash },
    });
    check('還原快照', restored.status === 200);

    // 刻意把一個未追蹤檔案 stage 起來：自動 commit 不應該夾帶它。
    await fsp.writeFile(path.join(root, 'Docs', 'unrelated.md'), 'do not commit\n', 'utf8');
    git('add', 'Docs/unrelated.md');

    const commit = await call('/api/commit', { method: 'POST', body: {} });
    check('手動觸發 commit', commit.status === 200 && (commit.data.committed || []).length > 0);

    await sleep(300);
    const committedFiles = git('show', '--name-only', '--pretty=format:', 'HEAD')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    check('commit 不含已 stage 的無關檔案', !committedFiles.includes('Docs/unrelated.md'), committedFiles.join(', '));
    check('已 stage 的無關檔案仍在 index', git('diff', '--cached', '--name-only').includes('Docs/unrelated.md'));

    const porcelain = git('status', '--porcelain');
    const staleStage = porcelain
      .split('\n')
      .filter(Boolean)
      .filter((line) => !line.includes('unrelated.md'))
      .filter((line) => /^[MADRC]/.test(line));
    check('commit 後 index 與 HEAD 一致', staleStage.length === 0, porcelain);

    const deleted = await call('/api/file?path=' + encodeURIComponent('Docs/Renamed.md') + '&ack=1', { method: 'DELETE' });
    check('刪除移到回收區', deleted.status === 200 && deleted.data.movedTo.includes('trash'));
    check('刪除後檔案不存在', (await call('/api/file?path=' + encodeURIComponent('Docs/Renamed.md'))).status === 404);

    const page = await fetch(baseUrl + '/');
    check('首頁可載入', page.ok, String(page.status));
    const headers = page.headers;
    check('CSP 有設定', String(headers.get('content-security-policy')).includes("script-src 'self'"));

    // ---- 未 commit 的變更必須能在「非正常關閉」後補送 ----
    const cur = await call('/api/file?path=' + encodeURIComponent('Story/A.md'));
    await call('/api/file', {
      method: 'PUT',
      body: { path: 'Story/A.md', content: '# A\n\nresume marker\n', baseHash: cur.data.hash },
    });
    const pendingDisk = JSON.parse(await fsp.readFile(path.join(state, 'pending.json'), 'utf8').catch(() => '[]'));
    check('待 commit 清單會落盤', pendingDisk.some((x) => x.path === 'Story/A.md'), JSON.stringify(pendingDisk));

    child.kill();
    await sleep(500);
    await fsp.rm(portFile, { force: true });
    child2 = spawn(process.execPath, [SERVER, '--root', root, '--state', state, '--port', '0', '--no-open'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child2.stdout.on('data', (d) => (log += d));
    child2.stderr.on('data', (d) => (log += d));
    for (let i = 0; i < 100; i++) {
      if (fs.existsSync(portFile)) break;
      await sleep(100);
    }
    await sleep(2000);
    const logText = git('log', '--oneline');
    const headFiles = git('show', '--name-only', '--pretty=format:', 'HEAD').split('\n').map((s) => s.trim()).filter(Boolean);
    check('重啟後補送 commit', headFiles.includes('Story/A.md'), `${logText}\n${headFiles.join(', ')}`);
    const pendingAfter = JSON.parse(await fsp.readFile(path.join(state, 'pending.json'), 'utf8').catch(() => '[]'));
    check('補送後清單清空', !pendingAfter.some((x) => x.path === 'Story/A.md'), JSON.stringify(pendingAfter));

    // ---- 多裝置：本機免配對、區網要配對碼、Host/Origin 防冒用 ----
    const port2 = Number(await fsp.readFile(portFile, 'utf8'));
    const base2 = `http://127.0.0.1:${port2}`;
    check('本機免 token 可讀清單', (await fetch(base2 + '/api/tree')).status === 200);

    const rawStatus = (headers) => new Promise((resolve, reject) => {
      const req = httpMod.request(
        { host: '127.0.0.1', port: port2, path: '/api/tree', method: 'GET', headers },
        (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); },
      );
      req.on('error', reject);
      req.end();
    });
    check('偽造 Host 被拒', (await rawStatus({ Host: 'evil.example:4321' })) === 403);
    check('偽造 Origin 被拒', (await rawStatus({ Origin: 'https://evil.example' })) === 403);
    check('跨站請求被拒', (await rawStatus({ 'Sec-Fetch-Site': 'cross-site' })) === 403);

    const pairCode = (log.match(/平板配對碼：(\d{6})/g) || []).pop()?.match(/(\d{6})/)?.[1];
    const pairOnce = async (code) => {
      const res = await fetch(base2 + '/api/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      return { status: res.status, data: await res.json().catch(() => ({})) };
    };
    const p1 = await pairOnce(pairCode);
    const p2 = await pairOnce(pairCode);
    check('同一組配對碼可給多台裝置', p1.status === 200 && p2.status === 200 && p1.data.token === p2.data.token, `${p1.status}/${p2.status}`);

    const wrongCode = String((Number(pairCode) + 1) % 1_000_000).padStart(6, '0');
    const wrongs = [];
    for (let i = 0; i < 6; i++) wrongs.push((await pairOnce(wrongCode)).status);
    check('連續錯誤後鎖住配對', wrongs[4] === 401 && wrongs[5] === 429, wrongs.join(','));
  } finally {
    child.kill();
    child2?.kill();
    await sleep(200);
    await fsp.rm(base, { recursive: true, force: true }).catch(() => {});
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} 通過`);
  if (failed.length) {
    console.log('\n--- server log ---\n' + log.slice(-3000));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
