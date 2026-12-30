import { generateKeyPairSync, sign } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lintRepo } from '../../sdd/lib.mjs';
import { digest, specDigest, systemDigest, tasksDigest, observationsDigest } from '../../sdd/gates.mjs';

import { workspaceRevision } from '../../sdd/review.mjs';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const target = 'specs/product/sample';
const spec = target + '/spec.md';
const plan = target + '/test-plan.md';
const manifest = 'evidence/PROD-SAMPLE/run/manifest.json';
const cli = (...args) => spawnSync(process.execPath, ['tools/sdd/lint_sdd.mjs', ...args], { cwd: root });
function fixture(t) {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  for (const name of ['SDD_BASE', 'SDD_APPROVAL_KEY', 'SDD_REVIEW_KEY', 'SDD_ACCEPTANCE_KEY']) {
    const old = process.env[name];
    t.after(() => { if (old === undefined) delete process.env[name]; else process.env[name] = old; });
    if (name === 'SDD_BASE') delete process.env[name];
    else process.env[name] = publicKey.export({type:'spki',format:'der'}).toString('base64');
  }
  const seal = (file, fields) => write(file, sign(null, Buffer.from(JSON.stringify(fields)), privateKey).toString('base64'));
  const base = path.join(root, 'build');
  fs.mkdirSync(base, { recursive: true });
  const dir = fs.mkdtempSync(path.join(base, 'governance-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const read = p => fs.readFileSync(path.join(dir, p), 'utf8');
  function write(p, value) {
    fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
    fs.writeFileSync(path.join(dir, p), value);
  }
  function edit(p, before, after) {
    const text = read(p);
    assert.ok(text.includes(before), before);
    write(p, text.replace(before, after));
  }
  for (const name of ['tools/sdd', 'tools/validation/lib.mjs', 'specs/_template'])
    fs.cpSync(path.join(root, name), path.join(dir, name), { recursive: true });
  for (const p of ['SPEC.md', 'TEST_PLAN.md', 'specs/README.md', 'evidence/README.md', 'docs/migration/SDD_ARCHITECTURE_MIGRATION.md'])
    write(p, '# Sample');
  write('SPEC.md',"## 4. 功能索引\n| Feature ID | domain | 规格路径 | 优先级 | 状态来源 |\n|---|---|---|---|---|\n## 5. 系统接口与数据边界\n");
  const run = spawnSync(process.execPath, ['tools/sdd/new-feature.mjs', 'product', 'sample', 'PROD-SAMPLE'], { cwd: dir });
  assert.equal(run.status, 0, run.stderr.toString());
  const fill = (file, ...values) => write(file, read(file).replace(/TBD/g, () => values.shift()));
  fill(spec, 'Double integers only', 'SPEC integer range', '2 in, 4 out', 'Double input', 'P0', '2 produces 4');
  fill(target + '/design.md', 'Pure function', 'Multiply by two', 'No runtime dependencies');
  fill(target + '/tasks.md', 'double.mjs', 'Implement double', 'node test.mjs', '2 produces 4');
  edit(target+'/tasks.md','v1 待确认','v1 fixture-request');
  fill(plan, 'unit', 'double(2)', '4', 'node test.mjs');
  edit(spec, 'spec_status: Draft', 'spec_status: Reviewed');
  const lint = level => lintRepo(dir, { level, target }).violations;
  const rejects = code => assert.ok(lint().some(v => v.check === code), JSON.stringify(lint()));
  function verify(simulate = false) {
    write('double.mjs', 'export const double = x => x * 2;');
    write('test.mjs', "import {double} from './double.mjs'; import assert from 'node:assert/strict'; assert.equal(double(2), 4); console.log(double(2));");
    const result = simulate ? { status: 0, stdout: 'simulated' } : spawnSync(process.execPath, ['test.mjs'], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 0);
    const output = 'evidence/PROD-SAMPLE/run/output.txt';
    write(output, result.stdout);
    edit(spec, 'NotStarted', 'Complete');
    edit(target + '/tasks.md', 'TODO', 'DONE');
    edit(spec, 'NotRun', 'PASS');
    edit(spec, 'evidence_manifest: null', 'evidence_manifest: ' + manifest);
    const log = target + '/validation.md';
    write(log, read(log) + '| PROD-SAMPLE-TEST-001 | PROD-SAMPLE-AC-001 | 1 | Node | node test.mjs | 4 | ' + manifest + ' | PASS |\n');
    write(manifest, JSON.stringify({
      feature_id: 'PROD-SAMPLE', run_id: 'run', requirements_version: 1,
      system_revision: systemDigest(read('SPEC.md')),
      change_level: 'L3', tasks_revision: tasksDigest(read(target + '/tasks.md')),
      observations_revision: observationsDigest(read(log), manifest),
      specification_revision: specDigest(read(spec)), design_revision: digest(read(target + '/design.md')),
      test_plan_revision: digest(read(plan)), implementation_revision: digest(read('double.mjs')),
      implementation_path: 'double.mjs', validator_path: 'test.mjs',
      validator_revision: digest(read('test.mjs')), executed_at: new Date().toISOString(),
      environment: process.version, command: 'node test.mjs', exit_code: result.status,
      results: { 'PROD-SAMPLE-TEST-001': 'PASS' }, artifacts: [{ path: output, sha256: digest(result.stdout) }],
    }));
    if (simulate) return;
    seal(manifest + '.sig', ['REVIEW', manifest, digest(read(manifest))]);
    assert.deepEqual(lint(), []);
  }
  return { seal, read, write, edit, lint, rejects, verify, dir };
}

test('TC-01/02 L0 no inputs, L1 checks only named file', () => {
  assert.equal(cli('--level', 'L0').status, 0);
  assert.equal(cli('--level', 'L1', 'AGENTS.md').status, 0);
  assert.equal(cli('--level', 'L1', 'absent.md').status, 1);
});
test('TC-03/17 unchanged contract and isolated scope', t => {
  const f = fixture(t);
  const before = f.read(spec);
  f.write('specs/engineering/unrelated/spec.md', 'invalid');
  assert.deepEqual(f.lint('L2'), []);
  assert.equal(f.read(spec), before);
  f.rejects('C1-metadata');
});
test('TC-04/10 Reviewed Pending can execute, Draft cannot cross L3 gate', t => {
  const f = fixture(t);
  assert.deepEqual(f.lint('L3'), []);
  f.edit(spec, 'Reviewed', 'Draft');
  assert.ok(f.lint('L3').some(v => v.check === 'C1-status'));
});
test('TC-05/06 escalating declared impact enforces stricter L4 approval', t => {
  const f = fixture(t);
  f.write('sdd.config.json', '{"L4":"human"}');
  f.edit(spec, 'NotStarted', 'InProgress');
  assert.deepEqual(f.lint(), []);
  f.edit(spec, 'change_level: L3', 'change_level: L4');
  f.rejects('C1-approval');
  f.write('sdd.config.json', '{"L4":"off"}');
  f.rejects('config');
});
test('TC-07 missing AC and duplicate definition', t => {
  const f = fixture(t);
  const row = f.read(spec).split('\n').find(l => l.startsWith('| PROD-SAMPLE-AC'));
  f.write(spec, f.read(spec) + row + '\n');
  f.rejects('C3-duplicate-id');
  f.write(spec, f.read(spec).replaceAll(row, ''));
  f.rejects('C9-coverage');
});
test('TC-08 missing system reference (semantic conflict reviewed separately)', t => {
  const f = fixture(t);
  f.edit(spec, '../../..' + '/SPEC.md', '../../../missing.md');
  f.rejects('C4-link');
});
test('TC-09 approval placeholders rejected', t => {
  const f = fixture(t);
  f.edit(spec, 'Reviewed', 'Approved');
  f.edit(spec, 'Pending', 'Approved');
  f.edit(spec, 'approver: null', 'approver: TBD');
  f.rejects('C1-approval');
});
test('TC-11 Complete does not imply validation', t => {
  const f = fixture(t);
  f.edit(spec, 'NotStarted', 'Complete');
  assert.deepEqual(f.lint(), []);
  f.edit(spec, 'NotRun', 'PASS');
  f.rejects('C6-provenance');
});
test('TC-12/13 missing device and mixed failure exit priorities', () => {
  const run = extra => spawnSync(process.env.SDD_BASH || 'bash', ['-c',
    'source tools/validation/lib.sh; sdd_require_runtime_path build/absent-device; ' + extra + 'sdd_summary'], { cwd: root }).status;
  assert.equal(run(''), 2);
  assert.equal(run('sdd_fail regression; '), 1);
});
test('TC-14 dangling AC', t => {
  const f = fixture(t);
  f.edit(plan, 'AC-001', 'AC-404');
  f.rejects('C3b-reference');
});
test('TC-15 artifact corruption and absence', t => {
  const f = fixture(t);
  f.verify();
  const output = JSON.parse(f.read(manifest)).artifacts[0].path;
  f.write(output, 'changed');
  f.rejects('C6-provenance');
  fs.unlinkSync(path.join(f.dir, output));
  f.rejects('C6-provenance');
});
test('TC-16 changed behavior invalidates previous evidence even without version bump', t => {
  const f = fixture(t);
  f.verify();
  f.edit(spec, '2 produces 4', '2 produces 5');
  f.rejects('C6-provenance');
});
test('TC-18 old metadata and historical evidence remain untouched', t => {
  const f = fixture(t);
  f.verify();
  const before = f.read(manifest);
  f.edit(spec, 'schema_version: 2\n', '');
  f.edit(spec, 'change_level: L3\n', '');
  f.edit(spec, 'retired_ids: []\n', '');
  f.edit(target + '/tasks.md', 'DONE', 'TODO');
  f.edit(spec, 'evidence_manifest: ' + manifest, 'evidence_manifest: null');
  f.edit(spec, 'validation_status: PASS', 'validation_status: NotRun');
  assert.deepEqual(f.lint(), []);
  assert.equal(f.read(manifest), before);
});
test('TC-19 unsafe template defaults rejected', t => {
  const f = fixture(t);
  f.edit('specs/_template/spec.md', 'NotRun', 'PASS');
  f.rejects('template');
});
test('TC-20 generated docs, real isolated unit run, evidence and acceptance separation', t => {
  const f = fixture(t);
  f.verify();
  f.edit(manifest, '"PASS"', '"NotRun"');
  f.rejects('C6-provenance');
});

test('changed implementation invalidates a working tree revision', t => {
  const f = fixture(t);
  f.verify();
  f.write('double.mjs', 'export const double = x => x;');
  f.rejects('C6-provenance');
});

test('acceptance CLI separates blocked, failed and evidenced validation', t => {
  const f = fixture(t);
  const accept = () => spawnSync(process.execPath, ['tools/sdd/lint_sdd.mjs', '--accept', target], { cwd: f.dir }).status;
  assert.equal(accept(), 1);
  f.edit(spec, 'NotStarted', 'Complete');
  f.edit(spec, 'NotRun', 'BLOCKED');
  assert.equal(accept(), 2);
  f.edit(plan, 'AC-001', 'AC-404');
  assert.equal(accept(), 1);
  f.edit(plan, 'AC-404', 'AC-001');
  f.edit(spec, 'Complete', 'NotStarted');
  f.edit(spec, 'BLOCKED', 'NotRun');
  f.verify();
  assert.equal(accept(), 0);
});

test('validation records must map every current TEST and AC', t => {
  const f = fixture(t);
  f.verify();
  f.edit(target + '/validation.md', 'AC-001', 'AC-002');
  f.rejects('C6-provenance');
});
test('invalid Git reference or missing commit cannot establish provenance', t => {
  const f = fixture(t);
  f.verify();
  const data = JSON.parse(f.read(manifest));
  data.validation_ref = 'HEAD';
  f.write(manifest, JSON.stringify(data));
  f.rejects('C6-provenance');
  delete data.validation_ref;
  data.validation_commit = 'not-a-commit';
  f.write(manifest, JSON.stringify(data));
  f.rejects('C6-provenance');
});
test('revision CLI produces the manifest digests', t => {
  const f = fixture(t);
  f.verify();
  const data = JSON.parse(f.read(manifest));
  for (const [mode, file, expected] of [['--spec', spec, data.specification_revision], ['--file', plan, data.test_plan_revision]]) {
    const result = spawnSync(process.execPath, ['tools/sdd/revision.mjs', mode, file], { cwd: f.dir, encoding: 'utf8' });
    assert.equal(result.status, 0);
    assert.equal(result.stdout.trim(), expected);
  }
});
test('invalid release and early implementation are rejected independently', t => {
  const f = fixture(t);
  f.edit(spec, 'NotAccepted', 'Released');
  f.rejects('C1-status');
  f.edit(spec, 'Released', 'NotAccepted');
  f.edit(spec, 'Reviewed', 'Draft');
  f.edit(spec, 'NotStarted', 'Complete');
  f.rejects('C1-status');
});

test('empty configuration uses defaults, missing project input fails', t => {
  const f = fixture(t);
  f.write('sdd.config.json', '{}');
  assert.deepEqual(f.lint(), []);
  f.write('sdd.config.json', '{"projectFiles":["missing-input"]}');
  f.rejects('config');
});

const tasks = target + '/tasks.md';
const log = target + '/validation.md';
const scope = f => ['PROD-SAMPLE', 1, 'L3', specDigest(f.read(spec)), systemDigest(f.read('SPEC.md'))];
function snapshot(f, includeEvidence = true) {
  const git = (...args) => execFileSync('git', args, {cwd:f.dir, encoding:'utf8', stdio:['ignore','pipe','pipe']}).trim();
  git('init', '-q');
  git('add', '-f', '.', ...(includeEvidence ? [] : [':(exclude)evidence/**']));
  const head = git('-c','user.name=Fixture','-c','user.email=fixture@invalid.test',
    '-c','commit.gpgSign=false','commit-tree',git('write-tree'),'-m','Fixture');
  git('update-ref','HEAD',head);
  return git;
}

test('A01/02/16 human requires real scoped approval even for L2, no reapproval on unchanged fix', t => {
  const f = fixture(t);
  f.write('sdd.config.json','{"L3":"human"}');
  assert.ok(f.lint('L2').some(v => v.check === 'C1-approval'));
  for (const [a,b] of [['Reviewed','Approved'],['Pending','Approved'],['approver: null','approver: Lee'],
    ['approval_date: null','approval_date: 2026-12-01'],['approval_evidence: null','approval_evidence: ok.sig']])
    f.edit(spec,a,b);
  f.rejects('C1-approval');
  f.seal('ok.sig',['APPROVAL', ...scope(f), 'Lee','2026-12-01','ok.sig']);
  f.write('double.mjs','implementation fix');
  assert.deepEqual(f.lint('L2'),[]);
  f.edit(spec,'requirements_version: 1','requirements_version: 2');
  f.rejects('C1-approval');
});

test('A03/05/06 fabricated or relabelled runs and empty validator cannot attest PASS', t => {
  const f = fixture(t);
  f.verify();
  const original = f.read(manifest + '.sig');
  f.write(manifest + '.sig','fabricated');
  f.rejects('C6-provenance');
  f.write(manifest + '.sig',original);
  const m = JSON.parse(f.read(manifest));
  f.edit(spec,'2 produces 4','2 produces 5');
  m.specification_revision = specDigest(f.read(spec));
  f.write(manifest,JSON.stringify(m));
  f.rejects('C6-provenance');
  f.edit(spec,'2 produces 5','2 produces 4');
  m.specification_revision = specDigest(f.read(spec));
  f.write('test.mjs','');
  m.validator_revision = digest('');
  f.write(manifest,JSON.stringify(m));
  f.rejects('C6-provenance');
});

test('A07/08 even deleting every new header cannot bypass current mapping or Git origin', t => {
  const f = fixture(t);
  f.verify();
  snapshot(f);
  f.write(log,manifest);
  f.rejects('C6-provenance');
  f.write(spec,f.read(spec).replace(/^(schema_version|change_level|retired_ids):.*\n/gm,''));
  f.rejects('C1-metadata');
  f.rejects('C6-provenance');
});

test('A09/10 same run wrong version, duplicate and contradictory records', t => {
  const f = fixture(t);
  f.verify();
  const text = f.read(log);
  f.edit(log,' | 1 | Node',' | 999 | Node');
  f.rejects('C6-provenance');
  for (const status of ['PASS','FAIL']) {
    f.write(log,text + text.trim().split('\n').at(-1).replace('PASS',status));
    f.rejects('C6-provenance');
  }
});

test('A11/12 incomplete tasks and premature DONE', t => {
  const f = fixture(t);
  f.edit(tasks,'TODO','DONE');
  f.rejects('C1-status');
  f.edit(tasks,'DONE','TODO');
  f.verify();
  f.edit(tasks,'DONE','BLOCKED');
  f.rejects('C1-status');
});

test('A13 product acceptance and release require separate evidence and matching tag', t => {
  const f = fixture(t);
  f.verify();
  f.edit(spec,'NotAccepted','Accepted');
  f.rejects('C1-status');
  f.edit(spec,'acceptance_evidence: null','acceptance_evidence: product.sig');
  f.seal('product.sig',['ACCEPTANCE',...scope(f),digest(f.read(manifest))]);
  assert.deepEqual(f.lint(),[]);
  f.edit(spec,'release_status: Accepted','release_status: Released');
  f.edit(spec,'release_ref: null','release_ref: refs/tags/v1');
  f.rejects('C1-status');
  const git = snapshot(f);
  git('update-ref','refs/tags/v1','HEAD');
  assert.deepEqual(f.lint(),[]);
});

test('A14 system change and wrong commit invalidate run', t => {
  const f = fixture(t);
  f.verify();
  const original = f.read('SPEC.md');
  f.write('SPEC.md','new constraint');
  f.rejects('C6-provenance');
  f.write('SPEC.md',original);
  const git = snapshot(f,false);
  const m = JSON.parse(f.read(manifest));
  delete m.implementation_path;
  delete m.implementation_revision;
  m.implementation_commit = git('rev-parse','HEAD');
  f.write(manifest,JSON.stringify(m));
  f.seal(manifest + '.sig',['REVIEW',manifest,digest(f.read(manifest))]);
  assert.deepEqual(f.lint(),[]);
  f.write('double.mjs','changed');
  f.rejects('C6-provenance');
});

test('A15 baseline policy cannot silently relax', t => {
  const f = fixture(t);
  const file = 'sdd.config.json';
  const old = '{"L3":"human"}';
  f.write(file,old);
  snapshot(f);
  f.write(file,'{}');
  f.rejects('config');
  f.seal(file+'.sig',['APPROVAL',file,digest(old),digest('{}')]);
  assert.deepEqual(f.lint(),[]);
  fs.unlinkSync(path.join(f.dir,file));
  f.rejects('config');
});

test('A17 conditional design and normative reverse dependency', t => {
  const f = fixture(t);
  f.write(target+'/design.md','不适用');
  f.rejects('C9-coverage');
  f.write(target+'/design.md','不适用，复用现有接口且无新增设计决策');
  assert.deepEqual(f.lint('L3'),[]);
  f.write(spec,f.read(spec)+'\n验收要求见 design.md');
  f.rejects('C2-reverse-dependency');
});

test('A18 retired test allowed only in retained evidence, never reusable', t => {
  const f = fixture(t);
  f.verify();
  f.edit(spec,'PASS','NotRun');
  f.edit(spec,'evidence_manifest: '+manifest,'evidence_manifest: null');
  f.edit(tasks,'DONE','TODO');
  f.edit(plan,'TEST-001','TEST-002');
  f.rejects('C3b-reference');
  f.edit(spec,'retired_ids: []','retired_ids: [PROD-SAMPLE-TEST-001]');
  assert.deepEqual(f.lint('L3'),[]);
  f.edit(plan,'TEST-002','TEST-001');
  f.rejects('C3-duplicate-id');
});

test('A19 separate system task gate checks authority and approval', t => {
  const f = fixture(t);
  const check = () => lintRepo(f.dir,{system:'SYS'}).violations;
  assert.ok(check().length);
  f.write('TASKS.md','| SYS | S | A | 本表 | X | T | DOING |\n| SYS | Scope | Request |');
  f.write('DESIGN.md','Decision');
  assert.deepEqual(check(),[]);
  f.write('sdd.config.json','{"L4":"human"}');
  assert.ok(check().length);
  f.seal('evidence/system/SYS.sig',['APPROVAL','SYS','Scope','Request',systemDigest(f.read('SPEC.md')),digest('Decision')]);
  assert.deepEqual(check(),[]);
});

test('system digest excludes navigation only', () => {
  const text = '## 4. 功能索引\nA\n## 5. 系统接口与数据边界\nB';
  assert.equal(systemDigest(text),systemDigest(text.replace('A','C')));
  assert.notEqual(systemDigest(text),systemDigest(text.replace('B','C')));
});

test('protected CI baseline must resolve, and legacy scoped review needs previous origin', t => {
  const f = fixture(t);
  f.write(spec,f.read(spec).replace(/^(schema_version|change_level|retired_ids):.*\n/gm,''));
  assert.ok(f.lint('L2').some(v => v.check === 'C1-metadata'));
  const git = snapshot(f);
  process.env.SDD_BASE = git('rev-parse','HEAD');
  assert.deepEqual(f.lint('L2'),[]);
  process.env.SDD_BASE = '0'.repeat(40);
  f.rejects('config');
});

test('A03 simulated stdout without executing test fails acceptance CLI', t => {
  const f = fixture(t);
  f.verify(true);
  const out = spawnSync(process.execPath, ['tools/sdd/lint_sdd.mjs','--accept',target],
    {cwd:f.dir,encoding:'utf8'});
  assert.equal(out.status,1);
  assert.match(out.stdout,/Missing independent run review/);
});

test('AUD-01/02/03 signed task definitions and observations are immutable', t => {
  const f = fixture(t);
  f.verify();
  for (const [file,a,b] of [[tasks,'double.mjs','other.mjs'],[tasks,'2 produces 4','new condition'],
    [log,'node test.mjs','never executed'],[log,'| 4 |','| failed |'],[log,'| Node |','| device |']]) {
    f.edit(file,a,b);
    f.rejects('C6-provenance');
    f.edit(file,b,a);
  }
  assert.equal(tasksDigest(f.read(tasks)),tasksDigest(f.read(tasks).replace('DONE','DOING')));
  f.write(log,f.read(log)+'\nOther historical notes');
  assert.deepEqual(f.lint(),[]);
});

test('AUD-04 baseline L4 cannot be silently downgraded, including scoped L2', t => {
  const f = fixture(t);
  f.write('sdd.config.json','{"L4":"human"}');
  f.edit(spec,'change_level: L3','change_level: L4');
  const original = f.read(spec).trim();
  snapshot(f);
  f.edit(spec,'change_level: L4','change_level: L3');
  assert.ok(f.lint('L2').some(v => v.check === 'C1-approval'));
  f.seal(target+'/impact.sig',['APPROVAL','IMPACT',spec,digest(original),'PROD-SAMPLE',1,'L3',
    specDigest(f.read(spec)),systemDigest(f.read('SPEC.md'))]);
  assert.deepEqual(f.lint('L3'),[]);
  f.edit(spec,'2 produces 4','2 produces 8');
  f.rejects('C1-approval');
});

test('AUD-05/06 reviewed commit scope isolates another feature and catches shared changes', t => {
  const f = fixture(t);
  f.verify();
  f.edit('SPEC.md','## 5.', '| PROD-OTHER | product | [spec](specs/product/other/spec.md) | — | spec.md |\n## 5.');
  f.write('shared/config','v1');
  f.write('other.mjs','v1');
  const other = 'specs/product/other';
  for (const file of ['spec.md','tasks.md','test-plan.md','validation.md','design.md']) {
    f.write(other+'/'+file,f.read(target+'/'+file).replaceAll('PROD-SAMPLE','PROD-OTHER')
      .replaceAll(target,other).replace('Complete','NotStarted').replace('DONE','TODO')
      .replace('validation_status: PASS','validation_status: NotRun').replace(/evidence_manifest:.*/, 'evidence_manifest: null')
      .replace(/^\| PROD-OTHER-TEST-001 .*manifest.json.*$/m,''));
  }
  const git = snapshot(f,false);
  const m = JSON.parse(f.read(manifest));
  for (const role of ['implementation','validator']) {
    delete m[role+'_path'];
    delete m[role+'_revision'];
    m[role+'_commit'] = git('rev-parse','HEAD');
  }
  m.implementation_paths = ['double.mjs','shared'];
  m.validator_paths = ['test.mjs'];
  const save = () => {
    f.write(manifest,JSON.stringify(m));
    f.seal(manifest+'.sig',['REVIEW',manifest,digest(f.read(manifest))]);
  };
  save();
  f.write('other.mjs','v2');
  assert.deepEqual(f.lint(),[]);
  f.write('shared/config','v2');
  f.rejects('C6-provenance');
  f.write('shared/config','v1');
  m.validator_paths = [];
  save();
  f.rejects('C6-provenance');
});

test('AUD-07/08 system DONE needs authority, criteria, signed results and artifacts', t => {
  const f = fixture(t);
  const task = ['SYS','Framework','SYS-E','本表','none','test','DONE'];
  const authority = ['SYS','Scope','Request'];
  f.write('TASKS.md','|'+task.join('|')+'|');
  f.rejects('system');
  f.write('TASKS.md',f.read('TASKS.md')+'\n|'+authority.join('|')+'|');
  f.rejects('system');
  const file = 'evidence/system/SYS.json';
  f.write('DESIGN.md','design');
  f.write('result.txt','ok');
  f.write(file,JSON.stringify({workspace_revision:workspaceRevision(f.dir),status:'PASS',criteria:'SYS-E',artifacts:[{path:'result.txt',sha256:digest('ok')}]}));
  f.rejects('system');
  const payload = ['REVIEW',file,digest(f.read(file)),task,authority,systemDigest(f.read('SPEC.md')),
    digest(f.read('DESIGN.md')),digest(f.read('TEST_PLAN.md'))];
  assert.equal(execFileSync(process.execPath,['tools/sdd/revision.mjs','--system-review-payload','SYS'],
    {cwd:f.dir,encoding:'utf8'}),JSON.stringify(payload));
  f.seal(file+'.sig',payload);
  assert.deepEqual(f.lint(),[]);
  const gate = id => spawnSync(process.execPath,['tools/sdd/lint_sdd.mjs','--level','L4','--system',id],{cwd:f.dir}).status;
  assert.equal(gate('SYS'),0);
  assert.equal(gate('UNKNOWN'),1);
  f.write('result.txt','changed');
  f.rejects('system');
});

test('AUD-09 legacy origin does not exempt current PASS or DONE', t => {
  const f = fixture(t);
  f.verify();
  f.write(spec,f.read(spec).replace(/^(schema_version|change_level|retired_ids):.*\n/gm,''));
  snapshot(f);
  f.rejects('C1-status');
  f.edit(spec,'PASS','NotRun');
  f.rejects('C1-status');
});

test('AUD-10 retirement, identity, version and feature deletion checked against Git', t => {
  const f = fixture(t);
  f.edit(spec,'retired_ids: []','retired_ids: [PROD-SAMPLE-TEST-009]');
  f.edit(spec,'requirements_version: 1','requirements_version: 2');
  const before = f.read(spec);
  snapshot(f);
  assert.deepEqual(f.lint(),[]);
  f.edit(spec,'[PROD-SAMPLE-TEST-009]','[]');
  f.rejects('C3-duplicate-id');
  f.write(spec,before.replace('version: 2\n---','version: 1\n---'));
  f.rejects('C1-metadata');
  f.write(spec,before.replace('2 produces 4','2 produces 5'));
  f.rejects('C1-approval');
  f.write(spec,before);
  f.edit(plan,'TEST-001','TEST-002');
  f.rejects('C3b-reference');
  fs.unlinkSync(path.join(f.dir,spec));
  f.rejects('C1-metadata');
});

test('AUD-11 missing Git blocks scoped CLI, genuine violations still fail', t => {
  const f = fixture(t);
  snapshot(f);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toUpperCase() !== 'PATH'));
  env.PATH = '';
  const run = () => spawnSync(process.execPath,['tools/sdd/lint_sdd.mjs','--level','L3',target],{env,cwd:f.dir});
  assert.equal(run().status,2);
  f.edit(plan,'AC-001','AC-404');
  assert.equal(run().status,1);
});

