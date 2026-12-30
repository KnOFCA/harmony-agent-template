# 验证记录

## 框架检查（2026-09-19）

环境：Windows、Node.js v24.18.0、Git 2.55.0.windows.3、Git Bash。工作目录为模板根目录。

实际执行：

```powershell
& 'C:/Program Files/Git/bin/bash.exe' -c 'export PATH="/usr/bin:/bin:$PATH"; bash tools/sdd/check.sh'
```

| 检查 | 结果 |
|---|---|
| SDD 结构 / metadata / 引用 | PASS |
| Markdown 相对链接 | PASS，0 失效 |
| 工具测试 | PASS，22 / 22 |
| 必需文件 | PASS，41 / 41 |
| 三领域模板实例化与错误拒绝 | PASS |
| 原业务标识与机器路径残留 | PASS |
| evidence provenance | 无 manifest；未声明应用验证 |

初次直接调用 Bash 未找到 dirname；补充 /usr/bin 与 /bin 后完整检查通过，README 已记录可用命令。

## 应用验证

构建、设备运行和业务验收：NotRun。当前无应用实现和正式功能证据。框架检查通过不等同于应用验收通过。
正式功能结果存入对应 validation.md；证据格式见 [evidence](evidence/README.md)。没有继承源项目的提交、tag 或验收结论。

## 构建驱动纳入检查（2026-09-19）

按用户要求原样加入 tools/harmony/harmony_build.py。SHA-256 与提供的源文件一致：
`90af505ecc41ea341d8a03dd0ff17301b720ea56d18ccda7e93eee14ae1bebf1`。

- Python AST 语法解析与 `python tools/harmony/harmony_build.py --help`：PASS。
- 使用 build/ 下临时合成工具链和工程执行 `--list --no-repair-links`、`--dry-run --no-repair-links`：PASS，正确选择 fixture product、entry@default 与 assembleHap；未执行安装或构建。
- 指定不存在的 DevEco 路径：按预期返回 2。
- 完整 `bash tools/sdd/check.sh`：PASS，22 / 22 工具测试、43 / 43 必需文件、68 个相对链接无失效，模板实例化演练通过。

本次仅验证文件集成、CLI 与命令生成；真实 HarmonyOS 编译、产物与设备运行仍为 NotRun。

## SDD-REFORM 系统回归（2026-12-30）

基线 31c9e2e 加本次未提交工作区。Windows、Git Bash、Git 2.55.0.windows.3、
Node.js v24.18.0。用户明确授权治理重构，执行者自审，无人工批准、产品验收或发布声明。
`node tools/sdd/revision.mjs tools` 得到 26 个文件的内容版本
`c9a919e58676b90b064cd90f135f4763680b399ca54ed8e3794dbd651ad994a2`。

| 实际命令 | 观测结果 |
|---|---|
| bash tools/sdd/check.sh --fast | 0，45 项测试全过，无跳过 |
| bash tools/sdd/check.sh --level L4 | 0，三领域模板实例化和错误拒绝通过 |
| bash tools/sdd/check.sh | 0，45/45 测试、44/44 核心文件，4 项项目路径检查无违规，FAIL 与 BLOCKED 均为 0 |
| bash tools/sdd/check.sh --level L0 | 0，未扫描 Markdown |
| bash tools/sdd/check.sh --level L1 README.md | 0，单文件 19 个链接 |
| bash tools/sdd/check.sh --accept specs/product/absent | 1，缺少功能目录，按预期拒绝 |
| git diff --check | 0，未发现空白错误 |

初次回归暴露旧夹具缺少模板引用目标，工具文档更新后隔离演练又缺 TEST_PLAN.md。
两次均补齐隔离输入并复跑，保留链接断言。最终完整扫描 32 份 Markdown、109 个相对路径，失效 0。

### 覆盖与结论

