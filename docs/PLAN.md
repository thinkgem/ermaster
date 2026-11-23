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
| M1 | 文档模型 + `.erm` 解析/序列化 | 三份样本解析→写回后与原文件逐字节一致 | 已完成 |
| M2 | 只读对象树 + 属性面板 | 任意表可定位并显示全部列/索引/外键属性 | 已完成 |
| M3 | 画布（Vue Flow + ELK） | 打开即还原原图布局，位置回写 `.erm` | 已完成 |
| M4 | 编辑 + 撤销重做 | 编辑保存后，ERMaster 原版可正常打开且内容一致 | 已完成 |
| M5 | 导出（DDL/HTML/Excel/SVG/PNG） | DDL 与 Java 版基线逐字符一致；其余格式可实际导出并打开 | 已完成 |
| M6 | 性能、i18n、主题、打包发布 | 通过 DBX 官方本地验收清单 | 未开始 |

## 一致性回归策略

1. `fixtures/` 保存三份真实样本：`core.erm`、`ai.erm`、`form.erm`。
2. `scripts/dump-dialects.mjs` 调用 `DumpDialects.java`，用 Java 反射遍历 ERMaster 的 `DBManagerFactory`，把类型映射、保留字、方言语法开关导出为 JSON，**机器生成方言数据，不手抄**。
3. `scripts/gen-golden.mjs` 调用 `GenerateGoldenDDL.java`，直接复用 `Persistent`、`ChangeSettingsCommand` 与 `DDLCreator`，对「样本 × 方言」生成 SQL 基线。
4. Vitest 对 TS 生成器与 UTF-8/LF 基线做逐字符比较，不修剪尾部空行，也不做换行归一化。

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
- 2026-11-22 M1：手写 XML 解析/序列化，保留原始缩进与空容器形态；转义规则对齐 `PersistentXmlImpl`；三份样本逐字节 round-trip 一致（7 个测试）。
- 2026-11-22 M2：领域投影（词典继承、外键列多级继承、列分组展开、索引/关系解析）+ Pinia store + 对象树/详情面板；core.erm 实测 36 表 / 642 列 / 132 索引 / 264 词典 / 28 关系；16 个测试全绿，浏览器冒烟通过（`?sample=core` 仅 dev 可用）。
  - 关键修正：表内 `<column_group>id</column_group>` 是全局列分组引用，必须在投影时展开，否则出现空名列。
  - 注意：展开列是分组列的浅拷贝，`source` 指向分组定义节点，M4 编辑时需按共享语义处理。
- 2026-11-22 M3：Vue Flow 画布按原始坐标、尺寸和颜色还原表/视图/备注，显示列及 PK/FK；关系支持绝对/相对折点，拖动批量取整回写 `x/y` 并标记未保存；ELK 在 Worker 中执行，自动布局后按模型边界适配整图。
  - 坐标回归：真实 `core.erm` 拖动首表后逐行比较，仅目标节点的 `<x>`、`<y>` 两行变化；坐标无实际变化时仍逐字节一致。
  - 验证结果：19 个测试、类型检查、生产构建和 universal `.dbxp` 打包通过；本机 Chrome 实测 37 节点（36 表 + 1 备注）/ 28 关系，拖拽、自动布局、详情切换正常，控制台无错误。
- 2026-11-22 方言数据：`pnpm dialects:dump` 使用 JDK 17+ 反射遍历 `DBManagerFactory`，生成 12 份方言 profiles 和索引；包含标准类型到方言别名、别名/长度/小数位反查、保留字、7 项 DDL 支持开关及连接元数据。
  - 运行依赖参考仓库的 `bin/`、`resources/`、`lib/` 和 Eclipse 插件类型；macOS 默认探测 DBeaver 插件目录，也可用 `ERMASTER_ECLIPSE_PLUGINS` 指定。
  - 33 个测试与类型检查通过；连续两次导出所有 JSON 的 SHA-256 校验和一致。
- 2026-11-22 M4：新增通用 XML 属性编辑器，覆盖表、列、索引、视图、词典、关系、序列、备注和全局列分组；缺失字段按 ERMaster 顺序插入，可空数值清空写回 `null`。
  - Pinia 以完整 XML 前后快照实现 50 条命令历史，支持工具栏按钮、Cmd/Ctrl+Z、Shift+Cmd/Ctrl+Z 与 Ctrl+Y；撤销回保存基线时自动清除未保存标记，拖动一批节点只占一条历史。
  - 表内展开的共享列与分组内列均直接修改全局 source，所有引用表同步更新；词典/外键继承的类型在列面板中锁定，关系与标识字段不直接伪造。
  - 范围边界：本阶段覆盖既有对象及嵌套属性编辑，不包含表、列、关系等对象的新增、删除和排序命令。
  - 最终验证：39 个测试、类型检查、生产构建和 universal `.dbxp` 打包通过；真实 `core.erm` 的表/列编辑与撤销重做、`form.erm` 的共享分组编辑及共享提示均通过本机 Chrome 验证，控制台无错误。
  - 外部兼容边界：未启动 ERMaster 桌面应用做打开验收；当前证据为保真 XML 回归与真实样本交互，原版应用兼容性留待 M6 发布验收。