test('AUD-12 mixed signed PASS and device BLOCKED cannot be accepted', t => {
  const f = fixture(t);
  f.verify();
  f.edit(spec,'PASS','BLOCKED');
  f.edit(tasks,'DONE','BLOCKED');
  f.write(plan,f.read(plan)+'\n'+f.read(plan).trim().split('\n').at(-1).replace('TEST-001','TEST-002'));
  f.write(log,f.read(log)+f.read(log).trim().split('\n').at(-1).replace('TEST-001','TEST-002')
    .replace('Node | node test.mjs | 4','device | unavailable | blocked').replace('PASS','BLOCKED'));
  const m = JSON.parse(f.read(manifest));
  m.results['PROD-SAMPLE-TEST-002']='BLOCKED';
  m.test_plan_revision=digest(f.read(plan));
  m.observations_revision=observationsDigest(f.read(log),manifest);
  f.write(manifest,JSON.stringify(m));
  f.seal(manifest+'.sig',['REVIEW',manifest,digest(f.read(manifest))]);
  assert.deepEqual(f.lint(),[]);
  assert.equal(spawnSync(process.execPath,['tools/sdd/lint_sdd.mjs','--accept',target],{cwd:f.dir}).status,2);
});

test('AUD-13 only indexed gitlinks isolate dependency docs', t => {
  const f = fixture(t);
  const git = snapshot(f);
  f.write('vendor/lib/README.md','[broken](missing.md)');
  f.rejects('C4-link');
  git('update-index','--add','--cacheinfo','160000',git('rev-parse','HEAD'),'vendor/lib');
  assert.deepEqual(f.lint(),[]);
});

