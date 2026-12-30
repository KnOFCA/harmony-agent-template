import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createPublicKey, verify } from 'node:crypto';
import { digest, localFile, safePath, specDigest, systemDigest } from './gates.mjs';
import { gitlinks } from '../validation/lib.mjs';

const read = (root, file) => fs.readFileSync(path.join(root, file));
const git = (root, ...args) => execFileSync('git', args, {
  cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']
}).trim();

export function baseline(root) {
  // Fixtures and exported templates must never inherit an enclosing repository.
  if (!fs.existsSync(path.join(root, '.git'))) {
    if (process.env.SDD_BASE) throw Error('Missing Git baseline');
    return () => null;
  }
  const ref = process.env.SDD_BASE || 'HEAD';
  if (ref !== 'HEAD' && !/^[a-f0-9]{40}$/.test(ref)) throw Error('Invalid SDD_BASE');
  const commit = git(root, 'rev-parse', '--verify', ref + '^{commit}');
  git(root, 'merge-base', '--is-ancestor', commit, 'HEAD');
  const cache = new Map();
  const base = file => {
    if (!cache.has(file)) cache.set(file, git(root, '--literal-pathspecs', 'ls-tree', commit, '--', file)
      ? git(root, 'show', commit + ':' + file) : null);
    return cache.get(file);
  };
  base.commit = commit;
  let changed;
  base.changedRuns = () => changed ??= git(root,'diff','--no-renames','--diff-filter=MDT','--name-only',commit,'--','evidence')
    .split('\n').filter(Boolean);
  base.list = dir => git(root,'--literal-pathspecs','ls-tree','-r','--name-only',commit,'--',dir)
    .split('\n').filter(Boolean);
  base.features = () => base.list('specs').filter(file => /^specs\/(product|engineering|process)\/[^/]+\/spec\.md$/.test(file));
  return base;
}

// Only the protected verifier supplies public keys. Never run commands from a manifest.
export function receipt(root, role, file, fields) {
  try {
    if (!localFile(root, file)) return false;
    const key = createPublicKey({ format: 'der', type: 'spki',
      key: Buffer.from(process.env['SDD_' + role + '_KEY'], 'base64') });
    const bytes = Buffer.from(JSON.stringify([role, ...fields]));
    return key.asymmetricKeyType === 'ed25519' &&
      verify(null, bytes, key, Buffer.from(read(root, file).toString().trim(), 'base64'));
  } catch { return false; }
}

export function checkPolicy(root, config, base) {
  const raw = base('sdd.config.json');
  if (raw === null) return;
  const old = JSON.parse(raw);
  if (['L3','L4'].some(k => old[k] === 'human' && config[k] !== 'human') ||
      old.projectFiles?.some(file => !config.projectFiles.includes(file))) {
    const file = 'sdd.config.json';
    if (!localFile(root, file) || !receipt(root, 'APPROVAL', file + '.sig', [file, digest(raw), digest(read(root, file))]))
      throw Error('Policy relaxation requires independent approval against baseline');
  }
}

// One content inventory covers both production and test code, including new files.
// Keep lifecycle bookkeeping out of the digest so signing DONE is not recursive.
export function workspaceRevision(root) {
  const repository = fs.existsSync(path.join(root,'.git'));
  const files = repository
    ? execFileSync('git',['ls-files','-z','--cached','--others','--exclude-standard'],
        {cwd:root,encoding:'utf8',maxBuffer:64*1024*1024}).split('\0').filter(Boolean)
    : fs.readdirSync(root,{recursive:true,withFileTypes:true})
        .filter(e => !e.isDirectory()).map(e => path.relative(root,path.join(e.parentPath,e.name)).replaceAll('\\','/'));
  const subs = gitlinks(root);
  const entries = [];
  for (const file of files.sort()) {
    if (/^(evidence\/|TASKS\.md$|VALIDATION\.md$)/.test(file)) continue;
    if (subs.has(file)) {
      const dir = path.join(root,file);
      const pin = git(root,'rev-parse',':'+file);
      if (!fs.existsSync(path.join(dir,'.git')) || git(dir,'rev-parse','HEAD') !== pin ||
          git(dir,'--no-optional-locks','status','--porcelain','--ignore-submodules=none'))
        throw Error('Missing or dirty submodule '+file);
      entries.push([file,pin]);
    } else {
      if (!localFile(root,file) || fs.lstatSync(path.join(root,file)).isSymbolicLink())
        throw Error('Missing or indirect input '+file);
      entries.push([file,digest(read(root,file))]);
    }
  }
  return digest(JSON.stringify(entries));
}

