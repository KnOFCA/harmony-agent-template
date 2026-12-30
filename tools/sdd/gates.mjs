import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export function policy(root) {
  const file = path.join(root, 'sdd.config.json');
  const config = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const defaults = { L3: 'delegated', L4: 'delegated', projectFiles: [] };
  const result = { ...defaults, ...config };
  if (!config || typeof config !== 'object' || Array.isArray(config) ||
      Object.keys(config).some(k => !Object.hasOwn(defaults, k)) ||
      ![result.L3, result.L4].every(v => ['human', 'delegated'].includes(v)) ||
      !Array.isArray(result.projectFiles) || result.projectFiles.some(p => !safePath(p))) {
    throw new Error('Invalid sdd.config.json');
  }
  return result;
}

export const safePath = p => typeof p === 'string' && !/[:\\\x00]/.test(p) &&
  !p.split('/').some(part => ['', '.', '..'].includes(part));

export function localFile(root, rel) {
  if (!safePath(rel)) return false;
  const file = path.join(root, rel);
  return fs.statSync(file, { throwIfNoEntry: false })?.isFile() &&
    fs.realpathSync(file).startsWith(fs.realpathSync(root) + path.sep);
}

const filled = v => typeof v === 'string' && v.trim() &&
  !/^(?:TBD|TODO|N\/A|none|null|例[:：].*|<.*>|[-?]+)$/i.test(v.trim());
const idList = text => text.match(/\b[A-Z][A-Z0-9-]*-(?:REQ|AC|TASK|TEST)-\d{3}\b/g) || [];

// The same ordered columns drive template checks and record parsing.
export const tables = {
  REQ: ['REQ','行为','优先级'],
  AC: ['AC','REQ','条件、操作与可观察结果'],
  TASK: ['TASK','AC','修改范围','依赖','实施内容','验证方法','状态','完成条件'],
  TEST: ['TEST','REQ','AC','TASK','层级','前置','输入或操作','预期','方法','环境'],
  RUN: ['TEST','AC','版本','环境','实际步骤','实际结果','证据路径','结论']
};
export const header = kind => '| '+tables[kind].join(' | ')+' |';
export const values = (kind,cells) => Object.fromEntries(tables[kind].map((name,i) => [name,cells[i]]));

function checkDependencies(deps, states, fail) {
  const visiting = new Set(), done = new Set();
  function visit(id) {
    if (done.has(id)) return;
    if (visiting.has(id)) return fail('C9-coverage','Dependency cycle '+[...visiting,id].join(' -> '));
    visiting.add(id);
    for (const dep of deps.get(id) || []) {
      if (!states.has(dep)) fail('C9-coverage',id+' unknown prerequisite '+dep);
      else {
        if (['DOING','DONE'].includes(states.get(id)) && states.get(dep) !== 'DONE')
          fail('C1-status',id+' waiting for '+dep);
        visit(dep);
      }
    }
    visiting.delete(id);
    done.add(id);
  }
  for (const id of deps.keys()) visit(id);
}

