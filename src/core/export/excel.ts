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

/** 真实 XLSX 导出：使用最小 OOXML 工作簿与 ZIP 包，不依赖 Excel 模板或第三方库。 */
import type { ColumnModel, DiagramModel } from '../model/types'
import { createZip, type ZipEntry } from './zip'

/** Excel 导出选项 */
export interface ExcelExportOptions {
  title?: string
  locale?: 'zh-CN' | 'en'
  /** 工作表名称是否优先使用逻辑名，默认与 ERMaster 设置一致 */
  useLogicalName?: boolean
}

type CellValue = string | number
type RowStyle = 'plain' | 'label' | 'header'

/** 一行单元格及其展示样式；zebra 只用于数据区的隔行底色 */
interface SheetRow {
  cells: CellValue[]
  style?: RowStyle
  zebra?: boolean
}

/** 一张工作表及其冻结、筛选区域 */
interface SheetData {
  name: string
  rows: SheetRow[]
  freezeRows?: number
  filterRow?: number
  filterEndRow?: number
}

const encoder = new TextEncoder()
const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'

/** 删除 XML 1.0 不允许的控制字符和孤立代理项 */
function sanitizeXml(value: unknown): string {
  let result = ''
  for (const char of String(value ?? '')) {
    const code = char.codePointAt(0)!
    if (
      code === 0x09 ||
      code === 0x0a ||
      code === 0x0d ||
      (code >= 0x20 && code <= 0xd7ff) ||
      (code >= 0xe000 && code <= 0xfffd) ||
      (code >= 0x10000 && code <= 0x10ffff)
    )
      result += char
  }
  return result
}

/** 转义工作表文本和属性 */
function xml(value: unknown): string {
  return sanitizeXml(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&apos;',
      })[char]!,
  )
}

/** 布尔字段在 Excel 中使用简洁的 Y 标记 */
function mark(value: boolean): string {
  return value ? 'Y' : ''
}

/** 按 Java 逐表模板顺序输出一列的完整属性 */
function columnCells(column: ColumnModel, prefix: CellValue[] = []): CellValue[] {
  return [
    ...prefix,
    column.logicalName,
    column.physicalName,
    column.type,
    column.length,
    column.decimal,
    mark(column.primaryKey),
    mark(column.notNull),
    mark(column.uniqueKey),
    mark(column.foreignKey),
    column.uniqueKeyName,
    mark(column.autoIncrement),
    column.defaultValue,
    column.description,
  ]
}

/** 字段表头与 columnCells 保持一一对应 */
function columnHeaders(zh: boolean, prefix: CellValue[] = []): CellValue[] {
  return [
    ...prefix,
    ...(zh
      ? [
          '逻辑名',
          '物理名',
          '类型',
          '长度',
          '小数位',
          'PK',
          '非空',
          '唯一',
          'FK',
          '唯一键名',
          '自动增量',
          '默认值',
          '说明',
        ]
      : [
          'Column name (logical name)',
          'Column name (physical name)',
          'Type',
          'Length',
          'Decimal',
          'PK',
          'NOT NULL',
          'UNIQUE',
          'FK',
          'Unique key name',
          'Auto increment',
          'Default value',
          'Description',
        ]),
  ]
}

/** 截断工作表名时按 Unicode 字符计数，避免截断代理对 */
function truncateSheetName(value: string, length: number): string {
  return [...value].slice(0, length).join('')
}

/** 清理 Excel 非法字符、31 字符限制及大小写不敏感的重名 */
function createSheetNameAllocator(): (value: string, fallback: string) => string {
  const used = new Set<string>()
  return (value, fallback) => {
    const cleaned =
      value
        // oxlint-disable-next-line no-control-regex -- 需要匹配 C0 控制字符才能从工作表名中清洗掉
        .replace(/[\x00-\x1F\\/?*[\]:]/g, '_')
        .trim()
        .replace(/^'+|'+$/g, '') || fallback
    const base = truncateSheetName(cleaned, 31)
    let name = base
    for (let suffix = 2; used.has(name.toLowerCase()); suffix += 1) {
      const ending = `~${suffix}`
      name = `${truncateSheetName(base, 31 - ending.length)}${ending}`
    }
    used.add(name.toLowerCase())
    return name
  }
}

