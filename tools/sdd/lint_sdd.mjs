#!/usr/bin/env node
// tools/sdd/lint_sdd.mjs —— 仓库级 SDD 一致性 lint
//
// 用法：
//   node tools/sdd/lint_sdd.mjs [--json]
//
// 退出码：0 = PASS（无违规）；1 = FAIL（存在违规），2 = BLOCKED（验收受阻）。
// 检查项清单见 tools/sdd/lib.mjs 头部注释与 tools/sdd/README.md。

import { checkLinks } from '../validation/lib.mjs';
import { localFile } from './gates.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintRepo } from './lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const asJson = process.argv.includes('--json');

const args = process.argv.slice(2).filter(a => a !== '--json');
if (args.length === 4 && args[0] === '--level' && args[1] === 'L4' && args[2] === '--system') args.splice(0,2);
const delivery = args[0] === '--deliver';
let destination;
if (delivery) {
  args.shift();
  if (args.length === 1 && /^specs\/(product|engineering|process)\/[a-z][a-z0-9-]*$/.test(args[0])) destination = args.shift();
  else if (args.length !== 2 || args[0] !== '--system') process.exit(1);
}
const system = args[0] === '--system' && args.length === 2 ? args[1] : undefined;
if (system !== undefined) args.splice(0);
const acceptance = args[0] === '--accept';
if (acceptance) args.splice(0, 1, '--level', 'L3');
const [flag, level, target] = args;
if (args.length && (flag !== '--level' || !['L0', 'L1', 'L2', 'L3', 'L4'].includes(level) ||
    args.length !== (['L0', 'L4'].includes(level) ? 2 : 3))) {
  console.error('Usage: lint_sdd.mjs [--json] [--deliver target | --deliver --system ID | --system ID | --accept target | --level L0|L1|L2|L3|L4 [target]]');
  process.exit(1);
}
function inspect() {
  if (!['L0', 'L1'].includes(level)) return lintRepo(ROOT, { level, target:destination || target, system, delivery, acceptance });
  const violations = [];
  const stats = { features: 0, markdown: 0, linksChecked: 0, manifests: 0 };
  if (level === 'L1') {
    if (!localFile(ROOT, target)) violations.push({ check: 'input', file: target, message: 'Missing input' });
    else if (/\.md$/i.test(target)) {
      const links = checkLinks(ROOT, [target]);
      stats.markdown = 1;
      stats.linksChecked = links.checked;
      for (const broken of links.broken) violations.push({ check: 'C4-link', file: target, message: broken.target });
    }
  }
  return { violations, stats, features: [] };
}
const { violations, stats, features } = inspect();

const blocked = stats.blocked || (acceptance && stats.validation === 'BLOCKED');
if (acceptance && !['BLOCKED','PASS'].includes(stats.validation)) {
  violations.push({ check: 'acceptance', file: target, message: 'Current validation must pass' });
}
if (asJson) {
  process.stdout.write(`${JSON.stringify({ violations, stats, features }, null, 2)}\n`);
} else {
  console.log('===== SDD lint =====');
  console.log(`features=${stats.features} markdown=${stats.markdown} links=${stats.linksChecked} manifests=${stats.manifests}`);
  if (blocked && !violations.length) console.log('BLOCKED  ' + (stats.blocked || 'validation'));
  else if (violations.length === 0) {
    console.log(level === 'L0' ? 'L0 无仓库检查要求' : 'PASS  指定范围内未发现结构性问题');
  } else {
    for (const v of violations) {
      const loc = v.line ? `${v.file}:${v.line}` : v.file;
      console.log(`FAIL  [${v.check}] ${loc}  ${v.message}`);
    }
    console.log(`\n共 ${violations.length} 项违规`);
  }
}

process.exit(violations.length ? 1 : blocked ? 2 : 0);
