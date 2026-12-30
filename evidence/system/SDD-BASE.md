# SDD-BASE 独立审计修复回归

本地回归通过，等待独立复核。本次未签署、提交、推送或发布。复核范围为 SYS-I 至 SYS-L，编号对应该轮独立审计。

| 标准 | 审计项 | 修复与验收观察 | 本地结果 |
|---|---|---|---|
| SYS-I | P0-01 | 系统签署结果绑定工作区，变更未列入产物的源码、清空断言或新增文件均被拒绝 | PASS |
| SYS-I | P0-02 | 拒绝无清单 PASS、冲突 FAIL 与失效结论，允许真实失败后复测 | PASS |
| SYS-I | P1-01 | 解除当前关联后仍拒绝改写观察和已签署历史清单 | PASS |
| SYS-J | P1-02 | 等待审批可通过健康检查，实施许可仍受策略约束 | PASS |
| SYS-J | P1-03 | 根索引与局部状态冲突被拒绝，可使用随任务引用 | PASS |
| SYS-J | P1-04 | 拒绝未知、自身、循环和未完成的前置依赖 | PASS |
| SYS-K | P1-05 | 验证项目输入、父任务和关联功能，拒绝重用已归档任务交付 | PASS |
| SYS-J | P1-06 | 委托随任务绑定需求版本，可复用，未记录或过期时阻止实施 | PASS |
| SYS-K | P1-07 | 原完成任务按 Git 祖先归档，保留原结果，拒绝篡改 | PASS |
| SYS-L | P2-01 | 全局协议引用分级矩阵，五级定义各一条 | PASS |
| SYS-L | P2-02 | 创建时登记系统索引，缺失、重复、错误条目均被拒绝 | PASS |
| SYS-L | P2-03 | 表头与列读取共用定义，模板与实例漂移被拒绝 | PASS |
| SYS-L | P2-04 | 无应用 SDK 的夹具核对 CMake、ArkTS、Web 和 Python 清单 | PASS |

Windows Git Bash、Node.js 24.18.0、Git 2.55.0.windows.3。运行前后 workspace_revision 一致。早期回归发现通用工具文档依赖可选工程目录，解除该引用后重跑通过。下列为原仓库指定 L4 入口输出，省去耗时。测试中的隔离仓库、临时签名及示例程序仅用于验证框架。没有实测外部签署服务、实际应用构建、真机或历史大型项目。

