/**
 * SPDX-License-Identifier: GPL-3.0-only
 * SPDX-FileCopyrightText: 2026-Now https://jeesite.com | ThinkGem
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, version 3 of the License only.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see https://www.gnu.org/licenses/
 *
 * IMPORTANT: Under Section 4 and 5 of the GPL-3.0 License, 
 * this copyright and license notice must be preserved in all copies 
 * or substantial portions of the Software.
 */

/** 自包含 HTML 模型报告：不依赖外部 CSS、脚本、图片或多文件目录。 */
import type { ColumnModel, DiagramModel, TableModel } from '../model/types'

/** HTML 导出选项 */
export interface HtmlExportOptions {
  title?: string
  locale?: 'zh-CN' | 'en'
}

/** HTML 文本与属性统一转义，模型内容不能注入标签或事件 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char]!,
  )
}

/** 数据表列级显示选项 */
interface DataTableOptions {
  /** 不允许换行的列索引：物理名、类型、长度等结构化字段 */
  nowrapColumns?: number[]
  /** 最多显示 3 行、超出滚动的列索引：说明列 */
  clampColumns?: number[]
  /** 列最小宽度，避免逻辑名、说明被不换行列挤压到只剩几个字 */
  minWidths?: Record<number, string>
}

/** 生成通用数据表，所有单元格都按纯文本转义；不换行列超宽时由表格容器横向滚动 */
function dataTable(headers: string[], rows: (string | number)[][], options: DataTableOptions = {}): string {
  const nowrapColumns = options.nowrapColumns ?? []
  const clampColumns = options.clampColumns ?? []
  const minWidths = options.minWidths ?? {}
  const head = headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('')
  const renderCell = (cell: string | number, index: number): string => {
    const classes: string[] = []
    if (nowrapColumns.includes(index)) classes.push('nowrap')
    // 列最小宽度用内联样式，宽度值仅来自代码内常量
    const style = minWidths[index] ? ` style="min-width:${minWidths[index]}"` : ''
    // 说明列包一层容器，用 max-height 限制为 3 行，超出在单元格内滚动
    if (clampColumns.includes(index)) {
      return `<td class="${[...classes, 'clamp'].join(' ')}"${style}><div class="clamp-inner">${escapeHtml(cell)}</div></td>`
    }
    return `<td${classes.length ? ` class="${classes.join(' ')}"` : ''}${style}>${escapeHtml(cell)}</td>`
  }
  const body = rows.map((row) => `<tr>${row.map(renderCell).join('')}</tr>`).join('')
  return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${headers.length}" class="empty">—</td></tr>`}</tbody></table></div>`
}

/** 生成布尔值标记 */
function mark(value: boolean): string {
  return value ? '✓' : ''
}

/** 列的主键、外键与唯一键标记 */
function columnKeys(column: ColumnModel): string {
  return [column.primaryKey ? 'PK' : '', column.foreignKey ? 'FK' : '', column.uniqueKey ? 'UQ' : '']
    .filter(Boolean)
    .join(', ')
}

/** 列明细的公共行数据 */
function columnRows(columns: ColumnModel[]): (string | number)[][] {
  return columns
    .map((column) => [
      column.physicalName,
      column.logicalName,
      column.type,
      columnKeys(column),
      mark(column.notNull),
      mark(column.autoIncrement),
      column.defaultValue,
      column.uniqueKeyName,
      column.description,
    ])
    .map((row) => row.map(String))
}

/** 列明细表头 */
function columnHeaders(zh: boolean): string[] {
  return zh
    ? ['物理名', '逻辑名', '类型', '键', '非空', '自动增量', '默认值', '唯一键名', '说明']
    : [
        'Physical name',
        'Logical name',
        'Type',
        'Keys',
        'Not null',
        'Auto increment',
        'Default',
        'Unique key',
        'Description',
      ]
}

/** 逻辑名列最小宽度：约 8 个汉字，避免被不换行列挤压后三两个字就折行 */
const LOGICAL_MIN_WIDTH = '8em'