| 范围 | 自动化及审查依据 |
|---|---|
| AC-01～05，TC-01～05、17 | 核对唯一入口、矩阵和按需读取。原工作区主协议 981 行、17124 字节、21 个二级标题，新入口 150 行、6024 字节、10 个二级标题。局部检查不读取无关错误功能。只读分析与拼写修复无需功能文件，契约未变可不改规格 |
| AC-06～08，TC-06～10 | 策略切换、草稿、自审待批、占位批准、缺 AC 与断链均有断言。按测试计划演练，公共接口变化应从 L2 转 L4，补系统审查和授权。主观体验标准退回补测量方法。功能要求提交凭据违反系统约束，暂停该部分并修订功能条款 |
| AC-09～12，TC-11～16、19、20 | 临时生成五类文档，运行独立 Node 测试，输入 2 实测 4，关联真实临时输出并校验摘要。覆盖未运行、缺设备模拟、失败优先、错误 ID、产物缺失、版本过期和模板隔离 |
| AC-13～16，TC-18 | 核对 Git 范围和用户澄清原句。旧元数据、AC 首列映射、历史 manifest 只读及无项目配置演练通过。未修改业务实现或历史验证段落 |

框架回归 PASS。语义演练是执行者对具体场景的判断，无法证明未来 Agent 行为。
本仓库实际功能与正式 manifest 均为 0，未执行真实审批迁移、跨仓库历史回放、远端 CI、
应用构建、设备测试或发布。未核验外部批准人身份及实际发布引用。无待决的本次框架变更。

## SDD-FIX 独立审查整改

比较基线 31c9e2e 加原有未提交重构。当前用户授权本轮修复和验证，执行者自审。系统任务未代签人工批准、未产品验收、未发布。旧 SDD-REFORM 的 AC-01～16 无逐项原文，历史结果只作为执行记录，不能重建原验收。以下结论限于 SYS-A 至 SYS-D。

路径缩写 G 为 tools/sdd/gates.mjs，R 为 tools/sdd/review.mjs，L 为 tools/sdd/lib.mjs，治理为 specs/README.md，模板为 specs/_template。A 编号在 tools/validation/tests/governance.test.mjs，A04 对应原 TC-16。所有签署正例使用一次性测试密钥。PASS 仅表示指定回归满足预期，包括对错误输入的拒绝。

| Finding ID | 处置 | 根因 | 修改文件 | 回归 | 结果 |
|---|---|---|---|---|---|
| SDD-P0-01 | Confirmed | 结果声明与来源未分离 | 治理、R、L、evidence/README.md | A03 模拟未执行、A05/06 改摘要或空测试 | PASS |
| SDD-P0-02 | Confirmed | 批准未绑定版本且只读新策略 | 治理、R、L、模板 spec、.gitattributes | A01/02/15 版本、策略修改和删除 | PASS |
| SDD-P0-03 | Confirmed | 缺版本即走弱检查 | G、L、迁移说明 | A07/08、Git 旧版来源 | PASS |
| SDD-P0-04 | Confirmed | 只找成功行 | G、模板 validation | A09/10 重复、冲突、版本错误 | PASS |
| SDD-P1-01 | Rejected | 原例未证明 Pending 契约在 human 下有效，L2 豁免会绕过原策略 | 治理澄清，保留门禁 | A16 有效批准可复用，未批准拒绝 | PASS |
| SDD-P1-02 | Confirmed | DONE 未关联当前用例 | 治理、G | A11/12 | PASS |
| SDD-P1-03 | Confirmed | 旧编号不可逐条追溯 | SPEC、TEST_PLAN、TASKS、本节 | SYS-A～D 与实际测试逐项对照 | PASS，仅本版 |
| SDD-P1-04 | Confirmed | 缺系统和交付版本绑定 | G、R、revision.mjs、DESIGN | A04/14、系统索引摘要 | PASS |
| SDD-P1-05 | Confirmed | 历史与现行引用共用定义 | 治理、模板 spec、L | A18 退役、保留原件、禁止复用 | PASS |
| SDD-P1-06 | Confirmed | 系统任务缺实施门禁 | TASKS、R、L、check.sh、lint_sdd.mjs | A19、--system SDD-FIX | PASS |
| SDD-P1-07 | Confirmed | 发布缺 Git 与验收引用 | R、模板 spec | A13 独立验收、标签缺失和匹配 | PASS |
| SDD-P1-08 | Confirmed | 设计省略缺表达 | 治理、模板 design、G | A17 有理由可省略、无理由拒绝 | PASS |
| SDD-P1-09 | Confirmed | 文件存在不等于已跟踪 | tools/validation/verify.sh、Git 索引 | 暂存前报 4 项失败，纳入后按清单复制到独立 Git 库复测 | PASS |
| SDD-P2-01 | Confirmed | 等级规则重复 | AGENTS、治理 | 人工核对矩阵、TC-01～06 | PASS |
| SDD-P2-02 | Confirmed | 阻断误写为提示 | tools/sdd/README.md | A17 反向规范引用拒绝 | PASS |
| SDD-P2-03 | Confirmed | 局部检查枚举无关目录 | L | TC-03/17、局部目标直接定位 | PASS |
| SDD-P2-04 | Confirmed | 任务列易重复定义 | 模板 tasks | 模板实例化及人工核对引用职责 | PASS |
| SDD-P2-05 | Confirmed | 应用示例混入通用入口 | README、DESIGN | 无配置旧夹具、模板演练、项目清单 | PASS |

