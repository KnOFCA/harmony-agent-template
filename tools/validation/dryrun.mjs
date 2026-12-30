// Synthetic isolated workspace: tests template generation, links, duplicate protection and lint rejection.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lintRepo } from '../sdd/lib.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
delete process.env.SDD_BASE; // Only the synthetic project is inspected in this process.
const base = path.join(root, 'build');
fs.mkdirSync(base, { recursive: true });
const temp = fs.mkdtempSync(path.join(base, 'template-dryrun-'));
try {
  for (const name of ['tools/sdd', 'tools/validation/lib.mjs', 'specs/_template']) {
    fs.cpSync(path.join(root, name), path.join(temp, name), { recursive: true });
  }
  for (const file of ['SPEC.md', 'TEST_PLAN.md', 'specs/README.md', 'evidence/README.md', 'docs/migration/SDD_ARCHITECTURE_MIGRATION.md']) {
    fs.mkdirSync(path.dirname(path.join(temp, file)), { recursive: true });
    fs.writeFileSync(path.join(temp, file), '# Fixture');
  }
  fs.writeFileSync(path.join(temp,'SPEC.md'),"## 4. 功能索引\n| Feature ID | domain | 规格路径 | 优先级 | 状态来源 |\n|---|---|---|---|---|\n## 5. 系统接口与数据边界\n");
  const generate = (...args) => spawnSync(process.execPath, ['tools/sdd/new-feature.mjs', ...args], { cwd: temp, encoding: 'utf8' });
  for (const [domain, id] of [['product', 'PROD'], ['engineering', 'ENG'], ['process', 'PROC']]) {
    const result = generate(domain, 'fixture', `${id}-FIXTURE`);
    assert.equal(result.status, 0, result.stderr);
  }
  assert.deepEqual(lintRepo(temp).violations, []);
  assert.equal(generate('product', 'fixture', 'PROD-FIXTURE').status, 1);
  assert.equal(generate('product', 'another', 'PROD-FIXTURE').status, 1);
  assert.equal(generate('product', '../escape', 'PROD-ESCAPE').status, 1);
  const spec = path.join(temp, 'specs/product/fixture/spec.md');
  fs.writeFileSync(spec, fs.readFileSync(spec, 'utf8').replace('spec_status: Draft', 'spec_status: Approved'));
  assert.ok(lintRepo(temp).violations.some(v => v.check === 'C1-approval'));
  console.log('PASS: all three domains instantiate; links/IDs valid; duplicates, traversal and forged approval rejected.');
} finally {
  // mkdtemp creates a unique directory under the known workspace build root.
  if (path.dirname(temp) !== base) throw new Error('Unexpected cleanup path');
  fs.rmSync(temp, { recursive: true, force: true });
}
