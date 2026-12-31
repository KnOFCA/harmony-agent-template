import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, readdirSync, lstatSync, readlinkSync, renameSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'

const [action, id, ...extra] = process.argv.slice(2)
const dir = '.sdd/' + id
const card = dir + '/task.json'
const runs = dir + '/runs'
const write = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
const filled = s => typeof s === 'string' && s.trim().length > 0
const digest = data => createHash('sha256').update(data).digest('hex')

// 只排除运行记录，保留任务卡与未跟踪的源码。
function snapshot() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (git('rev-parse', '--show-prefix').trim()) throw Error('请从 Git 根目录运行')
  const files = git('ls-files', '-co', '--exclude-standard', '-z').split('\0').filter(Boolean)
  const hash = createHash('sha256')
  for (const path of [...new Set(files)].sort()) {
    if (/^\.sdd\/[^/]+\/runs\//.test(path)) continue
    const stat = lstatSync(path, { throwIfNoEntry: false })
    if (!stat) continue
    if (!stat.isFile() && !stat.isSymbolicLink()) throw Error('无法验证特殊路径 ' + path)
    const data = stat.isSymbolicLink() ? readlinkSync(path) : readFileSync(path)
    hash.update(JSON.stringify([path, stat.mode, digest(data)]))
  }
  return hash.digest('hex')
}

function run({ kind, expect, argv }) {
  if (!argv.length) return { kind, expect, state: 'BLOCKED', reason: '缺验证命令' }
  console.log(kind, expect)
  const { status, signal, error } = spawnSync(argv[0], argv.slice(1), {
    stdio: ['ignore', 'inherit', 'inherit'], timeout: 600000, windowsHide: true
  })
  const state = error ? 'BLOCKED' : status === 0 ? 'PASS' : 'FAIL'
  return { kind, expect, state, code: status, signal, reason: error?.code }
}

function main() {
  if (extra.length || !['new','check','status'].includes(action) || !/^[a-z][a-z0-9-]{0,63}$/.test(id ?? ''))
    throw Error('node sdd.mjs new|check|status <小写英文开头的任务名>')
  if (action === 'new') {
    mkdirSync(dir, { recursive: true })
    write(card, { goal: '', outOfScope: '', checks: ['acceptance','regression'].map(kind => ({ kind, expect: '', argv: [] })) })
    console.log(card)
    return 0
  }
  const raw = readFileSync(card, 'utf8')
  const task = JSON.parse(raw)
  const kinds = ['acceptance','regression']
  if (!filled(task.goal) || !filled(task.outOfScope) || !Array.isArray(task.checks) ||
      !kinds.every(k => task.checks.some(c => c.kind === k)) ||
      !task.checks.every(c => kinds.includes(c.kind) && filled(c.expect) && Array.isArray(c.argv) && c.argv.every(filled)))
    throw Error('请补齐目标、范围外事项、验收及回归检查')
  mkdirSync(runs, { recursive: true })
  const before = snapshot()
  let report, path
  if (action === 'status') {
    const last = readdirSync(runs).filter(f => /\.(json|pending)$/.test(f)).sort().at(-1)
    if (!last) throw Error('尚未验证')
    if (last.endsWith('.pending')) throw Error('验证未完成，请检查运行进度或重跑')
    path = runs + '/' + last
    report = JSON.parse(readFileSync(path, 'utf8'))
    if (report.source !== before || report.card !== digest(raw)) throw Error('输入已变化，请重新验证')
  } else {
    path = runs + '/' + Date.now() + '-' + randomUUID() + '.json'
    const pending = path + '.pending'
    write(pending, { state: 'BLOCKED' })
    const results = task.checks.map(run)
    const changed = snapshot() !== before || digest(readFileSync(card)) !== digest(raw)
    const state = changed ? 'BLOCKED' : results.some(r => r.state === 'FAIL') ? 'FAIL' :
      results.every(r => r.state === 'PASS') ? 'PASS' : 'BLOCKED'
    report = { time: new Date().toISOString(), source: before, card: digest(raw), task, changed, state, results }
    writeFileSync(pending, JSON.stringify(report, null, 2) + '\n')
    renameSync(pending, path)
  }
  console.table(report.results)
  if (report.changed) console.error('验证期间输入变化，请重跑')
  console.log(report.state, path)
  return report.state === 'PASS' ? 0 : report.state === 'FAIL' ? 1 : 2
}

try { process.exitCode = main() }
catch (err) { console.error('BLOCKED', err.message); process.exitCode = 2 }
