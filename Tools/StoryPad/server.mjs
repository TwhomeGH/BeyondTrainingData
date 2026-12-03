#!/usr/bin/env node
/**
 * StoryPad — 平板用的 Markdown 編輯伺服器。
 *
 * 設計原則：
 *  1. 檔案是唯一真實來源；本工具只寫 .md，不引入資料庫。
 *  2. 磁碟寫入採「暫存檔 + rename」，任何中斷都不會留下半個檔案。
 *  3. 自動 commit 只替換指定路徑的 tree entry，不會夾帶別人已 stage 的內容，
 *     也不會掃到未追蹤的檔案（commit 後只同步這幾個路徑的 index 狀態）。
 *  4. 每次儲存另存一份本機快照，與 git 解耦；git 壞掉時仍能還原。
 *
 * 用法：
 *   node Tools/StoryPad/server.mjs [--port 4321] [--root <repo>] [--no-git]
 */

import http from 'node:http';
import fssync from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const APP = 'storypad';
const VERSION = '0.1.0';
const TOOL_DIR = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(TOOL_DIR, 'public');
const TEMPLATE_DIR = path.join(TOOL_DIR, 'templates');

/** 可被編輯／瀏覽的內容目錄。不在這份清單裡的路徑一律拒絕。 */
const CONTENT_DIRS = [
  'EXP-01',
  'Studio',
  'Story',
  'Characters',
  'Planning',
  'Docs',
  'Worldbuilding',
  'Scripts',
  'Storyboards',
  'Research',
  'Assets',
  'Audio',
  'Production',
  'Experiments',
  'Releases',
  'Archive',
];
/** 可作為 <img> / <video> 被讀取的目錄（唯讀）。 */
const MEDIA_DIRS = new Set(['Images', 'Characters', 'Assets', 'Storyboards', 'Releases', 'EXP-01']);
const MEDIA_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.avif',
  '.mp4', '.webm', '.m4a', '.mp3',
]);
/** 需要 Range 請求才能拖動進度條的格式。 */
const VIDEO_EXT = new Set(['.mp4', '.webm', '.m4a', '.mp3']);

const DEFAULT_CONFIG = {
  port: 4321,
  idleMinutes: 15,
  maxAgeMinutes: 120,
  snapshotsPerFile: 40,
  git: true,
  autosaveMs: 900,
  trustLocal: true,
};

// ---------------------------------------------------------------- 參數與設定

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--no-git') out.git = false;
    else if (a === '--no-open') out.open = false;
    else if (a === '--no-local-trust') out.localTrust = false;
    else if (a.startsWith('--')) {
      const key = a.slice(2);
      const val = argv[i + 1];
      if (val === undefined || val.startsWith('--')) out[key] = true;
      else { out[key] = val; i++; }
    }
  }
  return out;
}

const ARGS = parseArgs(process.argv.slice(2));
if (ARGS.help) {
  console.log(`StoryPad ${VERSION}

  node server.mjs [選項]

  --port <n>        慣用埠（預設 4321，被占用時往上找 9 個再交給系統）
  --root <path>     內容根目錄（預設是此工具的上兩層）
  --state <path>    執行期狀態目錄（預設 Tools/StoryPad/.state）
  --idle <min>      檔案停止編輯幾分鐘後 commit（預設 15）
  --max-age <min>   最長多久一定 commit 一次（預設 120）
  --snapshots <n>   每檔保留幾份快照（預設 40）
  --no-git          關閉 git 自動 commit
  --no-open         啟動後不自動開瀏覽器
  --no-local-trust  連 127.0.0.1 也要求 token（預設本機免配對）
  --help`);
  process.exit(0);
}

const ROOT = path.resolve(
  typeof ARGS.root === 'string' ? ARGS.root : path.join(TOOL_DIR, '..', '..'),
);

// 執行期狀態（token、快照、回收區、git 暫存 index）預設放在工具目錄下，
// 可用 --state 指到別處；測試與多實例都靠這個開關避免互相污染。
const STATE_DIR = path.resolve(
  typeof ARGS.state === 'string' ? ARGS.state : path.join(TOOL_DIR, '.state'),
);
const SNAP_DIR = path.join(STATE_DIR, 'snap');
const TRASH_DIR = path.join(STATE_DIR, 'trash');
const TOKEN_FILE = path.join(STATE_DIR, 'token');
const PORT_FILE = path.join(STATE_DIR, 'port');
const CONFIG_FILE = path.join(STATE_DIR, 'config.json');
const LOG_FILE = path.join(STATE_DIR, 'autocommit.log');
const PENDING_FILE = path.join(STATE_DIR, 'pending.json');
const GIT_INDEX = path.join(STATE_DIR, 'git-index');

