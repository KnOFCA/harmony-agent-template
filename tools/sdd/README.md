# SDD 检查入口

从仓库根目录执行，依赖 Node.js（含 node:test）、Git 和 Bash。现有仓库没有 CI 文件。
CI 可直接运行完整命令并透传退出码。0 PASS，1 FAIL，2 BLOCKED，FAIL 优先。
受版本控制的必需输入缺失为 FAIL，外部依赖受阻为 BLOCKED。

| 命令（前缀为 `bash tools/sdd/check.sh`） | 检查范围 |
|---|---|
| `--level L0` | 可省略，仅说明无仓库检查要求 |
| `--level L1 README.md` | 指定文件存在，Markdown 检查相对链接。其他格式另跑相关检查 |
| `--level L2 specs/product/feature-name` | 目标有效规格、局部映射、链接、审批策略和已关联证据，另跑契约回归 |
| `--level L3 specs/product/feature-name` | 同上，用作实施前门禁。新功能先用 new-feature.mjs 生成并完成审查 |
| `--accept specs/product/feature-name` | 另要求项目输入完整、当前验证 PASS 与证据齐全，功能或父任务 BLOCKED 返回 2。不写产品验收状态 |
| `--system SDD-AUDIT` | L4 实施前用实际根任务 ID 检查任务、委托及适用批准 |
| `--level L4 --system SDD-AUDIT` | 指定任务的完整检查，包含系统门禁和全部工具回归。DOING 或 BLOCKED 仍只表示进行中或受阻 |
| `--deliver <功能目录>` | 完整检查并核对目标 PASS，L4 要求系统 DONE |
| `--deliver --system <ID>` | 完整检查并核对系统 DONE 和关联功能 PASS |
| `--fast` | 全仓 lint、Markdown、证据、工具测试与必需文件 |
| 默认无参数或 `--level L4` | 完整检查，另在隔离目录实例化三个领域模板 |

L2/L3 目标为真实功能目录，局部检查不保证跨功能唯一性。涉及公共契约时 MUST 做全仓检查，
并对每个受影响功能执行局部门禁。L4 系统任务还须按项目策略人工确认授权及系统回归。
局部实施检查遇到受阻的上级系统任务返回 2。全仓检查允许空项目、Draft 和如实记录的失败状态，只证明框架一致性。业务交付另跑项目测试与 --accept。L4 功能需关联 system_task。系统任务的完成证据见[签署协议](../../evidence/README.md)。
`node tools/sdd/lint_sdd.mjs --json` 支持相同等级和验收参数，输出结构化诊断，不含 Shell 集成测试。

## 检查边界

- lib.mjs 检查元数据、目录、唯一 ID、引用、数字求和、相对文件链接、ADR 重复及 Git 提交可达性。
  Markdown 检查覆盖内联相对路径，不解析标题锚点。疑似规范性反向引用阻断检查，非规范引用在同一行标注“非规范引用”。
- gates.mjs 负责项目策略、状态组合、表格映射及[证据一致性](../../evidence/README.md)。
  完整入口一次 lint 覆盖链接、证据与状态，独立 CLI 留作专项诊断。全仓扫描按 Git 索引的 160000 条目跳过子模块内部文件，不按任意嵌套 .git 放行。
  check-provenance.sh 可独立复核证据。revision.mjs 提供内容版本。
- new-feature.mjs 按[治理规范](../../specs/README.md)创建五类关联文件，拒绝冲突和路径越界。
- 任务等级、系统冲突、批准人身份与权限、测试语义、真实运行、历史迁移及版本适用性仍须审查。
  review.mjs 校验独立签署记录及基线策略，检查器不能证明曾按顺序完成审查，也不能批准变更。

## 信任边界

正式检查由受保护作业固定验证器、公钥和 SDD_BASE（受信目标分支共同祖先的完整 40 位提交），不得采用待审分支提供的环境变量或其改写的检查器作为最终裁决。基线缺失或不可达时先恢复历史。仅本地预检默认 HEAD，不能检测已经合并到 HEAD 的策略降级。无 Git 导出仅供结构演练，不可用于正式决定。签署协议见[证据说明](../../evidence/README.md)。

## 项目配置

根目录可选 `sdd.config.json`。L3 和 L4 的含义及缺省值见[治理](../../specs/README.md)。
projectFiles 是附加必需文件的仓库相对路径数组，缺省为空，完整、快速及功能验收检查。完整及快速检查在 Git 仓库中另要求核心文件与存在的配置已纳入索引。
使用正斜线，拒绝绝对路径、上级跳转、未知字段、非法类型、非法策略和缺失项目文件。
新项目仅替换 projectFiles 和应用步骤，核心工具无需改动。
构建、测试和发布流程由[项目测试计划](../../TEST_PLAN.md)及项目规格给出，不执行配置中的任意命令。

--deliver 由 Shell 汇总工具回归、项目必需文件、证据和模板演练。退出 0 且输出 delivery_ready=true 才表示所选范围工程检查通过。退出 2 表示尚未就绪，结构错误或失败优先退出 1。应用回归由项目实际执行并纳入签署证据，产品验收和发布仍需单独核实。Node CLI 仅执行其中的结构与证据检查。