/** 说明列最小宽度：保证 3 行滚动区域有足够的横向空间 */
const DESCRIPTION_MIN_WIDTH = '14em'

/**
 * 列明细列级显示规则：
 * 物理名、类型、键、非空、自动增量、默认值、唯一键名不换行；
 * 逻辑名允许换行，但保证至少约 8 个汉字的宽度；
 * 说明最多显示 3 行，超出滚动。
 */
const COLUMN_TABLE_OPTIONS: DataTableOptions = {
  nowrapColumns: [0, 2, 3, 4, 5, 6, 7],
  clampColumns: [8],
  minWidths: { 1: LOGICAL_MIN_WIDTH, 8: DESCRIPTION_MIN_WIDTH },
}

/** 渲染一张表的列、索引和组合唯一键 */
function renderTable(table: TableModel, index: number, zh: boolean): string {
  const title = table.physicalName || table.logicalName || `(table ${index + 1})`
  const indexes = table.indexes.map((item) => [
    item.name,
    item.type,
    mark(!item.nonUnique),
    mark(item.fullText),
    item.columns.map((column) => `${column.columnName}${column.desc ? ' DESC' : ' ASC'}`).join(', '),
    item.description,
  ])
  const uniqueKeys = table.complexUniqueKeys.map((key) => [
    key.uniqueKeyName,
    key.columnIds.map((id) => table.columns.find((column) => column.id === id)?.physicalName ?? id).join(', '),
  ])
  return `<section class="object" id="table-${index}">
<h2><a href="#tables">↑</a> <span class="nowrap">${escapeHtml(title)}</span>${table.logicalName && table.logicalName !== title ? ` <small>${escapeHtml(table.logicalName)}</small>` : ''}</h2>
<p class="meta">${escapeHtml(zh ? '模式' : 'Schema')}: ${escapeHtml(table.schema || '—')} · ${escapeHtml(zh ? '约束' : 'Constraint')}: ${escapeHtml(table.constraint || '—')}</p>
${table.description ? `<p class="description">${escapeHtml(table.description)}</p>` : ''}
<h3>${escapeHtml(zh ? `列（${table.columns.length}）` : `Columns (${table.columns.length})`)}</h3>
${dataTable(columnHeaders(zh), columnRows(table.columns), COLUMN_TABLE_OPTIONS)}
<h3>${escapeHtml(zh ? `索引（${table.indexes.length}）` : `Indexes (${table.indexes.length})`)}</h3>
${dataTable(zh ? ['名称', '类型', '唯一', '全文', '列', '说明'] : ['Name', 'Type', 'Unique', 'Full text', 'Columns', 'Description'], indexes, { clampColumns: [5], minWidths: { 5: DESCRIPTION_MIN_WIDTH } })}
${uniqueKeys.length ? `<h3>${escapeHtml(zh ? '组合唯一键' : 'Composite unique keys')}</h3>${dataTable(zh ? ['名称', '列'] : ['Name', 'Columns'], uniqueKeys)}` : ''}
</section>`
}

/**
 * 生成完整 HTML 报告。
 * 内容覆盖表、列、索引、组合唯一键、关系、视图、序列、词典与共享列分组。
 */