function systemRows(root, text = read(root, 'TASKS.md').toString()) {
  return text.split(/\r?\n/)
    .map(line => line.trim().split('|').slice(1,-1).map(x => x.trim()));
}

// Only freeze a task that was DONE on the protected baseline. Keep the original
// result at that ancestor, without replaying it against a different checkout.
export function archivedSystems(root) {
  if (!localFile(root,'TASKS.md')) return new Set();
  return new Set(systemRows(root).filter(r=>r.length === 3 && r[1] === 'ARCHIVED').map(r=>r[0]));
}

export function checkSystems(root, config, base, progress) {
  if (!localFile(root,'TASKS.md')) {
    if (base('TASKS.md')) throw Error('Missing TASKS.md');
    return;
  }
  const rows = systemRows(root);
  const old = systemRows(root,base('TASKS.md') || '');
  // Archived rows replace both the live task and its delegation.
  const archives = rows.filter(r => r.length === 3 && r[1] === 'ARCHIVED');
  for (const [id,,commit] of archives) {
    const prior = old.some(r => r[0] === id && r[1] === 'ARCHIVED' && r[2] === commit);
    if (!/^[A-Z][A-Z0-9-]+$/.test(id) || !/^[a-f0-9]{40}$/.test(commit) ||
        (!prior && commit !== base.commit) || rows.filter(r => r[0] === id).length !== 1)
      throw Error('Invalid archive '+id);
    git(root,'merge-base','--is-ancestor',commit,'HEAD');
    const frozen = systemRows(root,git(root,'show',commit+':TASKS.md'));
    if (!frozen.some(r => r[0] === id && r[3] === '本表' && r[6] === 'DONE'))
      throw Error('No frozen completion '+id);
    const result = 'evidence/system/'+id+'.json';
    const record = JSON.parse(git(root,'show',commit+':'+result));
    if (record.status !== 'PASS' || !record.workspace_revision || !record.artifacts?.length)
      throw Error('Missing original system review '+id);
    for (const artifact of record.artifacts) {
      if (!safePath(artifact.path) || digest(execFileSync('git',['show',commit+':'+artifact.path],
          {cwd:root,maxBuffer:64*1024*1024})) !== artifact.sha256)
        throw Error('Missing historical artifact '+id);
      if (artifact.path.startsWith('evidence/') &&
          git(root,'--literal-pathspecs','diff','--name-only',commit,'--',artifact.path))
        throw Error('Modified historical artifact '+id);
    }
    for (const suffix of ['.json','.json.sig']) {
      const file = 'evidence/system/'+id+suffix;
      if (!localFile(root,file) || git(root,'diff','--name-only',commit,'--',file) ||
          !git(root,'show',commit+':'+file)) throw Error('Modified archive '+id);
    }
  }
  for (const r of old) {
    if (r[1] === 'ARCHIVED' || (r[3] === '本表' && r[6] === 'DONE')) {
      if (!archives.some(a => a[0] === r[0] && (r[1] !== 'ARCHIVED' || a[2] === r[2])) &&
          !(r[1] !== 'ARCHIVED' && rows.some(a => a[0] === r[0] && a[3] === '本表' && a[6] === 'DONE')))
        throw Error('Archive completed system task first '+r[0]);
    }
  }
  for (const r of rows) {
    if (r.length !== 7 || r[3] === '本表' || ['任务 ID','---'].includes(r[0])) continue;
    const task = progress.get(r[0]);
    if (!task || !r[3].endsWith('('+task.file+')') || !['随任务',task.state].includes(r[6]))
      throw Error('Inconsistent task index '+r[0]);
  }
  const ids = new Set(rows.filter(r => r[3] === '本表' ||
    (r.length === 3 && r[1] !== 'ARCHIVED' && /^[A-Z][A-Z0-9-]+$/.test(r[0]) && r[0] !== 'ID')).map(r => r[0]));
  for (const id of ids) {
    const tasks = rows.filter(r => r[0] === id && r.length === 7 && r[3] === '本表');
    if (tasks.length !== 1 || !['TODO','DOING','BLOCKED','DONE'].includes(tasks[0][6]))
      throw Error('Invalid system task '+id);
    if (['DOING','DONE'].includes(tasks[0][6])) systemGate(root,id,config);
  }
}

