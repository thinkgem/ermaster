/** 真实 XLSX 导出：使用最小 OOXML 工作簿与 ZIP 包，不依赖 Excel 模板或第三方库。 */
import type { ColumnModel, DiagramModel } from '../model/types'
import { createZip, type ZipEntry } from './zip'

/** Excel 导出选项 */
export interface ExcelExportOptions {
  title?: string
  locale?: 'zh-CN' | 'en'
}

/** 一张工作表的名称和二维数据，首行固定为表头 */
interface SheetData {
  name: string
  rows: (string | number)[][]
}

const encoder = new TextEncoder()
const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'

/** 删除 XML 1.0 不允许的控制字符和孤立代理项 */
function sanitizeXml(value: unknown): string {
  let result = ''
  for (const char of String(value ?? '')) {
    const code = char.codePointAt(0)!
    if (code === 0x09 || code === 0x0a || code === 0x0d ||
      (code >= 0x20 && code <= 0xd7ff) ||
      (code >= 0xe000 && code <= 0xfffd) ||
      (code >= 0x10000 && code <= 0x10ffff)) result += char
  }
  return result
}

/** 转义工作表文本和属性 */
function xml(value: unknown): string {
  return sanitizeXml(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[char]!)
}

/** 布尔字段在 Excel 中使用简洁的 Y 标记 */
function mark(value: boolean): string {
  return value ? 'Y' : ''
}

/** 列的键标记 */
function columnKeys(column: ColumnModel): string {
  return [column.primaryKey ? 'PK' : '', column.foreignKey ? 'FK' : '', column.uniqueKey ? 'UQ' : ''].filter(Boolean).join(',')
}