/** 生成普通数据行，隔行使用低对比底色 */
function dataRows(rows: CellValue[][]): SheetRow[] {
  return rows.map((cells, index) => ({ cells, zebra: index % 2 === 1 }))
}

/** 构造目录、逐表工作表和有内容时的辅助工作表 */
function createSheets(model: DiagramModel, zh: boolean, useLogicalName: boolean): SheetData[] {
  const allocateName = createSheetNameAllocator()
  const directoryName = allocateName(zh ? '对象列表' : 'Object List', zh ? '对象列表' : 'Object List')
  const tableSheets = model.tables.map((table, tableIndex): SheetData => {
    const displayName = useLogicalName
      ? table.logicalName || table.physicalName
      : table.physicalName || table.logicalName
    const rows: SheetRow[] = [
      { cells: [zh ? '表名（逻辑名）' : 'Table name (logical name)', table.logicalName], style: 'label' },
      { cells: [zh ? '表名（物理名）' : 'Table name (physical name)', table.physicalName], style: 'label' },
      { cells: [zh ? '说明' : 'Description', table.description], style: 'label' },
      { cells: [zh ? '约束' : 'Constraint', table.constraint], style: 'label' },
      { cells: [], style: 'plain' },
      { cells: columnHeaders(zh), style: 'header' },
      ...dataRows(table.columns.map((column) => columnCells(column))),
    ]
    const filterEndRow = rows.length - 1
    const foreignKeys = model.relations
      .filter((relation) => relation.targetTableId === table.id)
      .flatMap((relation) => {
        const columns = table.columns.filter((column) => column.relationIds.includes(relation.id))
        return (columns.length > 0 ? columns : [undefined]).map((column) => [
          column?.logicalName ?? '',
          column?.physicalName ?? '',
          relation.sourceTable,
          relation.referencedColumn,
          relation.name,
          relation.onDeleteAction,
          relation.onUpdateAction,
        ])
      })
    const indexes = table.indexes.map((index) => [
      index.name,
      index.type,
      mark(!index.nonUnique),
      mark(index.fullText),
      index.columns.map((column) => `${column.columnName}${column.desc ? ' DESC' : ' ASC'}`).join(', '),
      index.description,
    ])
    const uniqueKeys = table.complexUniqueKeys.map((key) => [
      key.uniqueKeyName,
      key.columnIds.map((id) => table.columns.find((column) => column.id === id)?.physicalName ?? id).join(', '),
    ])
    rows.push(
      { cells: [], style: 'plain' },
      { cells: [zh ? '外键' : 'Foreign keys'], style: 'label' },
      {
        cells: zh
          ? ['字段逻辑名', '字段物理名', '被引用表', '被引用字段', '关系', 'ON DELETE', 'ON UPDATE']
          : [
              'Column (logical name)',
              'Column (physical name)',
              'Referenced table',
              'Referenced column',
              'Relation',
              'ON DELETE',
              'ON UPDATE',
            ],
        style: 'header',
      },
      ...dataRows(foreignKeys),
      { cells: [], style: 'plain' },
      { cells: [zh ? '索引' : 'Indexes'], style: 'label' },
      {
        cells: zh
          ? ['名称', '类型', '唯一', '全文', '字段', '说明']
          : ['Name', 'Type', 'Unique', 'Full text', 'Columns', 'Description'],
        style: 'header',
      },
      ...dataRows(indexes),
      { cells: [], style: 'plain' },
      { cells: [zh ? '组合唯一键' : 'Complex unique keys'], style: 'label' },
      { cells: zh ? ['名称', '字段'] : ['Name', 'Columns'], style: 'header' },
      ...dataRows(uniqueKeys),
    )
    return {
      name: allocateName(displayName, `Table ${tableIndex + 1}`),
      rows,
      freezeRows: 6,
      filterRow: 5,
      filterEndRow,
    }
  })

  const auxiliarySheets: SheetData[] = []
  const directoryEntries: CellValue[][] = tableSheets.map((sheet, index) => [
    zh ? '表' : 'Table',
    sheet.name,
    model.tables[index].description,
  ])

  /** 仅在有数据时增加辅助表，并同步登记到目录 */
  function addAuxiliary(name: string, headers: CellValue[], values: CellValue[][], description: string): void {
    if (values.length === 0) return
    const sheetName = allocateName(name, name)
    auxiliarySheets.push({
      name: sheetName,
      rows: [{ cells: headers, style: 'header' }, ...dataRows(values)],
      freezeRows: 1,
      filterRow: 0,
      filterEndRow: values.length,
    })
    directoryEntries.push([zh ? '辅助' : 'Auxiliary', sheetName, description])
  }

  addAuxiliary(
    'Relations',
    zh
      ? ['名称', '父表', '被引用字段', '子表', '父侧基数', '子侧基数', 'ON DELETE', 'ON UPDATE', '引用主键']
      : [
          'Name',
          'Parent table',
          'Referenced column',
          'Child table',
          'Parent cardinality',
          'Child cardinality',
          'ON DELETE',
          'ON UPDATE',
          'References PK',
        ],
    model.relations.map((relation) => [
      relation.name,
      relation.sourceTable,
      relation.referencedColumn,
      relation.targetTable,
      relation.parentCardinality,
      relation.childCardinality,
      relation.onDeleteAction,
      relation.onUpdateAction,
      mark(relation.referenceForPk),
    ]),
    zh ? '表间关系' : 'Table relations',
  )
  addAuxiliary(
    'Views',
    zh
      ? ['物理名', '逻辑名', '模式', '说明', 'SQL']
      : ['Physical name', 'Logical name', 'Schema', 'Description', 'SQL'],
    model.views.map((view) => [view.physicalName, view.logicalName, view.schema, view.description, view.sql]),
    zh ? '视图定义' : 'View definitions',
  )
  addAuxiliary(
    'Sequences',
    zh
      ? ['名称', '模式', '类型', '开始', '增量', '最小值', '最大值', '缓存', '循环', '有序', '说明']
      : ['Name', 'Schema', 'Type', 'Start', 'Increment', 'Min', 'Max', 'Cache', 'Cycle', 'Order', 'Description'],
    model.sequences.map((sequence) => [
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
    ]),
    zh ? '序列定义' : 'Sequence definitions',
  )
  addAuxiliary(
    'Words',
    zh
      ? ['物理名', '逻辑名', '类型', '长度', '小数位', '说明']
      : ['Physical name', 'Logical name', 'Type', 'Length', 'Scale', 'Description'],
    model.words.map((word) => [
      word.physicalName,
      word.logicalName,
      word.type,
      word.length,
      word.decimal,
      word.description,
    ]),
    zh ? '词典词条' : 'Dictionary words',
  )
  addAuxiliary(
    'Column groups',
    columnHeaders(zh, [zh ? '分组名' : 'Group name']),
    model.columnGroups.flatMap((group) => group.columns.map((column) => columnCells(column, [group.groupName]))),
    zh ? '共享字段分组' : 'Shared column groups',
  )

  const directory: SheetData = {
    name: directoryName,
    rows: [
      { cells: [directoryName], style: 'label' },
      { cells: [], style: 'plain' },
      { cells: zh ? ['类型', '名称', '说明'] : ['Type', 'Name', 'Description'], style: 'header' },
      ...dataRows(directoryEntries),
    ],
    freezeRows: 3,
    filterRow: 2,
    filterEndRow: directoryEntries.length + 2,
  }
  return [directory, ...tableSheets, ...auxiliarySheets]
}

