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