/** 把列投影为 Excel 行，可附加表名或分组名列 */
function columnRows(columns: ColumnModel[], prefix: (string | number)[] = []): (string | number)[][] {
  return columns.map((column) => [
    ...prefix,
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
}

/** 构造工作簿的全部逻辑工作表 */
function createSheets(model: DiagramModel, zh: boolean): SheetData[] {
  const columnHeaders = zh
    ? ['物理名', '逻辑名', '类型', '键', '非空', '自动增量', '默认值', '唯一键名', '说明']
    : ['Physical name', 'Logical name', 'Type', 'Keys', 'Not null', 'Auto increment', 'Default', 'Unique key', 'Description']
  const tables = model.tables.map((table) => [
    table.physicalName, table.logicalName, table.schema, table.columns.length,
    table.indexes.length, table.constraint, table.description,
  ])
  const columns = model.tables.flatMap((table) => columnRows(table.columns, [table.physicalName, table.logicalName]))
  const indexes = model.tables.flatMap((table) => table.indexes.map((index) => [
    table.physicalName, index.name, index.type, mark(!index.nonUnique), mark(index.fullText),
    index.columns.map((column) => `${column.columnName}${column.desc ? ' DESC' : ' ASC'}`).join(', '), index.description,
  ]))
  const uniqueKeys = model.tables.flatMap((table) => table.complexUniqueKeys.map((key) => [
    table.physicalName, key.uniqueKeyName,
    key.columnIds.map((id) => table.columns.find((column) => column.id === id)?.physicalName ?? id).join(', '),
  ]))
  const relations = model.relations.map((relation) => [
    relation.name, relation.sourceTable, relation.referencedColumn, relation.targetTable,
    relation.parentCardinality, relation.childCardinality, relation.onDeleteAction,
    relation.onUpdateAction, mark(relation.referenceForPk),
  ])
  const views = model.views.map((view) => [view.physicalName, view.logicalName, view.schema, view.description, view.sql])
  const sequences = model.sequences.map((sequence) => [
    sequence.name, sequence.schema, sequence.dataType, sequence.start, sequence.increment,
    sequence.minValue, sequence.maxValue, sequence.cache, mark(sequence.cycle), mark(sequence.order), sequence.description,
  ])
  const words = model.words.map((word) => [
    word.physicalName, word.logicalName, word.type, word.length, word.decimal, word.description,
  ])
  const groups = model.columnGroups.flatMap((group) => columnRows(group.columns, [group.groupName]))

  return [
    { name: zh ? '表' : 'Tables', rows: [[...(zh ? ['物理名', '逻辑名', '模式', '列数', '索引数', '约束', '说明'] : ['Physical name', 'Logical name', 'Schema', 'Columns', 'Indexes', 'Constraint', 'Description'])], ...tables] },
    { name: zh ? '列' : 'Columns', rows: [[...(zh ? ['表物理名', '表逻辑名'] : ['Table physical name', 'Table logical name']), ...columnHeaders], ...columns] },
    { name: zh ? '索引' : 'Indexes', rows: [[...(zh ? ['表', '名称', '类型', '唯一', '全文', '列', '说明'] : ['Table', 'Name', 'Type', 'Unique', 'Full text', 'Columns', 'Description'])], ...indexes] },
    { name: zh ? '组合唯一键' : 'Unique keys', rows: [[...(zh ? ['表', '名称', '列'] : ['Table', 'Name', 'Columns'])], ...uniqueKeys] },
    { name: zh ? '关系' : 'Relations', rows: [[...(zh ? ['名称', '父表', '被引用列', '子表', '父侧基数', '子侧基数', 'ON DELETE', 'ON UPDATE', '引用主键'] : ['Name', 'Parent table', 'Referenced column', 'Child table', 'Parent cardinality', 'Child cardinality', 'ON DELETE', 'ON UPDATE', 'References PK'])], ...relations] },
    { name: zh ? '视图' : 'Views', rows: [[...(zh ? ['物理名', '逻辑名', '模式', '说明', 'SQL'] : ['Physical name', 'Logical name', 'Schema', 'Description', 'SQL'])], ...views] },
    { name: zh ? '序列' : 'Sequences', rows: [[...(zh ? ['名称', '模式', '类型', '开始', '增量', '最小值', '最大值', '缓存', '循环', '有序', '说明'] : ['Name', 'Schema', 'Type', 'Start', 'Increment', 'Min', 'Max', 'Cache', 'Cycle', 'Order', 'Description'])], ...sequences] },
    { name: zh ? '词典' : 'Words', rows: [[...(zh ? ['物理名', '逻辑名', '类型', '长度', '小数位', '说明'] : ['Physical name', 'Logical name', 'Type', 'Length', 'Scale', 'Description'])], ...words] },
    { name: zh ? '列分组' : 'Column groups', rows: [[...(zh ? ['分组名'] : ['Group name']), ...columnHeaders], ...groups] },
  ]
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
  return Math.max(0, ...text.split(/\r?\n/).map((line) => [...line].reduce((width, char) => width + (char.codePointAt(0)! > 0xff ? 2 : 1), 0)))
}

/** 生成单个 worksheet XML，全部值使用 inlineStr，避免公式注入 */
function worksheetXml(sheet: SheetData): string {
  const columnCount = Math.max(1, ...sheet.rows.map((row) => row.length))
  const lastCell = `${columnName(columnCount)}${Math.max(1, sheet.rows.length)}`
  const widths = Array.from({ length: columnCount }, (_, index) => {
    const width = Math.min(60, Math.max(10, ...sheet.rows.map((row) => displayWidth(row[index] ?? '') + 2)))
    return `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`
  }).join('')
  const rows = sheet.rows.map((row, rowIndex) => {
    const cells = Array.from({ length: columnCount }, (_, columnIndex) => {
      const reference = `${columnName(columnIndex + 1)}${rowIndex + 1}`
      const style = rowIndex === 0 ? ' s="1"' : ''
      return `<c r="${reference}" t="inlineStr"${style}><is><t xml:space="preserve">${xml(row[columnIndex] ?? '')}</t></is></c>`
    }).join('')
    return `<row r="${rowIndex + 1}">${cells}</row>`
  }).join('')
  return `${XML_DECLARATION}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${lastCell}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${widths}</cols><sheetData>${rows}</sheetData>${sheet.rows.length > 1 ? `<autoFilter ref="A1:${lastCell}"/>` : ''}</worksheet>`
}

/** 工作簿样式：默认正文与加粗底色表头 */
function stylesXml(): string {
  return `${XML_DECLARATION}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9EAF7"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
}

/** 生成可被 Excel、Numbers、LibreOffice 打开的 XLSX 字节流 */
export function generateExcel(model: DiagramModel, options: ExcelExportOptions = {}): Uint8Array {
  const zh = options.locale !== 'en'
  const sheets = createSheets(model, zh)
  const sheetOverrides = sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
  const workbookSheets = sheets.map((sheet, index) => `<sheet name="${xml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')
  const workbookRelations = sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('')
  const styleRelationId = `rId${sheets.length + 1}`
  const entries: ZipEntry[] = [
    { name: '[Content_Types].xml', data: encoder.encode(`${XML_DECLARATION}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>${sheetOverrides}</Types>`) },
    { name: '_rels/.rels', data: encoder.encode(`${XML_DECLARATION}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`) },
    { name: 'docProps/core.xml', data: encoder.encode(`${XML_DECLARATION}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(options.title || 'ERMaster')}</dc:title><dc:creator>DBX ERMaster</dc:creator></cp:coreProperties>`) },
    { name: 'docProps/app.xml', data: encoder.encode(`${XML_DECLARATION}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>DBX ERMaster</Application></Properties>`) },
    { name: 'xl/workbook.xml', data: encoder.encode(`${XML_DECLARATION}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${workbookSheets}</sheets></workbook>`) },
    { name: 'xl/_rels/workbook.xml.rels', data: encoder.encode(`${XML_DECLARATION}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${workbookRelations}<Relationship Id="${styleRelationId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
    { name: 'xl/styles.xml', data: encoder.encode(stylesXml()) },
    ...sheets.map((sheet, index) => ({ name: `xl/worksheets/sheet${index + 1}.xml`, data: encoder.encode(worksheetXml(sheet)) })),
  ]
  return createZip(entries)
}