/** 把 1 起始的列号转换为 Excel A、B、…、AA 形式 */
function columnName(index: number): string {
  let result = ''
  for (let value = index; value > 0; value = Math.floor((value - 1) / 26)) {
    result = String.fromCharCode(65 + ((value - 1) % 26)) + result
  }
  return result
}

/** 估算列宽，中文按两个西文字符计算 */
function displayWidth(value: string | number): number {
  const text = String(value)
  return Math.max(
    0,
    ...text
      .split(/\r?\n/)
      .map((line) => [...line].reduce((width, char) => width + (char.codePointAt(0)! > 0xff ? 2 : 1), 0)),
  )
}

/** 生成单个 worksheet XML，全部值使用 inlineStr，避免公式注入 */
function worksheetXml(sheet: SheetData): string {
  const columnCount = Math.max(1, ...sheet.rows.map((row) => row.cells.length))
  const lastCell = `${columnName(columnCount)}${Math.max(1, sheet.rows.length)}`
  const widths = Array.from({ length: columnCount }, (_, index) => {
    const width = Math.min(60, Math.max(10, ...sheet.rows.map((row) => displayWidth(row.cells[index] ?? '') + 2)))
    return `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`
  }).join('')
  const rows = sheet.rows
    .map((row, rowIndex) => {
      const cells = Array.from({ length: columnCount }, (_, columnIndex) => {
        const reference = `${columnName(columnIndex + 1)}${rowIndex + 1}`
        const styleIndex =
          row.style === 'plain' ? 0 : row.style === 'label' ? 1 : row.style === 'header' ? 2 : row.zebra ? 4 : 3
        const style = styleIndex > 0 ? ` s="${styleIndex}"` : ''
        return `<c r="${reference}" t="inlineStr"${style}><is><t xml:space="preserve">${xml(row.cells[columnIndex] ?? '')}</t></is></c>`
      }).join('')
      return `<row r="${rowIndex + 1}">${cells}</row>`
    })
    .join('')
  const freezeRows = sheet.freezeRows ?? 0
  const pane =
    freezeRows > 0
      ? `<pane ySplit="${freezeRows}" topLeftCell="A${freezeRows + 1}" activePane="bottomLeft" state="frozen"/>`
      : ''
  const filter =
    sheet.filterRow !== undefined && sheet.filterEndRow !== undefined
      ? `<autoFilter ref="A${sheet.filterRow + 1}:${columnName(columnCount)}${sheet.filterEndRow + 1}"/>`
      : ''
  return `${XML_DECLARATION}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${lastCell}"/><sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${widths}</cols><sheetData>${rows}</sheetData>${filter}</worksheet>`
}

