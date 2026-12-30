// tools/sdd/lib.mjs —— SDD 一致性 lint 引擎（被 CLI 与单元测试共同引用）
//
// 目标不是理解自然语言，而是捕获高价值的结构性漂移：
//   C1  状态合法性 + machine-readable metadata 完整性
//   C2  禁止 SPEC 依赖 DESIGN 定义 requirement（反向依赖）
//   C3  canonical / legacy ID 唯一性
//   C4  相对链接失效
//   C5  验证脚本声明的仓库路径必须存在
//   C6  Validation 所引用的 Git commit 必须可达（稳定引用）
//   C7  结构化数字一致性（required + additional == total）
//   C8  生命周期状态不得使用模糊的单一状态词（Delivered / 已交付）
//   C9  需求、验收、任务与用例覆盖
//   C10 feature 目录必须含 spec/design/tasks/test-plan/validation 五件套
//   DESIGN 不得重新定义 requirement（通过规格审查保证）
//   C12 ADR 定义必须唯一存放在 docs/adr/

import { values, digest, observationsDigest, header, checkLog, policy, checkFeature, checkManifest, localFile } from './gates.mjs';
import { archivedSystems, receipt, baseline, checkHistory, checkPolicy, checkSystems, featureReview, runReview, systemGate } from './review.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { checkLinks, collectMarkdown, gitlinks } from '../validation/lib.mjs';

export const SPEC_STATUSES = ['Draft', 'Ready-for-Review', 'Reviewed', 'Approved', 'Superseded'];
export const APPROVAL_STATUSES = ['Pending', 'Approved'];
export const IMPLEMENTATION_STATUSES = ['NotStarted', 'InProgress', 'Complete'];
export const VALIDATION_STATUSES = ['NotRun', 'PASS', 'FAIL', 'BLOCKED'];
export const RELEASE_STATUSES = ['NotAccepted', 'Accepted', 'Released', 'Superseded'];
export const DOMAINS = ['product', 'engineering', 'process'];

export const REQUIRED_METADATA = [
  'id',
  'legacy_ids',
  'title',
  'domain',
  'spec_status',
  'approval',
  'approver',
  'approval_date',
  'approval_evidence',
  'implementation_status',
  'validation_status',
  'release_status',
  'canonical_spec',
  'requirements_version',
];

export const FEATURE_DOCS = ['spec.md', 'design.md', 'tasks.md', 'test-plan.md', 'validation.md'];

const CANONICAL_ID_RE = /\b([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-(?:REQ|AC|TASK|TEST)-\d{3})\b/g;

function read(root, rel) {
  return fs.readFileSync(path.resolve(root, rel), 'utf8');
}

function exists(root, rel) {
  return fs.existsSync(path.resolve(root, rel));
}

// ---------------------------------------------------------------- front matter

/** 解析 spec.md 顶部的 YAML front matter（仅支持本仓库使用的标量子集）。 */
export function parseFrontMatter(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trim() !== '---') return { data: null, bodyStart: 0 };
  const data = {};
  let i = 1;
  for (; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === '---') break;
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const m = /^([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/.exec(line);
    if (!m || Object.hasOwn(data, m[1])) return { data: null, bodyStart: 0 };
    const key = m[1];
    let raw = m[2].trim();
    if (raw === '' || raw === 'null' || raw === '~') {
      data[key] = null;
    } else if (raw.startsWith('[') && raw.endsWith(']')) {
      data[key] = raw
        .slice(1, -1)
        .split(',')
        .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean);
    } else if (/^-?\d+$/.test(raw)) {
      data[key] = Number(raw);
    } else {
      data[key] = raw.replace(/^['"]|['"]$/g, '');
    }
  }
  if (i === lines.length) return { data: null, bodyStart: 0 };
  return { data, bodyStart: i + 1 };
}

// ---------------------------------------------------------------- git helpers

export function commitExists(root, sha) {
  try {
    execFileSync('git', ['cat-file', '-e', `${sha}^{commit}`], {
      cwd: root,
      stdio: ['ignore', 'ignore', 'ignore'],
    });
    return true;
  } catch {
    return false;
  }
}

/** commit 是否被 HEAD 祖先链、tag 或 branch 中的任意稳定引用覆盖。 */
export function commitReachable(root, sha) {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', sha, 'HEAD'], {
      cwd: root,
      stdio: ['ignore', 'ignore', 'ignore'],
    });
    return true;
  } catch {
    /* 继续尝试其它引用 */
  }
  for (const args of [
    ['tag', '--contains', sha],
    ['branch', '-a', '--contains', sha],
  ]) {
    try {
      const out = execFileSync('git', args, { cwd: root, encoding: 'utf8' });
      if (out.trim()) return true;
    } catch {
      /* 继续 */
    }
  }
  return false;
}