export function checkFeature(data, docs, config, level, fail) {
  const { spec_status: spec, implementation_status: impl, validation_status: validation,
    release_status: release, approval } = data;
  const v2 = data.schema_version === 2;
  if (!v2 && data.change_level !== undefined && !['L3', 'L4'].includes(data.change_level))
    fail('C1-metadata', 'Invalid change level');
  const active = !['Draft', 'Ready-for-Review'].includes(spec);
  const implementing = impl !== 'NotStarted';
  const prefix = { product: 'PROD-', engineering: 'ENG-', process: 'PROC-' }[data.domain];
  if ((v2 && (!String(data.id).startsWith(prefix) || !/^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+$/.test(data.id) ||
      !Object.hasOwn(data, 'evidence_manifest'))) ||
      (v2 ? !Number.isInteger(data.requirements_version) || data.requirements_version < 1 :
        !data.requirements_version) ||
      !filled(data.id) || !filled(data.title) || !data.canonical_spec ||
      (data.schema_version !== undefined && ![1, 2].includes(data.schema_version)) ||
      (v2 && !['L3', 'L4'].includes(data.change_level))) fail('C1-metadata', 'Invalid identity, version or level');
  if ((!active && (implementing || approval !== 'Pending')) ||
      (!implementing && validation !== 'NotRun') ||
      (validation === 'PASS' && impl !== 'Complete') ||
      ((spec === 'Superseded') !== (release === 'Superseded'))) fail('C1-status', 'Inconsistent lifecycle');
  if (approval === 'Approved') {
    const date = data.approval_date;
    if (![data.approver, date, data.approval_evidence].every(filled) ||
        !/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date ||
        /(?:_template|example\.com)/i.test(data.approval_evidence)) fail('C1-approval', 'Incomplete approval record');
  }
  const gate = data.change_level || 'L3';
  if (spec !== 'Superseded' && (implementing || level) && config[gate] === 'human' && approval !== 'Approved')
    fail('C1-approval', 'Formal approval required');
  if (level && !['Reviewed', 'Approved'].includes(spec)) fail('C1-status', 'Reviewed contract required');
  const rows = { REQ: new Map(), AC: new Map(), TASK: new Map(), TEST: new Map() };
  rows.states = new Map();
  const references = [];
  const dependencies = new Map();
  if (v2 && spec !== 'Superseded' && (level || implementing)) {
    const refs = [...docs['tasks.md'].matchAll(/^执行授权：v(\d+) +(.+)$/gm)];
    if (refs.length !== 1 || refs[0][1] !== String(data.requirements_version) || !filled(refs[0][2]) ||
        /^(Pending|未授权|待确认|无)$/i.test(refs[0][2].trim()))
      fail('C1-approval','Missing versioned execution authority in tasks.md');
  }
  for (const [doc, kinds] of Object.entries({ 'spec.md': ['REQ', 'AC'], 'tasks.md': ['TASK'], 'test-plan.md': ['TEST'] })) {
    if (v2 && active && kinds.some(k => !docs[doc].includes(header(k))))
      fail('C9-coverage','Missing canonical header '+doc);
    for (const line of docs[doc].split(/\r?\n/)) {
      if (!line.trim().startsWith('|')) continue;
      const cells = line.trim().slice(1).split('|').map(s => s.trim().replaceAll('`', ''));
      const [id] = cells;
      const match = /^(.+)-(REQ|AC|TASK|TEST)-\d{3}$/.exec(id);
      const kind = match?.[2];
      if (!kinds.includes(kind)) continue;
      if (match[1] !== data.id) {
        fail('C3-namespace', id);
        continue;
      }
      if (v2 && rows[kind].has(id)) fail('C3-duplicate-id', id);
      const row = values(kind,cells);
      if (active && v2 && (tables[kind].some(name => !['依赖','前置','环境'].includes(name) &&
          (!row[name] || row[name] === 'TBD')) ||
          (kind === 'TASK' && !['TODO','DOING','DONE','BLOCKED'].includes(row.状态)) ||
          (kind === 'REQ' && !['P0','P1','P2'].includes(row.优先级))))
        fail('C9-coverage', 'Missing fields or invalid state ' + id);
      if (kind === 'TASK' && v2) {
        rows.states.set(id,row.状态);
        dependencies.set(id,(row.依赖 || '').split(/[\s,，、]+/).filter(Boolean));
      }
      const expected = tables[kind].filter(k => k !== kind && ['REQ','AC','TASK'].includes(k));
      const links = v2 ? expected.map(k=>row[k]) : cells.slice(1);
      if (v2 && active) {
        expected.forEach((type, i) => {
          const ids = idList(links[i] || '');
          references.push({ id, ids, type });
        });
      }
      rows[kind].set(id, [...(rows[kind].get(id) || []), ...idList(links.join(' '))]);
    }
  }
  checkDependencies(dependencies,rows.states,fail);
  for (const { id, ids, type } of references) {
    if (!ids.length || ids.some(ref => !rows[type].has(ref)))
      fail('C9-coverage', id + ' invalid ' + type + ' column');
  }
  // Legacy plans put AC in column one of a separate mapping table.
  if (!v2) {
    for (const line of docs['test-plan.md'].split(/\r?\n/)) {
      const [ac, ...refs] = idList(line);
      if (rows.AC.has(ac) && line.trim().startsWith('|')) {
        for (const ref of refs) rows.TEST.get(ref)?.push(ac);
      }
    }
  }
  if (active) {
    if (v2 && /^不适用[。，、\s]*$/.test(docs['design.md'].trim()))
      fail('C9-coverage', 'Missing reason for omitted design');
    if (v2 && ['spec.md', 'design.md', 'tasks.md', 'test-plan.md'].some(k => /\bTBD\b/.test(docs[k])))
      fail('C9-coverage', 'Unresolved template fields');
    for (const kind of ['REQ','AC','TASK','TEST']) {
      const entries = rows[kind];
      if (!entries.size) fail('C9-coverage', 'Missing ' + kind);
    }
    const edge = (from, to) => {
      const covered = new Set();
      for (const [id, refs] of rows[from]) {
        const targets = refs.filter(ref => rows[to].has(ref));
        if (!targets.length) fail('C9-coverage', id + ' missing ' + to);
        targets.forEach(ref => covered.add(ref));
      }
      for (const id of rows[to].keys()) if (!covered.has(id)) fail('C9-coverage', id + ' uncovered by ' + from);
    };
    edge('AC', 'REQ');
    if (v2) {
      edge('TASK', 'AC');
      edge('TEST', 'TASK');
      edge('TEST', 'REQ');
      for (const [id, refs] of rows.TEST) {
        const acs = refs.filter(ref => rows.AC.has(ref));
        for (const ac of acs) {
          if (!rows.AC.get(ac).some(req => refs.includes(req)) ||
              !refs.some(task => rows.TASK.get(task)?.includes(ac)))
            fail('C9-coverage', id + ' inconsistent mapping for ' + ac);
        }
      }
    }
    edge('TEST', 'AC');
  }
  for (const [task, state] of rows.states) {
    if (state === 'DOING' && !implementing) fail('C1-status',task+' before implementation');
    if (state === 'DONE' && (!implementing || !data.evidence_manifest || validation === 'NotRun'))
      fail('C1-status', task + ' premature DONE');
    if (validation === 'PASS' && state !== 'DONE') fail('C1-status', task + ' unfinished');
  }
  if (!v2 && (data.change_level !== undefined || data.retired_ids !== undefined))
    fail('C1-metadata', 'Mixed legacy and v2 metadata');
  if (!v2 && (validation === 'PASS' || /\|\s*`?DONE`?\s*\|/m.test(docs['tasks.md'])))
    fail('C1-status', 'Migrate legacy tasks to v2 before DONE or PASS');
  return rows;
}