/** Arial 11、浅蓝表头、低对比斑马纹和细边框 */
function stylesXml(): string {
  const alignment = '<alignment vertical="top" wrapText="1"/>'
  return `${XML_DECLARATION}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9EAF7"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF7F9FC"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD9DEE7"/></left><right style="thin"><color rgb="FFD9DEE7"/></right><top style="thin"><color rgb="FFD9DEE7"/></top><bottom style="thin"><color rgb="FFD9DEE7"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">${alignment}</xf><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${alignment}</xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">${alignment}</xf><xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1">${alignment}</xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
}

/** 生成可被 Excel、Numbers、LibreOffice 打开的 XLSX 字节流 */
export function generateExcel(model: DiagramModel, options: ExcelExportOptions = {}): Uint8Array {
  const zh = options.locale !== 'en'
  const sheets = createSheets(model, zh, options.useLogicalName !== false)
  const sheetOverrides = sheets
    .map(
      (_, index) =>
        `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join('')
  const workbookSheets = sheets
    .map((sheet, index) => `<sheet name="${xml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`)
    .join('')
  const workbookRelations = sheets
    .map(
      (_, index) =>
        `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
    )
    .join('')
  const styleRelationId = `rId${sheets.length + 1}`
  const entries: ZipEntry[] = [
    {
      name: '[Content_Types].xml',
      data: encoder.encode(
        `${XML_DECLARATION}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>${sheetOverrides}</Types>`,
      ),
    },
    {
      name: '_rels/.rels',
      data: encoder.encode(
        `${XML_DECLARATION}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`,
      ),
    },
    {
      name: 'docProps/core.xml',
      data: encoder.encode(
        `${XML_DECLARATION}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(options.title || 'ERMaster')}</dc:title><dc:creator>ERMaster · JeeSite</dc:creator></cp:coreProperties>`,
      ),
    },
    {
      name: 'docProps/app.xml',
      data: encoder.encode(
        `${XML_DECLARATION}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>ERMaster · JeeSite</Application></Properties>`,
      ),
    },
    {
      name: 'xl/workbook.xml',
      data: encoder.encode(
        `${XML_DECLARATION}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${workbookSheets}</sheets></workbook>`,
      ),
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: encoder.encode(
        `${XML_DECLARATION}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${workbookRelations}<Relationship Id="${styleRelationId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
      ),
    },
    { name: 'xl/styles.xml', data: encoder.encode(stylesXml()) },
    ...sheets.map((sheet, index) => ({
      name: `xl/worksheets/sheet${index + 1}.xml`,
      data: encoder.encode(worksheetXml(sheet)),
    })),
  ]
  return createZip(entries)
}