export function systemGate(root, id, config, prepareReview = false) {
  if (typeof id !== 'string' || !/^[A-Z][A-Z0-9-]+$/.test(id)) throw Error('Invalid system task');
  const lines = systemRows(root).filter(row => row[0] === id);
  const tasks = lines.filter(row => row.length === 7);
  const scope = lines.filter(row => row.length === 3);
  if (scope.length !== 1 || scope[0].some(v => !v || /^(TBD|TODO|Pending|-)$/.test(v)) ||
      tasks.length !== 1 || tasks[0][3] !== '本表' || tasks[0].some(v => !v) ||
      !['TODO','DOING','BLOCKED','DONE'].includes(tasks[0][6])) throw Error('Missing system scope or authority ' + id);
  if (config.L4 === 'human' && !receipt(root, 'APPROVAL', 'evidence/system/' + id + '.sig',
    [...scope[0], systemDigest(read(root, 'SPEC.md').toString()), digest(read(root, 'DESIGN.md'))]))
    throw Error('System approval required');
  if (tasks[0][6] === 'DONE' || prepareReview) {
    const file = 'evidence/system/' + id + '.json';
    if (!localFile(root,file)) throw Error('Missing system results ' + id);
    const result = JSON.parse(read(root,file));
    if (result.workspace_revision !== workspaceRevision(root)) throw Error('Stale system implementation or tests '+id);
    if (result.status !== 'PASS' || result.criteria !== tasks[0][2] ||
        !Array.isArray(result.artifacts) || !result.artifacts.length ||
        result.artifacts.some(a => !localFile(root,a.path) || digest(read(root,a.path)) !== a.sha256))
      throw Error('Missing or stale system results ' + id);
    const fields = [file,digest(read(root,file)),[...tasks[0].slice(0,6),'DONE'],scope[0],
      systemDigest(read(root,'SPEC.md').toString()),digest(read(root,'DESIGN.md')),digest(read(root,'TEST_PLAN.md'))];
    if (prepareReview) return JSON.stringify(['REVIEW',...fields]);
    if (!receipt(root,'REVIEW',file+'.sig',fields))
      throw Error('Unverified system completion ' + id);
  }
  return tasks[0][6];
}

export function checkHistory(root, base, dir, previous, data, docs, rows, fail) {
  if (!previous) return;
  const file = dir + '/spec.md';
  const old = base(file);
  if (previous.id !== data.id || data.requirements_version < previous.requirements_version)
    fail('C1-metadata','Changed identity or version rollback');
  const changed = specDigest(old.trimEnd()) !== specDigest(docs['spec.md'].trimEnd());
  if ((previous.change_level === 'L4' && data.change_level !== 'L4') ||
      (changed && data.requirements_version === previous.requirements_version)) {
    const fields = ['IMPACT',file,digest(old),data.id,data.requirements_version,data.change_level,
      specDigest(docs['spec.md']),systemDigest(read(root,'SPEC.md').toString())];
    if (!receipt(root,'APPROVAL',dir+'/impact.sig',fields))
      fail('C1-approval','Impact reduction or unchanged version requires independent review');
  }
  if (previous.release_status === 'Released' &&
      Object.entries(docs).some(([name,text]) => base(dir+'/'+name) !== text.trim())) {
    const archive = 'evidence/'+data.id+'/releases/'+base.commit+'.json';
    const frozen = localFile(root,archive) && JSON.parse(read(root,archive));
    if (!frozen || frozen.release_ref !== previous.release_ref || frozen.evidence_manifest !== previous.evidence_manifest ||
        !previous.evidence_manifest || !localFile(root,previous.evidence_manifest) ||
        git(root,'diff','--name-only',base.commit,'--',path.posix.dirname(previous.evidence_manifest)))
      fail('C6-provenance','Freeze released baseline and preserve run '+base.commit);
  }
  for (const file of base.list('evidence/'+data.id+'/releases')) {
    if (!/\/[a-f0-9]{40}\.json$/.test(file)) continue;
    const record = JSON.parse(base(file));
    if (!safePath(record.evidence_manifest) || !localFile(root,record.evidence_manifest) ||
        git(root,'--literal-pathspecs','diff','--name-only',base.commit,'--',file,path.posix.dirname(record.evidence_manifest)))
      fail('C6-provenance','Released archive changed '+file);
  }
  // Signed runs already present on the base remain append-only, even after
  // detaching evidence_manifest. No old key is needed to verify unchanged bytes.
  const prefix = 'evidence/'+data.id+'/';
  for (const file of base.changedRuns()) {
    if (!file.startsWith(prefix)) continue;
    const run = file.split('/').slice(0,3).join('/');
    if (base(run+'/manifest.json.sig')) fail('C6-provenance','Signed history changed '+file);
  }
  if (previous.schema_version !== 2) return;
  const retired = new Set(Array.isArray(data.retired_ids) ? data.retired_ids : []);
  for (const id of previous.retired_ids || []) if (!retired.has(id)) fail('C3-duplicate-id','Lost retirement '+id);
  for (const name of ['spec.md','tasks.md','test-plan.md']) {
    for (const match of (base(dir+'/'+name)||'').matchAll(/^\s*\|\s*`?([A-Z0-9-]+-(REQ|AC|TASK|TEST)-\d{3})`?\s*\|/gm))
      if (!rows[match[2]].has(match[1]) && !retired.has(match[1])) fail('C3b-reference','Missing retirement '+match[1]);
  }
}