test('AUD-14 changing release needs a frozen reachable snapshot', t => {
  const f = fixture(t);
  f.verify();
  f.edit(spec,'NotAccepted','Released');
  f.edit(spec,'release_ref: null','release_ref: refs/tags/v1');
  f.edit(spec,'acceptance_evidence: null','acceptance_evidence: product.sig');
  f.seal('product.sig',['ACCEPTANCE',...scope(f),digest(f.read(manifest))]);
  const git = snapshot(f);
  git('update-ref','refs/tags/v1','HEAD');
  assert.deepEqual(f.lint(),[]);
  f.edit(spec,'Released','NotAccepted');
  f.rejects('C6-provenance');
  const file = 'evidence/PROD-SAMPLE/releases/'+git('rev-parse','HEAD')+'.json';
  f.write(file,JSON.stringify({release_ref:'refs/tags/v1',evidence_manifest:manifest}));
  assert.deepEqual(f.lint(),[]);
  git('add','-f','.');
  const next = git('-c','user.name=Fixture','-c','user.email=fixture@invalid.test',
    'commit-tree',git('write-tree'),'-p','HEAD','-m','Archive');
  git('update-ref','HEAD',next);
  assert.deepEqual(f.lint(),[]);
  f.write(file,'{}');
  f.rejects('C6-provenance');
});