- 2026-11-22 M5 Java 基线：`pnpm golden:generate` 直接调用 ERMaster 原版模型加载、数据库设置切换与 DDL 创建链，生成 `core.erm`、`ai.erm`、`form.erm` × 12 方言共 36 份 SQL。
  - 基线位于 `fixtures/golden/ddl/<样本>/<方言>.sql`，`index.json` 记录字节数和 SHA-256；全部使用 UTF-8、LF 且非空，保留各样本原有 DDL 导出开关。
  - 每个「样本 × 方言」组合重新加载模型，避免数据库设置与排序污染；连续两次生成的 36 文件聚合 SHA-256 均为 `dc3c54bb4ec7302126a5fc3b3edc4ce054a66cc8afaa83acc81c6576869e887d`。
  - 当前仅完成 Java 对照基线，TypeScript DDL 与 HTML、Excel、SVG、PNG 导出尚未实现。
- 2026-11-22 M5 TypeScript DDL 核心：实现纯 TypeScript、UI 无关的 12 方言 DDL 生成器，并扩展领域投影以提供完整类型数据、组合唯一键、序列参数、表属性与正确的关系方向。
  - 通用生成器对齐 Java 的 DDL 开关、表及关系排序、递归 Drop、索引、外键、视图、序列、注释和精确空行；MySQL、Oracle、SQLServer、SQLServer 2008、PostgreSQL、H2、SQLite 按原版覆盖方言行为。
  - PostgreSQL 表属性转换保留原版语义：非 PostgreSQL 文档切换方言时使用 `PostgresTableProperties` 的 `WITHOUT OIDS` 默认值，PostgreSQL 原文档保留 XML 显式设置。
  - `3 fixtures × 12 dialects = 36` 组 SQL 全部与 Java 基线逐字符一致；完整 75 项测试、类型检查、生产构建及 universal `.dbxp` 打包通过。
- 2026-11-22 M5 DDL 导出面板：工具栏新增导出对话框，可选择 12 种目标方言并沿用模型内的 DDL 开关，经 `fileTransfer.beginSave` 输出 UTF-8 SQL；导出另存文件不改变 `.erm` 的保存基线。
  - 新增宿主分块写入与取消保存回归；完整 77 项测试、类型检查、生产构建及 universal `.dbxp` 打包通过。
  - 本机 Chrome 验证对话框、PostgreSQL 切换和实际下载，控制台无错误；下载的 `core.sql` 与 Java PostgreSQL 基线逐字节一致，SHA-256 均为 `eda0737430988e6598d838e97e589327a1ab210e1b7071d43959d6748f333c74`。下一步实现 HTML、Excel、SVG、PNG 导出。
- 2026-11-23 M5 其他导出：新增纯 TypeScript 导出器，HTML 为单文件自包含报告，覆盖表、列、索引、组合唯一键、关系、视图、序列、词典和共享列分组；Excel 用无第三方依赖的最小 OOXML + ZIP 生成真实 `.xlsx`；SVG 直接读取模型原始坐标、尺寸、颜色和关系折点渲染原生矢量元素；PNG 由 SVG 在本地经 Canvas 以 2 倍清晰度栅格化。
  - `bridge/files.ts` 抽出 `saveBinaryFile`，文本与二进制导出共用 `fileTransfer.beginSave` 分块写入；导出面板统一支持 DDL、HTML、XLSX、SVG、PNG，导出文件不改变 `.erm` 保存基线。
  - 回归覆盖 HTML 转义与内容完整性、XLSX ZIP/inlineStr/公式安全、CRC32 标准向量、SVG 几何与禁用 `foreignObject`、宿主二进制分块保存；完整 82 项测试、类型检查、生产构建及 universal `.dbxp` 打包通过。
  - 本机 Chrome 通过真实 UI 完成五种格式导出，状态栏依次显示 `已导出 core.sql / core.html / core.xlsx / core.svg / core.png`，导出对话框每次成功后关闭，控制台无错误；本地生成的 `core.xlsx` 通过 `unzip -t` 校验，`core.html` 与 `core.svg` 文件类型识别正常。