function readJson(file, fallback) {
  try {
    return JSON.parse(fssync.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

const CONFIG = { ...DEFAULT_CONFIG, ...readJson(CONFIG_FILE, {}) };
if (ARGS.port) CONFIG.port = Number(ARGS.port);
if (ARGS.idle) CONFIG.idleMinutes = Number(ARGS.idle);
if (ARGS['max-age']) CONFIG.maxAgeMinutes = Number(ARGS['max-age']);
if (ARGS.snapshots) CONFIG.snapshotsPerFile = Number(ARGS.snapshots);
if (ARGS.git === false) CONFIG.git = false;
if (ARGS.localTrust === false) CONFIG.trustLocal = false;

const IDLE_MS = Math.max(1, CONFIG.idleMinutes) * 60_000;
const MAX_AGE_MS = Math.max(CONFIG.idleMinutes, CONFIG.maxAgeMinutes) * 60_000;
const SNAPSHOTS_PER_FILE = Math.max(1, CONFIG.snapshotsPerFile);

fssync.mkdirSync(STATE_DIR, { recursive: true });
fssync.mkdirSync(SNAP_DIR, { recursive: true });
fssync.mkdirSync(TRASH_DIR, { recursive: true });

// -------------------------------------------------------------------- 小工具

class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const sha1 = (text) => crypto.createHash('sha1').update(text).digest('hex');
const nowStamp = (d = new Date()) =>
  `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}` +
  `-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;

function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function fail(res, err) {
  const status = err instanceof HttpError ? err.status : 500;
  if (status >= 500) console.error('[storypad]', err);
  json(res, status, { error: err.message || 'internal error', ...(err.extra || {}) });
}

function readBody(req, limit = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new HttpError(413, '內容過大'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new HttpError(400, 'JSON 格式錯誤'));
      }
    });
    req.on('error', reject);
  });
}

// ---------------------------------------------------------------- 路徑安全

const ILLEGAL_CHARS = /[<>:"|?*\u0000-\u001f]/;
const RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

/** 驗證單一檔名片段；Windows 的規則比 POSIX 嚴，這裡一次擋掉。 */
function assertSafeSegment(seg) {
  if (!seg || seg === '.' || seg === '..') throw new HttpError(400, '檔名不可為空');
  if (ILLEGAL_CHARS.test(seg)) throw new HttpError(400, `檔名含不合法字元：${seg}`);
  if (/[. ]$/.test(seg)) throw new HttpError(400, '檔名結尾不可為空白或句點');
  if (RESERVED_NAMES.test(seg)) throw new HttpError(400, `這是 Windows 保留名稱：${seg}`);
}

/**
 * 把 API 傳來的相對路徑解析成絕對路徑，並確認它落在允許的內容目錄內。
 * 任何 `..` 或跳出 ROOT 的結果都直接拒絕。
 */
function resolveDoc(rel, { mustEndMd = true } = {}) {
  if (typeof rel !== 'string' || !rel.trim()) throw new HttpError(400, '缺少 path 參數');
  const norm = rel.replace(/\\/g, '/').replace(/^\/+/, '').normalize('NFC');
  if (norm.includes('\u0000')) throw new HttpError(400, '路徑含非法字元');

  const segments = norm.split('/');
  if (segments.some((s) => s.startsWith('.'))) throw new HttpError(403, '不允許存取隱藏路徑');
  segments.forEach(assertSafeSegment);

  const abs = path.resolve(ROOT, norm);
  const back = path.relative(ROOT, abs);
  if (!back || back.startsWith('..') || path.isAbsolute(back)) {
    throw new HttpError(403, '路徑超出專案範圍');
  }
  if (mustEndMd && !norm.toLowerCase().endsWith('.md')) {
    throw new HttpError(403, '只允許 Markdown 檔案');
  }
  const top = segments[0];
  const isRootMd = segments.length === 1;
  if (!isRootMd && !CONTENT_DIRS.includes(top)) {
    throw new HttpError(403, `不允許存取此目錄：${top}`);
  }
  if (abs.length > 240) throw new HttpError(400, '路徑過長（Windows 上限約 260 字元）');
  return { abs, norm };
}

function resolveMedia(rel) {
  const norm = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '').normalize('NFC');
  const segments = norm.split('/');
  segments.forEach(assertSafeSegment);
  if (!MEDIA_DIRS.has(segments[0])) throw new HttpError(403, '不允許讀取此目錄的媒體');
  const ext = path.extname(norm).toLowerCase();
  if (!MEDIA_EXT.has(ext)) throw new HttpError(403, '不支援的媒體格式');
  const abs = path.resolve(ROOT, norm);
  const back = path.relative(ROOT, abs);
  if (!back || back.startsWith('..') || path.isAbsolute(back)) {
    throw new HttpError(403, '路徑超出專案範圍');
  }
  return { abs, norm };
}

// ------------------------------------------------------------------ 檔案 I/O

/** 讀取 md：一律以 LF 呈現，BOM 去除。 */
async function readDoc(abs) {
  const raw = await fsp.readFile(abs);
  let text = raw.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const hadCrlf = text.includes('\r\n');
  text = text.replace(/\r\n/g, '\n');
  return { text, hadCrlf, size: raw.length };
}

/** 原子寫入：同目錄暫存檔 → fsync → rename。 */
async function atomicWrite(abs, text) {
  const dir = path.dirname(abs);
  await fsp.mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(abs)}.${process.pid}.${Date.now()}.tmp`);
  const fh = await fsp.open(tmp, 'w');
  try {
    await fh.writeFile(Buffer.from(text, 'utf8'));
    await fh.sync();
  } finally {
    await fh.close();
  }
  await fsp.rename(tmp, abs);
}

async function exists(p) {
  try {
    await fsp.stat(p);
    return true;
  } catch {
    return false;
  }
}

// -------------------------------------------------------------------- 快照

function snapDirFor(norm) {
  return path.join(SNAP_DIR, sha1(norm).slice(0, 16));
}

function parseSnapName(name) {
  const m = /^(\d{8})-(\d{6})-([0-9a-f]{8})\.md$/.exec(name);
  if (!m) return null;
  const [, d, t, hash] = m;
  const ts = new Date(
    Number(d.slice(0, 4)), Number(d.slice(4, 6)) - 1, Number(d.slice(6, 8)),
    Number(t.slice(0, 2)), Number(t.slice(2, 4)), Number(t.slice(4, 6)),
  );
  return { file: name, ts: ts.getTime(), hash };
}

/** 每次儲存後留一份快照；內容相同則不重複寫入。 */
async function writeSnapshot(norm, text) {
  const dir = snapDirFor(norm);
  await fsp.mkdir(dir, { recursive: true });
  const hash = sha256(Buffer.from(text, 'utf8'));
  const hash8 = hash.slice(0, 8);
  const entries = (await fsp.readdir(dir).catch(() => []))
    .map(parseSnapName)
    .filter(Boolean)
    .sort((a, b) => b.ts - a.ts);
  if (entries[0]?.hash === hash8) return null;

  const file = `${nowStamp()}-${hash8}.md`;
  await fsp.writeFile(path.join(dir, file), text, 'utf8');
  const all = [{ file, ts: Date.now(), hash: hash8 }, ...entries];
  for (const old of all.slice(SNAPSHOTS_PER_FILE)) {
    await fsp.rm(path.join(dir, old.file), { force: true }).catch(() => {});
  }
  return file;
}

function countText(text) {
  const cjk = (text.match(/[\u3400-\u4dbf\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
  const words = (text
    .replace(/[\u3400-\u4dbf\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g, ' ')
    .match(/[A-Za-z0-9_'’-]+/g) || []).length;
  return { cjk, words };
}

async function listSnapshots(norm) {
  const dir = snapDirFor(norm);
  const names = await fsp.readdir(dir).catch(() => []);
  const out = [];
  for (const name of names) {
    const meta = parseSnapName(name);
    if (!meta) continue;
    const st = await fsp.stat(path.join(dir, name)).catch(() => null);
    if (!st) continue;
    const text = await fsp.readFile(path.join(dir, name), 'utf8').catch(() => '');
    const counts = countText(text);
    out.push({
      file: meta.file,
      ts: meta.ts,
      size: st.size,
      cjk: counts.cjk,
      words: counts.words,
      chars: [...text].length,
      lines: text ? text.split('\n').length : 0,
      hash: meta.hash,
    });
  }
  return out.sort((a, b) => b.ts - a.ts);
}

// ---------------------------------------------------------------------- Git

const gitState = { enabled: false, branch: null, reason: '' };

function gitEnv(extra = {}) {
  return { ...process.env, GIT_TERMINAL_PROMPT: '0', ...extra };
}

function git(args, { env, input } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('git', args, {
      cwd: ROOT,
      env: gitEnv(env),
      windowsHide: true,
      stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(out.trim());
      else reject(Object.assign(new Error(err.trim() || `git ${args[0]} 失敗 (${code})`), { code, stderr: err }));
    });
    if (input !== undefined) {
      child.stdin.end(input);
    }
  });
}

const gitTry = (args, opts) => git(args, opts).catch(() => null);

async function hashBlob(text) {
  return git(['hash-object', '-w', '--stdin'], { input: Buffer.from(text, 'utf8') });
}

function repoBusyReason() {
  const g = path.join(ROOT, '.git');
  const checks = [
    ['MERGE_HEAD', 'merge 進行中'],
    ['rebase-merge', 'rebase 進行中'],
    ['rebase-apply', 'rebase 進行中'],
    ['CHERRY_PICK_HEAD', 'cherry-pick 進行中'],
    ['REVERT_HEAD', 'revert 進行中'],
    ['index.lock', '有其他 git 指令正在執行'],
  ];
  for (const [name, why] of checks) if (fssync.existsSync(path.join(g, name))) return why;
  return null;
}

async function initGit() {
  if (!CONFIG.git) {
    gitState.reason = '已用 --no-git 關閉';
    return;
  }
  if (!fssync.existsSync(path.join(ROOT, '.git'))) {
    gitState.reason = '這個目錄不是 git repo';
    return;
  }
  const branch = await gitTry(['symbolic-ref', '--short', 'HEAD']);
  if (!branch) {
    gitState.reason = 'HEAD 未指向分支（可能是 detached HEAD 或尚無 commit）';
    return;
  }
  const head = await gitTry(['rev-parse', 'HEAD']);
  if (!head) {
    gitState.reason = 'repo 尚無第一個 commit';
    return;
  }
  gitState.enabled = true;
  gitState.branch = branch;
}

let gitChain = Promise.resolve();
/** 所有 git 寫入序列化，避免兩個 commit 交錯。 */
function withGitLock(fn) {
  const run = gitChain.then(fn, fn);
  gitChain = run.catch(() => {});
  return run;
}

async function logCommit(line) {
  await fsp.appendFile(LOG_FILE, `${new Date().toISOString()} ${line}\n`, 'utf8').catch(() => {});
}

/**
 * 以「只改這些路徑」的方式建立 commit：
 * 用私有 index 從 HEAD 的 tree 出發，不讀寫使用者的 .git/index。
 *
 * @param {Array<{op:'set',path:string,blob:string}|{op:'remove',path:string}>} ops
 * @param {string} message
 */
async function commitOps(ops, message) {
  const branch = await git(['symbolic-ref', '--short', 'HEAD']);
  const head = await git(['rev-parse', 'HEAD']);
  const env = { GIT_INDEX_FILE: GIT_INDEX };
  const gitIdx = (args) => git(args, { env });

  const applied = [];
  if (fssync.existsSync(GIT_INDEX)) await fsp.rm(GIT_INDEX, { force: true });
  await gitIdx(['read-tree', 'HEAD']);
  for (const op of ops) {
    if (op.op === 'set') {
      const objectOk = await gitTry(['cat-file', '-e', op.blob]);
      if (objectOk === null) {
        await logCommit(`skip-missing-blob ${op.path} ${op.blob}`);
        continue;
      }
      await gitIdx(['update-index', '--add', '--cacheinfo', '100644', op.blob, op.path]);
      applied.push(op);
    } else {
      // 只有在 HEAD 裡真的存在時才移除，否則「新增後改名」會留下無效操作。
      const present = await gitTry(['cat-file', '-e', `HEAD:${op.path}`]);
      if (present !== null) {
        await gitIdx(['update-index', '--force-remove', '--', op.path]);
        applied.push(op);
      }
    }
  }
  const tree = await gitIdx(['write-tree']);
  const headTree = await git(['rev-parse', 'HEAD^{tree}']);
  if (tree === headTree) return { skipped: true };

  const firstLines = applied.map((o) => (o.op === 'set' ? `M ${o.path}` : `D ${o.path}`));
  const commit = await git([
    'commit-tree', tree, '-p', head, '-m', message,
    '-m', `StoryPad 自動記錄\n\n${firstLines.join('\n')}`,
  ]);
  // CAS：若 HEAD 在我們讀取後被別人推進，這裡會失敗，之後重試即可。
  await git(['update-ref', `refs/heads/${branch}`, commit, head]);

  // 把真實 index 同步到新 HEAD（只動這幾個路徑）。
  // 不同步的話，`git status` 會把剛 commit 的檔案看成「被刪除」，
  // 使用者下一次 `git commit` 就會反向操作。
  try {
    for (const op of applied) {
      if (op.op === 'set') {
        await git(['update-index', '--add', '--cacheinfo', '100644', op.blob, op.path]);
      } else {
        await git(['update-index', '--force-remove', '--', op.path]);
      }
    }
  } catch (err) {
    await logCommit(`index-sync-failed ${err.message}`);
  }

  await logCommit(`commit ${commit.slice(0, 10)} ${firstLines.join(' ')}`);
  return { commit };
}

// ------------------------------------------------------- 待 commit 的變更佇列

/** path -> { op, blob, dirtySince, dueAt, timer } */
const dirty = new Map();
let shuttingDown = false;

function scheduleFlush(entry, delay) {
  clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    flushDue().catch((err) => console.error('[storypad] flush 失敗:', err.message));
  }, Math.max(250, delay));
}

/** 把待 commit 的變更寫到磁碟：伺服器被強制關掉或當機後，下次啟動仍會補送。 */
async function persistPending() {
  const items = [...dirty.entries()].map(([p, e]) => ({
    path: p, op: e.op, blob: e.blob ?? null, dirtySince: e.dirtySince,
  }));
  await fsp.writeFile(PENDING_FILE, JSON.stringify(items, null, 2), 'utf8').catch(() => {});
}

async function loadPending() {
  if (!gitState.enabled) return 0;
  const items = readJson(PENDING_FILE, []);
  if (!Array.isArray(items)) return 0;
  const now = Date.now();
  for (const it of items) {
    if (!it || typeof it.path !== 'string') continue;
    if (it.op !== 'set' && it.op !== 'remove') continue;
    if (it.op === 'set' && !/^[0-9a-f]{40,64}$/.test(String(it.blob || ''))) continue;
    const entry = {
      op: it.op,
      blob: it.blob,
      dirtySince: Number(it.dirtySince) || now,
      dueAt: now,
    };
    scheduleFlush(entry, 800);
    dirty.set(it.path, entry);
  }
  return dirty.size;
}

function markDirty(norm, op, blob) {
  if (!gitState.enabled || shuttingDown) return;
  const now = Date.now();
  const entry = dirty.get(norm) || { dirtySince: now };
  entry.op = op;
  entry.blob = blob;
  const idleDeadline = now + IDLE_MS;
  const ageDeadline = entry.dirtySince + MAX_AGE_MS;
  entry.dueAt = Math.min(idleDeadline, ageDeadline);
  scheduleFlush(entry, entry.dueAt - now);
  dirty.set(norm, entry);
  persistPending();
}

async function flushDue({ force = false } = {}) {
  if (!gitState.enabled || !dirty.size) return { committed: [], skipped: 'empty' };
  const now = Date.now();
  const due = [...dirty.entries()].filter(([, e]) => force || e.dueAt <= now + 50);
  if (!due.length) return { committed: [], skipped: 'not due' };

  const busy = repoBusyReason();
  if (busy) {
    for (const [, e] of due) {
      e.dueAt = now + 5 * 60_000;
      scheduleFlush(e, 5 * 60_000);
    }
    await logCommit(`defer (${busy}) ${due.map(([p]) => p).join(' ')}`);
    return { committed: [], deferred: busy };
  }

  for (const [, e] of due) clearTimeout(e.timer);

  try {
    const result = await withGitLock(async () => {
      // 進入鎖後重新讀取最新內容：等待鎖的期間可能又存了同一檔案。
      const snapshot = [];
      for (const [p] of due) {
        const e = dirty.get(p);
        if (e) snapshot.push([p, e]);
      }
      if (!snapshot.length) return { snapshot: [], skipped: 'empty' };

      const ops = snapshot.map(([p, e]) =>
        e.op === 'remove' ? { op: 'remove', path: p } : { op: 'set', path: p, blob: e.blob },
      );
      const sets = ops.filter((o) => o.op === 'set');
      const subject =
        ops.length === 1
          ? `${sets.length ? 'update' : 'remove'} ${ops[0].path}`
          : `${ops.length} files`;
      const committed = await commitOps(ops, `content: ${subject}`);
      return { snapshot, ...committed };
    });

    // 只移除「已提交的那個版本」；期間又改過的留在佇列裡繼續等。
    for (const [p, e] of result.snapshot || []) {
      const cur = dirty.get(p);
      if (cur && cur.blob === e.blob && cur.op === e.op) dirty.delete(p);
    }
    persistPending();
    return { committed: (result.snapshot || []).map(([p]) => p), ...result };
  } catch (err) {
    for (const [, e] of due) {
      e.dueAt = Date.now() + 5 * 60_000;
      scheduleFlush(e, 5 * 60_000);
    }
    await logCommit(`error ${err.message}`);
    console.error('[storypad] commit 失敗，5 分鐘後重試:', err.message);
    return { committed: [], error: err.message };
  }
}

function commitStatus() {
  const now = Date.now();
  return [...dirty.entries()].map(([p, e]) => ({
    path: p,
    dueAt: e.dueAt,
    minutesLeft: Math.max(0, Math.ceil((e.dueAt - now) / 60_000)),
  }));
}

// ------------------------------------------------------------------- 內容樹

async function walkMarkdown(absDir, relDir, depth, out) {
  if (depth > 4) return;
  let entries;
  try {
    entries = await fsp.readdir(absDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    if (ent.name.startsWith('.')) continue;
    const abs = path.join(absDir, ent.name);
    const rel = `${relDir}/${ent.name}`;
    if (ent.isDirectory()) {
      await walkMarkdown(abs, rel, depth + 1, out);
    } else if (ent.isFile() && ent.name.toLowerCase().endsWith('.md')) {
      const st = await fsp.stat(abs).catch(() => null);
      if (!st) continue;
      out.push({ path: rel, size: st.size, mtime: st.mtimeMs });
    }
  }
}

async function buildTree() {
  const dirs = [];
  for (const name of CONTENT_DIRS) {
    const abs = path.join(ROOT, name);
    const st = await fsp.stat(abs).catch(() => null);
    if (!st?.isDirectory()) continue;
    const files = [];
    await walkMarkdown(abs, name, 0, files);
    dirs.push({ name, files, count: files.length });
  }
  let rootFiles = [];
  try {
    const entries = await fsp.readdir(ROOT, { withFileTypes: true });
    for (const ent of entries) {
      if (!ent.isFile() || !ent.name.toLowerCase().endsWith('.md')) continue;
      const st = await fsp.stat(path.join(ROOT, ent.name)).catch(() => null);
      if (st) rootFiles.push({ path: ent.name, size: st.size, mtime: st.mtimeMs });
    }
  } catch {}
  rootFiles = rootFiles.sort((a, b) => a.path.localeCompare(b.path));
  return { dirs, rootFiles, availableDirs: CONTENT_DIRS };
}

async function searchDocs(query) {
  const q = query.toLowerCase();
  const results = [];
  const scan = async (absDir, relDir, depth) => {
    if (depth > 4 || results.length >= 80) return;
    let entries;
    try {
      entries = await fsp.readdir(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (results.length >= 80) return;
      if (ent.name.startsWith('.')) continue;
      const abs = path.join(absDir, ent.name);
      const rel = `${relDir}/${ent.name}`;
      if (ent.isDirectory()) await scan(abs, rel, depth + 1);
      else if (ent.name.toLowerCase().endsWith('.md')) {
        const st = await fsp.stat(abs).catch(() => null);
        if (!st || st.size > 2_000_000) continue;
        const text = await fsp.readFile(abs, 'utf8').catch(() => '');
        const lines = text.split('\n');
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].toLowerCase().includes(q)) {
            results.push({ path: rel, line: i + 1, text: lines[i].trim().slice(0, 160) });
            if (results.length >= 80) return;
          }
        }
      }
    }
  };
  for (const name of CONTENT_DIRS) {
    await scan(path.join(ROOT, name), name, 0);
  }
  try {
    const entries = await fsp.readdir(ROOT, { withFileTypes: true });
    for (const ent of entries) {
      if (!ent.isFile() || !ent.name.toLowerCase().endsWith('.md')) continue;
      const text = await fsp.readFile(path.join(ROOT, ent.name), 'utf8').catch(() => '');
      text.split('\n').forEach((line, i) => {
        if (line.toLowerCase().includes(q) && results.length < 80) {
          results.push({ path: ent.name, line: i + 1, text: line.trim().slice(0, 160) });
        }
      });
    }
  } catch {}
  return results;
}

// ---------------------------------------------------------------- 服務管理

/**
 * 只做「看状態、起停 ComfyUI」。不做模型管理、不管 job queue。
 * 設定只有一份：Studio/Config/services.json，UI 看到的就是実際會執行的東西。
 */
const SERVICES_FILE = path.join(ROOT, 'Studio', 'Config', 'services.json');
const COMFY_PID_FILE = path.join(STATE_DIR, 'comfyui.pid');
const LOG_DIR = path.join(STATE_DIR, 'logs');
const COMFY_LOG = path.join(LOG_DIR, 'comfyui.log');
const LOG_MAX_BYTES = 5 * 1024 * 1024;
const logRing = [];
const LOG_RING_MAX = 400;

/** 把子程序的輸出寫進日誌檔（超過 5MB 就截掉重來），並保留最後幾行給 UI。 */
const utf8Strict = new TextDecoder('utf-8', { fatal: true });
const big5 = new TextDecoder('big5');
let logCarry = Buffer.alloc(0);

/**
 * 逐行解碼：ComfyUI 在 Windows 中文系統會印 CP950（Big5），不是 UTF-8。
 * 先試嚴格 UTF-8，失敗再用 Big5；以整行為單位才不會把多位元字元切壞。
 */
function decodeLine(buf) {
  const clean = buf[buf.length - 1] === 0x0d ? buf.subarray(0, buf.length - 1) : buf;
  try {
    return utf8Strict.decode(clean);
  } catch {
    return big5.decode(clean);
  }
}

function appendLog(chunk) {
  logCarry = Buffer.concat([logCarry, chunk]);
  const lines = [];
  let idx;
  while ((idx = logCarry.indexOf(0x0a)) >= 0) {
    lines.push(decodeLine(logCarry.subarray(0, idx)));
    logCarry = logCarry.subarray(idx + 1);
  }
  // 一直沒有換行（極長的一行）就不要無限累積
  if (!lines.length && logCarry.length > 64 * 1024) {
    lines.push(decodeLine(logCarry));
    logCarry = Buffer.alloc(0);
  }
  if (!lines.length) return;

  const text = `${lines.join('\n').replace(/\u001b\[[0-9;]*m/g, '')}\n`;
  for (const line of lines) {
    if (!line.trim()) continue;
    logRing.push(line);
    if (logRing.length > LOG_RING_MAX) logRing.shift();
  }
  try {
    fssync.mkdirSync(LOG_DIR, { recursive: true });
    const size = fssync.existsSync(COMFY_LOG) ? fssync.statSync(COMFY_LOG).size : 0;
    if (size > LOG_MAX_BYTES) fssync.writeFileSync(COMFY_LOG, '');
    fssync.appendFileSync(COMFY_LOG, text);
  } catch {
    // 日誌寫不進去不該讓服務起不來
  }
  return text;
}

function tailLog(lines = 60) {
  try {
    const text = fssync.readFileSync(COMFY_LOG, 'utf8');
    return text.split(/\r?\n/).filter((l) => l.trim()).slice(-lines);
  } catch {
    return logRing.slice(-lines);
  }
}

const SERVICE_DEFAULTS = {
  storypad: { port: 4321, autostart: false },
  comfyui: {
    port: 8188,
    dir: '',
    python: '',
    script: '',
    args: [],
    startTimeoutSeconds: 120,
  },
};

let SERVICES = null;

async function loadServices() {
  const raw = await readJson(SERVICES_FILE, null);
  const pick = (base, defaults) => ({ ...defaults, ...resolvePlatform(base) });
  SERVICES = {
    storypad: pick(raw?.storypad, SERVICE_DEFAULTS.storypad),
    comfyui: pick(raw?.comfyui, SERVICE_DEFAULTS.comfyui),
  };
  return SERVICES;
}

/**
 * 跨平台：每個服務可以有一個 platforms 區塊，用 process.platform 的值（win32／linux／darwin）
 * 覆寫頂層設定。沒有 platforms 就照頂層用。
 * 這樣同一份設定可以携帯到 Linux 或 macOS，不必改程式。
 */
function resolvePlatform(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const { platforms, ...base } = raw;
  const override = platforms && typeof platforms === 'object' ? platforms[process.platform] : null;
  return override && typeof override === 'object' ? { ...base, ...override } : base;
}

function readComfyPid() {
  try {
    const pid = Number(fssync.readFileSync(COMFY_PID_FILE, 'utf8').trim());
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
}

function pidAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function probeComfy(port, timeoutMs = 1500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/system_stats`, { signal: ctrl.signal });
    if (!res.ok) return { running: false };
    const data = await res.json().catch(() => null);
    const dev = data?.devices?.[0];
    return {
      running: true,
      vramTotal: dev?.vram_total ?? null,
      vramFree: dev?.vram_free ?? null,
    };
  } catch {
    return { running: false };
  } finally {
    clearTimeout(timer);
  }
}

async function comfyStatus() {
  const cfg = SERVICES?.comfyui || SERVICE_DEFAULTS.comfyui;
  const probe = await probeComfy(cfg.port);
  const pid = readComfyPid();
  const pathsOk = Boolean(cfg.python && cfg.script && fssync.existsSync(cfg.python) && fssync.existsSync(cfg.script));
  return {
    port: cfg.port,
    running: probe.running,
    starting: comfyStartInFlight,
    pid: pidAlive(pid) ? pid : null,
    managed: pidAlive(pid),
    pathsOk,
    vramTotal: probe.vramTotal ?? null,
    vramFree: probe.vramFree ?? null,
    startTimeoutSeconds: cfg.startTimeoutSeconds,
  };
}

let comfyStartInFlight = false;

async function startComfy() {
  // 每次啟動前重新讀設定：使用者改 console 模式不用重啟 StoryPad。
  await loadServices();
  const cfg = SERVICES.comfyui;
  // 同一次啟動可能要 40 秒以上；沒有這個鎖，連點兩下會開兩個 ComfyUI。
  if (comfyStartInFlight) throw new HttpError(409, 'ComfyUI 正在啟動中，請等它回答');
  comfyStartInFlight = true;
  try {
    return await startComfyOnce(cfg);
  } finally {
    comfyStartInFlight = false;
  }
}

async function startComfyOnce(cfg) {
  const status = await comfyStatus();
  if (status.running) return { started: true, already: true };
  if (!cfg.python || !cfg.script || !fssync.existsSync(cfg.python) || !fssync.existsSync(cfg.script)) {
    throw new HttpError(400, 'services.json 的 comfyui.python／script 路徑不存在');
  }

  const args = ['-s', cfg.script, '--port', String(cfg.port), ...(cfg.args || [])];

  // 輸出三路同時走：ComfyUI 自己的日誌檔、StoryPad 的終端（若有的話）、服務頁的日誌框。
  // 不用 cmd /c start 開新視窗：實測在非互動啟動的環境裡開不起來（pid 檔也寫不出來）。
  const child = spawn(cfg.python, args, {
    cwd: cfg.dir || undefined,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const tee = (chunk) => {
    const text = appendLog(chunk);
    if (text && process.stdout.writable) process.stdout.write(text);
  };
  child.stdout.on('data', tee);
  child.stderr.on('data', tee);
  child.unref();
  fssync.mkdirSync(STATE_DIR, { recursive: true });
  fssync.writeFileSync(COMFY_PID_FILE, `${child.pid}\n`);

  // 等它真的回答 /system_stats，而不是「程序起來了」就回報成功。
  const deadline = Date.now() + (cfg.startTimeoutSeconds || 120) * 1000;
  while (Date.now() < deadline) {
    const probe = await probeComfy(cfg.port, 1500);
    if (probe.running) {
      return { started: true, pid: child.pid };
    }
    if (!pidAlive(child.pid)) {
      const tail = tailLog(15).join('\n');
      throw new HttpError(500, `ComfyUI 程序已退出。最後幾行：\n${tail || '（沒有輸出）'}`);
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new HttpError(504, `等了 ${cfg.startTimeoutSeconds} 秒仍未就緒，請看服務日誌`);
}

async function stopComfy() {
  const pid = readComfyPid();
  if (!pidAlive(pid)) {
    fssync.rmSync(COMFY_PID_FILE, { force: true });
    return { stopped: true, already: true };
  }
  await killTree(pid);
  fssync.rmSync(COMFY_PID_FILE, { force: true });
  return { stopped: true, pid };
}

/** 終止整個程序樹：Windows 用 taskkill，POSIX 用程序群組（detached 啟動時 pid 就是 group leader）。 */
async function killTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') {
    await runProcess('taskkill', ['/PID', String(pid), '/T', '/F']).catch(() => {});
    return;
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    try { process.kill(pid, 'SIGKILL'); } catch {}
  }
}

async function servicesSnapshot() {
  await loadServices();
  return {
    storypad: {
      port: ACTUAL_PORT || CONFIG.port,
      running: true,
      version: VERSION,
      autostart: Boolean(SERVICES.storypad.autostart),
    },
    comfyui: await comfyStatus(),
    configFile: 'Studio/Config/services.json',
  };
}

// ------------------------------------------------------------- 成品索引

/**
 * 成品索引：不想引入資料庫，也不想讓媒體進 Markdown 內容樹。
 * 做法是直接走檔案系統，把 manifest.json 當作可選的補充資訊：
 * 有 manifest 就多出 QA／秒數，沒有也能列出檔案。
 */
const ASSET_ROOTS = ['EXP-01/Outputs', 'Releases'];
const ASSET_EXT = new Set(['.mp4', '.webm', '.m4a', '.mp3', '.png', '.jpg', '.jpeg', '.webp']);
const ASSET_DEPTH = 4;
const ASSET_MAX_GROUPS = 200;
const ASSET_MAX_FILES = 60;

function shotIdOf(rel) {
  const m = /(?:^|\/)(S\d{2})(?:\/|_|\.|$)/.exec(rel);
  return m ? m[1] : null;
}

async function scanAssets(absDir, relDir, depth, groups) {
  if (groups.length >= ASSET_MAX_GROUPS) return;
  let entries;
  try {
    entries = await fsp.readdir(absDir, { withFileTypes: true });
  } catch {
    return;
  }
  const files = [];
  const subdirs = [];
  // 同一資料夾的判定（採用、備選、淘汰）存在 status.json，跟檔案放在一起。
  const status = await readJson(path.join(absDir, 'status.json'), null);
  for (const ent of entries) {
    if (ent.name.startsWith('.')) continue;
    // `_still` 是 shot.py 抽出來的影片首帧，跟影片重複，不必當成素材列出來。
    if (ent.isDirectory() && ent.name === '_still') continue;
    const abs = path.join(absDir, ent.name);
    const rel = `${relDir}/${ent.name}`;
    if (ent.isDirectory()) {
      if (depth < ASSET_DEPTH) subdirs.push([abs, rel]);
      continue;
    }
    if (!ASSET_EXT.has(path.extname(ent.name).toLowerCase())) continue;
    const st = await fsp.stat(abs).catch(() => null);
    if (!st) continue;
    const ext = path.extname(ent.name).toLowerCase();
    files.push({
      name: ent.name,
      path: rel,
      bytes: st.size,
      mtime: st.mtimeMs,
      media: VIDEO_EXT.has(ext) ? 'video' : 'image',
      verdict: status?.files?.[ent.name]?.verdict || null,
      verdictNote: status?.files?.[ent.name]?.note || null,
    });
  }
  if (files.length) {
    files.sort((a, b) => (a.media === b.media ? b.mtime - a.mtime : a.media === 'video' ? -1 : 1));
    const manifest = await readJson(path.join(absDir, 'manifest.json'), null);
    groups.push({
      dir: relDir,
      label: relDir.split('/').slice(-2).join('/'),
      shot: shotIdOf(relDir),
      manifest: manifest
        ? {
            shot: manifest.shot || null,
            verdict: manifest.verdict || null,
            clip: manifest.clip || null,
            qa: manifest.qa
              ? { mean: manifest.qa.mean_abs_diff ?? null, max: manifest.qa.max_abs_diff ?? null }
              : null,
          }
        : null,
      files: files.slice(0, ASSET_MAX_FILES),
      fileCount: files.length,
    });
  }
  for (const [abs, rel] of subdirs) await scanAssets(abs, rel, depth + 1, groups);
}

async function readPlannedShots() {
  // plan.json 是分母（22 顆 / 88 秒）；Shots/*.json 才是單顆的渲染規格。
  const plan = await readJson(path.join(ROOT, 'EXP-01', 'Shots', 'plan.json'), null);
  if (Array.isArray(plan?.shots) && plan.shots.length) {
    return plan.shots.map((s) => ({
      id: String(s.id).toUpperCase(),
      seconds: Number(s.seconds) || 0,
      note: s.note || null,
      scene: s.scene || null,
      plannedOnly: true,
    }));
  }

  const dir = path.join(ROOT, 'EXP-01', 'Shots');
  const out = [];
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of entries) {
    if (!ent.isFile() || !ent.name.toLowerCase().endsWith('.json')) continue;
    if (!/^S\d{2}\.json$/i.test(ent.name)) continue;
    const spec = await readJson(path.join(dir, ent.name), null);
    if (!spec) continue;
    out.push({
      id: String(spec.shot || ent.name.slice(0, 3)).toUpperCase(),
      seconds: Number(spec.clip?.duration) || 0,
      note: null,
      scene: null,
    });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

async function listAssets() {  const groups = [];
  for (const root of ASSET_ROOTS) {
    const abs = path.join(ROOT, root);
    if (await exists(abs)) await scanAssets(abs, root, 0, groups);
  }

  const planned = await readPlannedShots();
  const shots = new Map();
  for (const p of planned) {
    shots.set(p.id, {
      id: p.id,
      seconds: p.seconds,
      status: 'planned',
      video: null,
      dir: null,
      verdict: null,
      note: p.note || null,
      scene: p.scene || null,
    });
  }
  for (const g of groups) {
    const video = g.files.find((f) => f.media === 'video');
    if (!video) continue;
    const id = g.shot || g.manifest?.shot;
    if (!id) continue;
    const seconds = Number(g.manifest?.clip?.duration) || shots.get(id)?.seconds || 0;
    shots.set(id, {
      id,
      seconds,
      status: 'rendered',
      video: video.path,
      dir: g.dir,
      verdict: g.manifest?.verdict || null,
      qa: g.manifest?.qa || null,
      mtime: video.mtime,
      note: null,
      scene: shots.get(id)?.scene || null,
    });
  }
  const list = [...shots.values()].sort((a, b) => a.id.localeCompare(b.id));
  const plannedSeconds = list.reduce((s, x) => s + (x.seconds || 0), 0);
  const rendered = list.filter((x) => x.status === 'rendered');

  // 粗剪（或任何名稱带 cut 的目錄）裡最新的一支，當作「整片」入口。
  let cut = null;
  for (const g of groups) {
    if (!/cut/i.test(g.dir)) continue;
    for (const f of g.files) {
      if (f.media !== 'video') continue;
      if (!cut || f.mtime > cut.mtime) cut = { path: f.path, name: f.name, mtime: f.mtime, dir: g.dir };
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    totals: {
      plannedShots: list.length,
      plannedSeconds: Math.round(plannedSeconds * 10) / 10,
      renderedShots: rendered.length,
      renderedSeconds: Math.round(rendered.reduce((s, x) => s + (x.seconds || 0), 0) * 10) / 10,
    },
    cut,
    shots: list,
    groups,
  };
}

/**
 * 標記單一素材的判定。不搬檔案：
 * 搬動會打断 README、manifest 與剛本裡的路徑，也丟掉實驗脈絡。
 * 判定寫在資料夾自己的 status.json，跟素材放一起。
 */
const VERDICTS = new Set(['adopt', 'candidate', 'reject']);

async function setVerdict(imagePath, verdict, note) {
  const { norm } = resolveMedia(imagePath);
  const cut = norm.lastIndexOf('/');
  const dirRel = cut > 0 ? norm.slice(0, cut) : '';
  const name = norm.slice(cut + 1);
  if (!(dirRel.startsWith('EXP-01/Outputs/') || dirRel.startsWith('Releases/'))) {
    throw new HttpError(403, '只能標記輸出與發佈目錄下的素材');
  }

  const statusAbs = path.join(ROOT, dirRel, 'status.json');
  const status = (await readJson(statusAbs, null)) || {};
  status.files = status.files && typeof status.files === 'object' ? status.files : {};

  if (verdict === 'clear') {
    delete status.files[name];
  } else {
    if (!VERDICTS.has(verdict)) throw new HttpError(400, 'verdict 只能是 adopt／candidate／reject');
    // 只改判定時不要把原本的備註洗掉。
    const prev = status.files[name] || {};
    const keptNote = note === undefined || note === null ? (prev.note || '') : String(note).slice(0, 200);
    status.files[name] = { verdict, note: keptNote };
  }
  status.updatedAt = new Date().toISOString();

  const text = `${JSON.stringify(status, null, 2)}\n`;
  await atomicWrite(statusAbs, text);
  markDirty(`${dirRel}/status.json`, 'set', await hashBlob(text));
  return { statusFile: `${dirRel}/status.json`, name, verdict };
}

// --------------------------------------------------------------------- 認證

function loadToken() {
  try {
    const t = fssync.readFileSync(TOKEN_FILE, 'utf8').trim();
    if (/^[0-9a-f]{64}$/.test(t)) return t;
  } catch {}
  const t = crypto.randomBytes(32).toString('hex');
  fssync.mkdirSync(STATE_DIR, { recursive: true });
  fssync.writeFileSync(TOKEN_FILE, t + '\n', { mode: 0o600 });
  return t;
}

const TOKEN = loadToken();
let pairCode = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
let pairExpiresAt = Date.now() + 10 * 60_000;
let pairAttempts = 0;

/**
 * 每台裝置一把自己的 token。
 * 共用 token 的問題是「不能撤銷」：想踢掉一台平板，只能換掉全部人的憑證；
 * 沒辦法分辨誰是誰，也就無法做臨時授權與裝置上限。
 *
 * 舊的共用 TOKEN 保留為過渡憑證（PAC），日後移除。
 */
const DEVICES_FILE = path.join(STATE_DIR, 'devices.json');
const PAIR_MAX_ATTEMPTS = 5;
const PAIR_MAX_DEVICES = 8;
const TEMP_TTL_MS = 24 * 60 * 60 * 1000;
const PENDING_TTL_MS = 10 * 60 * 1000;
const PAIR_CODE_TTL_MS = 10 * 60 * 1000;

let DEV = { devices: {}, pending: {} };

const hashToken = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('hex');

function loadDeviceState() {
  try {
    const raw = JSON.parse(fssync.readFileSync(DEVICES_FILE, 'utf8'));
    DEV = {
      devices: raw?.devices && typeof raw.devices === 'object' ? raw.devices : {},
      pending: raw?.pending && typeof raw.pending === 'object' ? raw.pending : {},
      legacyDisabled: Boolean(raw?.legacyDisabled),
    };
  } catch {
    DEV = { devices: {}, pending: {}, legacyDisabled: false };
  }
  const now = Date.now();
  for (const [id, d] of Object.entries(DEV.devices)) {
    if (d.expiresAt && Date.parse(d.expiresAt) <= now) delete DEV.devices[id];
  }
  for (const [id, p] of Object.entries(DEV.pending)) {
    if (now - Date.parse(p.requestedAt) > PENDING_TTL_MS) delete DEV.pending[id];
  }
}

function saveDeviceState() {
  try {
    fssync.mkdirSync(STATE_DIR, { recursive: true });
    fssync.writeFileSync(DEVICES_FILE, `${JSON.stringify(DEV, null, 2)}\n`, 'utf8');
  } catch {}
}

function deviceLabel(ua) {
  const s = String(ua || '');
  if (/iPad/i.test(s)) return 'iPad';
  if (/iPhone/i.test(s)) return 'iPhone';
  if (/Android/i.test(s)) return 'Android 裝置';
  if (/Macintosh|Mac OS X/i.test(s)) return 'Mac';
  if (/Windows/i.test(s)) return 'Windows 電腦';
  return '未識別裝置';
}

function createDevice(ua, { temp = false } = {}) {
  const id = crypto.randomBytes(8).toString('hex');
  const token = newToken();
  const now = new Date().toISOString();
  DEV.devices[id] = {
    tokenHash: hashToken(token),
    ua: String(ua || '').slice(0, 160),
    label: deviceLabel(ua),
    pairedAt: now,
    lastSeen: now,
    expiresAt: temp ? new Date(Date.now() + TEMP_TTL_MS).toISOString() : null,
  };
  saveDeviceState();
  return { id, token };
}

function findDeviceByToken(token) {
  if (!token) return null;
  const h = hashToken(token);
  for (const [id, d] of Object.entries(DEV.devices)) {
    if (d.tokenHash === h) return [id, d];
  }
  return null;
}

/** 最後使用時間：一小時寫一次檔就夠，不必每個請求都寫。 */
function touchDevice(id) {
  const d = DEV.devices[id];
  if (!d) return;
  const now = Date.now();
  if (now - Date.parse(d.lastSeen || 0) < 60 * 60 * 1000) return;
  d.lastSeen = new Date(now).toISOString();
  saveDeviceState();
}

const activeDeviceCount = () => Object.keys(DEV.devices).length;


function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function authToken(req, url) {
  const header = req.headers['x-storypad-token'];
  if (typeof header === 'string' && header) return header;
  const q = url.searchParams.get('k');
  if (q) return q;
  return parseCookies(req).sp_token || '';
}

function isLoopback(req) {
  const a = req.socket.remoteAddress || '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}

function isAuthed(req, url) {
  // 同一台電腦不需要配對：反正本機程序本來就讀得到裝置檔。
  if (CONFIG.trustLocal && isLoopback(req)) return true;
  const t = authToken(req, url);
  if (!t) return false;

  const hit = findDeviceByToken(t);
  if (hit) {
    const [id, device] = hit;
    if (device.expiresAt && Date.parse(device.expiresAt) <= Date.now()) {
      delete DEV.devices[id];
      saveDeviceState();
      return false;
    }
    touchDevice(id);
    return true;
  }

  // 過渡期：改版前發出去的共用 token 仍可卸，但不能撤銷單一裝置。
  if (!DEV.legacyDisabled && t.length === TOKEN.length) {
    try {
      if (crypto.timingSafeEqual(Buffer.from(t), Buffer.from(TOKEN))) return true;
    } catch {}
  }
  return false;
}

/**
 * Host / Origin 檢查：
 * 本機免配對的前提是「別的網站不能冒充本機」。沒有這層，任何網頁都能
 * fetch 127.0.0.1 讀寫你的稿（DNS rebinding / CSRF）。
 */
const ADVERTISED = { port: 0, ips: [] };
/** 實際綁定的埠（可能因占用而換），供服務狀態回報使用。 */
let ACTUAL_PORT = 0;

function lanAddresses() {
  const ips = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family === 'IPv4' && !ni.internal) ips.push(ni.address);
    }
  }
  return ips;
}

function hostAllowed(hostHeader, port) {
  if (!hostHeader || !port) return false;
  const h = String(hostHeader).toLowerCase();
  const wantPort = String(port);
  let hostname;
  if (h.startsWith('[')) {
    const end = h.indexOf(']');
    if (end === -1) return false;
    hostname = h.slice(0, end + 1);
    if (h.slice(end + 1) !== `:${wantPort}`) return false;
  } else {
    const i = h.lastIndexOf(':');
    if (i === -1) return false;
    if (h.slice(i + 1) !== wantPort) return false;
    hostname = h.slice(0, i);
  }
  if (hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]') return true;
  if (hostname === os.hostname().toLowerCase()) return true;
  return ADVERTISED.ips.includes(hostname);
}

function guardSameOrigin(req) {
  const port = ADVERTISED.port || server.address()?.port;
  if (!hostAllowed(req.headers.host, port)) throw new HttpError(403, 'Host 不在允許範圍');
  // 瀏覽器一定會帶這個標頭；curl 之類的工具不會。
  if (req.headers['sec-fetch-site'] === 'cross-site') {
    throw new HttpError(403, '不允許跨站請求');
  }
  const origin = req.headers.origin;
  if (origin) {
    let u;
    try {
      u = new URL(origin);
    } catch {
      throw new HttpError(403, 'Origin 不合法');
    }
    if (!hostAllowed(u.host, port)) throw new HttpError(403, 'Origin 不在允許範圍');
  }
}

// ------------------------------------------------------------------ HTTP 路由

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.json': 'application/json; charset=utf-8',
};

async function serveStatic(res, rel) {
  const abs = path.join(PUBLIC_DIR, rel);
  const back = path.relative(PUBLIC_DIR, abs);
  if (back.startsWith('..') || path.isAbsolute(back)) throw new HttpError(403, 'forbidden');
  const data = await fsp.readFile(abs).catch(() => null);
  if (!data) throw new HttpError(404, 'not found');
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  res.end(data);
}

/**
 * 解析單一 bytes 範圍。影片拖動進度條時瀏覽器只會要求一段，
 * 沒有 206 就必須整檔下載，iPad 上會變成「不能拖」。
 */
function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || '').trim());
  if (!m) return null;
  let start = m[1] === '' ? null : Number(m[1]);
  let end = m[2] === '' ? null : Number(m[2]);
  if (start === null && end === null) return null;
  if (start === null) {
    start = Math.max(0, size - end);
    end = size - 1;
  } else if (end === null || end >= size) {
    end = size - 1;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
    return { invalid: true };
  }
  return { start, end };
}

/** 媒體一律串流輸出，並支援 Range；大檔不整份讀進記憶體。 */
async function serveMediaFile(req, res, abs) {
  const st = await fsp.stat(abs).catch(() => null);
  if (!st?.isFile()) throw new HttpError(404, '找不到檔案');
  const headers = {
    'Content-Type': MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=60',
  };
  const range = parseRange(req.headers.range, st.size);
  if (range?.invalid) {
    res.writeHead(416, { ...headers, 'Content-Range': `bytes */${st.size}` });
    return res.end();
  }
  if (range) {
    const length = range.end - range.start + 1;
    res.writeHead(206, {
      ...headers,
      'Content-Range': `bytes ${range.start}-${range.end}/${st.size}`,
      'Content-Length': String(length),
    });
    fssync.createReadStream(abs, { start: range.start, end: range.end }).pipe(res);
    return;
  }
  res.writeHead(200, { ...headers, 'Content-Length': String(st.size) });
  fssync.createReadStream(abs).pipe(res);
}

/** 縮圖快取：用 ffmpeg 抽一帧縮到指定寬度，存到 .state/thumbs。 */
const THUMB_DIR = path.join(STATE_DIR, 'thumbs');

function runProcess(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} 退出碼 ${code}：${stderr.slice(0, 200)}`));
    });
  });
}