test('AUD-13 real local gitlink requires clean initialized dependency at pinned HEAD', t => {
  const f = fixture(t);
  f.verify();
  const git = snapshot(f,false);
  const dir = path.join(f.dir,'vendor/lib');
  f.write('vendor/lib/README.md','[internal](missing.md)');
  const dep = snapshot({dir});
  git('update-index','--add','--cacheinfo','160000',dep('rev-parse','HEAD'),'vendor/lib');
  const head = git('-c','user.name=Fixture','-c','user.email=fixture@invalid.test',
    'commit-tree',git('write-tree'),'-p','HEAD','-m','Pin');
  git('update-ref','HEAD',head);
  const m = JSON.parse(f.read(manifest));
  delete m.implementation_path;
  delete m.implementation_revision;
  m.implementation_commit = head;
  m.implementation_paths = ['double.mjs','vendor/lib'];
  f.write(manifest,JSON.stringify(m));
  f.seal(manifest+'.sig',['REVIEW',manifest,digest(f.read(manifest))]);
  assert.deepEqual(f.lint(),[]);
  f.write('vendor/lib/README.md','dirty');
  f.rejects('C6-provenance');
});

test('AUD-15 independent signer input and digest CLI round trip', t => {
  const f = fixture(t);
  f.verify();
  const run = (...args) => execFileSync(process.execPath,['tools/sdd/revision.mjs',...args],{cwd:f.dir,encoding:'utf8'});
  assert.equal(run('--review-payload',manifest),JSON.stringify(['REVIEW',manifest,digest(f.read(manifest))]));
  assert.equal(run('--tasks',tasks).trim(),tasksDigest(f.read(tasks)));
  assert.equal(run('--observations',log,manifest).trim(),observationsDigest(f.read(log),manifest));
  delete process.env.SDD_REVIEW_KEY;
  f.rejects('C6-provenance');
});