```text
SDD_BASE=31c9e2e094c1f74c05861c49f2ed2da453238846
workspace_revision=ea071776371a099b81d63f9a21d27b618860ed01a70e0eede3ccdd5f5576a7f3
bash tools/sdd/check.sh --level L4 --system SDD-BASE
PASS     dependency available: node
PASS     dependency available: git
PASS     dependency available: bash

===== SDD lint, Markdown links and evidence provenance =====
===== SDD lint =====
features=0 markdown=33 links=127 manifests=0
PASS  指定范围内未发现结构性问题

===== Validator tests =====
✔ TC-01/02 L0 no inputs, L1 checks only named file
✔ TC-03/17 unchanged contract and isolated scope
✔ TC-04/10 Reviewed Pending can execute, Draft cannot cross L3 gate
✔ TC-05/06 escalating declared impact enforces stricter L4 approval
✔ TC-07 missing AC and duplicate definition
✔ TC-08 missing system reference (semantic conflict reviewed separately)
✔ TC-09 approval placeholders rejected
✔ TC-11 Complete does not imply validation
✔ TC-12/13 missing device and mixed failure exit priorities
✔ TC-14 dangling AC
✔ TC-15 artifact corruption and absence
✔ TC-16 changed behavior invalidates previous evidence even without version bump
✔ TC-18 old metadata and historical evidence remain untouched
✔ TC-19 unsafe template defaults rejected
✔ TC-20 generated docs, real isolated unit run, evidence and acceptance separation
✔ changed implementation invalidates a working tree revision
✔ acceptance CLI separates blocked, failed and evidenced validation
✔ validation records must map every current TEST and AC
✔ invalid Git reference or missing commit cannot establish provenance
✔ revision CLI produces the manifest digests
✔ invalid release and early implementation are rejected independently
✔ empty configuration uses defaults, missing project input fails
✔ A01/02/16 human requires real scoped approval even for L2, no reapproval on unchanged fix
✔ A03/05/06 fabricated or relabelled runs and empty validator cannot attest PASS
✔ A07/08 even deleting every new header cannot bypass current mapping or Git origin
✔ A09/10 same run wrong version, duplicate and contradictory records
✔ A11/12 incomplete tasks and premature DONE
✔ A13 product acceptance and release require separate evidence and matching tag
✔ A14 system change and wrong commit invalidate run
✔ A15 baseline policy cannot silently relax
✔ A17 conditional design and normative reverse dependency
✔ A18 retired test allowed only in retained evidence, never reusable
✔ A19 separate system task gate checks authority and approval
✔ system digest excludes navigation only
✔ protected CI baseline must resolve, and legacy scoped review needs previous origin
✔ A03 simulated stdout without executing test fails acceptance CLI
✔ AUD-01/02/03 signed task definitions and observations are immutable
✔ AUD-04 baseline L4 cannot be silently downgraded, including scoped L2
✔ AUD-05/06 reviewed commit scope isolates another feature and catches shared changes
✔ AUD-07/08 system DONE needs authority, criteria, signed results and artifacts
✔ AUD-09 legacy origin does not exempt current PASS or DONE
✔ AUD-10 retirement, identity, version and feature deletion checked against Git
✔ AUD-11 missing Git blocks scoped CLI, genuine violations still fail
✔ AUD-12 mixed signed PASS and device BLOCKED cannot be accepted
✔ AUD-13 only indexed gitlinks isolate dependency docs
✔ AUD-14 changing release needs a frozen reachable snapshot
✔ AUD-13 real local gitlink requires clean initialized dependency at pinned HEAD
✔ AUD-15 independent signer input and digest CLI round trip
✔ BASE P0-01 system review binds unlisted sources, validators and additions
✔ BASE P0-02 orphan PASS and contradictory FAIL cannot hide behind a valid run
✔ BASE P1-01 detached observations and signed history are immutable
✔ BASE P1-02 waiting for human approval is healthy but grants no implementation permit
✔ BASE P1-03 root progress follows local tasks
✔ BASE P1-04 unknown, self, cyclic and premature prerequisites rejected
✔ BASE P1-05 delivery checks project inputs, parent and linked features
✔ BASE P1-06 authority is versioned, reusable and required only at execution
✔ BASE P1-07 archive freezes a completed system task, cannot attest a new change
✔ BASE P2-02 generated index is unique and checked both ways
✔ BASE P2-03 template and active records share column layout
✔ BASE P2-01 matrix is the sole level definition
✔ BASE P2-04 project input profiles are independent of the application SDK
✔ BASE P0-02 a genuine older failure may precede a retry, not follow it
✔ BASE P1-05 system delivery includes unfinished associated functionality
✔ checkLinks: valid input passes
✔ checkLinks: broken link fails
✔ checkLinks: missing input file fails (never silently skipped)
✔ checkLinks: wrong path fails
✔ lint: valid fixture has no violations
✔ legacy AC-first mapping resolves TEST definitions
✔ lint: invalid status is rejected
✔ lint: missing required metadata is rejected
✔ lint: forged Approved without approver is rejected
✔ lint: duplicate canonical ID is rejected
✔ lint: numeric inconsistency is rejected
✔ lint: SPEC->DESIGN requirement dependency is rejected
✔ lint: unexplained canonical ID reference is rejected
✔ lint: missing feature document is rejected
✔ shell lib: missing dependency yields BLOCKED (exit 2)
✔ shell lib: present dependency yields PASS (exit 0)
✔ shell lib: missing tracked path yields FAIL (exit 1)
✔ shell lib: absent runtime path yields BLOCKED (exit 2)
✔ shell lib: sha256 hex tokens do not trigger the phone-number pattern
✔ shell lib: real phone-like token is still detected
✔ CLI: check-links.mjs exits 2 on missing explicit input
✔ CLI: lint_sdd.mjs runs and reports on the real repository
✔ shell scripts: bash syntax check
ℹ tests 86
ℹ suites 0
ℹ pass 86
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0

===== Required inputs =====
PASS     input present: AGENTS.md
PASS     input present: agent.md
PASS     input present: CONTRIBUTING.md
PASS     input present: README.md
PASS     input present: SPEC.md
PASS     input present: DESIGN.md
PASS     input present: TASKS.md
PASS     input present: TEST_PLAN.md
PASS     input present: VALIDATION.md
PASS     input present: .gitignore
PASS     input present: .gitattributes
PASS     input present: docs/EXTRACTION.md
PASS     input present: docs/adr/README.md
PASS     input present: docs/changes/CHANGELOG.md
PASS     input present: docs/migration/SDD_ARCHITECTURE_MIGRATION.md
PASS     input present: specs/README.md
PASS     input present: specs/product/README.md
PASS     input present: specs/engineering/README.md
PASS     input present: specs/process/README.md
PASS     input present: specs/_template/spec.md
PASS     input present: specs/_template/design.md
PASS     input present: specs/_template/tasks.md
PASS     input present: specs/_template/test-plan.md
PASS     input present: specs/_template/validation.md
PASS     input present: src/README.md
PASS     input present: tests/README.md
PASS     input present: evidence/README.md
PASS     input present: tools/sdd/review.mjs
PASS     input present: tools/sdd/gates.mjs
PASS     input present: tools/validation/tests/governance.test.mjs
PASS     input present: tools/sdd/lib.mjs
PASS     input present: tools/sdd/lint_sdd.mjs
PASS     input present: tools/sdd/revision.mjs
PASS     input present: tools/sdd/new-feature.mjs
PASS     input present: tools/sdd/check.sh
PASS     input present: tools/sdd/check-provenance.sh
PASS     input present: tools/sdd/check-provenance.mjs
PASS     input present: tools/validation/lib.sh
PASS     input present: tools/validation/lib.mjs
PASS     input present: tools/validation/check-links.mjs
PASS     input present: tools/validation/tests/validators.test.mjs
PASS     input present: tools/validation/dryrun.mjs
PASS     input present: tools/validation/dryrun.sh
PASS     input present: tools/validation/run-all.sh
PASS     input present: tools/validation/verify.sh

===== summary: PASS=45 FAIL=0 BLOCKED=0 =====

===== Template dry-run =====
PASS     dependency available: node
PASS: all three domains instantiate; links/IDs valid; duplicates, traversal and forged approval rejected.

===== FAIL=0 BLOCKED=0 =====
exit=0
```
