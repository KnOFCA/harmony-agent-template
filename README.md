# Harmony Agent SDD 模板

从原项目提取的规格驱动开发框架。当前无产品需求、功能实例、实现任务或应用代码；保留开发协议、治理工具及 HarmonyOS 实现工具链说明。

## 开始使用

1. 阅读 [开发协议](agent.md) 与 [贡献清单](CONTRIBUTING.md)。
2. 在 [系统规格](SPEC.md) 填写项目目标、范围和跨功能约束。
3. 运行 `node tools/sdd/new-feature.mjs product feature-name PROD-FEATURE`，生成规格五件套；将示例参数替换为实际名称。
4. 完善规格、设计、任务和测试计划，登记到系统索引。记录实际审查与授权后开始实现。
5. 按 [工具链](docs/TOOLCHAIN.md) 配置 HarmonyOS 工程，按 [远程构建手册](docs/workflow/remote-build/WORKFLOW.md) 构建。
6. 运行下列检查，把实际验证证据记录到功能 validation 与 evidence，更新变更日志。

```bash
bash tools/sdd/check.sh --fast
bash tools/sdd/check.sh
```

Windows 使用 Git Bash。若在 PowerShell 中调用，请确保 Git Bash 基础命令可用：

```powershell
& 'C:/Program Files/Git/bin/bash.exe' -c 'export PATH="/usr/bin:/bin:$PATH"; bash tools/sdd/check.sh'
```

Node.js 与 Git 需在 PATH 中。
需要 Node.js（支持 `node --test`）、Git、Bash 及其基础命令；治理工具无 npm 依赖。
框架检查 PASS 仅表示模板结构和工具通过检查，不代表任何应用已构建或通过验收。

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
