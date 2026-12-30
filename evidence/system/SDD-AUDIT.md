# SDD-AUDIT 处置与本地回归

2026-12-30，Windows，Git Bash，Git 2.55.0.windows.3，Node 24.18.0。基线 31c9e2e094c1f74c05861c49f2ed2da453238846 加原有未提交重构。本轮为 L4 用户明确委托，执行者自审，尚无独立签署。原 SDD-REFORM、SDD-FIX 声明保留在根任务索引和原验证记录，不追认其审批。

以 tools/sdd/ 为脚本目录。G 为 gates.mjs，R 为 review.mjs，L 为 lib.mjs，V 为 tools/validation/lib.mjs。治理指 specs/README.md，证据指 evidence/README.md。AUD 和 TC 均在 tools/validation/tests/governance.test.mjs。测试签名仅使用临时密钥。下表 PASS 仅表示本地检查满足预期。

| Finding ID | 复核 | 根因 | 修改文件 | 回归 | 结果 |
|---|---|---|---|---|---|
| P0-01 | Confirmed | 任务语义未签署 | 治理、证据、G、revision.mjs、specs/_template/tasks.md | AUD-01/02 修改范围与条件，排除状态 | PASS |
| P0-02 | Confirmed | 观察列仅检查非空 | 证据、G、revision.mjs、specs/_template/validation.md | AUD-03 改步骤、结果和环境 | PASS |
| P0-03 | Confirmed | 影响等级仅信当前值 | 治理、G、R、L、specs/_template/spec.md | AUD-04 降级与独立复核、TC-05/06 | PASS |
| P1-01 | Confirmed | 全仓比对误伤无关修改 | 证据、R | AUD-05/06 双功能、共享输入、空路径集，A14 默认全仓 | PASS |
| P1-02 | Confirmed | 根任务完成未关联回归 | TASKS.md、治理、R、L、revision.mjs、check-provenance.mjs | AUD-07 缺记录、缺签名、产物变化及正例 | PASS |
| P1-03 | Confirmed | L4 与系统入口独立 | check.sh、lint_sdd.mjs、工具 README | AUD-08 未知任务拒绝、实际指定 L4 回归 | PASS |
| P1-04 | Confirmed | 旧表无当前任务状态约束 | 治理、G、docs/migration/SDD_ARCHITECTURE_MIGRATION.md | AUD-09 拒绝旧版当前 PASS 和 DONE，TC-18 旧档可读 | PASS |
| P1-05 | Confirmed | 仅检查当前快照 | 治理、R、L、证据 | AUD-10 版本与退役、删除规格，AUD-14 发布归档及后续覆盖 | PASS |
| P1-06 | Confirmed | Git 缺失归入配置错误 | L、R、lint_sdd.mjs、V | AUD-11 缺 Git 返回 2、真实错误优先，AUD-12 混合设备受阻 | PASS |
| P1-07 | Confirmed | 只有签名格式，缺接入操作 | README.md、证据、revision.mjs、R | AUD-15 复核字节、摘要和缺公钥拒绝，AUD-07 系统待签字节 | PASS，外部部署未实测 |
| P1-08 | Confirmed | 遍历未区分 Git 边界 | 治理、V、R、L、证据 | AUD-13 索引 gitlink、实际独立 Git 工作树与脏依赖 | PASS |
| P2-01 | Confirmed | 全局协议重复部分裁决说明 | AGENTS.md | 人工核对权威入口，146 行缩至 142 行 | PASS |
| P2-02 | Confirmed | 完整入口重复运行相同检查 | check.sh、工具 README | 完整入口与独立链接、证据 CLI 复查 | PASS |
| P2-03 | Confirmed | 查 ID 读入整篇正文 | new-feature.mjs | 三领域实例化、重复 ID 拒绝 | PASS |
| P2-04 | Confirmed | 目录与单文件摘要说明混用 | revision.mjs、证据 | 目录盘点、摘要 CLI、AUD-15 | PASS |

## 可复核结果

- SYS-E、F、G、H 使用 `SDD_BASE="$(git rev-parse HEAD)" bash tools/sdd/check.sh --level L4 --system SDD-AUDIT`，退出 0。71 项工具测试通过，0 跳过，45 项必需输入通过，三个领域模板生成和错误拒绝通过。首轮新增测试发现 AUD-10 仅触发文件缺失，历史比较仍把残留目录当作规格。已改为核实实际文件，保留原断言。
- `node tools/sdd/revision.mjs tools` 得到 27 文件摘要 `dd65ed5bb3d760782b9b09fc0fc0ade0d3878aa3d8a86d886b99c0f7ec716922`。独立链接、证据入口均通过，无业务 manifest。系统委托检查通过，未知任务被拒绝。
- `git diff HEAD --check` 退出 0，仅有原 .gitattributes 换行提示。tools/harmony、src、tests 相对基线无变化。原构建驱动 SHA-256 为 `90af505ecc41ea341d8a03dd0ff17301b720ea56d18ccda7e93eee14ae1bebf1`，`python -B tools/harmony/harmony_build.py --help` 退出 0。
- 兼容性范围为仓库原入口、旧布局夹具、本地 Git 依赖及 HarmonyOS 驱动 CLI。未运行外部历史项目、生产签署、真实应用构建、真机或发布。正式系统 DONE 等待独立复核。
