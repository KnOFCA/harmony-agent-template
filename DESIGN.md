# 系统设计

## 1. 架构基线

需求来源为 [SPEC](SPEC.md) 与功能规格。实现采用 HarmonyOS Stage 模型、ArkTS / ArkUI，构建使用 DevEco Studio 的 SDK、JBR、Node、OHPM、Hvigor；具体版本及配置见 [工具链](docs/TOOLCHAIN.md)。

## 2. 目录与职责

| 路径 | 职责 |
|---|---|
| specs/product | 产品行为规格 |
| specs/engineering | 构建、测试、部署等工程能力规格 |
| specs/process | 通用协作、交付流程规格 |
| src | 根据批准规格创建的应用工程 |
| tests | 根据 AC 创建的实现测试 |
| tools | 版本化治理及验证工具 |
| evidence | 实际运行的版本、结果与哈希 |
| build | 忽略入库的构建产物与临时验证数据 |

## 3. 模块、接口与数据流

TBD：以实际需求决定模块边界、接口实现、失败处理及持久化方案，不预设业务实体。

## 4. 决策

所有正式决策单独记录于 [ADR](docs/adr/README.md)，此处只引用。