### 可复查的执行范围

- Windows Git Bash、Node 24.18.0，工具目录 27 文件，`node tools/sdd/revision.mjs tools` 得到 `db4b2bd282ba9079b8b62808538e0f47a3f6dcad5e6b9c091b5652a45f7f71a9`。
- SYS-A 使用 `bash tools/sdd/check.sh --system SDD-FIX` 与 L0/L1、局部夹具、完整 L4 入口。SYS-B/C 使用同一完整检查中的状态、审批及证据测试。SYS-D 使用旧格式、三领域实例化与 Git 清单隔离副本。
- 隔离 Git 副本按 git ls-files 列出的工作区文件建立，指定其 HEAD 为 SDD_BASE，执行 `bash tools/sdd/check.sh --level L4` 退出 0，59/59 测试，45/45 输入，115 个相对链接有效。首轮发现旧表状态集合和退役 ID 登记行误判，修复后保留对应断言。
- 此处没有真实功能或正式 manifest。外部角色公钥、受保护 CI、真实旧项目与子模块历史、应用构建、设备及发布不在模拟测试证明范围内。功能创建仍扫描 ID 以保持全仓唯一性，未引入第二份 ID 索引。

## SDD-AUDIT 本地回归（2026-12-30）

见[逐项复核与实测](evidence/system/SDD-AUDIT.md)和[系统结果清单](evidence/system/SDD-AUDIT.json)。本轮框架自动回归通过，独立复核尚未签署。保留此前两轮原记录及其适用范围。未声明产品验收或发布。

## SDD-BASE 本地回归（2026-12-30）

[逐项记录与命令输出](evidence/system/SDD-BASE.md)及[系统结果](evidence/system/SDD-BASE.json)对应当前工作区。86 项测试通过，45 项必需输入通过，三领域模板演练通过。旧 SDD-AUDIT 清单只作历史。当前 SDD-BASE 等待独立复核，未取得正式 DONE、产品验收或发布。

归档后复跑 `bash tools/sdd/check.sh --deliver --system SDD-BASE`，34 份 Markdown、130 个链接、86/86 测试、45/45 输入与三领域演练均通过。系统任务等待独立签署，实际退出 2，FAIL=0、BLOCKED=1、delivery_ready=false。`node tools/sdd/revision.mjs --system-review-payload SDD-BASE` 成功生成候选字节，未代签。实现快照与前次一致。
