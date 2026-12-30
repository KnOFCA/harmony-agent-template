# SDD 工程模板

核心使用 Node.js、Git 和 Bash。新项目用根配置 projectFiles 声明技术栈必需文件，通用项目可用空数组。已有项目移除必需文件仍按原策略复核。本仓库保留已启用的[可选工程示例](tools/harmony/README.md)，治理检查无需应用 SDK。

## 创建首个功能

日常任务按[治理矩阵](specs/README.md)选阶段。跨项目复用见[迁移指南](docs/migration/SDD_ARCHITECTURE_MIGRATION.md)。

1. 阅读 [开发协议](AGENTS.md) 与 [贡献清单](CONTRIBUTING.md)。
2. 在 [系统规格](SPEC.md) 填写项目目标、范围和跨功能约束。
3. 运行 `node tools/sdd/new-feature.mjs product feature-name PROD-FEATURE`，生成规格五件套并登记系统索引；将示例参数替换为实际名称。
4. 完善规格、设计、任务和测试计划，核对生成的索引。按[治理策略](specs/README.md)完成审查、授权和适用审批后开始实现。
5. 按项目测试策略配置构建、环境和用例，运行真实回归。
6. 运行下列检查，把实际验证证据记录到功能 validation 与 evidence，版本变化时更新变更日志。

```bash
bash tools/sdd/check.sh --fast
bash tools/sdd/check.sh
```

Windows 使用 Git Bash。若在 PowerShell 中调用，请确保 Git Bash 基础命令可用：

```powershell
& 'C:/Program Files/Git/bin/bash.exe' -c 'export PATH="/usr/bin:/bin:$PATH"; bash tools/sdd/check.sh'
```

Node.js 与 Git 需在 PATH 中。
建议使用 Node.js 22.14+（含 node:test 和 Dirent.parentPath）、Git、Bash 及其基础命令；治理工具无 npm 依赖。
功能验收前另运行 `bash tools/sdd/check.sh --accept specs/product/feature-name`，替换为实际目录。
框架检查 PASS 仅表示模板结构和工具通过检查，不代表任何应用已构建或通过验收。
提交交付结论前运行 `bash tools/sdd/check.sh --deliver <功能目录>`，系统范围使用 `--deliver --system <ID>`。首次正式交付前配置[独立复核](evidence/README.md)。系统任务用[指定 L4 检查](tools/sdd/README.md)。

## 导航

| 内容 | 入口 |
|---|---|
| 系统约束与功能索引 | [SPEC](SPEC.md) |
| 架构与工具链 | [DESIGN](DESIGN.md) |
| 任务索引 | [TASKS](TASKS.md) |
| 测试策略 / 执行记录 | [TEST_PLAN](TEST_PLAN.md) / [VALIDATION](VALIDATION.md) |
| 三领域规格及五件套 | [specs](specs/README.md) |
| 架构决策 / 变更 | [ADR](docs/adr/README.md) / [CHANGELOG](docs/changes/CHANGELOG.md) |
| 治理工具 / 验证库 | [SDD](tools/sdd/README.md) / [validation](tools/validation/README.md) |
| 提取范围与适配说明 | [EXTRACTION](docs/EXTRACTION.md) |