export function generateHtml(model: DiagramModel, options: HtmlExportOptions = {}): string {
  const zh = options.locale !== 'en'
  const title = options.title || 'ERMaster'
  const labels = zh
    ? {
        tables: '表',
        relations: '关系',
        views: '视图',
        sequences: '序列',
        words: '词典',
        groups: '列分组',
        summary: '对象列表',
      }
    : {
        tables: 'Tables',
        relations: 'Relations',
        views: 'Views',
        sequences: 'Sequences',
        words: 'Dictionary',
        groups: 'Column groups',
        summary: 'Diagram overview',
      }
  const overviewHtml = model.tables
    .map(
      (table, index) =>
        `<tr><td class="nowrap"><a href="#table-${index}">${escapeHtml(table.physicalName)}</a></td><td style="min-width:${LOGICAL_MIN_WIDTH}">${escapeHtml(table.logicalName)}</td><td>${escapeHtml(table.schema)}</td><td>${table.columns.length}</td><td>${table.indexes.length}</td><td class="clamp" style="min-width:${DESCRIPTION_MIN_WIDTH}"><div class="clamp-inner">${escapeHtml(table.description)}</div></td></tr>`,
    )
    .join('')
  const relations = model.relations.map((relation) => [
    relation.name,
    relation.sourceTable,
    relation.referencedColumn,
    relation.targetTable,
    relation.parentCardinality,
    relation.childCardinality,
    relation.onDeleteAction,
    relation.onUpdateAction,
    mark(relation.referenceForPk),
  ])
  const sequences = model.sequences.map((sequence) => [
    sequence.name,
    sequence.schema,
    sequence.dataType,
    sequence.start,
    sequence.increment,
    sequence.minValue,
    sequence.maxValue,
    sequence.cache,
    mark(sequence.cycle),
    mark(sequence.order),
    sequence.description,
  ])
  const words = model.words.map((word) => [
    word.physicalName,
    word.logicalName,
    word.type,
    word.length,
    word.decimal,
    word.description,
  ])

  const viewSections = model.views
    .map(
      (view, index) => `<section class="object" id="view-${index}">
<h2><span class="nowrap">${escapeHtml(view.physicalName || view.logicalName)}</span>${view.logicalName ? ` <small>${escapeHtml(view.logicalName)}</small>` : ''}</h2>
<p class="meta">${escapeHtml(zh ? '模式' : 'Schema')}: ${escapeHtml(view.schema || '—')}</p>
${view.description ? `<p class="description">${escapeHtml(view.description)}</p>` : ''}
${dataTable(columnHeaders(zh), columnRows(view.columns), COLUMN_TABLE_OPTIONS)}
<h3>SQL</h3><pre>${escapeHtml(view.sql)}</pre>
</section>`,
    )
    .join('\n')
  const groupSections = model.columnGroups
    .map(
      (group) =>
        `<section class="object"><h3>${escapeHtml(group.groupName)}</h3>${dataTable(columnHeaders(zh), columnRows(group.columns), COLUMN_TABLE_OPTIONS)}</section>`,
    )
    .join('\n')

  return `<!doctype html>
<html lang="${zh ? 'zh-CN' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="DBX ERMaster">
<title>${escapeHtml(title)} - ERMaster</title>
<style>
:root{color-scheme:light;--ink:#1f2937;--muted:#667085;--line:#d8dee8;--head:#eef3f8;--accent:#245d92}*{box-sizing:border-box}body{margin:0;color:var(--ink);background:#fff;font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}header,main,footer{max-width:1440px;margin:auto;padding:20px 28px}header{border-bottom:1px solid var(--line);background:#f8fafc}h1{margin:0 0 6px;font-size:26px}h2{margin:0 0 10px;font-size:21px}h2 small{color:var(--muted);font-size:15px;font-weight:400}h3{margin:22px 0 8px;font-size:16px}.meta,.empty{color:var(--muted)}.description,td,pre{white-space:pre-wrap;overflow-wrap:anywhere}td.nowrap,.nowrap{white-space:nowrap;overflow-wrap:normal}.clamp-inner{max-height:calc(1.55em * 3);overflow-y:auto;white-space:pre-wrap;overflow-wrap:anywhere}nav{display:flex;flex-wrap:wrap;gap:8px 18px;margin:14px 0 0}nav a{font-weight:600}.stats{color:var(--muted)}.table-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:6px}table{width:100%;border-collapse:collapse;font-size:13px}th,td{padding:7px 9px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{background:var(--head);font-weight:650;white-space:nowrap}tr:last-child td{border-bottom:0}tbody tr:nth-child(even){background:#fafbfc}.object{margin:0 0 34px;padding:20px;border:1px solid var(--line);border-radius:8px;scroll-margin-top:16px}pre{overflow:auto;margin:0;padding:14px;border-radius:6px;background:#101828;color:#e4e7ec;font:12px/1.55 ui-monospace,SFMono-Regular,Consolas,monospace}footer{border-top:1px solid var(--line);color:var(--muted);font-size:12px}@media(max-width:700px){header,main,footer{padding:16px}.object{padding:14px}th,td{padding:6px}}@media print{body{font-size:11px}nav{display:none}.object{break-inside:avoid;border:0;padding:10px 0}.table-wrap{overflow:visible}.clamp-inner{max-height:none;overflow:visible}header,main,footer{max-width:none;padding:10px}a{color:inherit}}
</style>
</head>
<body>
<header><h1>${escapeHtml(title)}</h1><div class="stats">${escapeHtml(model.database)} · ${model.tables.length} ${escapeHtml(labels.tables)} · ${model.relations.length} ${escapeHtml(labels.relations)}</div>
<nav><a href="#tables">${escapeHtml(labels.tables)} (${model.tables.length})</a><a href="#relations">${escapeHtml(labels.relations)} (${model.relations.length})</a><a href="#views">${escapeHtml(labels.views)} (${model.views.length})</a><a href="#sequences">${escapeHtml(labels.sequences)} (${model.sequences.length})</a><a href="#words">${escapeHtml(labels.words)} (${model.words.length})</a><a href="#groups">${escapeHtml(labels.groups)} (${model.columnGroups.length})</a></nav></header>
<main>
<section id="tables"><h2>${escapeHtml(labels.summary)}</h2>
<div class="table-wrap" style="margin-bottom: 34px;"><table><thead><tr>${(zh ? ['物理名', '逻辑名', '模式', '列数', '索引数', '说明'] : ['Physical name', 'Logical name', 'Schema', 'Columns', 'Indexes', 'Description']).map((header) => `<th>${escapeHtml(header)}</th>`).join('')}</tr></thead><tbody>${overviewHtml}</tbody></table></div></section>
${model.tables.map((table, index) => renderTable(table, index, zh)).join('\n')}
<section id="relations"><h2>${escapeHtml(labels.relations)}</h2>${dataTable(zh ? ['名称', '父表', '被引用列', '子表', '父侧基数', '子侧基数', 'ON DELETE', 'ON UPDATE', '引用主键'] : ['Name', 'Parent table', 'Referenced column', 'Child table', 'Parent cardinality', 'Child cardinality', 'ON DELETE', 'ON UPDATE', 'References PK'], relations)}</section>
<section id="views"><h2>${escapeHtml(labels.views)}</h2>${viewSections || `<p class="empty">—</p>`}</section>
<section id="sequences"><h2>${escapeHtml(labels.sequences)}</h2>${dataTable(zh ? ['名称', '模式', '类型', '开始', '增量', '最小值', '最大值', '缓存', '循环', '有序', '说明'] : ['Name', 'Schema', 'Type', 'Start', 'Increment', 'Min', 'Max', 'Cache', 'Cycle', 'Order', 'Description'], sequences, { clampColumns: [10], minWidths: { 10: DESCRIPTION_MIN_WIDTH } })}</section>
<section id="words"><h2>${escapeHtml(labels.words)}</h2>${dataTable(zh ? ['物理名', '逻辑名', '类型', '长度', '小数位', '说明'] : ['Physical name', 'Logical name', 'Type', 'Length', 'Scale', 'Description'], words, { nowrapColumns: [0, 2, 3, 4], clampColumns: [5], minWidths: { 1: LOGICAL_MIN_WIDTH, 5: DESCRIPTION_MIN_WIDTH } })}</section>
<section id="groups"><h2>${escapeHtml(labels.groups)}</h2>${groupSections || `<p class="empty">—</p>`}</section>
</main>
<footer>${escapeHtml(zh ? '本地生成的自包含模型报告' : 'Self-contained report generated locally')} Powered By ERMaster · <a href="https://jeesite.com">JeeSite</a></footer>
</body>
</html>
`
}
