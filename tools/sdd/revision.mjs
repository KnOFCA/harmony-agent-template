#!/usr/bin/env node
// tools/sdd/revision.mjs —— 计算目录/文件的内容修订号（确定性哈希）
//
// 默认目录汇总仅用于盘点。manifest 单文件字段用 --file，专用摘要见 evidence/README.md。
//
// 用法：
//   node tools/sdd/revision.mjs [path]        # 默认 tools
//
// 输出：<sha256>  <path>  (files=<n>)
// 算法：对目录内所有文件按相对路径排序，逐个拼接 `<relpath>\0<file-sha256>\n` 后取 SHA-256。

import { digest, specDigest, systemDigest, tasksDigest, observationsDigest, policy } from './gates.mjs';
import { workspaceRevision, systemGate } from './review.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const flag = process.argv[2];
if (flag === '--workspace') {
  console.log(workspaceRevision(ROOT));
  process.exit(0);
}
if (flag === '--system-review-payload') {
  const payload = systemGate(ROOT, process.argv[3], policy(ROOT), true);
  fs.writeFileSync(1, payload);
  process.exit(0);
}
const raw = ['--spec', '--file', '--system', '--tasks', '--observations', '--review-payload'].includes(flag);
const target = raw ? process.argv[3] : flag || 'tools';
if (!target) { console.error('Missing revision target'); process.exit(1); }
const abs = path.resolve(ROOT, target);
if (!fs.existsSync(abs)) {
  console.error(`MISSING-INPUT  ${target}`);
  process.exit(2);
}

if (raw) {
  if (!fs.statSync(abs).isFile()) { console.error('File required'); process.exit(1); }
  const bytes = fs.readFileSync(abs);
  if (flag === '--review-payload') {
    process.stdout.write(JSON.stringify(['REVIEW', target, digest(bytes)]));
  } else if (flag === '--observations') {
    if (!process.argv[4]) throw Error('Missing manifest path');
    console.log(observationsDigest(bytes.toString(), process.argv[4]));
  } else if (flag === '--tasks') console.log(tasksDigest(bytes.toString()));
  else console.log(flag === '--system' ? systemDigest(bytes.toString('utf8')) : flag === '--spec' ? specDigest(bytes.toString('utf8')) : digest(bytes));
}

function walk(dir, base, out) {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const e of entries) {
    const p = path.join(dir, e.name);
    const rel = path.posix.join(base, e.name);
    if (e.isDirectory()) walk(p, rel, out);
    else if (e.isFile()) out.push(rel);
  }
  return out;
}

if (!raw) {
  const single = fs.statSync(abs).isFile();
  const files = single ? [path.posix.basename(abs)] : walk(abs, '', []);
  const h = crypto.createHash('sha256');
  for (const rel of files) {
    const full = single ? abs : path.join(abs, rel);
    h.update(`${rel}\u0000${digest(fs.readFileSync(full))}\n`);
  }
  process.stdout.write(`${h.digest('hex')}  ${target}  (files=${files.length})\n`);
}
