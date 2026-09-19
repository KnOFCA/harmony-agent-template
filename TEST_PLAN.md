# 测试策略

按规格依次验证构建、静态检查、单元测试、模块测试、集成测试、回归、逐条验收和必要的人工操作。每条 AC 关联实现与测试；缺少外部环境记录 BLOCKED，仓库缺少必需文件记录 FAIL。

| 层次 | 命令 / 位置 | 判定 |
|---|---|---|
| 模板结构与链接 | `bash tools/sdd/check.sh --fast` | 退出码 0 |
| 完整框架检查与模板实例化演练 | `bash tools/sdd/check.sh` | 退出码 0 |
| HarmonyOS 构建 | [操作手册](docs/workflow/remote-build/WORKFLOW.md) | 真实日志、产物、哈希 |
| 功能测试 | 对应功能 test-plan.md 与 tests/ | 逐条 AC 的通过条件 |

治理测试不替代应用测试。合成数据和临时规格仅证明工具机制，不作为业务验收证据。
