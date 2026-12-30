# 正式验证证据

仅在实际运行后新增 `evidence/<FEATURE-ID>/<run-id>/manifest.json`。运行目录不可复用。
同目录保存可公开的脱敏结果文件。凭据、原始敏感日志和构建产物留在受控存储。
空项目允许无证据。不得将模板、模拟结果或旧版本验收当作当前通过。

## Manifest 字段

JSON 对象，路径均为相对仓库根目录的正斜线路径。SHA-256 使用小写十六进制。

| 必填项 | 取值与来源 |
|---|---|
| feature_id、run_id | 与路径一致 |
| executed_at、environment、command、exit_code | ISO 时间、真实环境、实际命令或操作、整数结果码 |
| requirements_version | 与 spec.md 对应的正整数 |
| specification_revision | `node tools/sdd/revision.mjs --spec <spec.md路径>`，正文统一 LF 后计算，排除会变化的状态头 |
| design_revision、test_plan_revision | 对 design.md、test-plan.md 分别执行 `node tools/sdd/revision.mjs --file <路径>` 取原始字节摘要 |
| implementation_commit、validator_commit | 各自用可达的完整 40 位 Git 提交，当前通过还检查与工作区差异（排除 specs、evidence 和根 VALIDATION）。未提交时可按下文改用内容修订 |
| results | 对象，键为每个 TEST ID，值为该用例的实际验证状态。按[治理](../specs/README.md)聚合，通过时退出码须为 0 |
| artifacts | 非空数组，每项包含本运行目录内证据文件的 path 和由 --file 计算的 sha256 |

当前含 PASS 的运行还要填写以下字段。命令均以 `node tools/sdd/revision.mjs` 开头。

| 字段 | 生成或检查方法 |
|---|---|
| change_level、system_task | 与当前功能影响等级一致，L4 还须绑定根任务 ID |
| tasks_revision | `--tasks <tasks.md路径>`，统一 LF 后仅排除任务行状态单元格 |
| observations_revision | `--observations <validation.md路径> <manifest仓库路径>`，按原顺序汇总本次清单对应的表格行，单元格去首尾空白，签署全部列。先填行再生成清单 |

提交模式默认执行整仓比对。独立复核者确认依赖闭包后，可在签署前分别指定 implementation_paths 和 validator_paths，使用非空、受跟踪的仓库相对文件或目录数组，按字面匹配。包含共享输入、构建配置、测试依赖和使用的子模块根目录。复核时检查子模块已初始化、实际 HEAD 与 gitlink 一致并保留兼容测试结果。未声明的角色仍使用整仓比对。不可将范围缩至与实现无关的文件。

未提交的单文件实现或验证器使用 implementation_path 与 implementation_revision、
validator_path 与 validator_revision 两对字段替代对应 commit。用 --file 取摘要。
多文件可用稳定提交，或以可复核的源码快照文件计算摘要。原 `revision.mjs tools` 仍输出目录汇总，
不可混用两种算法。可选 validation_commit 指向实际验证版本，validation_ref 如填写须为指向该提交的
完整 refs/tags/ 或 refs/heads/ 引用。SHOULD 使用不可变标签，未经授权不得创建。

## 独立复核协议

当前含 PASS 的运行需 system_revision（执行 `node tools/sdd/revision.mjs --system SPEC.md`，统一 LF，排除第 4 节功能索引）。逐项记录版本列为 requirements_version，每个 TEST/AC 每次运行只记一次。未运行或受阻不得虚构运行凭据。复核者检查可回放日志、实际断言、必要回归和版本，保留原始决定，独立签署后再关联当前 PASS。

受保护环境按角色提供 SDD_REVIEW_KEY、SDD_APPROVAL_KEY、SDD_ACCEPTANCE_KEY，值为 Ed25519 SPKI DER 的 Base64。私钥仅由独立角色保管，禁止写入仓库或交给执行者。对下列数组按 JavaScript JSON.stringify 得到 UTF-8 字节，无末尾换行，使用 Ed25519 分离签名，文件只存 Base64 签名。配置和 manifest 使用 LF 写入后再计算摘要，其他原始文件须保持跨环境字节一致。H 表示原始文件 SHA-256，S 表示 system_revision。功能范围 F 依次展开为 id、数字 requirements_version、change_level（旧版默认 L3）、specification_revision、S。

