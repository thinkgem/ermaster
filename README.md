## 简介

[ERMaster](https://github.com/thinkgem/ermaster) 是一个 ER 数据库模型设计器，可在 [DBX](https://github.com/t8y2/dbx) 中查看和编辑 ERMaster `.erm` 数据库模型，并把模型导出成多种数据库方言的 DDL、模型报告、Excel 工作簿和图片。项目基于 Vue 3 + TypeScript，插件 UI 运行在 DBX 提供的沙箱 iframe 中；构建产物也可以脱离宿主，作为静态网页直接部署。

## 功能特性

- **ER 图编辑**：在画布上新建、拖动和调整表、视图、字段组、备注及关系；支持 ELK 自动布局、对象树导航、详情面板和各类编辑对话框。
- **撤销/重做与复制粘贴**：`Ctrl/Cmd+Z` 撤销、`Ctrl/Cmd+Y`（或 `Shift+Ctrl/Cmd+Z`）重做、`Ctrl/Cmd+A/C/V/D` 全选、复制、粘贴和复制节点；`Delete/Backspace` 删除选中对象或关系。
- **.erm 保真读写**：解析时保留完整 XML 树，未识别的标签和顺序在写回时原样输出，避免编辑后丢失模型中尚未支持的数据。
- **12 种数据库方言 DDL**：MySQL、Oracle、SQL Server、SQL Server 2008、PostgreSQL、DB2、H2、MS Access、HSQLDB、SQLite、Informix、StandardSQL。方言配置由 ERMaster 原版 Java 类生成，浏览器端不依赖 Java。
- **多格式导出**：DDL（`.sql`）、HTML 模型报告、Excel（`.xlsx`）、SVG 矢量图和 PNG 位图，可一次勾选多个格式串行导出。
- **工程模式**：以目录为单位管理多个 `.erm` 文件，支持最近工程、工程内新建/另存为、非 `.erm` 文件预览，以及导出结果按方言分目录直接写入工程。
- **宿主集成**：通过 `window.dbxPlugin` 桥接宿主的文件读写、目录授权、存储、主题与语言，不直接访问父页面 DOM 或 Node 文件系统。
- **静态查阅模式**：无宿主时可通过 `?file=xxx.erm` 直接打开服务器上 `files/` 目录内的模型（只读查阅）。
- **中英双语与明暗主题**：界面语言跟随宿主，主题可手动切换并在宿主存储或 `localStorage` 中记忆。

## 技术栈

| 领域       | 选型                                   |
| ---------- | -------------------------------------- |
| 界面       | Vue 3、Vue Flow、ELKjs 自动布局        |
| 状态与类型 | Pinia、TypeScript                      |
| 构建       | Vite、pnpm                             |
| XML 处理   | fast-xml-parser，自研保真解析/序列化层 |
| 测试与规范 | Vitest、vue-tsc、oxlint、oxfmt         |

## 目录结构

```text
src/
  App.vue                 主界面：工具栏、侧边栏、画布与对话框调度
  main.ts                 应用入口
  bridge/                 DBX 宿主 API 封装（文件、工程、存储、主题）
  stores/diagram.ts       模型状态、编辑操作、文件读写与导出流程
  core/
    parser/               .erm 文档封装（保真 XML + 领域投影）
    xml/                  XML 解析、转义与序列化
    model/                领域模型、编辑器草稿、投影与关系布局
    dialect/              方言 profile 与 DDL 生成
    export/               DDL、HTML、Excel、SVG、PNG 导出实现
  views/                  画布、面板、对话框等 UI 组件
  static-file.ts          静态部署下的 ?file= 路径校验
tests/                    Vitest 单元测试
fixtures/                 .erm 样例与各方言 DDL golden 文件
scripts/                  构建、打包及 golden/profile 生成脚本
manifest.json             DBX 插件清单
dbx-plugin.toml           插件打包配置
```

## 本地开发

需要 Node.js 与 pnpm。

```bash
pnpm install
pnpm dev            # Vite 开发服务器
pnpm typecheck      # 类型检查
pnpm test           # 运行单元测试
pnpm build          # 构建到 dist/
```

其他常用命令：

```bash
pnpm test:watch        # 监听模式测试
pnpm lint:format       # oxlint + oxfmt 格式化
pnpm plugin:dev        # dbx-plugin dev 模式（端口 5190）
pnpm plugin:package    # 打包插件到 dist-release/
```

## 在 DBX 中使用

通过 DBX 插件商店安装即可，无需自行构建或打包：

1. 打开 DBX，点击顶部工具栏的 **插件中心**。
2. 在商店中搜索 **ERMaster**（插件 ID：`com.jeesite.erm`，发布者：`jeesite`）。
3. 点击安装；DBX 会自动完成插件包的签名校验与安装。
4. 安装完成后，在左侧插件面板打开 **ERMaster 建模 / ER 模型**，即可查看和编辑 `.erm` 模型。

## AI 维护 ER 模型

可配合 [JeeSite Skills](https://gitee.com/thinkgem/skills/) 使用 AI 助手直接维护 `.erm` 文件。启用 `erm-tools` skill 后，可使用以下提示词让 AI 编辑 ER 模型：

```text
Use erm-tools skills, 建表、修改表、建索引、外键等，编辑 ER 模型。
```

AI 可完成建表、修改表、建索引、设置外键等操作，修改结果仍保存为 ERMaster 原生 `.erm` 格式，可由本插件继续查看、编辑和导出。

后续计划通过 DBX AI 框架调用 `erm-tools` skill，自动完成上述 ER 模型编辑操作。

## 静态部署

`dist/` 使用相对资源路径，可整体复制到任意静态服务器。把要展示的 `.erm` 文件放在同级 `files/` 目录下，然后访问：

```text
index.html?file=test.erm
```

静态模式为只读查阅：默认折叠对象树并在加载后自动适应整图；`?file=` 仅允许 `files/` 目录内安全的 `.erm` 相对路径。

## 特别鸣谢

- **DBX**：提供插件宿主、沙箱 iframe、Host API 以及插件中心/商店分发能力。本插件的 `.erm` 文件读写、工程目录授权、主题和语言切换均基于 DBX 提供的接口实现。<https://github.com/t8y2/dbx>
- **ERMaster**：感谢 ERMaster 原作者与维护团队。本项目是参照 ERMaster Java 版构建的 Web / DBX 实现，沿用了它的 `.erm` 模型格式、建模交互与多方言 DDL 导出语义；`src/core/dialect/profiles/` 中的 12 种方言配置由 `scripts/DumpDialects.java` 从 ERMaster 原版 Java 类中提取生成，`fixtures/golden/ddl/` 中的 DDL 基线由 `scripts/GenerateGoldenDDL.java` 调用 ERMaster 原版导出链生成，用于校准浏览器端输出与 Java 版一致。<https://sourceforge.net/projects/ermaster/> · <https://github.com/thinkgem/ermasterr>
- **开源社区**：感谢 Vue、Vue Flow、ELKjs、fast-xml-parser、Vite、Vitest 等项目，让这套建模与导出能力可以在浏览器中运行。

## 关于 JeeSite

如果你在做企业或政务信息化项目，推荐关注 [JeeSite 快速开发平台](https://www.jeesite.com/)——基于 Spring Boot / Spring Cloud、MyBatis 与 Vue3 的 Java 低代码开发平台，支持在线建模、代码生成、功能权限与数据权限、多租户和微服务，并提供 AI 智能体对话、RAG 知识库与 AI 辅助开发规范。社区版基于 Apache License 2.0 开源，永久免费。

- 官网：<https://www.jeesite.com/>
- 在线体验：<https://vue.jeesite.com>
- 在线文档：<https://www.jeesite.com/docs/>
- 源码下载：<https://gitee.com/thinkgem/jeesite5>

JeeSite 的数据库使用 ERMaster 建模，其每个模块都有对应的 ER 关系图模型；一处设计即可导出多方言 DDL、ER 关系图、Excel 和图片，非常实用。

## 许可证

本项目采用 **GNU General Public License v3.0 only**（GPL-3.0-only）开源，完整条款见 [LICENSE](LICENSE)。