- 2026-11-23 Java 版体验对齐：主工作区调整为工具栏与纯画布，对象树、对象详情、表、字段和 ERM 设置统一使用弹窗；表与字段使用本地草稿并一次提交，取消不修改文档，撤销一次恢复完整修改。
  - 选择与编辑：表、视图、备注、关系、序列、词典、共享列分组和字段均使用稳定 id 选择，历史记录保存前后选择；支持普通字段新增与删除，有关系依赖时阻止危险删除，共享分组列仍只编辑全局定义。
  - 表与字段：表弹窗提供属性、描述、组合唯一键、约束、索引、高级六页签；字段弹窗对齐 Java Basic / Detail 布局，类型及所有单选下拉支持输入过滤。词典可搜索并快速填入，保留绑定时可同步修改原词典及所有引用，取消绑定时新建词典且只换绑当前字段；外键类型和 TypeData 保持只读。
  - 画布与设置：默认缩放为 100%，不自动适应整图；表头显示逻辑名与物理名，字段完整显示逻辑名、物理名、类型和 PK/RK/FK/NN/U 标记，支持字段选择与双击编辑，内容不再被原始高度裁剪。双击表打开表编辑，双击空白画布通过捕获阶段处理打开 ERM 设置，并禁用 Vue Flow 默认双击缩放；设置覆盖页面大小、数据库及 DDL/Excel 导出项。
  - Excel：每表一张工作表，包含表信息、13 列字段区、外键、索引和组合唯一键；另生成 `List of sheets` 目录及按需附加的关系、视图、序列、词典、共享列分组工作表。工作表名称清理非法字符、限制 31 字符并去重，所有单元格使用 `inlineStr`，不生成公式。
  - DDL：导出面板支持过滤、多选和按勾选顺序逐个另存 `<模型名>.<方言id>.sql`，取消或失败停止后续并报告进度；选择结果优先经 `dbxPlugin.storage` 持久化，无宿主时使用模块级会话记忆，不使用 `localStorage`，不打 ZIP、不写死目录。原单数据库 `<模型名>.sql` 导出行为保持不变。
  - 自动回归：9 个测试文件、95 项测试全部通过，其中 36 项 DDL 测试继续逐字符验证 `3 fixtures × 12 dialects` Java 基线；`pnpm typecheck`、`pnpm build` 与 `@dbx-app/plugin-cli@0.1.10` universal 打包通过。
  - 真实浏览器：本机 Chrome 实测 `core.erm` 的默认 100%、完整字段显示、字段选择/编辑、词典搜索填入与解绑、可搜索类型、六页签表编辑、字段新增/删除、对象树/详情弹窗、空白双击设置均通过，控制台无错误。
  - 真实导出：PostgreSQL、Oracle 按选择顺序保存，重开面板保留选择，两份下载 SQL 分别与 Java 基线逐字一致；真实下载的 `core.xlsx` 经 openpyxl 校验为 40 张工作表（目录 1、逐表 36、辅助表 3），逐表均为 13 个字段列且公式数为 0；`form.erm` 同样通过默认缩放、完整显示与纯画布检查。
- 2026-11-23 关系与共享组维护：新增关系创建/编辑命令，维护父表、子表、引用、基数及参照动作；结构变化时重绑外键，普通属性修改保留既有外键元素，画布关系线支持双击编辑。
  - 表草稿改为普通字段与组引用组成的有序条目，支持添加/移除组引用，移除表内引用不会删除全局组；双击画布组字段或表内组字段进入组管理，可维护组名及字段的新增、删除、编辑。
  - 画布、表编辑和组管理均支持原生 HTML5 拖拽排序，共享组始终作为不可拆分的整体移动；表内嵌套组修改随表保存一次提交，独立组修改同步到所有引用表，均支持单步撤销。
  - 画布表最大宽度收紧为 320px，圆角调整为 7px，标题和字段统一按“逻辑名 / 物理名”单行显示；尺寸计算仅影响视觉布局，不改写 XML 中保存的节点宽高。
  - 自动回归：11 个测试文件、104 项测试全部通过，其中 36 项 DDL 测试继续逐字符验证 `3 fixtures × 12 dialects` Java 基线；`pnpm typecheck` 与 `pnpm build` 通过。
  - 真实 Chrome：使用 `ai.erm` 验证紧凑画布、普通字段与整组拖拽、表内组引用移除/重新添加/整组排序、组字段新增/编辑/删除/排序、关系新增/撤销及关系线双击编辑；各操作保存后可重开确认并能单步撤销，最终控制台无错误。