const gateStatus = (f,...args) => spawnSync(process.execPath,['tools/sdd/lint_sdd.mjs',...args],{cwd:f.dir}).status;
const systemRow = state => '| SYS | Framework | SYS-I | 本表 | none | regression | '+state+' |\n| SYS | Framework | Request |';
function completeSystem(f) {
  f.write('TASKS.md',systemRow('DONE'));
  f.write('DESIGN.md','Design');
  f.write('src/x.cpp','int x = 1;');
  f.write('tests/check.cpp','assert(x == 1);');
  f.write('evidence/system/results.txt','success');
  const file = 'evidence/system/SYS.json';
  const revision = execFileSync(process.execPath,['tools/sdd/revision.mjs','--workspace'],{cwd:f.dir,encoding:'utf8'}).trim();
  f.write(file,JSON.stringify({workspace_revision:revision,status:'PASS',criteria:'SYS-I',
    artifacts:[{path:'evidence/system/results.txt',sha256:digest('success')}]}));
  const input = execFileSync(process.execPath,['tools/sdd/revision.mjs','--system-review-payload','SYS'],{cwd:f.dir});
  f.seal(file+'.sig',JSON.parse(input));
  assert.deepEqual(f.lint(),[]);
}

test('BASE P0-01 system review binds unlisted sources, validators and additions', t=>{
  const f = fixture(t);
  completeSystem(f);
  assert.equal(gateStatus(f,'--deliver','--system','SYS'),0);
  for (const file of ['src/x.cpp','tests/check.cpp']) {
    const original = f.read(file);
    f.write(file,'');
    f.rejects('system');
    f.write(file,original);
  }
  f.write('tests/new.cpp','new');
  f.rejects('system');
});