// ---------------------------------------------------------------- discovery

export function discoverFeatureDirs(root, boundaries = gitlinks(root,'specs')) {
  const specsRoot = path.resolve(root, 'specs');
  const out = [];
  if (!fs.existsSync(specsRoot)) return out;
  for (const domain of fs.readdirSync(specsRoot, { withFileTypes: true })) {
    if (!domain.isDirectory() || domain.name.startsWith('_')) continue;
    if (!DOMAINS.includes(domain.name)) continue;
    if (boundaries.has('specs/'+domain.name)) continue;
    const domainDir = path.join(specsRoot, domain.name);
    for (const feature of fs.readdirSync(domainDir, { withFileTypes: true })) {
      if (!feature.isDirectory()) continue;
      if (boundaries.has(path.posix.join('specs', domain.name, feature.name))) continue;
      out.push({
        domain: domain.name,
        name: feature.name,
        dir: path.posix.join('specs', domain.name, feature.name),
      });
    }
  }
  return out.sort((a, b) => a.dir.localeCompare(b.dir));
}

// ---------------------------------------------------------------- lint

export function lintRepo(root, { level, target, system, delivery = false, acceptance = false } = {}) {
  const violations = [];
  const add = (check, file, line, message) => violations.push({ check, file, line, message });
  const stats = { features: 0, markdown: 0, linksChecked: 0, manifests: 0 };

  const current = new Map();
  let config;
  let base;
  const scoped = level === 'L2' || level === 'L3';
  try {
    config = policy(root);
    base = baseline(root);
    checkPolicy(root, config, base);
  }
  catch (err) {
    if (err.code === 'ENOENT' && err.path === 'git') {
      stats.blocked = 'Git unavailable';
      base = () => null;
    } else {
      add('config', 'sdd.config.json', 0, err.message);
      return { violations, stats, features: [] };
    }
  }
  try {
    if (system !== undefined && systemGate(root,system,config) !== 'DONE' && delivery)
      stats.deliveryBlocked = 'System task not complete';
  } catch (err) { add('system','TASKS.md',0,err.message); }
  const match = /^specs\/(product|engineering|process)\/([^/\\]+)$/.exec(target || '');
  if (!scoped || acceptance) {
    for (const file of config.projectFiles) {
      if (!localFile(root,file) || !fs.statSync(path.join(root,file)).size)
        add('config',file,0,'Missing or empty project input');
    }
  }
  const boundaries = scoped ? undefined : gitlinks(root);
  const features = !scoped ? discoverFeatureDirs(root,boundaries) :
    match && !['.', '..'].includes(match[2]) && localFile(root, target + '/spec.md')
      ? [{ domain: match[1], name: match[2], dir: target }] : [];
  if (scoped && !features.length) add('C10-feature-docs', target, 0, 'Missing feature directory');
  const mdFiles = scoped ? features.flatMap(f => collectMarkdown(root, f.dir)) : collectMarkdown(root,'.',boundaries);
  stats.markdown = mdFiles.length;
  stats.features = features.length;
  if (!scoped) {
    const found = new Set(features.map(f => f.dir + '/spec.md').filter(file => localFile(root,file)));
    for (const file of base.features?.() || []) if (!found.has(file))
      add('C1-metadata',file,0,'Baseline feature missing, retain canonical history');

    for (const doc of FEATURE_DOCS) {
      const file = 'specs/_template/' + doc;
      if (!localFile(root, file)) { add('template', file, 0, 'Missing template'); continue; }
      const text = read(root, file);
      const fields = parseFrontMatter(text).data;
      const headers = {
        'spec.md': [header('REQ'),header('AC')],
        'design.md': ['模块职责','决策与理由'],
        'tasks.md': [header('TASK')],
        'test-plan.md': [header('TEST')],
        'validation.md': [header('RUN')],
      };
      const hasOutcome = doc === 'validation.md' && /^\|[^|]+\|.*\|\s*(PASS|FAIL|BLOCKED)\s*\|/m.test(text);
      if (hasOutcome || headers[doc].some(h => !text.includes(h)) || (doc === 'spec.md' &&
          (REQUIRED_METADATA.some(k => !Object.hasOwn(fields || {}, k)) || fields.schema_version !== 2 ||
           fields.change_level !== 'L3' || fields.requirements_version !== 1 || fields.spec_status !== 'Draft' || fields.approval !== 'Pending' || fields.implementation_status !== 'NotStarted' ||
           fields.validation_status !== 'NotRun' || fields.release_status !== 'NotAccepted' ||
           fields.evidence_manifest !== null || fields.approver || fields.approval_date || fields.approval_evidence)))
        add('template', file, 0, 'Invalid template fields or unsafe defaults');
    }
  }

  const progress = new Map(), index = new Map(), logs = new Map();
  const referencedRuns = new Set();
  const archives = scoped ? new Set() : archivedSystems(root);
  const systemDoc = localFile(root,'SPEC.md') ? read(root,'SPEC.md') : '';
  if (!scoped) {
    const section = systemDoc.match(/^## 4\. 功能索引\r?\n([\s\S]*?)(?=^## |(?![\s\S]))/m)?.[1] || '';
    for (const line of section.split(/\r?\n/)) {
      const [,id,domain,link] = line.split('|').map(s=>s.trim());
      if (!id || id === 'Feature ID' || /^[-:]+$/.test(id)) continue;
      if (index.has(id)) add('index','SPEC.md',0,'Duplicate index '+id);
      index.set(id,{domain,link});
    }
    if (delivery && target && !features.some(f=>f.dir === target))
      add('delivery','SPEC.md',0,'Unknown delivery target');
  }
  const canonicalDefs = new Map(); // id -> "file:line"
  const allLegacyIds = new Map(); // legacy id -> feature dir
  const retired = new Map();
  const featureIds = new Map(); // canonical feature id -> feature dir

  // ---- C10 + C1 + C2 + C9 -------------------------------------------
  for (const feature of features) {
    for (const doc of FEATURE_DOCS) {
      const rel = path.posix.join(feature.dir, doc);
      if (!localFile(root, rel) || !read(root, rel).trim()) {
        add('C10-feature-docs', rel, 0, `feature 目录缺少必需文档 ${doc}`);
      }
    }
    const specRel = path.posix.join(feature.dir, 'spec.md');
    if (!localFile(root, specRel)) continue;
    const specText = read(root, specRel);
    const specLines = specText.split(/\r?\n/);
    const { data, bodyStart } = parseFrontMatter(specText);

    if (!data) {
      add('C1-metadata', specRel, 1, '缺少 YAML front matter（machine-readable metadata）');
    } else {
      for (const key of REQUIRED_METADATA) {
        if (!(key in data)) add('C1-metadata', specRel, 1, `metadata 缺少必填键 ${key}`);
      }
      const enums = {
        spec_status: SPEC_STATUSES,
        approval: APPROVAL_STATUSES,
        implementation_status: IMPLEMENTATION_STATUSES,
        validation_status: VALIDATION_STATUSES,
        release_status: RELEASE_STATUSES,
        domain: DOMAINS,
      };
      for (const [key, allowed] of Object.entries(enums)) {
        if (key in data && !allowed.includes(data[key])) {
          add('C1-status', specRel, 1, `非法状态 ${key}=${data[key]}（允许：${allowed.join('|')}）`);
        }
      }
      if (data.domain && data.domain !== feature.domain) {
        add('C1-metadata', specRel, 1, `metadata domain=${data.domain} 与目录 ${feature.domain} 不一致`);
      }
      if (data.canonical_spec && data.canonical_spec !== specRel) {
        add('C1-metadata', specRel, 1, `canonical_spec=${data.canonical_spec} 与自身路径不一致`);
      }
      if (data.spec_status === 'Approved') {
        if (data.approval !== 'Approved') {
          add('C1-approval', specRel, 1, 'spec_status=Approved 但 approval≠Approved');
        }
      }
      if (data.approval === 'Approved' && !['Approved', 'Superseded'].includes(data.spec_status)) {
        add('C1-approval', specRel, 1, 'approval=Approved 但 spec_status≠Approved');
      }
      if (['Accepted', 'Released'].includes(data.release_status) && data.validation_status !== 'PASS') {
        add('C1-status', specRel, 1, `release_status=${data.release_status} 但 validation_status≠PASS`);
      }
      const n = [data.required_fields, data.additional_fields, data.total_fields];
      if (n.every((v) => typeof v === 'number')) {
        if (data.required_fields + data.additional_fields !== data.total_fields) {
          add(
            'C7-numeric',
            specRel,
            1,
            `数字不一致：required_fields(${data.required_fields}) + additional_fields(${data.additional_fields}) != total_fields(${data.total_fields})`,
          );
        }
      }
      if (Array.isArray(data.legacy_ids) === false && data.legacy_ids !== null) {
        add('C1-metadata', specRel, 1, 'legacy_ids 必须是列表');
      }
    }

    if (data) {
      const docs = Object.fromEntries(FEATURE_DOCS.map(doc => {
        const file = feature.dir + '/' + doc;
        return [doc, localFile(root, file) ? read(root, file) : ''];
      }));
      const rows = checkFeature(data, docs, config, scoped ? level : undefined,
        (code, message) => add(code, specRel, 1, message));
      const fail = (code, msg) => add(code, specRel, 1, msg);
      for (const [id,state] of rows.states) progress.set(id,{state,file:feature.dir+'/tasks.md'});
      logs.set(data.id,docs['validation.md']);
      try {
        const runs = checkLog(root,data,docs['validation.md'],msg=>fail('C6-provenance',msg));
        for (const rel of runs.keys()) referencedRuns.add(rel);
      }
      catch (err) { fail('C6-provenance',err.message); }
      if (!scoped && data.schema_version === 2) {
        const entry = index.get(data.id);
        if (entry?.domain !== feature.domain || !entry?.link?.endsWith('('+specRel+')'))
          fail('index','Missing or wrong system index '+data.id);
      }
      const requested = delivery && (feature.dir === target ||
        (system && data.change_level === 'L4' && data.system_task === system));
      if (requested) {
        if (data.validation_status === 'FAIL') fail('delivery','Failed feature '+data.id);
        else if (data.validation_status !== 'PASS' || !['Reviewed','Approved'].includes(data.spec_status))
          stats.deliveryBlocked = 'Feature not ready '+data.id;
      }
      // A frozen assignment allows historical display only. Reusing it for
      // implementation, acceptance or a new delivery still requires a live task.
      const frozen = !requested && archives.has(data.system_task) &&
        Object.entries(docs).every(([name,text])=>base(feature.dir+'/'+name) === text.trim());
      if (!frozen && data.change_level === 'L4' && (requested || scoped || data.implementation_status !== 'NotStarted')) {
        try {
          const state = systemGate(root,data.system_task,config);
          if ((requested && state !== 'DONE') || (scoped && state === 'BLOCKED'))
            stats.deliveryBlocked = 'System task not complete '+data.system_task;
        }
        catch (err) { fail('system',err.message); }
      }
      const previous = parseFrontMatter(base(specRel) || '').data;
      try { checkHistory(root,base,feature.dir,previous,data,docs,rows,fail); }
      catch (err) { fail('C6-provenance',err.message); }
      if (data.schema_version !== 2 && !stats.blocked) {
        if (previous?.schema_version === 2 || (fs.existsSync(path.join(root, '.git')) &&
            (!previous || previous.id !== data.id)) || (scoped && !previous))
          fail('C1-metadata', 'Unverified legacy origin or schema downgrade');
      }
      if (data.approval === 'Approved' || ['Accepted','Released'].includes(data.release_status)) {
        if (!localFile(root, 'SPEC.md')) fail('C1-status', 'Missing system contract');
        else featureReview(root, data, docs, fail, !stats.blocked);
      }
      if (data.retired_ids !== undefined && !Array.isArray(data.retired_ids)) fail('C1-metadata', 'Invalid retired_ids');
      for (const id of Array.isArray(data.retired_ids) ? data.retired_ids : []) {
        if (!String(id).startsWith(data.id + '-') || !/-(REQ|AC|TASK|TEST)-\d{3}$/.test(id) || retired.has(id)) fail('C1-metadata', 'Invalid retired ID');
        retired.set(id, { bodyStart, file: feature.dir + '/validation.md', current: data.evidence_manifest, feature: data.id });
      }
      const manifest = data.evidence_manifest;
      if (manifest || data.validation_status === 'PASS') {
        if (typeof manifest !== 'string' || !manifest.startsWith('evidence/' + data.id + '/') ||
            !manifest.endsWith('/manifest.json') || !localFile(root, manifest) || current.has(manifest)) {
          add('C6-provenance', specRel, 1, 'Missing or invalid evidence_manifest');
        } else current.set(manifest, { data, docs, rows });
      }
    }

    // C2: SPEC 不得依赖 DESIGN 定义 requirement
    const allowRe = /sdd-lint:allow-design-ref|非规范引用|informative/;
    specLines.forEach((line, idx) => {
      if (!line.includes('design.md')) return;
      const normative = /(REQ-\d{3}|AC-\d{3}|SPEC-\d+\.\d+|要求|验收)/.test(line);
      if (normative && !allowRe.test(line)) {
        add(
          'C2-reverse-dependency',
          specRel,
          idx + 1,
          'SPEC 条款引用 design.md 作为规范定义来源（反向依赖）',
        );
      }
    });

    // C3: canonical ID 定义（按文件类型限定可定义的 ID 种类，避免把"引用表"误判为定义）
    //   spec.md      -> REQ / AC
    //   tasks.md     -> TASK
    //   test-plan.md -> TEST
    // 首列必须恰好是一个 canonical ID（多 ID 的映射行视为引用）。
    const DEF_KINDS = { 'spec.md': ['REQ', 'AC'], 'tasks.md': ['TASK'], 'test-plan.md': ['TEST'] };
    for (const doc of FEATURE_DOCS) {
      const kinds = DEF_KINDS[doc] || [];
      if (kinds.length === 0) continue;
      const docRel = path.posix.join(feature.dir, doc);
      if (!localFile(root, docRel)) continue;
      read(root, docRel)
        .split(/\r?\n/)
        .forEach((line, idx) => {
          const cells = line.trim().split('|');
          if (cells.length < 3) return;
          const first = cells[1].trim().replace(/`/g, '');
          const m = /^([A-Z][A-Z0-9-]*(REQ|AC|TASK|TEST)-\d{3})$/.exec(first);
          if (!m || !kinds.includes(m[2])) return;
          const id = m[1];
          const where = `${docRel}:${idx + 1}`;
          const prev = canonicalDefs.get(id);
          if (prev) {
            // 旧版含映射表。新版同文件重复由 checkFeature 诊断。
            if (!prev.startsWith(`${docRel}:`)) {
              add('C3-duplicate-id', docRel, idx + 1, `canonical ID ${id} 重复定义（另见 ${prev}）`);
            }
            return;
          }
          canonicalDefs.set(id, where);
        });
    }

    // 记录 legacy ID，供迁移映射检查
    if (Array.isArray(data?.legacy_ids)) {
      for (const legacy of data.legacy_ids) {
        if (allLegacyIds.has(legacy)) add('C3-duplicate-id', specRel, 1, legacy);
        allLegacyIds.set(legacy, feature.dir);
      }
    }
    if (data && scoped) stats.validation = data.validation_status;
    if (featureIds.has(data?.id)) add('C3-duplicate-id', specRel, 1, data.id);
    if (data?.id) featureIds.set(data.id, feature.dir);

    // C12: DESIGN 不得重复定义 ADR
    const designRel = path.posix.join(feature.dir, 'design.md');
    if (localFile(root, designRel)) {
      const designText = read(root, designRel);
      if (/^\|\s*ADR-\d{4}\s*\|\s*\d{4}-\d{2}-\d{2}\s*\|/m.test(designText)) {
        add('C12-adr-duplication', designRel, 0, 'design.md 重复定义 ADR（ADR 唯一定义在 docs/adr/）');
      }
    }
  }

  if (!scoped) {
    for (const id of index.keys()) if (!featureIds.has(id)) add('index','SPEC.md',0,'Unknown feature '+id);
    try { checkSystems(root,config,base,progress); }
    catch (err) { add('system','TASKS.md',0,err.message); }
  }
  // ---- C3b: 引用完整性 + legacy 迁移映射 ---------------------------------
  const migrationRel = 'docs/migration/SDD_ARCHITECTURE_MIGRATION.md';
  const migrationText = exists(root, migrationRel) ? read(root, migrationRel) : '';
  if (!migrationText) {
    add('C3b-migration-map', migrationRel, 0, '缺少 SDD 迁移说明（旧 ID → canonical ID 映射）');
  }
  for (const [legacy, featureDir] of allLegacyIds) {
    if (migrationText && !migrationText.includes(legacy)) {
      add('C3b-migration-map', featureDir, 0, `legacy ID ${legacy} 未出现在迁移映射 ${migrationRel}`);
    }
  }
  for (const id of allLegacyIds.keys()) {
    if (featureIds.has(id) || canonicalDefs.has(id)) add('C3-duplicate-id', migrationRel, 0, id);
  }
  const namespaces = [...featureIds.keys()].sort((a, b) => b.length - a.length);
  for (const id of retired.keys()) if (canonicalDefs.has(id)) add('C3-duplicate-id', 'specs', 0, 'Retired ' + id);
  const referenced = new Map();
  for (const rel of mdFiles) {
    read(root, rel)
      .split(/\r?\n/)
      .forEach((line, idx) => {
        CANONICAL_ID_RE.lastIndex = 0;
        let m;
        while ((m = CANONICAL_ID_RE.exec(line)) !== null) {
          const id = m[1];
          if (!namespaces.some(ns => id.startsWith(ns + '-')) &&
              !(!scoped && /^specs\/(product|engineering|process)\/[^/]+\//.test(rel))) continue;
          const history = retired.get(id);
          if (history && rel === history.file.replace('/validation.md', '/spec.md') &&
              line.startsWith('retired_ids:') && idx < history.bodyStart) continue;
          if (history?.file === rel) {
            const cells = line.split('|').map(x => x.trim().replaceAll('`', ''));
            const row = values('RUN',cells.slice(1));
            const run = row.证据路径;
            if (run !== history.current && localFile(root, run) && run.startsWith('evidence/' + history.feature + '/') &&
                run.endsWith('/manifest.json') && [row.TEST, ...(row.AC || '').split(/[\s,，、]+/)].includes(id)) {
              try {
                const old = JSON.parse(read(root, run));
                if (old.feature_id === history.feature && old.results[row.TEST] === row.结论 &&
                    String(old.requirements_version) === row.版本) continue;
              } catch { /* unresolved history */ }
            }
          }
          if (!referenced.has(id)) referenced.set(id, `${rel}:${idx + 1}`);
        }
      });
  }
  for (const [id, where] of referenced) {
    if (!canonicalDefs.has(id)) {
      add('C3b-reference', where.split(':')[0], 0, `引用了未定义的 canonical ID ${id}`);
    }
  }

  // ---- C12: 根 DESIGN.md 也不得重复定义 ADR --------------------------------
  if (exists(root, 'DESIGN.md')) {
    if (/^\|\s*ADR-\d{4}\s*\|\s*\d{4}-\d{2}-\d{2}\s*\|/m.test(read(root, 'DESIGN.md'))) {
      add('C12-adr-duplication', 'DESIGN.md', 0, 'DESIGN.md 重复定义 ADR（ADR 唯一定义在 docs/adr/）');
    }
  }

  // ---- C8: 模糊生命周期状态词 ---------------------------------------------
  for (const rel of ['README.md', 'SPEC.md']) {
    if (!exists(root, rel)) continue;
    read(root, rel)
      .split(/\r?\n/)
      .forEach((line, idx) => {
        if (/(已交付|Delivered)/.test(line)) {
          add('C8-ambiguous-status', rel, idx + 1, '使用模糊的单一交付状态词（已交付/Delivered）；应使用独立状态维度');
        }
      });
  }

  // ---- C4: 相对链接 --------------------------------------------------------
  const linkResult = checkLinks(root, mdFiles);
  stats.linksChecked = linkResult.checked;
  for (const rel of linkResult.missingInputs) {
    add('C4-link', rel, 0, 'Markdown 输入文件缺失');
  }
  for (const { file, target } of linkResult.broken) {
    add('C4-link', file, 0, `相对链接失效 -> ${target}`);
  }

  // ---- C5: 验证脚本声明的必需路径必须存在 ---------------------------------
  const toolFiles = [];
  const walk = (dir) => {
    const abs = path.resolve(root, dir);
    if (!fs.existsSync(abs)) return;
    for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
      if (boundaries.has(path.posix.join(dir,e.name))) continue;
      if (e.isDirectory()) walk(path.posix.join(dir, e.name));
      else toolFiles.push(path.posix.join(dir, e.name));
    }
  };
  if (!scoped) walk('tools');
  for (const rel of toolFiles) {
    if (!rel.endsWith('.sh')) continue;
    read(root, rel)
      .split(/\r?\n/)
      .forEach((line, idx) => {
        const m = /^\s*sdd_require_path\s+("([^"]+)"|'([^']+)'|(\S+))\s*$/.exec(line);
        if (!m) return;
        const target = m[2] || m[3] || m[4];
        if (target.includes('$')) return; // 动态路径由运行期判定
        if (!exists(root, target)) {
          add('C5-validator-path', rel, idx + 1, `sdd_require_path 引用的路径不存在: ${target}`);
        }
      });
  }

  // ---- C6: Validation commit 可达性 ---------------------------------------
  const manifests = [];
  const walkJson = (dir) => {
    const abs = path.resolve(root, dir);
    if (!fs.existsSync(abs)) return;
    for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
      if (boundaries.has(path.posix.join(dir,e.name))) continue;
      if (e.isDirectory()) walkJson(path.posix.join(dir, e.name));
      else if (e.name === 'manifest.json') manifests.push(path.posix.join(dir, e.name));
    }
  };
  if (scoped) manifests.push(...new Set([...current.keys(),...referencedRuns]));
  else walkJson('evidence');
  for (const file of new Set([...current.keys(),...referencedRuns])) if (!manifests.includes(file)) add('C6-provenance', file, 0, 'Undiscovered manifest');
  stats.manifests = manifests.length;
  for (const rel of manifests) {
    let data;
    try {
      data = JSON.parse(read(root, rel));
    } catch (err) {
      add('C6-provenance', rel, 0, `manifest.json 无法解析：${err.message}`);
      continue;
    }
    if (!current.has(rel) && data?.observations_revision && Object.values(data.results || {}).includes('PASS') &&
        !base(rel+'.sig') && !receipt(root,'REVIEW',rel+'.sig',[rel,digest(read(root,rel))]))
      add('C6-provenance',rel,0,'Unsigned historical observation');
    if (!current.has(rel) && data?.observations_revision !== undefined &&
        (!logs.has(data.feature_id) || observationsDigest(logs.get(data.feature_id),rel) !== data.observations_revision))
      add('C6-provenance',rel,0,'History observation mismatch');
    checkManifest(root, rel, data, current.get(rel), msg => add('C6-provenance', rel, 0, msg));
    if (!data || typeof data !== 'object') continue;
    if (!stats.blocked && current.has(rel) && (Object.values(data.results || {}).includes('PASS') ||
        current.get(rel).data.validation_status === 'PASS'))
      runReview(root, rel, data, msg => add('C6-provenance', rel, 0, msg));
    if (stats.blocked) continue;
    for (const key of ['implementation_commit', 'validator_commit', 'validation_commit']) {
      const sha = data[key];
      if (!(key in data)) continue;
      if (typeof sha !== 'string' || !/^[0-9a-f]{7,40}$/i.test(sha)) {
        add('C6-provenance', rel, 0, 'Invalid ' + key);
        continue;
      }
      if (!commitExists(root, sha)) {
        add('C6-provenance', rel, 0, `${key}=${sha} 在对象库中不存在`);
      } else if (!commitReachable(root, sha)) {
        add('C6-provenance', rel, 0, `${key}=${sha} 不可达（无稳定 tag / branch / HEAD 祖先引用）`);
      }
    }
    if ('validation_ref' in data) {
      try {
        if (!/^refs\/(tags|heads)\//.test(data.validation_ref) || !/^[0-9a-f]{7,40}$/i.test(data.validation_commit)) throw new Error();
        execFileSync('git', ['check-ref-format', data.validation_ref], { cwd: root, stdio: 'ignore' });
        const resolve = ref => execFileSync('git', ['rev-parse', '--verify', '--quiet', ref + '^{commit}'],
          { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
        if (resolve(data.validation_ref) !== resolve(data.validation_commit)) throw new Error();
      } catch {
        add('C6-provenance', rel, 0, `validation_ref 不存在: ${data.validation_ref}`);
      }
    }
  }

  if (stats.deliveryBlocked) stats.blocked ||= stats.deliveryBlocked;
  return { violations, stats, features };
}