async function serveThumb(req, res, url) {
  const { abs, norm } = resolveMedia(url.searchParams.get('path'));
  const width = Math.min(1024, Math.max(64, Number(url.searchParams.get('w')) || 320));
  const st = await fsp.stat(abs).catch(() => null);
  if (!st?.isFile()) throw new HttpError(404, '找不到檔案');

  const key = sha1(`${norm}|${st.mtimeMs}|${st.size}|${width}`);
  const out = path.join(THUMB_DIR, `${key}.jpg`);
  const cached = await fsp.stat(out).catch(() => null);
  if (!cached) {
    await fsp.mkdir(THUMB_DIR, { recursive: true });
    const tmp = `${out}.${process.pid}.tmp.jpg`;
    await runProcess('ffmpeg', [
      '-y', '-v', 'error', '-i', abs,
      '-vf', `scale=${width}:-2`, '-frames:v', '1', '-q:v', '4', tmp,
    ]);
    await fsp.rename(tmp, out);
  }
  const data = await fsp.readFile(out);
  res.writeHead(200, {
    'Content-Type': 'image/jpeg',
    'Cache-Control': 'private, max-age=86400',
  });
  res.end(data);
}

async function handleApi(req, res, url) {
  const { pathname } = url;

  if (pathname === '/api/health') {
    return json(res, 200, { app: APP, version: VERSION, pid: process.pid, startedAt: STARTED_AT });
  }

  if (pathname === '/api/pair') {
    if (req.method !== 'POST') throw new HttpError(405, 'method not allowed');
    if (pairAttempts >= PAIR_MAX_ATTEMPTS) throw new HttpError(429, '嘗試次數過多，請重新產生配對碼');
    if (!pairCode || Date.now() > pairExpiresAt) {
      throw new HttpError(401, '配對碼已過期，請在電腦上重新產生');
    }
    const body = await readBody(req);
    if (String(body.code || '') !== pairCode) {
      pairAttempts++; // 只有失敗才累計，成功配對不會把額度用完
      throw new HttpError(401, '配對碼錯誤');
    }

    const ua = String(req.headers['user-agent'] || '').slice(0, 160);
    // 達上限：不直接拒絕，改成「待電腦核准」。核准一定要在電腦上按，
    // 否則拿到配對碼的人自己按允許就沒意義了。
    if (activeDeviceCount() >= PAIR_MAX_DEVICES) {
      const requestId = crypto.randomBytes(6).toString('hex');
      DEV.pending[requestId] = {
        ua,
        label: deviceLabel(ua),
        ip: String(req.socket.remoteAddress || ''),
        requestedAt: new Date().toISOString(),
        status: 'waiting',
        token: null,
        deviceId: null,
      };
      saveDeviceState();
      return json(res, 202, { pending: true, requestId, devices: activeDeviceCount(), maxDevices: PAIR_MAX_DEVICES });
    }

    const { id, token } = createDevice(ua);
    res.setHeader('Set-Cookie', [
      `sp_token=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`,
      `sp_dev=${id}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`,
    ]);
    return json(res, 200, { token, deviceId: id, devices: activeDeviceCount() });
  }

  // 待核准裝置靠這個端點領取結果（此時它還沒 token，所以不要求驗證）。
  if (pathname === '/api/pair/status' && req.method === 'POST') {
    const body = await readBody(req);
    const entry = DEV.pending[body.requestId];
    if (!entry) return json(res, 404, { status: 'unknown' });
    if (entry.status === 'rejected') {
      delete DEV.pending[body.requestId];
      saveDeviceState();
      return json(res, 200, { status: 'rejected' });
    }
    if (entry.status === 'approved' && entry.token) {
      const { token, deviceId } = entry;
      delete DEV.pending[body.requestId];
      saveDeviceState();
      return json(res, 200, { status: 'approved', token, deviceId });
    }
    return json(res, 200, { status: 'waiting' });
  }

  if (!isAuthed(req, url)) throw new HttpError(401, '需要配對');

  // 寫入類操作先處理，避免與同路徑的 GET 分支互相擋住。
  if (pathname === '/api/file' && req.method === 'PUT') {
    const body = await readBody(req);
    return json(res, 200, await saveDoc(body.path, body.content, body.baseHash));
  }
  if (pathname === '/api/file' && req.method === 'POST') {
    const body = await readBody(req);
    return json(res, 201, await createDoc(body.path, body.content));
  }
  if (pathname === '/api/file' && req.method === 'DELETE') {
    return json(res, 200, await deleteDoc(url.searchParams.get('path'), url.searchParams.get('ack') === '1'));
  }
  if (pathname === '/api/rename' && req.method === 'POST') {
    const body = await readBody(req);
    return json(res, 200, await renameDoc(body.from, body.to));
  }
  if (pathname === '/api/restore' && req.method === 'POST') {
    const body = await readBody(req);
    return json(res, 200, await restoreDoc(body.path, body.file, body.baseHash));
  }
  if (pathname === '/api/verdict' && req.method === 'POST') {
    const body = await readBody(req);
    return json(res, 200, await setVerdict(body.path, body.verdict, body.note));
  }
  if (pathname === '/api/devices/reject' && req.method === 'POST') {
    if (!isLoopback(req)) throw new HttpError(403, '只能在電腦上核准');
    const body = await readBody(req);
    const entry = DEV.pending[body.id];
    if (!entry) throw new HttpError(404, '找不到這筆請求');
    entry.status = 'rejected';
    saveDeviceState();
    return json(res, 200, { rejected: true });
  }

  if (pathname === '/api/devices/approve' && req.method === 'POST') {
    if (!isLoopback(req)) throw new HttpError(403, '只能在電腦上核准');
    const body = await readBody(req);
    const entry = DEV.pending[body.id];
    if (!entry) throw new HttpError(404, '找不到這筆請求');
    const temp = body.mode === 'temp';
    const { id, token } = createDevice(entry.ua, { temp });
    entry.status = 'approved';
    entry.token = token;
    entry.deviceId = id;
    saveDeviceState();
    return json(res, 200, { approved: true, deviceId: id, temporary: temp });
  }

  if (pathname === '/api/devices/revoke' && req.method === 'POST') {
    if (!isLoopback(req)) throw new HttpError(403, '只能在電腦上撤銷裝置');
    const body = await readBody(req);
    if (!DEV.devices[body.id]) throw new HttpError(404, '找不到這台裝置');
    delete DEV.devices[body.id];
    saveDeviceState();
    return json(res, 200, { revoked: true });
  }

  if (pathname === '/api/devices/disable-legacy' && req.method === 'POST') {
    if (!isLoopback(req)) throw new HttpError(403, '只能在電腦上操作');
    DEV.legacyDisabled = true;
    saveDeviceState();
    console.log('[storypad] 已停用舊版共用憑證（舊裝置下次請求會被要求重新配對）');
    return json(res, 200, { disabled: true });
  }

  // 逃生門：停錯了要能開回來，不必手改檔案。
  if (pathname === '/api/devices/enable-legacy' && req.method === 'POST') {
    if (!isLoopback(req)) throw new HttpError(403, '只能在電腦上操作');
    DEV.legacyDisabled = false;
    saveDeviceState();
    return json(res, 200, { disabled: false });
  }

  if (pathname === '/api/services/comfy/start' && req.method === 'POST') {
    return json(res, 200, await startComfy());
  }
  if (pathname === '/api/services/comfy/stop' && req.method === 'POST') {
    return json(res, 200, await stopComfy());
  }

  if (pathname === '/api/services/comfy/log') {
    const lines = Math.min(400, Math.max(10, Number(url.searchParams.get('lines')) || 60));
    return json(res, 200, { lines: tailLog(lines), console: SERVICES?.comfyui?.console || 'log' });
  }

  // 配對碼只給本機看：平板若能拿到，就等於任何一台已配對裝置都能繼續擴大權限。
  if (pathname === '/api/pair/code') {
    if (!isLoopback(req)) throw new HttpError(403, '配對碼只在電腦上顯示');
    return json(res, 200, {
      code: pairCode,
      expiresInSeconds: Math.max(0, Math.round((pairExpiresAt - Date.now()) / 1000)),
      devices: activeDeviceCount(),
      maxDevices: PAIR_MAX_DEVICES,
      legacy: !DEV.legacyDisabled,
    });
  }

  if (pathname === '/api/pair/new' && req.method === 'POST') {
    if (!isLoopback(req)) throw new HttpError(403, '只能從電腦重新產生配對碼');
    pairCode = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    pairExpiresAt = Date.now() + PAIR_CODE_TTL_MS;
    pairAttempts = 0;
    console.log(`[storypad] 已重新產生配對碼：${pairCode}`);
    return json(res, 200, { code: pairCode, expiresInSeconds: Math.round(PAIR_CODE_TTL_MS / 1000) });
  }
  if (pathname === '/api/commit' && req.method === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    if (body.path) {
      const { norm } = resolveDoc(body.path);
      if (dirty.has(norm)) dirty.get(norm).dueAt = Date.now();
    }
    return json(res, 200, await flushDue({ force: true }));
  }

  switch (pathname) {
    case '/api/whoami':
      return json(res, 200, { ok: true, version: VERSION });

    case '/api/status':
      return json(res, 200, {
        config: {
          idleMinutes: CONFIG.idleMinutes,
          maxAgeMinutes: CONFIG.maxAgeMinutes,
          snapshotsPerFile: SNAPSHOTS_PER_FILE,
          autosaveMs: CONFIG.autosaveMs,
        },
        git: { enabled: gitState.enabled, branch: gitState.branch, reason: gitState.reason },
        pending: commitStatus(),
      });

    case '/api/tree':
      return json(res, 200, { ...(await buildTree()), root: path.basename(ROOT) });

    case '/api/assets':
      return json(res, 200, await listAssets());

    case '/api/services':
      return json(res, 200, await servicesSnapshot());

    case '/api/devices':
      return json(res, 200, {
        devices: Object.entries(DEV.devices).map(([id, d]) => ({
          id,
          label: d.label || deviceLabel(d.ua),
          ua: d.ua,
          pairedAt: d.pairedAt,
          lastSeen: d.lastSeen,
          expiresAt: d.expiresAt || null,
          temporary: Boolean(d.expiresAt),
        })),
        pending: Object.entries(DEV.pending)
          .filter(([, p]) => p.status === 'waiting')
          .map(([id, p]) => ({ id, label: p.label || deviceLabel(p.ua), ua: p.ua, ip: p.ip, requestedAt: p.requestedAt })),
        maxDevices: PAIR_MAX_DEVICES,
        legacySharedToken: !DEV.legacyDisabled,
      });

    case '/api/file': {
      if (req.method !== 'GET') throw new HttpError(405, 'method not allowed');
      const { abs, norm } = resolveDoc(url.searchParams.get('path'));
      const st = await fsp.stat(abs).catch(() => null);
      if (!st?.isFile()) throw new HttpError(404, '檔案不存在');
      const { text, hadCrlf, size } = await readDoc(abs);
      return json(res, 200, {
        path: norm,
        content: text,
        hash: sha256(Buffer.from(text, 'utf8')),
        mtime: st.mtimeMs,
        size,
        eol: hadCrlf ? 'crlf' : 'lf',
      });
    }

    case '/api/versions': {
      const { norm } = resolveDoc(url.searchParams.get('path'));
      return json(res, 200, { path: norm, versions: await listSnapshots(norm) });
    }

    case '/api/version': {
      const { norm } = resolveDoc(url.searchParams.get('path'));
      const file = String(url.searchParams.get('file') || '');
      if (!/^\d{8}-\d{6}-[0-9a-f]{8}\.md$/.test(file)) throw new HttpError(400, '版本檔名不合法');
      const abs = path.join(snapDirFor(norm), file);
      if (!(await exists(abs))) throw new HttpError(404, '版本不存在');
      const text = await fsp.readFile(abs, 'utf8');
      const meta = parseSnapName(file);
      return json(res, 200, { path: norm, file, ts: meta?.ts || 0, content: text });
    }

    case '/api/templates': {
      const names = await fsp.readdir(TEMPLATE_DIR).catch(() => []);
      const items = [];
      for (const name of names.filter((n) => n.endsWith('.md'))) {
        const text = await fsp.readFile(path.join(TEMPLATE_DIR, name), 'utf8').catch(() => '');
        const meta = /^<!--\s*storypad:name=(.+?)\s*-->/.exec(text);
        const first = text.split('\n').find((l) => l.trim() && !l.trim().startsWith('<!--')) || name;
        items.push({
          id: name.replace(/\.md$/, ''),
          name: meta ? meta[1].trim() : first.replace(/^#\s*/, '').trim(),
        });
      }
      return json(res, 200, { templates: items });
    }

    case '/api/template': {
      const id = String(url.searchParams.get('id') || '');
      if (!/^[a-z0-9-]{1,40}$/.test(id)) throw new HttpError(400, '範本編號不合法');
      const raw = await fsp.readFile(path.join(TEMPLATE_DIR, `${id}.md`), 'utf8').catch(() => null);
      if (raw === null) throw new HttpError(404, '範本不存在');
      // 首行的 storypad 註解只給清單用，不寫進新檔案。
      const content = raw.replace(/^<!--\s*storypad:[^>]*-->\s*\r?\n?/, '').replace(/\r\n/g, '\n');
      return json(res, 200, { id, content });
    }

    case '/api/search': {
      const q = String(url.searchParams.get('q') || '').trim();
      if (q.length < 1) return json(res, 200, { results: [] });
      return json(res, 200, { results: await searchDocs(q) });
    }

    default:
      throw new HttpError(404, 'not found');
  }
}

// ------------------------------------------------------------- 寫入相關操作

async function saveDoc(rel, content, baseHash) {
  if (typeof content !== 'string') throw new HttpError(400, 'content 必須是字串');
  const { abs, norm } = resolveDoc(rel);
  const st = await fsp.stat(abs).catch(() => null);
  if (!st?.isFile()) throw new HttpError(404, '檔案不存在（請重新載入清單）');

  const current = await readDoc(abs);
  const currentHash = sha256(Buffer.from(current.text, 'utf8'));
  if (baseHash && baseHash !== currentHash) {
    // 平板開著的時候檔案被 PC 或 agent 改過：把現況交回去，由使用者決定。
    return jsonConflict(norm, current, currentHash, st.mtimeMs);
  }

  const text = content.replace(/\r\n/g, '\n');
  await atomicWrite(abs, text);
  const hash = sha256(Buffer.from(text, 'utf8'));
  const snapshot = await writeSnapshot(norm, text);
  const blob = gitState.enabled ? await hashBlob(text).catch(() => null) : null;
  if (blob) markDirty(norm, 'set', blob);
  const st2 = await fsp.stat(abs).catch(() => null);
  return { path: norm, hash, mtime: st2?.mtimeMs || Date.now(), snapshot };
}

/** 409 由 handler 包成回應，透過例外攜帶現況。 */
function jsonConflict(norm, current, hash, mtime) {
  const err = new HttpError(409, '檔案已被其他來源修改');
  err.extra = {
    conflict: true,
    path: norm,
    currentHash: hash,
    currentContent: current.text,
    mtime,
  };
  throw err;
}

async function createDoc(rel, content) {
  const { abs, norm } = resolveDoc(rel);
  if (await exists(abs)) throw new HttpError(409, '檔案已存在');
  const text = typeof content === 'string' && content.length
    ? content.replace(/\r\n/g, '\n')
    : `# ${path.basename(norm, '.md')}\n\n`;
  await atomicWrite(abs, text);
  const hash = sha256(Buffer.from(text, 'utf8'));
  await writeSnapshot(norm, text);
  const blob = gitState.enabled ? await hashBlob(text).catch(() => null) : null;
  if (blob) markDirty(norm, 'set', blob);
  return { path: norm, hash, created: true };
}

async function deleteDoc(rel, ack) {
  const { abs, norm } = resolveDoc(rel);
  const st = await fsp.stat(abs).catch(() => null);
  if (!st?.isFile()) throw new HttpError(404, '檔案不存在');
  if (!ack) throw new HttpError(400, '需要 ack=1 確認刪除');

  // 先留一份快照，再移到 trash；兩者都能救回。
  const { text } = await readDoc(abs);
  const hash = sha256(Buffer.from(text, 'utf8'));
  await writeSnapshot(norm, text);
  const dest = path.join(TRASH_DIR, nowStamp(), norm);
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  await fsp.rename(abs, dest);
  markDirty(norm, 'remove');
  // 快照刻意不刪：同名檔案日後重建時，歷史還在。
  return { path: norm, movedTo: path.relative(ROOT, dest), hash };
}

async function renameDoc(fromRel, toRel) {
  const from = resolveDoc(fromRel);
  const to = resolveDoc(toRel);
  if (from.norm === to.norm) return { from: from.norm, to: to.norm, unchanged: true };
  if (!(await exists(from.abs))) throw new HttpError(404, '來源檔案不存在');
  if (await exists(to.abs)) throw new HttpError(409, '目標檔名已存在');

  const { text } = await readDoc(from.abs);
  if (process.platform === 'win32' && from.abs.toLowerCase() === to.abs.toLowerCase()) {
    // 只改大小寫：NTFS 上直接 rename 不會生效，需要兩段式。
    const tmp = `${from.abs}.${process.pid}.case.tmp`;
    await fsp.rename(from.abs, tmp);
    await fsp.rename(tmp, to.abs);
  } else {
    await fsp.mkdir(path.dirname(to.abs), { recursive: true });
    await fsp.rename(from.abs, to.abs);
  }

  // 快照跟著檔名走，歷史不會斷；若目標位置已有舊歷史，先歸檔而不是丟掉。
  const fromSnap = snapDirFor(from.norm);
  const toSnap = snapDirFor(to.norm);
  if (await exists(toSnap)) {
    await fsp.mkdir(path.join(SNAP_DIR, '_archive'), { recursive: true });
    await fsp.rename(toSnap, path.join(SNAP_DIR, '_archive', `${sha1(to.norm).slice(0, 16)}-${nowStamp()}`)).catch(() => {});
  }
  if (await exists(fromSnap)) {
    await fsp.rename(fromSnap, toSnap).catch(() => {});
  }

  const blob = gitState.enabled ? await hashBlob(text).catch(() => null) : null;
  if (blob) {
    markDirty(to.norm, 'set', blob);
    markDirty(from.norm, 'remove');
  }
  return { from: from.norm, to: to.norm, hash: sha256(Buffer.from(text, 'utf8')) };
}

async function restoreDoc(rel, file, baseHash) {
  const { abs, norm } = resolveDoc(rel);
  const src = path.join(snapDirFor(norm), String(file || ''));
  if (!/^\d{8}-\d{6}-[0-9a-f]{8}\.md$/.test(String(file || ''))) throw new HttpError(400, '版本檔名不合法');
  const text = await fsp.readFile(src, 'utf8').catch(() => null);
  if (text === null) throw new HttpError(404, '版本不存在');
  if (!(await exists(abs))) throw new HttpError(404, '原檔案已不存在，請改用「另存新檔」');

  const current = await readDoc(abs);
  const currentHash = sha256(Buffer.from(current.text, 'utf8'));
  if (baseHash && baseHash !== currentHash) {
    return jsonConflict(norm, current, currentHash, Date.now());
  }
  await atomicWrite(abs, text);
  const hash = sha256(Buffer.from(text, 'utf8'));
  await writeSnapshot(norm, text);
  const blob = gitState.enabled ? await hashBlob(text).catch(() => null) : null;
  if (blob) markDirty(norm, 'set', blob);
  return { path: norm, hash, restored: file };
}

// -------------------------------------------------------------------- 伺服器

const STARTED_AT = Date.now();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; " +
      "script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  );

  try {
    guardSameOrigin(req);
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);

    if (url.pathname === '/media') {
      if (!isAuthed(req, url)) throw new HttpError(401, '需要配對');
      const { abs } = resolveMedia(url.searchParams.get('path'));
      return await serveMediaFile(req, res, abs);
    }

    if (url.pathname === '/thumb') {
      if (!isAuthed(req, url)) throw new HttpError(401, '需要配對');
      return await serveThumb(req, res, url);
    }

    const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    return await serveStatic(res, rel);
  } catch (err) {
    if (res.headersSent) return res.end();
    fail(res, err);
  }
});

