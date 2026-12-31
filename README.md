# SDD Lite

适合由 Agent 独立完成、能用命令验证的日常开发。用户描述目标，Agent 维护一张任务卡，修复失败并复验，最后交回可追溯的结果。需要正式审批的项目请保留原有治理流程。

## 直接交给 Agent

在 Git 项目根目录放入 [AGENTS.md](AGENTS.md) 和 [sdd.mjs](sdd.mjs)，安装 Node.js 22+ 和 Git。已有执行协议时合并相关条款。无需 npm 安装。可以直接说：

> 登录名提交前去掉两端空格，保留中间空格。按 SDD Lite 完成并验证。

[执行协议](AGENTS.md)规定何时自主推进、何时提问。HarmonyOS 项目可另用[构建工具](tools/harmony/README.md)。模板自身可用 `node --test sdd.test.mjs` 自检。

## 一张卡如何闭环

以下步骤由 Agent 操作。先运行 `node sdd.mjs new login-trim`，再填入 `.sdd/login-trim/task.json`。示例中的测试文件需按实际项目实现。

```json
{
  "goal": "登录名提交前裁掉两端空格",
  "outOfScope": "密码和注册流程维持原样",
  "checks": [
    {
      "kind": "acceptance",
      "expect": "输入 ' A B ' 时请求中的登录名为 'A B'",
      "argv": ["node", "--test", "tests/login-name.test.mjs"]
    },
    {
      "kind": "regression",
      "expect": "密码两端的空格仍原样提交",
      "argv": ["node", "--test", "tests/password.test.mjs"]
    }
  ]
}
```

运行 `node sdd.mjs check login-trim` 执行全部检查。修复后用同一命令复验。交付前用 `node sdd.mjs status login-trim` 只读核对最近结果。

| 退出码 | 含义 | Agent 下一步 |
|---|---|---|
| 0 PASS | 所有命令退出码为零 | 核对断言、覆盖和最终差异，汇报结果 |
| 1 FAIL | 有命令运行失败 | 定位、修复、复验，同时检查其他阻塞项 |
| 2 BLOCKED | 缺输入、无法启动、超时、未完成或结果过期 | 补齐条件后重跑 |

每次检查在同一任务的 runs/ 保存卡片快照、时间、输入摘要和逐项结果。命令输出只显示在终端。仅运行可信任务卡，参数逐项传递，不解析 shell 管道。单项超时 10 分钟。卡片和命令参数中禁止放凭据。

输入摘要覆盖 Git 已跟踪及未忽略的新文件，排除任务运行记录。将生成物加入 .gitignore，避免测试输出导致结果过期。请串行执行，同一工作区其他源码变化也会要求重验。外部环境、忽略文件或设备变化后需主动重跑。脚本不能判断断言是否充分，也不执行发布。