export function featureReview(root, data, docs, fail, gitAvailable = true) {
  const scope = [data.id, data.requirements_version, data.change_level || 'L3',
    specDigest(docs['spec.md']), systemDigest(read(root, 'SPEC.md').toString())];
  if (data.approval === 'Approved' && !receipt(root, 'APPROVAL', data.approval_evidence,
      [...scope, data.approver, data.approval_date, data.approval_evidence]))
    fail('C1-approval', 'Missing or invalid version-bound approval');
  if (['Accepted', 'Released'].includes(data.release_status)) {
    if (!localFile(root, data.evidence_manifest) ||
        !receipt(root, 'ACCEPTANCE', data.acceptance_evidence,
          [...scope, digest(read(root, data.evidence_manifest))]))
      fail('C1-status', 'Product acceptance required');
    if (data.release_status === 'Released' && gitAvailable) {
      try {
        const ref = data.release_ref;
        if (!/^refs\/tags\/.+/.test(ref)) throw Error();
        git(root, 'check-ref-format', ref);
        const rev = git(root, 'rev-parse', '--verify', ref + '^{commit}');
        const m = JSON.parse(read(root, data.evidence_manifest));
        if (m.implementation_commit ? rev !== m.implementation_commit :
            git(root, 'rev-parse', rev + ':' + m.implementation_path) !==
            git(root, 'hash-object', '--', m.implementation_path)) throw Error();
      } catch { fail('C1-status', 'Missing tag or wrong release revision'); }
    }
  }
}

export function runReview(root, rel, m, fail) {
  if (!localFile(root, 'SPEC.md') || m.system_revision !== systemDigest(read(root, 'SPEC.md').toString()) ||
      !receipt(root, 'REVIEW', rel + '.sig', [rel, digest(read(root, rel))]))
    fail('Missing independent run review or stale system contract');
  for (const role of ['implementation','validator']) {
    const commit = m[role + '_commit'];
    const paths = m[role + '_paths'];
    if (paths !== undefined && (!commit || !Array.isArray(paths) || !paths.length ||
        paths.some(p => !safePath(p) || !fs.existsSync(path.join(root,p))))) {
      fail('Invalid signed dependency scope for '+role);
      continue;
    }
    if (!commit) continue;
    try {
      const options = paths ? ['--literal-pathspecs'] : [];
      const scope = paths || ['.', ':(exclude)evidence/**', ':(exclude)specs/**', ':(exclude)VALIDATION.md'];
      if (paths) git(root,...options,'ls-files','--error-unmatch','--',...paths);
      for (const sub of gitlinks(root)) {
        if (paths && !paths.some(p => sub === p || sub.startsWith(p+'/'))) continue;
        const dir = path.join(root,sub);
        if (!fs.existsSync(path.join(dir,'.git')) ||
            git(dir,'rev-parse','HEAD') !== git(root,'rev-parse',commit+':'+sub))
          throw Error('Missing or stale dependency '+sub);
      }
      if (!/^[a-f0-9]{40}$/.test(commit) || m[role + '_revision'] ||
          git(root,...options,'diff','--ignore-submodules=none','--name-only',commit,'--',...scope) ||
          git(root,...options,'--no-optional-locks','status','--ignore-submodules=none','--porcelain','--untracked-files=all','--',...scope))
        throw Error();
    } catch { fail('Unverified working tree for ' + role); }
  }
}