test('BASE P0-02 orphan PASS and contradictory FAIL cannot hide behind a valid run', t=>{
  const f = fixture(t);
  f.verify();
  const original = f.read(log);
  for (const result of ['PASS','FAIL']) {
    f.write(log,original+'| PROD-SAMPLE-TEST-001 | PROD-SAMPLE-AC-001 | 1 | Node | node test.mjs | 5 | missing | '+result+' |\n');
    assert.equal(gateStatus(f,'--accept',target),1);
  }
  f.write(log,original);
  assert.equal(gateStatus(f,'--accept',target),0);
});

test('BASE P1-01 detached observations and signed history are immutable', t=>{
  const f = fixture(t);
  f.verify();
  snapshot(f);
  f.edit(spec,'PASS','NotRun');
  f.edit(spec,'evidence_manifest: '+manifest,'evidence_manifest: null');
  f.edit(tasks,'DONE','DOING');
  assert.deepEqual(f.lint(),[]);
  const original = f.read(log);
  f.edit(log,'node test.mjs','invented command');
  f.rejects('C6-provenance');
  f.write(log,original);
  f.edit(manifest,'node test.mjs','rewritten');
  f.rejects('C6-provenance');
});

test('BASE P1-02 waiting for human approval is healthy but grants no implementation permit',t=>{
  const f = fixture(t);
  f.write('sdd.config.json','{"L4":"human"}');
  f.write('DESIGN.md','Design');
  f.write('TASKS.md',systemRow('BLOCKED'));
  assert.deepEqual(f.lint(),[]);
  assert.equal(gateStatus(f,'--system','SYS'),1);
  f.edit('TASKS.md','BLOCKED','DOING');
  f.rejects('system');
});

