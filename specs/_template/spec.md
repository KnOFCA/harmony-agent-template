---
id: <DOMAIN-FEATURE>
schema_version: 2
change_level: L3
system_task: null
evidence_manifest: null
legacy_ids: []
retired_ids: []
acceptance_evidence: null
release_ref: null
title: <功能名称>
domain: <product|engineering|process>
spec_status: Draft
approval: Pending
approver: null
approval_date: null
approval_evidence: null
implementation_status: NotStarted
validation_status: NotRun
release_status: NotAccepted
canonical_spec: specs/<domain>/<feature-name>/spec.md
requirements_version: 1
---

# <功能名称>

L3 或涉及功能的 L4（此时填写 change_level 和根系统任务 ID system_task）。必填元数据、范围、契约、需求与 AC。状态及条件审批字段见[治理](../README.md)。
正式通过时填写 evidence_manifest。批准、验收与发布引用见[证据约定](../../evidence/README.md)。可选 legacy_ids 的内容，未决问题存在时列出影响和决策人。

## 范围与契约

目标与非目标：TBD
适用[系统约束](../../SPEC.md)及条款：TBD
输入、输出、接口、限制、边界与异常：TBD
涉及安全、性能、资源或兼容时补充可测约束。

## 需求

| REQ | 行为 | 优先级 |
|---|---|---|
| <DOMAIN-FEATURE>-REQ-001 | TBD | TBD |

## 验收

| AC | REQ | 条件、操作与可观察结果 |
|---|---|---|
| <DOMAIN-FEATURE>-AC-001 | <DOMAIN-FEATURE>-REQ-001 | TBD |