| 签名文件 | 数组字段，按顺序 |
|---|---|
| manifest.json.sig | "REVIEW", manifest 仓库相对路径, H(manifest) |
| approval_evidence 指向的文件 | "APPROVAL", ...F, approver, approval_date, approval_evidence 路径 |
| acceptance_evidence 指向的文件 | "ACCEPTANCE", ...F, H(manifest) |
| evidence/system/任务ID.sig | "APPROVAL", 任务ID, 范围, 执行授权出处, S, H(DESIGN.md) |
| sdd.config.json.sig | "APPROVAL", "sdd.config.json", 基线配置文本去首尾空白后的 SHA-256, H(新配置) |
| 功能目录 impact.sig | "APPROVAL", "IMPACT", spec 仓库路径, 基线 spec 文本去首尾空白后的 SHA-256, ...F。仅用于独立确认降级合理或正文改动未改变需求 |
| evidence/system/任务ID.json.sig | "REVIEW", JSON 仓库路径, H(JSON), 根任务行数组, 委托行数组, S, H(DESIGN.md), H(TEST_PLAN.md)。行数组为去首尾空白的单元格字符串，任务状态为 DONE |

系统结果 JSON 的 criteria 与根任务第三列一致，status 为 PASS，artifacts 为非空的 path、sha256 对象数组，引用逐项结论、命令、运行版本和结果。签署前核对回归覆盖，未签署时保留进行中或受阻状态。系统回归与功能运行使用不同签名数组。

已发布五件套变化时新增 `evidence/<ID>/releases/<基线完整提交>.json`，release_ref 和 evidence_manifest 保存原标签引用及清单路径。基线提交保留原五件套，旧运行目录和已归档记录不得覆盖。

审批人保存原始决定与签名路径的对应关系。Released 另填 release_ref，使用 refs/tags/ 下指向该实现提交或相同实现文件的标签。签名仅验证指定公钥对确切内容的确认，仍需外部控制密钥和复核流程。测试密钥无正式效力。

## 独立复核接入示例

1. 管理者在受保护作业固定受信工具版本、目标基线与各角色公钥。将受审数据挂载在受信工具对应的项目根下，禁止用候选脚本替换正式验证器。候选代码和测试在无签署凭据的隔离作业执行。先用一次性密钥在隔离副本运行治理测试 AUD-15，确认缺公钥无法验收。
2. 独立复核者在可信终端确认原始执行、交付内容及覆盖。下例用于 Bash，RUN 为已审核的 manifest 仓库路径，REVIEW_PEM 指向仓库外、仅复核者可读的 Ed25519 PEM。仅运行受信工具，不向执行 Agent 提供密钥。核对打印的摘要与已审核清单，使用同一份不可变清单。

```bash
set -euo pipefail
node tools/sdd/revision.mjs --file "$RUN"
node tools/sdd/revision.mjs --review-payload "$RUN" |
  node -e 'const fs=require("node:fs"),c=require("node:crypto");process.stdout.write(c.sign(null,fs.readFileSync(0),fs.readFileSync(process.env.REVIEW_PEM)).toString("base64"))' > "$RUN.sig"
```

3. 只回传分离签名。验证作业仅注入公钥及完整 SDD_BASE，执行 `bash tools/sdd/check.sh --accept "$FEATURE"` 和适用的完整检查。系统任务改用 `--system-review-payload 任务ID` 生成候选 DONE 字节，签名存入对应 JSON 的 .sig，获复核后更新任务状态并复跑指定 L4 门禁。生成字节不会更改状态。审批与产品验收由各自角色按上表签署，不能复用运行签名。无签署服务时保留实际运行记录，声明待复核，禁止自签放行。
4. 轮换时保留旧公钥、有效期、原决定和历史检出点，按原信任配置离线回放历史。当前检查只信任当前配置，重新核实仍在使用的结果后由新角色签署。撤销密钥后先隔离受影响结论。

## 关联与回放

在 validation.md 逐项记录 TEST、AC 和 manifest 路径（证据列填原始路径，结论列与 results 一致），当前 spec.md 的 evidence_manifest 指向该路径。
用 `bash tools/sdd/check.sh --accept <功能目录>` 核对当前结果。保留此前所有运行目录，
重放时在隔离检出中恢复记录的实现、规格正文、设计、计划、验证器和环境，核对摘要，再执行原步骤。
全仓检查历史产物与提交可达性，仅对当前关联记录比对工作区文档和内容修订。
外部源码快照与交付范围是否等价、外部构建物、脱敏前原件、运行真实性和验收决定须另核实。

## 新系统结果与历史记录

系统结果 JSON 还必须包含 workspace_revision。复核前用 `node tools/sdd/revision.mjs --workspace` 获取。该值为按路径排序的文件名与内容摘要对组成的 JSON 数组摘要，覆盖 Git 已跟踪文件及非忽略的新文件，包括实现、测试、配置和验证器。子模块使用已初始化的干净 gitlink。排除 evidence/、根 TASKS.md 及 VALIDATION.md，任务行与委托另签，运行产物按 artifacts 绑定。签署前后固定工作区，忽略文件不得作为未记录的交付输入。无 Git 仅用于隔离演练。

归档按治理规范保留原提交和签署结果，在原检出点回放旧作业。后续交付使用新 ID。已签署功能运行目录只追加新运行，历史观察仍按清单摘要核对。切换需求版本或恢复 NotRun 不解除历史保护。
