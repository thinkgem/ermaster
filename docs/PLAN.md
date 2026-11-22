# DBX ERMaster 插件实施计划

## 目标

在不修改 DBX 主仓库的前提下，以独立插件形式提供：

- 打开、查看、编辑 ERMaster 的 `.erm` 模型文件
- 同一模型导出多种数据库方言的 DDL（字段类型按目标库自动转换）
- 导出 HTML、Excel、SVG、PNG

## 已确认的技术路线

| 决策项 | 结论 |
| --- | --- |
| 引擎实现 | 纯前端 TypeScript 移植，不使用 Java Sidecar |
| 首版范围 | 完整编辑 + 导出 |
| 运行平台 | 桌面端 + Web 端（universal 包） |
| 源码仓库 | 独立仓库 `dbx-plugin-erm`，不进入 `t8y2/dbx` |

参考源码：`/Volumes/Files/code/db/ermasterr`（ERMaster，Eclipse 插件）
参考契约：`/Volumes/Files/code/db/dbx/plugins/README.md`、`docs/content/docs/plugin-development.cn.mdx`

## 沙箱约束（必须遵守）

1. UI 运行在 `sandbox="allow-scripts"` 的 iframe 中，无 Node、无文件系统、无父 DOM。
2. 没有文件类型关联，不能双击 `.erm` 打开，只能在工作台内选择或拖入。
3. 保存必须经 `fileTransfer.beginSave`：桌面端弹原生另存框（可覆盖原文件，无默认目录），Web 端走浏览器下载；**无法静默写回原路径**。
4. `localStorage` 在 opaque origin 下抛错，持久化一律用 `dbxPlugin.storage`。
5. CSP 禁止 `eval`：Vue 必须 runtime-only 构建，禁止运行时模板编译。
6. 不 import DBX 主仓库的任何模块（含其内置 ER 图实现），仅可借鉴技术选型。

## 架构

```
src/
├── bridge/     window.dbxPlugin 封装、能力探测、文件分块读写
├── core/       纯 TS，零 Vue 依赖，Vitest 覆盖
│   ├── model/    图、表、列、索引、关系、序列、分组等领域模型
│   ├── parser/   .erm XML 读取与写回
│   ├── dialect/  类型系统、通用 DDL 生成器、profiles/*.json 方言数据
│   └── export/   ddl / html / excel / svg / png
├── stores/     Pinia：文档、选择集、撤销重做栈
├── views/      画布、对象树、属性面板、导出面板
└── i18n/       zh-CN / en（宿主不翻译插件 UI 文本）
```

核心原则：`core` 是唯一的移植边界，与 UI 完全解耦；将来若需要原生能力，只需替换 `core` 的调用方式为 RPC。

## 里程碑与验收

| 里程碑 | 内容 | 验收标准 | 状态 |
| --- | --- | --- | --- |
| M0 | 插件骨架、宿主桥接、文件通道 | `vite build` 与 `dbx-plugin package` 通过，能选中并读取 `.erm` | 已完成 |
| M1 | 文档模型 + `.erm` 解析/序列化 | `core.erm`（400 表）解析无丢失，解析→写回后与原文件逐字节一致 | 进行中 |
| M2 | 只读对象树 + 属性面板 | 任意表可定位并显示全部列/索引/外键属性 | 未开始 |
| M3 | 画布（Vue Flow + ELK） | 打开即还原原图布局，位置回写 `.erm` | 未开始 |
| M4 | 编辑 + 撤销重做 | 编辑保存后，ERMaster 原版可正常打开且内容一致 | 未开始 |
| M5 | 导出（DDL/HTML/Excel/SVG/PNG） | DDL 与 Java 版基线逐字符一致 | 未开始 |
| M6 | 性能、i18n、主题、打包发布 | 通过 DBX 官方本地验收清单 | 未开始 |

## 一致性回归策略

1. `fixtures/` 保存三份真实样本：`core.erm`、`ai.erm`、`form.erm`。
2. `scripts/dump-dialects` 用 Java 反射遍历 ERMaster 的 `DBManagerFactory`，把类型映射、保留字、方言语法开关导出为 JSON，**机器生成方言数据，不手抄**。
3. `scripts/gen-golden` 调用 ERMaster 的 Ant 任务，对「样本 × 方言」生成 SQL 基线。
4. Vitest 对 TS 生成器与基线做规范化 diff（统一换行与编码）。

## 风险与对策

| 风险 | 对策 |
| --- | --- |
| `.erm` 隐藏字段覆盖不全 | 用标签覆盖率脚本对照 `XMLLoader` 的标签全集 |
| DDL 逐字符不一致 | 基线回归，纳入测试 |
| 400 表画布性能 | 视口裁剪、ELK 布局放入 Worker |
| PNG 中文字体与 SWT 不一致 | 固定字体回退链，允许渲染差异 |
| 无法原地保存 | 界面明确提示「另存为」语义 |

## 进度日志

- 2026-11-22 M0：初始化仓库、`manifest.json`、`dbx-plugin.toml`、Vite + Vue 3 骨架、`bridge/host.ts` 与 `bridge/files.ts`，构建与 `.dbxp` 打包通过。