test('BASE P1-03 root progress follows local tasks',t=>{
  const f = fixture(t);
  f.write('TASKS.md','| PROD-SAMPLE-TASK-001 | sample | PROD-SAMPLE-AC-001 | [tasks]('+tasks+') | none | unit | DONE |');
  f.rejects('system');
  f.edit('TASKS.md','DONE','随任务');
  assert.deepEqual(f.lint(),[]);
});

test('BASE P1-04 unknown, self, cyclic and premature prerequisites rejected',t=>{
  const f = fixture(t);
  const original = f.read(tasks);
  const id = 'PROD-SAMPLE-TASK-001', other = id.replace('001','002');
  const row = original.trim().split('\n').at(-1).replace(id,other);
  const link = (text,dep)=>text.replace('double.mjs | |','double.mjs | '+dep+' |');
  f.write(tasks,link(original,id));
  f.rejects('C9-coverage');
  f.write(tasks,link(original,other));
  f.rejects('C9-coverage');
  f.edit(plan,id,id+', '+other);
  f.write(tasks,link(original,other)+link(row,id)+'\n');
  f.rejects('C9-coverage');
  f.write(tasks,link(original,other)+row+'\n');
  assert.deepEqual(f.lint(),[]);
  f.edit(spec,'NotStarted','InProgress');
  f.edit(tasks,'TODO','DOING');
  f.rejects('C1-status');
});

