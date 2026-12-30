# 任务索引

当前没有产品实现任务。新任务从已审查并获授权的规格拆分，在对应功能 `tasks.md` 维护具体内容与完成条件。

| 任务 ID | Feature | 对应需求 | 任务文件 | 依赖 | 测试 | 状态 |
|---|---|---|---|---|---|---|
| SDD-AUDIT | 框架 | SYS-E 至 SYS-H | 本表 | 治理先于工具 | [系统回归](TEST_PLAN.md) | BLOCKED |
| SDD-BASE | 框架 | SYS-I 至 SYS-L | 本表 | 审计复核 | [系统回归](TEST_PLAN.md) | BLOCKED |

## 系统委托

| ID | 范围 | 执行授权出处 |
|---|---|---|
| SDD-AUDIT | SYS-E 至 SYS-H 治理修复、工具及回归 | 本次用户委托“直接执行修复和验证，不要只提供建议” |
| SDD-BASE | SYS-I 至 SYS-L，修复独立审计 13 项并验证 | 本轮用户委托“直接执行修改和完整验证”，不提交或推送 |

历史任务迁移见[原验证记录](VALIDATION.md)。SDD-REFORM 和 SDD-FIX 原标 DONE，仅保留原声明，不追认独立签署。SDD-REFORM 缺原委托行。SDD-FIX 原委托为 SYS-A 至 SYS-D 框架修复与回归，出处为用户请求“直接执行修复和验证，不要只提供建议”。

任务状态与完成门禁见[治理规范](specs/README.md)。

SDD-AUDIT 原候选结果因后续修订失效，仅保留历史，不再用于当前签署。详见[处置记录](evidence/system/SDD-AUDIT.md)。

SDD-BASE 本地回归已通过，[回归记录](evidence/system/SDD-BASE.md)等待独立复核签署。