export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export function tasksDigest(text) {
  return digest(text.replace(/\r\n/g, '\n').split('\n').map(line => {
    const cells = line.split('|');
    if (!cells[0].trim() && /-TASK-\d{3}$/.test(cells[1]?.replaceAll('`','').trim()))
      cells[1+tables.TASK.indexOf('状态')] = '';
    return cells.join('|');
  }).join('\n'));
}
const validationRows = (text, rel) => text.split(/\r?\n/)
  .map(line => line.split('|').map(cell => cell.trim()))
  .filter(c => c[1+tables.RUN.indexOf('证据路径')]?.replaceAll('`', '') === rel);
export const observationsDigest = (text, rel) => digest(JSON.stringify(validationRows(text, rel)));
// Only the navigation section is excluded. All system constraints remain bound.
export const systemDigest = text => digest(text.replace(/\r\n/g, '\n')
  .replace(/^## 4\. 功能索引\n[\s\S]*?(?=^## 5\. 系统接口与数据边界$)/m, ''));
export const specDigest = text => digest(text.replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, ''));
const hash = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const object = x => x && typeof x === 'object' && !Array.isArray(x);

// Every formal row belongs to a real run, even after a newer run becomes current.
export function checkLog(root,data,text,fail) {
  if (data.schema_version !== 2) return new Map();
  if (!text.includes(header('RUN'))) fail('Missing validation header');
  const runs = new Map();
  const currentTests = new Set();
  const seen = new Set();
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim().startsWith('|')) continue;
    const cells = line.trim().slice(1).replace(/\|$/, '').split('|').map(x=>x.trim().replaceAll('\x60',''));
    if (line.trim() === header('RUN') || cells.every(c=>/^:?-+:?$/.test(c))) continue;
    const r = values('RUN',cells);
    const rel = r.证据路径;
    if (cells.length !== tables.RUN.length || !r.TEST.startsWith(data.id+'-TEST-') ||
        !/^\d+$/.test(r.版本) || !idList(r.AC || '').length || !filled(r.实际结果)) {
      fail('Malformed validation row '+line);
      continue;
    }
    if (r.版本 === String(data.requirements_version) && data.validation_status === 'PASS') {
      if (rel === data.evidence_manifest) currentTests.add(r.TEST);
      else if (currentTests.has(r.TEST)) fail('Later run supersedes current PASS '+r.TEST);
    }
    if (['BLOCKED','NotRun'].includes(r.结论) && rel === '-') continue;
    if (!localFile(root,rel) || !rel.startsWith('evidence/'+data.id+'/') || !rel.endsWith('/manifest.json')) {
      fail('Orphan validation row '+r.TEST);
      continue;
    }
    if (!runs.has(rel)) {
      const m = JSON.parse(fs.readFileSync(path.join(root,rel),'utf8'));
      runs.set(rel,m);
      if (Object.values(m.results || {}).includes('PASS') && !m.observations_revision)
        fail('Missing signed observation reference '+rel);
      if (m.observations_revision !== undefined && m.observations_revision !== observationsDigest(text,rel))
        fail('Modified observations '+rel);
    }
    const m = runs.get(rel);
    if (m.feature_id !== data.id || String(m.requirements_version) !== r.版本 ||
        m.results?.[r.TEST] !== r.结论 || !['PASS','FAIL','BLOCKED','NotRun'].includes(r.结论))
      fail('Unmatched validation result '+r.TEST);
    for (const ac of idList(r.AC)) {
      const key = [rel,r.TEST,ac].join('/');
      if (!ac.startsWith(data.id+'-AC-') || seen.has(key)) fail('Invalid validation mapping '+key);
      seen.add(key);
    }
  }
  return runs;
}