test('BASE P1-05 delivery checks project inputs, parent and linked features',t=>{
  const f = fixture(t);
  f.verify();
  assert.equal(gateStatus(f,'--deliver',target),0);
  f.write('sdd.config.json','{"projectFiles":["missing"]}');
  assert.equal(gateStatus(f,'--deliver',target),1);
  assert.equal(gateStatus(f,'--accept',target),1);
  f.write('sdd.config.json','{}');
  f.edit(spec,'change_level: L3','change_level: L4');
  f.edit(spec,'system_task: null','system_task: SYS');
  f.write('TASKS.md',systemRow('BLOCKED'));
  const m = JSON.parse(f.read(manifest));
  f.write(manifest,JSON.stringify({...m,change_level:'L4',system_task:'SYS'}));
  f.seal(manifest+'.sig',['REVIEW',manifest,digest(f.read(manifest))]);
  for (const args of [['--accept',target],['--deliver',target],['--deliver','--system','SYS']])
    assert.equal(gateStatus(f,...args),2);
  completeSystem(f);
  assert.equal(gateStatus(f,'--deliver',target),0);
  const git = snapshot(f);
  f.write('TASKS.md','| SYS | ARCHIVED | '+git('rev-parse','HEAD')+' |');
  assert.deepEqual(f.lint(),[]);
  assert.equal(gateStatus(f,'--deliver',target),1);
  f.write(tasks,f.read(tasks)+'\nchanged');
  f.rejects('system');
});

test('BASE P1-06 authority is versioned, reusable and required only at execution',t=>{
  const f = fixture(t);
  f.edit(tasks,'fixture-request','待确认');
  assert.deepEqual(f.lint(),[]);
  assert.equal(gateStatus(f,'--level','L3',target),1);
  f.edit(tasks,'v1 待确认','v2 iteration');
  f.edit(spec,'NotStarted','InProgress');
  f.rejects('C1-approval');
  f.edit(tasks,'v2 iteration','v1 iteration');
  assert.deepEqual(f.lint(),[]);
});

test('BASE P1-07 archive freezes a completed system task, cannot attest a new change',t=>{
  const f = fixture(t);
  completeSystem(f);
  const git = snapshot(f);
  const commit = git('rev-parse','HEAD');
  f.write('DESIGN.md','new design');
  f.rejects('system');
  f.write('TASKS.md','| SYS | ARCHIVED | '+commit+' |');
  assert.deepEqual(f.lint(),[]);
  assert.equal(gateStatus(f,'--deliver','--system','SYS'),1);
  f.write('evidence/system/SYS.json','{}');
  f.rejects('system');
});

test('BASE P2-02 generated index is unique and checked both ways',t=>{
  const f = fixture(t);
  const original = f.read('SPEC.md');
  const row = original.split('\n').find(line=>line.includes(target));
  assert.ok(row);
  for (const change of ['',row+'\n'+row,row.replace('PROD-SAMPLE','PROD-STALE')]) {
    f.write('SPEC.md',original.replace(row,change));
    f.rejects('index');
  }
});

test('BASE P2-03 template and active records share column layout',t=>{
  const f = fixture(t);
  f.edit(tasks,'| 依赖 |','| other |');
  f.rejects('C9-coverage');
  f.edit('specs/_template/tasks.md','| 依赖 |','| other |');
  f.rejects('template');
});

test('BASE P2-01 matrix is the sole level definition',()=>{
  const at = name=>fs.readFileSync(path.join(root,name),'utf8');
  assert.match(at('AGENTS.md'),/治理矩阵\]\(specs\/README.md/);
  assert.doesNotMatch(at('AGENTS.md'),/L0 只读，L1/);
  for (const level of ['L0','L1','L2','L3','L4'])
    assert.equal(at('specs/README.md').split('\n').filter(s=>s.startsWith('| '+level+' ')).length,1);
});

test('BASE P2-04 project input profiles are independent of the application SDK',t=>{
  const f = fixture(t);
  for (const p of ['CMakeLists.txt','entry/hvigorfile.ts','package.json','pyproject.toml']) {
    f.write('sdd.config.json',JSON.stringify({projectFiles:[p]}));
    f.rejects('config');
    f.write(p,'fixture');
    assert.deepEqual(f.lint(),[]);
  }
  assert.equal(fs.existsSync(path.join(f.dir,'tools/harmony')),false);
  f.write('sdd.config.json','{}');
  assert.deepEqual(f.lint(),[]);
});

test('BASE P0-02 a genuine older failure may precede a retry, not follow it',t=>{
  const f = fixture(t);
  f.verify();
  const current = f.read(log);
  const old = manifest.replace('/run/','/failed/');
  const line = current.trim().split('\n').at(-1).replace(manifest,old).replace('PASS','FAIL')+'\n';
  const m = JSON.parse(f.read(manifest));
  m.run_id = 'failed';
  m.results['PROD-SAMPLE-TEST-001']='FAIL';
  m.exit_code = 1;
  m.artifacts[0].path = m.artifacts[0].path.replace('/run/','/failed/');
  f.write(m.artifacts[0].path,'error');
  m.artifacts[0].sha256 = digest('error');
  m.observations_revision = observationsDigest(line,old);
  f.write(old,JSON.stringify(m));
  f.write(log,current.replace('| PROD-SAMPLE-TEST-001',line+'| PROD-SAMPLE-TEST-001'));
  assert.equal(gateStatus(f,'--accept',target),0);
  f.write(log,current+line);
  assert.equal(gateStatus(f,'--accept',target),1);
});

test('BASE P1-05 system delivery includes unfinished associated functionality',t=>{
  const f = fixture(t);
  f.edit(spec,'change_level: L3','change_level: L4');
  f.edit(spec,'system_task: null','system_task: SYS');
  completeSystem(f);
  assert.equal(gateStatus(f,'--deliver','--system','SYS'),2);
});
