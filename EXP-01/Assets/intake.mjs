#!/usr/bin/env node
/**
 * EXP-01 資產匯入工具。
 *
 *   node EXP-01/Assets/intake.mjs            預覽（不會動任何檔案）
 *   node EXP-01/Assets/intake.mjs --apply    實際匯入
 *   node EXP-01/Assets/intake.mjs --apply --force
 *                                            雜湊不符仍要放入（需先自行確認是同一張）
 *
 * 設計原則（2026.12.01 事故後）：
 *   1. 只複製，不移動；來源在成功放入後才刪除。
 *   2. 目標已存在就跳過，永不覆寫。
 *   3. 先寫暫存檔、驗證雜湊，再改名到正式路徑。
 *   4. 檔名比對失敗或不在對照表裡的檔案，一律不動並回報。
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXP_ROOT = path.resolve(HERE, '..');
const INTAKE = path.join(EXP_ROOT, '_intake');
const MAP_FILE = path.join(HERE, 'intake.map.json');
const LOG_FILE = path.join(HERE, 'intake.log');

const APPLY = process.argv.includes('--apply');
const FORCE = process.argv.includes('--force');

const SRC_RE = /-(角色|場景)-([^-]+)-(主圖|多視圖)\.([^.]+)$/;
const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp']);

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/** 讀 PNG / JPEG 的實際尺寸；讀不到回 null。 */
function dimensions(buf) {
  if (buf.length > 24 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') {
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length - 9) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
      }
      i += 2 + len;
    }
  }
  return null;
}

const map = JSON.parse(fs.readFileSync(MAP_FILE, 'utf8')).assets;

function findAsset(kind, name, view) {
  return map.find((a) => a.kind === kind && a.name === name && a.view === view) || null;
}

function targetPath(asset, ext) {
  return path.join(EXP_ROOT, 'Assets', asset.dir, `${asset.id}_${asset.name}.${ext}`);
}

function log(line) {
  fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} ${line}\n`, 'utf8');
}

if (!fs.existsSync(INTAKE)) {
  console.log(`沒有 ${path.relative(process.cwd(), INTAKE)} 資料夾。`);
  process.exit(0);
}

const files = fs.readdirSync(INTAKE, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name);
if (!files.length) {
  console.log('_intake 是空的。把重新下載的圖片放進來再執行。');
  process.exit(0);
}

const rows = [];
const problems = [];

for (const file of files.sort()) {
  const ext = path.extname(file).slice(1).toLowerCase();
  if (!IMAGE_EXT.has(ext)) {
    rows.push({ file, status: '忽略（不是圖片）', detail: '' });
    continue;
  }

  const m = SRC_RE.exec(file);
  if (!m) {
    problems.push(`${file}：檔名不符「一切都在規劃中-<角色|場景>-<名稱>-<主圖|多視圖>.<ext>」`);
    continue;
  }

  const [, kind, name, view] = m;
  const asset = findAsset(kind, name, view);
  if (!asset) {
    problems.push(`${file}：對照表沒有「${kind}／${name}／${view}」`);
    continue;
  }

  const src = path.join(INTAKE, file);
  const buf = fs.readFileSync(src);
  const actualSha = sha256(buf);
  const dims = dimensions(buf);
  const dst = targetPath(asset, ext);
  const label = `${asset.id}_${asset.name}.${ext}`;

  if (ext !== asset.ext) {
    problems.push(`${file}：格式是 ${ext}，原始檔是 ${asset.ext}；請確認是否為平台轉檔`);
    continue;
  }
  if (!dims || dims.w !== asset.w || dims.h !== asset.h) {
    problems.push(`${file}：尺寸 ${dims ? `${dims.w}×${dims.h}` : '讀不到'}，預期 ${asset.w}×${asset.h}`);
    continue;
  }

  if (fs.existsSync(dst)) {
    const existing = sha256(fs.readFileSync(dst));
    rows.push({
      file,
      status: existing === actualSha ? '已存在（相同）' : '已存在（不同，未覆寫）',
      detail: path.relative(EXP_ROOT, dst),
    });
    continue;
  }

  if (actualSha !== asset.sha256 && !FORCE) {
    rows.push({
      file,
      status: '雜湊不符',
      detail: `預期 ${asset.sha256.slice(0, 12)}，實際 ${actualSha.slice(0, 12)}；確認是同一張後再加 --force`,
    });
    continue;
  }

  rows.push({
    file,
    status: actualSha === asset.sha256 ? '可匯入' : '可匯入（--force）',
    detail: label,
    src,
    dst,
    sha: actualSha,
  });
}

const width = Math.max(...rows.map((r) => r.file.length), 4);
console.log(`${APPLY ? '匯入' : '預覽'}（${EXP_ROOT}）\n`);
for (const r of rows) {
  console.log(`${r.file.padEnd(width)}  ${r.status}${r.detail ? `  ${r.detail}` : ''}`);
}
for (const p of problems) console.log(`\n[問題] ${p}`);

const ready = rows.filter((r) => r.status.startsWith('可匯入'));
if (!APPLY) {
  console.log(`\n可匯入 ${ready.length} 件。這是預覽，加上 --apply 才會寫入。`);
  if (problems.length) process.exitCode = 1;
  process.exit();
}

let done = 0;
for (const r of ready) {
  fs.mkdirSync(path.dirname(r.dst), { recursive: true });
  const tmp = `${r.dst}.tmp-${process.pid}`;
  fs.copyFileSync(r.src, tmp);              // 先複製到目標目錄
  const check = sha256(fs.readFileSync(tmp)); // 再驗證實際落地內容
  if (check !== r.sha) {
    fs.rmSync(tmp, { force: true });
    console.log(`[跳過] ${r.file}：落地後雜湊不符`);
    continue;
  }
  fs.renameSync(tmp, r.dst);                // 最後才改名；dst 已確認不存在
  fs.rmSync(r.src, { force: true });        // 來源最後才刪
  log(`import ${r.file} -> ${path.relative(EXP_ROOT, r.dst)} ${check.slice(0, 12)}`);
  done++;
}

console.log(`\n完成：匯入 ${done} 件${problems.length ? `，${problems.length} 件需處理` : ''}。`);
if (problems.length) process.exitCode = 1;