export function checkManifest(root, rel, m, current, fail) {
  if (!object(m) || !safePath(m.feature_id) || !safePath(m.run_id) ||
      m.feature_id.includes('/') || m.run_id.includes('/') ||
      rel !== 'evidence/' + m.feature_id + '/' + m.run_id + '/manifest.json' ||
      ![m.environment, m.command, m.executed_at].every(filled) || !Number.isFinite(Date.parse(m.executed_at)) ||
      !Number.isInteger(m.exit_code) || !Number.isInteger(m.requirements_version) || m.requirements_version < 1 ||
      ![m.specification_revision, m.design_revision, m.test_plan_revision].every(hash) ||
      !['implementation', 'validator'].every(role => {
        const rev = m[role + '_revision'];
        return rev === undefined ? !!m[role + '_commit'] : hash(rev) && safePath(m[role + '_path']);
      }) ||
      !Array.isArray(m.artifacts) || !m.artifacts.length || !object(m.results) || !Object.keys(m.results).length) {
    fail('Incomplete evidence manifest');
    return;
  }
  for (const a of m.artifacts) {
    if (!safePath(a?.path) || !a.path.startsWith(path.posix.dirname(rel) + '/') || !localFile(root, a.path) ||
        !hash(a.sha256) || digest(fs.readFileSync(path.join(root, a.path))) !== a.sha256)
      fail('Invalid artifact or SHA-256 ' + a?.path);
  }
  for (const [id, result] of Object.entries(m.results)) {
    if (!id.startsWith(m.feature_id + '-TEST-') || !['PASS', 'FAIL', 'BLOCKED', 'NotRun'].includes(result))
      fail('Invalid result ' + id);
  }
  if (!current) return;
  const { data, docs, rows } = current;
  if (Object.values(m.results).includes('PASS') &&
      (data.schema_version !== 2 || m.change_level !== data.change_level ||
       (data.change_level === 'L4' && m.system_task !== data.system_task) ||
       m.tasks_revision !== tasksDigest(docs['tasks.md']) ||
       m.observations_revision !== observationsDigest(docs['validation.md'], rel)))
    fail('Unbound or stale task, impact or observation');
  if (m.feature_id !== data.id || m.requirements_version !== data.requirements_version ||
      m.specification_revision !== specDigest(docs['spec.md']) ||
      m.design_revision !== digest(docs['design.md']) || m.test_plan_revision !== digest(docs['test-plan.md']) ||
      !docs['validation.md'].includes(rel)) fail('Stale or unlinked evidence');
  for (const role of ['implementation', 'validator']) {
    if (!m[role + '_revision']) continue;
    const file = m[role + '_path'];
    if (!localFile(root, file) || digest(fs.readFileSync(path.join(root, file))) !== m[role + '_revision'])
      fail('Stale ' + role + ' revision');
  }
  {
    const lines = validationRows(docs['validation.md'], rel).map(row => row.map(cell => cell.replaceAll('`', '')));
    const seen = new Set();
    for (const line of lines) {
      const row = values('RUN',line.slice(1));
      const refs = rows.TEST.get(row.TEST);
      const acs = idList(row.AC);
      if (!refs || !acs.length || row.版本 !== String(m.requirements_version) ||
          ![row.环境,row.实际步骤,row.实际结果].every(filled) || row.结论 !== m.results[row.TEST])
        fail('Conflicting validation record');
      for (const ac of acs) {
        const key = row.TEST + '/' + ac;
        if (!rows.AC.has(ac) || !refs?.includes(ac) || seen.has(key)) fail('Invalid or duplicate ' + key);
        seen.add(key);
      }
    }
    for (const [test, refs] of rows.TEST) {
      for (const ac of refs.filter(ref => rows.AC.has(ref))) {
        if (!seen.has(test + '/' + ac)) fail('Missing validation mapping ' + test + ' / ' + ac);
      }
      if (m.results[test] !== 'PASS' && refs.some(ref => rows.states.get(ref) === 'DONE'))
        fail('DONE with unsuccessful test ' + test);
    }
  }
  const results = Object.values(m.results);
  const status = ['FAIL', 'BLOCKED', 'NotRun'].find(x => results.includes(x)) || 'PASS';
  if (status !== data.validation_status || (status === 'PASS' && m.exit_code !== 0) ||
      Object.keys(m.results).length !== rows.TEST.size) fail('Result mismatch');
  for (const id of rows.TEST.keys()) if (!Object.hasOwn(m.results, id)) fail('Missing result ' + id);
}