function probeExisting(port) {
  return fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(700) })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (j && j.app === APP ? j : null))
    .catch(() => null);
}

function listenOn(port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve(server.address().port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '0.0.0.0');
  });
}

function lanUrls(port) {
  const urls = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family === 'IPv4' && !ni.internal) urls.push(`http://${ni.address}:${port}`);
    }
  }
  return urls;
}

function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {}
}

async function start() {
  await loadServices();
  loadDeviceState();
  await initGit();
  const resumed = await loadPending();
  console.log(`[storypad] root: ${ROOT}`);
  console.log(`[storypad] git: ${gitState.enabled ? `enabled (${gitState.branch})` : `disabled - ${gitState.reason}`}`);
  if (resumed) console.log(`[storypad] 接續上次未完成的 ${resumed} 筆 commit`);

  const candidates = [];
  const prev = Number(fssync.existsSync(PORT_FILE) ? fssync.readFileSync(PORT_FILE, 'utf8') : 0);
  if (prev) candidates.push(prev);
  for (let p = CONFIG.port; p <= CONFIG.port + 9; p++) if (!candidates.includes(p)) candidates.push(p);

  let port = null;
  let reused = false;
  for (const p of candidates) {
    const existing = await probeExisting(p);
    if (existing) {
      console.log(`[storypad] 已經有一個 StoryPad 在 port ${p} 執行（pid ${existing.pid}），直接開啟它。`);
      if (ARGS.open !== false) openBrowser(`http://127.0.0.1:${p}/`);
      reused = true;
      break;
    }
    try {
      port = await listenOn(p);
      break;
    } catch (err) {
      if (err.code !== 'EADDRINUSE' && err.code !== 'EACCES') throw err;
      console.log(`[storypad] port ${p} 不可用（${err.code}），嘗試下一個`);
    }
  }
  if (reused) return;
  if (!port) port = await listenOn(0);

  const inFirewallRange = port >= CONFIG.port && port <= CONFIG.port + 9;

  ADVERTISED.port = port;
  ADVERTISED.ips = lanAddresses();
  ACTUAL_PORT = port;
  fssync.writeFileSync(PORT_FILE, String(port), 'utf8');

  const urls = lanUrls(port);
  const local = `http://127.0.0.1:${port}/`;
  console.log('');
  console.log('  StoryPad 已啟動');
  console.log(`  電腦   ${local}  （免配對）`);
  for (const u of urls) console.log(`  平板   ${u}`);
  console.log('');
  console.log(`  平板配對碼：${pairCode}（${Math.round(PAIR_CODE_TTL_MS / 60000)} 分鐘內有效，可給多台裝置）`);
  console.log('  （平板開啟上面的網址，輸入配對碼；PC 直接開「電腦」那一行即可）');
  console.log(`  自動 commit：${gitState.enabled ? `閒置 ${CONFIG.idleMinutes} 分／上限 ${CONFIG.maxAgeMinutes} 分` : '停用'}`);
  if (!inFirewallRange) {
    console.log('');
    console.log(`  ! 目前埠 ${port} 不在防火牆規則範圍 ${CONFIG.port}-${CONFIG.port + 9}，平板可能連不到。`);
    console.log(`    請釋放該範圍，或執行：setup-firewall.ps1 -BasePort ${port}`);
  }
  console.log('  Ctrl+C 結束');
  console.log('');

  if (ARGS.open !== false) openBrowser(local);

  if (resumed) flushDue({ force: true }).catch(() => {});
}

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[storypad] ${signal}：儲存並結束中…`);
  try {
    await flushDue({ force: true });
  } catch (err) {
    console.error('[storypad] 收尾 commit 失敗:', err.message);
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('uncaughtException', (err) => console.error('[storypad] uncaught:', err));
process.on('unhandledRejection', (err) => console.error('[storypad] unhandled:', err));

start().catch((err) => {
  console.error('[storypad] 啟動失敗:', err);
  process.exit(1);
});
