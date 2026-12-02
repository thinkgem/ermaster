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

/**
 * 领域模型编辑操作。
 *
 * 所有修改都直接回写模型对象的 source XML 节点，调用方随后重新投影，
 * 从而保留未建模字段，并让 XML 树继续作为文档的唯一数据源。
 */
import { child, childrenOf, childText, createElement, createLeaf, setChildText, type XmlElement } from '../xml/types'
import type {
  ColumnGroupModel,
  ColumnModel,
  ComplexUniqueKeyModel,
  DiagramModel,
  NoteModel,
  SequenceModel,
  TableModel,
  TablePropertiesModel,
} from './types'

/** ERMaster 用 null 文本表示空的可选数值或引用 */
const NULLABLE_FIELDS = new Set([
  'length',
  'decimal',
  'array_dimension',
  'referenced_column',
  'referenced_complex_unique_key',
])

/** 新增叶子字段时的 canonical 顺序；已有节点不会因编辑而移动 */
const FIELD_ORDERS: Record<string, string[]> = {
  normal_column: [
    'word_id',
    'id',
    'referenced_column',
    'relation',
    'description',
    'unique_key_name',
    'logical_name',
    'physical_name',
    'type',
    'length',
    'decimal',
    'unsigned',
    'zerofill',
    'binary',
    'args',
    'array',
    'array_dimension',
    'char_semantics',
    'constraint',
    'default_value',
    'auto_increment',
    'foreign_key',
    'not_null',
    'primary_key',
    'unique_key',
    'character_set',
    'collation',
    'sequence',
    'auto_increment_setting',
  ],
  word: [
    'id',
    'length',
    'decimal',
    'array',
    'array_dimension',
    'unsigned',
    'zerofill',
    'binary',
    'args',
    'char_semantics',
    'description',
    'logical_name',
    'physical_name',
    'type',
  ],
  column_group: ['id', 'group_name', 'columns'],
  inidex: ['full_text', 'non_unique', 'name', 'type', 'description', 'columns'],
  index: ['full_text', 'non_unique', 'name', 'type', 'description', 'columns'],
  column: ['id', 'desc'],
  sequence: [
    'name',
    'schema',
    'increment',
    'min_value',
    'max_value',
    'start',
    'cache',
    'nocache',
    'cycle',
    'order',
    'description',
    'data_type',
    'decimal_size',
  ],
  relation: [
    'id',
    'source',
    'target',
    'source_xp',
    'source_yp',
    'target_xp',
    'target_yp',
    'color',
    'child_cardinality',
    'parent_cardinality',
    'reference_for_pk',
    'name',
    'on_delete_action',
    'on_update_action',
    'referenced_column',
    'referenced_complex_unique_key',
    'bendpoint',
  ],
  table_properties: [
    'schema',
    'tablespace_id',
    'storage_engine',
    'character_set',
    'collation',
    'primary_key_length_of_text',
    'without_oids',
  ],
  color: ['r', 'g', 'b'],
}

/** 单个 XML 属性修改选项 */
export interface ElementFieldOptions {
  /** 空字符串是否写成 ERMaster 的 null 文本 */
  emptyAsNull?: boolean
}

/**
 * 回写任意已建模对象的 source 叶子字段。
 * 该通用入口使面板可以覆盖全部持久化属性，同时保留未知容器和字段。
 * 返回是否实际修改；重复提交相同值不会污染撤销历史。
 */
export function writeElementField(
  element: XmlElement,
  name: string,
  value: string | boolean | number,
  options: ElementFieldOptions = {},
): boolean {
  const emptyAsNull = options.emptyAsNull ?? NULLABLE_FIELDS.has(name)
  const normalized = String(value)
  const next = normalized === '' && emptyAsNull ? 'null' : normalized
  if (childText(element, name) === next) return false
  setChildText(element, name, next, FIELD_ORDERS[element.name])
  return true
}

/** 一次节点坐标修改 */
export interface NodePosition {
  id: string
  x: number
  y: number
}

/** 一次节点尺寸修改 */
export interface NodeSize {
  id: string
  width: number
  height: number
}

/**
 * 生成默认索引名 `idx_表名_序号`。
 * 表名去掉第一个下划线前的模块前缀，如 js_core_user → core_user；
 * 序号从 1 开始取当前表中第一个未被占用的值。
 */
export function defaultIndexName(tableName: string, existingNames: Iterable<string>): string {
  const fallback = tableName || 'table'
  const position = fallback.indexOf('_')
  const shortName = (position >= 0 ? fallback.slice(position + 1) : fallback) || fallback
  const base = `idx_${shortName}`
  const used = new Set(existingNames)
  let sequence = 1
  while (used.has(`${base}_${sequence}`)) sequence += 1
  return `${base}_${sequence}`
}

/**
 * 回写表、视图或备注的画布尺寸。
 * 尺寸只影响画布显示，不改变字段内容和报表数据。
 */
export function writeNodeSize(model: DiagramModel, size: NodeSize): boolean {
  const node = [...model.tables, ...model.views, ...model.notes].find((item) => item.id === size.id)
  if (!node) return false
  if (!Number.isFinite(size.width) || !Number.isFinite(size.height)) {
    throw new Error(`节点 ${size.id} 的尺寸无效`)
  }
  const width = Math.max(80, Math.round(size.width))
  // 备注最小 40；表/视图有表头 + 字段列表，需要更高避免遮挡最后一行
  const minHeight = ['table', 'view'].includes(node.kind) ? 72 : 40
  const height = Math.max(minHeight, Math.round(size.height))
  if (node.width === width && node.height === height) return false
  setChildText(node.source, 'width', String(width))
  setChildText(node.source, 'height', String(height))
  return true
}

/** 备注编辑草稿；字段顺序与 ERMaster 的 note 节点一致 */
export interface NoteDraft {
  text: string
  color: { r: number; g: number; b: number }
  width: number
  height: number
  fontName: string
  fontSize: number
  /** 对表 id；空字符串表示不关联任何表/视图 */
  referencedTableId: string
}

/** 把备注投影复制为独立草稿 */
export function toNoteDraft(note: NoteModel): NoteDraft {
  return {
    text: note.text,
    color: { ...note.color },
    width: note.width,
    height: note.height,
    fontName: note.fontName,
    fontSize: note.fontSize,
    referencedTableId: note.referencedTableId ?? '',
  }
}

/** 原子回写备注文本、颜色、尺寸与字体，保留未知节点 */
export function writeNoteDraft(model: DiagramModel, noteId: string, draft: NoteDraft): boolean {
  const note = model.notes.find((item) => item.id === noteId)
  if (!note) throw new Error(`备注不存在：${noteId}`)
  let changed = false
  changed = writeElementField(note.source, 'text', draft.text) || changed
  changed = writeNodeSize(model, { id: noteId, width: draft.width, height: draft.height }) || changed
  const color = ensureChild(note.source, 'color')
  changed = writeElementField(color, 'r', clampColor(draft.color.r)) || changed
  changed = writeElementField(color, 'g', clampColor(draft.color.g)) || changed
  changed = writeElementField(color, 'b', clampColor(draft.color.b)) || changed
  // 字体写入 ERMaster 标准子节点 font_name / font_size
  changed = writeElementField(note.source, 'font_name', draft.fontName || 'Arial') || changed
  changed =
    writeElementField(note.source, 'font_size', String(Math.max(6, Math.min(72, Math.round(draft.fontSize || 14))))) ||
    changed
  // referenced_table_id：空值时移除，非空时设置
  const refId = draft.referencedTableId.trim()
  const existing = note.source.children.find((node) => node.name === 'referenced_table_id')
  if (refId) {
    changed = writeElementField(note.source, 'referenced_table_id', refId) || changed
  } else if (existing) {
    note.source.children.splice(note.source.children.indexOf(existing), 1)
    note.source.text = null
    changed = true
  }
  return changed
}

/** 颜色分量限制在 0-255，避免输入越界写入非法 RGB */
function clampColor(value: number): number {
  if (!Number.isFinite(value)) return 255
  return Math.min(255, Math.max(0, Math.round(value)))
}

/**
 * 批量回写表、视图或备注的画布坐标。
 * 坐标按 ERMaster 的整数格式保存；返回实际发生变化的节点数量。
 */
export function writeNodePositions(model: DiagramModel, positions: NodePosition[]): number {
  const nodes = new Map([...model.tables, ...model.views, ...model.notes].map((node) => [node.id, node]))
  let changed = 0

  for (const position of positions) {
    if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) {
      throw new Error(`节点 ${position.id} 的坐标无效`)
    }
    const node = nodes.get(position.id)
    if (!node) continue
    const x = Math.round(position.x)
    const y = Math.round(position.y)
    if (node.x === x && node.y === y) continue
    setChildText(node.source, 'x', String(x))
    setChildText(node.source, 'y', String(y))
    changed += 1
  }

  return changed
}

/** 字段编辑草稿；id 为空表示表对话框中尚未持久化的新字段 */
export interface ColumnDraft {
  id: string
  columnGroupId: string
  wordId: string
  physicalName: string
  logicalName: string
  typeId: string
  length: string
  decimal: string
  description: string
  defaultValue: string
  constraint: string
  uniqueKeyName: string
  notNull: boolean
  primaryKey: boolean
  uniqueKey: boolean
  autoIncrement: boolean
  foreignKey: boolean
  characterSet: string
  collation: string
  unsigned: boolean
  zerofill: boolean
  binary: boolean
  args: string
  array: boolean
  arrayDimension: string
  charSemantics: boolean
  autoIncrementSetting: SequenceModel
}

/** 全局组编辑草稿；字段修改会影响所有引用该组的表 */
export interface ColumnGroupDraft {
  id: string
  groupName: string
  columns: ColumnDraft[]
}

/** 表内普通字段块 */
export interface TableColumnEntryDraft {
  kind: 'column'
  column: ColumnDraft
}

/** 表内组引用块；同一全局组草稿由 TableDraft.groups 统一保存 */
export interface TableGroupEntryDraft {
  kind: 'group'
  groupId: string
}

/** 表字段区域的有序块，组引用不会被拆成单列 */
export type TableEntryDraft = TableColumnEntryDraft | TableGroupEntryDraft

/** 画布排序使用的轻量字段块引用 */
export type TableEntryRef = { kind: 'column'; id: string } | { kind: 'group'; id: string }

/** 索引成员草稿，列名只用于界面展示 */
export interface IndexColumnDraft {
  columnId: string
  columnName: string
  desc: boolean
}

/** 索引编辑草稿；origin 为已有索引在表中的原始位置，-1 表示对话框中新增 */
export interface IndexDraft {
  origin: number
  name: string
  type: string
  nonUnique: boolean
  fullText: boolean
  description: string
  columns: IndexColumnDraft[]
}

/** 表编辑草稿；索引和组合唯一键保留 source 以便原位更新未知 XML 字段 */
export interface TableDraft {
  physicalName: string
  logicalName: string
  description: string
  constraint: string
  primaryKeyName: string
  option: string
  entries: TableEntryDraft[]
  groups: ColumnGroupDraft[]
  indexes: IndexDraft[]
  complexUniqueKeys: ComplexUniqueKeyModel[]
  tableProperties: TablePropertiesModel
}

/** 把只读列投影复制为可独立修改的草稿 */
export function toColumnDraft(column: ColumnModel): ColumnDraft {
  return {
    id: column.id,
    columnGroupId: column.columnGroupId,
    wordId: column.wordId === 'null' ? '' : column.wordId,
    physicalName: column.physicalName,
    logicalName: column.logicalName,
    typeId: column.typeId,
    length: column.length,
    decimal: column.decimal,
    description: column.description,
    defaultValue: column.defaultValue,
    constraint: column.constraint,
    uniqueKeyName: column.uniqueKeyName,
    notNull: column.notNull,
    primaryKey: column.primaryKey,
    uniqueKey: column.uniqueKey,
    autoIncrement: column.autoIncrement,
    foreignKey: column.foreignKey,
    characterSet: column.characterSet,
    collation: column.collation,
    unsigned: column.unsigned,
    zerofill: column.zerofill,
    binary: column.binary,
    args: column.args,
    array: column.array,
    arrayDimension: column.arrayDimension,
    charSemantics: column.charSemantics,
    autoIncrementSetting: { ...column.autoIncrementSetting },
  }
}

/** 新建字段的本地草稿，保存时才分配真实 XML id 和词典 id */
export function createColumnDraft(): ColumnDraft {
  return {
    id: '',
    columnGroupId: '',
    wordId: '',
    physicalName: 'new_column',
    logicalName: '新字段',
    typeId: 'varchar(n)',
    length: '255',
    decimal: '',
    description: '',
    defaultValue: '',
    constraint: '',
    uniqueKeyName: '',
    notNull: false,
    primaryKey: false,
    uniqueKey: false,
    autoIncrement: false,
    foreignKey: false,
    characterSet: '',
    collation: '',
    unsigned: false,
    zerofill: false,
    binary: false,
    args: '',
    array: false,
    arrayDimension: '',
    charSemantics: false,
    autoIncrementSetting: {
      id: '',
      name: '',
      schema: '',
      increment: '',
      minValue: '',
      maxValue: '',
      start: '',
      cache: '',
      dataType: '',
      decimalSize: '0',
      nocache: false,
      cycle: false,
      order: false,
      description: '',
      source: createElement('sequence'),
    },
  }
}

/** 新建组合唯一键的本地草稿，保存时才挂到 complex_unique_key_list 并分配 id */
export function createComplexUniqueKeyDraft(): ComplexUniqueKeyModel {
  return {
    id: '',
    uniqueKeyName: '',
    columnIds: [],
    source: createElement('complex_unique_key', [
      createLeaf('id', ''),
      createLeaf('name', ''),
      createElement('columns', []),
    ]),
  }
}

/** 把全局组投影复制为独立草稿 */
export function toColumnGroupDraft(group: ColumnGroupModel): ColumnGroupDraft {
  return {
    id: group.id,
    groupName: group.groupName,
    columns: group.columns.map(toColumnDraft),
  }
}

/** 从表 XML 原始 columns 容器读取有序块，避免展开组后丢失边界 */
export function tableEntryRefs(table: TableModel): TableEntryRef[] {
  const result: TableEntryRef[] = []
  for (const element of child(table.source, 'columns')?.children ?? []) {
    if (element.name === 'normal_column') {
      const id = childText(element, 'id')
      if (id) result.push({ kind: 'column', id })
    } else if (element.name === 'column_group') {
      const id = (element.text ?? '').trim()
      if (id) result.push({ kind: 'group', id })
    }
  }
  return result
}

/** 展开表草稿中的普通字段和组字段，供索引、唯一键及校验使用 */
export function tableDraftColumns(draft: TableDraft): ColumnDraft[] {
  return draft.entries.flatMap((entry) => {
    if (entry.kind === 'column') return [entry.column]
    return draft.groups.find((group) => group.id === entry.groupId)?.columns ?? []
  })
}

/** 把表投影复制为完整草稿，避免弹窗输入过程中直接修改 XML */
export function toTableDraft(table: TableModel, columnGroups: ColumnGroupModel[] = []): TableDraft {
  const refs = tableEntryRefs(table)
  const normalColumns = new Map(
    table.columns.filter((column) => !column.columnGroupId).map((column) => [column.id, column]),
  )
  const availableGroups = new Map(columnGroups.map((group) => [group.id, group]))
  const groups = new Map<string, ColumnGroupDraft>()
  const entries: TableEntryDraft[] = []

  for (const ref of refs) {
    if (ref.kind === 'column') {
      const column = normalColumns.get(ref.id)
      if (column) entries.push({ kind: 'column', column: toColumnDraft(column) })
      continue
    }
    entries.push({ kind: 'group', groupId: ref.id })
    if (groups.has(ref.id)) continue
    let group = availableGroups.get(ref.id)
    if (!group) {
      const columns = table.columns.filter((column) => column.columnGroupId === ref.id)
      const source = columns[0]?.source.parent?.parent
      if (source) {
        group = {
          id: ref.id,
          groupName: childText(source, 'group_name'),
          columns,
          source,
        }
      }
    }
    if (group) groups.set(ref.id, toColumnGroupDraft(group))
  }

  return {
    physicalName: table.physicalName,
    logicalName: table.logicalName,
    description: table.description,
    constraint: table.constraint,
    primaryKeyName: table.primaryKeyName,
    option: table.option,
    entries,
    groups: [...groups.values()],
    indexes: table.indexes.map((index, position) => ({
      origin: position,
      name: index.name,
      type: index.type,
      nonUnique: index.nonUnique,
      fullText: index.fullText,
      description: index.description,
      columns: index.columns.map((column) => ({ ...column })),
    })),
    complexUniqueKeys: table.complexUniqueKeys.map((key) => ({
      ...key,
      columnIds: [...key.columnIds],
    })),
    tableProperties: { ...table.tableProperties },
  }
}

/** 深度遍历全部节点，找出未被占用的数值 id；非数值的 UUID 保持不变 */
export function nextObjectId(model: DiagramModel): string {
  const used = new Set<string>()
  let maximum = 0
  const visit = (element: XmlElement) => {
    if (element.name === 'id' && element.text) {
      used.add(element.text)
      if (/^\d+$/.test(element.text)) maximum = Math.max(maximum, Number(element.text))
    }
    for (const item of element.children) visit(item)
  }
  visit(model.source)
  let candidate = maximum + 1
  while (used.has(String(candidate))) candidate += 1
  return String(candidate)
}

/** 确保容器存在；只追加缺失容器，不移动任何已有节点 */
export function ensureChild(parent: XmlElement, name: string): XmlElement {
  const existing = child(parent, name)
  if (existing) return existing
  const created = createElement(name)
  created.parent = parent
  parent.children.push(created)
  parent.text = null
  return created
}

/** 只重排指定类型的已知节点，未知 XML 元素保持原对象和相对顺序 */
function reorderKnownChildren(container: XmlElement, ordered: XmlElement[], editableNames: Set<string>): void {
  const desired = new Set(ordered)
  const retained = container.children.filter((element) => !editableNames.has(element.name) || desired.has(element))
  let cursor = 0
  const next: XmlElement[] = []
  for (const element of retained) {
    if (editableNames.has(element.name)) {
      const orderedElement = ordered[cursor++]
      if (orderedElement) next.push(orderedElement)
    } else {
      next.push(element)
    }
  }
  while (cursor < ordered.length) next.push(ordered[cursor++])
  for (const element of next) element.parent = container
  container.children.splice(0, container.children.length, ...next)
}

/** 新建完整 normal_column，默认值与 Java 字段对话框的空字段一致 */
export function createNormalColumn(id: string): XmlElement {
  const column = createElement('normal_column')
  const defaults: Array<[string, string]> = [
    ['word_id', ''],
    ['id', id],
    ['description', ''],
    ['unique_key_name', ''],
    ['logical_name', ''],
    ['physical_name', ''],
    ['type', 'varchar(n)'],
    ['length', 'null'],
    ['decimal', 'null'],
    ['constraint', ''],
    ['default_value', ''],
    ['auto_increment', 'false'],
    ['foreign_key', 'false'],
    ['not_null', 'false'],
    ['primary_key', 'false'],
    ['unique_key', 'false'],
    ['character_set', ''],
    ['collation', ''],
  ]
  for (const [name, value] of defaults) setChildText(column, name, value, FIELD_ORDERS.normal_column)
  const sequence = createElement('sequence')
  sequence.parent = column
  for (const name of FIELD_ORDERS.sequence) {
    const value = ['nocache', 'cycle', 'order'].includes(name) ? 'false' : name === 'decimal_size' ? '0' : ''
    setChildText(sequence, name, value, FIELD_ORDERS.sequence)
  }
  column.children.push(sequence)
  return column
}

/** 回写自动增量序列参数，保留已有未知子节点 */
function writeSequence(column: XmlElement, sequence: SequenceModel): void {
  const target = child(column, 'sequence')
  if (!target) return
  const fields: Array<[string, string | boolean]> = [
    ['name', sequence.name],
    ['schema', sequence.schema],
    ['increment', sequence.increment],
    ['min_value', sequence.minValue],
    ['max_value', sequence.maxValue],
    ['start', sequence.start],
    ['cache', sequence.cache],
    ['nocache', sequence.nocache],
    ['cycle', sequence.cycle],
    ['order', sequence.order],
    ['description', sequence.description],
    ['data_type', sequence.dataType],
    ['decimal_size', sequence.decimalSize],
  ]
  for (const [name, value] of fields) writeElementField(target, name, value)
}

/** 将名称、类型和 TypeData 写入词典词条 */
function writeWord(element: XmlElement, draft: ColumnDraft): void {
  const fields: Array<[string, string | boolean]> = [
    ['physical_name', draft.physicalName],
    ['logical_name', draft.logicalName],
    ['description', draft.description],
    ['type', draft.typeId],
    ['length', draft.length],
    ['decimal', draft.decimal],
    ['unsigned', draft.unsigned],
    ['zerofill', draft.zerofill],
    ['binary', draft.binary],
    ['args', draft.args],
    ['array', draft.array],
    ['array_dimension', draft.arrayDimension],
    ['char_semantics', draft.charSemantics],
  ]
  for (const [name, value] of fields) writeElementField(element, name, value)
}

/** 新建词典词条并挂载到 dictionary，返回新 id */
function createWord(model: DiagramModel, draft: ColumnDraft): string {
  const dictionary = ensureChild(model.source, 'dictionary')
  const id = nextObjectId(model)
  const word = createElement('word', [createLeaf('id', id)])
  word.parent = dictionary
  dictionary.children.push(word)
  writeWord(word, draft)
  return id
}

/** 查找可编辑的普通列或全局共享分组列 */
function findColumn(model: DiagramModel, ownerId: string, draft: ColumnDraft): ColumnModel | undefined {
  if (draft.columnGroupId) {
    return model.columnGroups
      .find((group) => group.id === draft.columnGroupId)
      ?.columns.find((column) => column.id === draft.id)
  }
  const owner = [...model.tables, ...model.views].find((item) => item.id === ownerId)
  return owner?.columns.find((column) => column.id === draft.id && !column.columnGroupId)
}

/** 将字段草稿写回已知列；外键的类型和 TypeData 始终继承，不直接修改 */
function applyColumnDraft(model: DiagramModel, element: XmlElement, draft: ColumnDraft): void {
  const foreignKey =
    childrenOf(element, 'referenced_column').some((item) => item.text && item.text !== 'null') ||
    childrenOf(element, 'relation').some((item) => item.text && item.text !== 'null')

  if (!foreignKey) {
    const wordId = draft.wordId
      ? model.words.find((word) => word.id === draft.wordId)?.id
      : createWord(model, draft).toString()
    if (draft.wordId && !wordId) throw new Error(`词典不存在：${draft.wordId}`)
    const word = model.words.find((item) => item.id === wordId)
    if (word) writeWord(word.source, draft)
    writeElementField(element, 'word_id', wordId ?? '')
    writeElementField(element, 'physical_name', '')
    writeElementField(element, 'logical_name', '')
    writeElementField(element, 'description', '')
    writeElementField(element, 'type', draft.typeId)
  } else {
    writeElementField(element, 'physical_name', draft.physicalName)
    writeElementField(element, 'logical_name', draft.logicalName)
    writeElementField(element, 'description', draft.description)
  }

  const fields: Array<[string, string | boolean]> = [
    ['default_value', draft.defaultValue],
    ['constraint', draft.constraint],
    ['unique_key_name', draft.uniqueKeyName],
    ['not_null', draft.notNull],
    ['primary_key', draft.primaryKey],
    ['unique_key', draft.uniqueKey],
    ['auto_increment', draft.autoIncrement],
    ['character_set', draft.characterSet],
    ['collation', draft.collation],
  ]
  for (const [name, value] of fields) writeElementField(element, name, value)
  writeSequence(element, draft.autoIncrementSetting)
}

/** 直接保存画布或对象树中已有字段的草稿 */
export function writeColumnDraft(model: DiagramModel, ownerId: string, draft: ColumnDraft): boolean {
  const column = findColumn(model, ownerId, draft)
  if (!column) throw new Error(`字段不存在：${draft.id}`)
  applyColumnDraft(model, column.source, draft)
  return true
}

/** 校验待删除字段不会破坏现有关系，返回冲突说明 */
function assertColumnsRemovable(model: DiagramModel, columns: ColumnModel[]): void {
  for (const column of columns) {
    const referencing = model.relations.filter(
      (relation) => relation.referencedColumnId === column.id || column.relationIds.includes(relation.id),
    )
    if (referencing.length > 0 || column.referencedColumnIds.length > 0) {
      const relationNames = referencing.map((relation) => relation.name || relation.id).join('、')
      throw new Error(
        `字段“${column.logicalName || column.physicalName || column.id}”仍被关系使用${relationNames ? `：${relationNames}` : ''}，请先删除对应关系`,
      )
    }
  }
}

/** 更新索引成员，只重建已建模的 column 子节点 */
function writeIndexColumns(index: XmlElement, columns: IndexColumnDraft[], deleted: Set<string>): void {
  const container = ensureChild(index, 'columns')
  const existing = new Map(container.children.map((element) => [childText(element, 'id'), element]))
  const next = columns
    .filter((column) => !deleted.has(column.columnId))
    .map((column) => {
      const element = existing.get(column.columnId) ?? createElement('column')
      element.parent = container
      writeElementField(element, 'id', column.columnId)
      writeElementField(element, 'desc', column.desc)
      return element
    })
  container.children.splice(0, container.children.length, ...next)
}

/** 更新组合唯一键成员，过滤已删除字段 */
function writeUniqueKeyColumns(key: XmlElement, columnIds: string[], deleted: Set<string>): void {
  const container = ensureChild(key, 'columns')
  const existing = new Map(container.children.map((element) => [childText(element, 'id'), element]))
  const next = columnIds
    .filter((id) => !deleted.has(id))
    .map((id) => {
      const element = existing.get(id) ?? createElement('column', [createLeaf('id', id)])
      element.parent = container
      writeElementField(element, 'id', id)
      return element
    })
  container.children.splice(0, container.children.length, ...next)
}

/** 原子回写一个全局组及其字段，新增字段保存时才分配真实 id */
export function writeColumnGroupDraft(model: DiagramModel, draft: ColumnGroupDraft): boolean {
  const group = model.columnGroups.find((item) => item.id === draft.id)
  if (!group) throw new Error(`列分组不存在：${draft.id}`)
  if (!draft.groupName.trim()) throw new Error('列分组名称不能为空')
  const retainedIds = new Set(draft.columns.filter((column) => column.id).map((column) => column.id))
  const removed = group.columns.filter((column) => !retainedIds.has(column.id))
  assertColumnsRemovable(model, removed)

  writeElementField(group.source, 'group_name', draft.groupName)
  const container = ensureChild(group.source, 'columns')
  const ordered: XmlElement[] = []
  for (const columnDraft of draft.columns) {
    let element = group.columns.find((column) => column.id === columnDraft.id)?.source
    if (!element) {
      columnDraft.id = nextObjectId(model)
      columnDraft.columnGroupId = group.id
      element = createNormalColumn(columnDraft.id)
      element.parent = container
      container.children.push(element)
    }
    applyColumnDraft(model, element, columnDraft)
    ordered.push(element)
  }
  reorderKnownChildren(container, ordered, new Set(['normal_column']))
  return true
}

/**
 * 新建全局字段组，写入 <diagram><column_groups> 并返回新组 id。
 * 组内字段复用普通字段的字典与字段写入逻辑，保证与表内字段结构一致。
 */
export function createColumnGroupElement(model: DiagramModel, draft: ColumnGroupDraft): string {
  if (!draft.groupName.trim()) throw new Error('列分组名称不能为空')
  const id = nextObjectId(model)
  const container = ensureChild(model.source, 'column_groups')
  const group = createElement('column_group', [
    createLeaf('id', id),
    createLeaf('group_name', draft.groupName),
    createElement('columns', []),
  ])
  group.parent = container
  container.children.push(group)
  container.text = null

  const columns = ensureChild(group, 'columns')
  for (const columnDraft of draft.columns) {
    const columnId = nextObjectId(model)
    columnDraft.id = columnId
    columnDraft.columnGroupId = id
    const element = createNormalColumn(columnId)
    element.parent = columns
    columns.children.push(element)
    applyColumnDraft(model, element, columnDraft)
  }
  columns.text = null
  return id
}

/** 删除未被任何表或视图引用的全局字段组；被引用时抛出校验错误 */
export function removeColumnGroup(model: DiagramModel, groupId: string): boolean {
  const group = model.columnGroups.find((item) => item.id === groupId)
  if (!group) throw new Error(`列分组不存在：${groupId}`)
  const owner = [...model.tables, ...model.views].find((item) =>
    item.columns.some((column) => column.columnGroupId === groupId),
  )
  if (owner) throw new Error(`列分组仍被 ${owner.physicalName || owner.logicalName} 引用，不能删除`)
  const container = child(model.source, 'column_groups')
  const position = container?.children.indexOf(group.source) ?? -1
  if (!container || position < 0) throw new Error(`列分组节点不存在：${groupId}`)
  container.children.splice(position, 1)
  return true
}

/**
 * 原子回写整张表草稿，包括普通字段、组引用、全局组草稿、索引及组合唯一键。
 * 删除组条目只删除当前表引用；危险字段删除统一在写入前校验。
 */
export function writeTableDraft(model: DiagramModel, tableId: string, draft: TableDraft): boolean {
  const table = model.tables.find((item) => item.id === tableId)
  if (!table) throw new Error(`表不存在：${tableId}`)
  if (!draft.physicalName.trim()) throw new Error('表物理名不能为空')

  const normalDrafts = draft.entries.flatMap((entry) => (entry.kind === 'column' ? [entry.column] : []))
  const currentColumns = table.columns.filter((column) => !column.columnGroupId)
  const retainedIds = new Set(normalDrafts.filter((column) => column.id).map((column) => column.id))
  const removed = currentColumns.filter((column) => !retainedIds.has(column.id))
  assertColumnsRemovable(model, removed)
  const deletedIds = new Set(removed.map((column) => column.id))
  const referencedGroupIds = new Set(draft.entries.flatMap((entry) => (entry.kind === 'group' ? [entry.groupId] : [])))
  for (const groupId of referencedGroupIds) {
    if (!model.columnGroups.some((group) => group.id === groupId)) throw new Error(`列分组不存在：${groupId}`)
  }

  // 被关系引用的组合唯一键不能删除，否则 relation 会留下失效的 referenced_complex_unique_key
  const retainedUniqueSources = new Set(draft.complexUniqueKeys.map((key) => key.source))
  const removedUniqueKeys = table.complexUniqueKeys.filter((key) => !retainedUniqueSources.has(key.source))
  for (const key of removedUniqueKeys) {
    const referencing = model.relations.filter((relation) => relation.referencedComplexUniqueKeyId === key.id)
    if (referencing.length > 0) {
      throw new Error(`组合唯一键“${key.uniqueKeyName || key.id}”仍被关系使用，请先删除对应关系`)
    }
  }

  const tableFields: Array<[string, string]> = [
    ['physical_name', draft.physicalName],
    ['logical_name', draft.logicalName],
    ['description', draft.description],
    ['constraint', draft.constraint],
    ['primary_key_name', draft.primaryKeyName],
    ['option', draft.option],
  ]
  for (const [name, value] of tableFields) writeElementField(table.source, name, value)

  const properties = ensureChild(table.source, 'table_properties')
  const propertyFields: Array<[string, string | boolean]> = [
    ['schema', draft.tableProperties.schema],
    ['tablespace_id', draft.tableProperties.tablespaceId],
    ['storage_engine', draft.tableProperties.storageEngine],
    ['character_set', draft.tableProperties.characterSet],
    ['collation', draft.tableProperties.collation],
    ['primary_key_length_of_text', draft.tableProperties.primaryKeyLengthOfText],
    ['without_oids', draft.tableProperties.withoutOids],
  ]
  for (const [name, value] of propertyFields) writeElementField(properties, name, value)

  // 表内组管理只修改草稿，最外层表保存时在此统一写入全局组。
  for (const groupDraft of draft.groups) {
    if (referencedGroupIds.has(groupDraft.id)) writeColumnGroupDraft(model, groupDraft)
  }

  const container = ensureChild(table.source, 'columns')
  const normalElements = new Map<ColumnDraft, XmlElement>()
  for (const columnDraft of normalDrafts) {
    let element = currentColumns.find((column) => column.id === columnDraft.id)?.source
    if (!element) {
      columnDraft.id = nextObjectId(model)
      element = createNormalColumn(columnDraft.id)
      element.parent = container
      container.children.push(element)
    }
    applyColumnDraft(model, element, columnDraft)
    normalElements.set(columnDraft, element)
  }

  const groupReferences = new Map<string, XmlElement[]>()
  for (const element of childrenOf(container, 'column_group')) {
    const id = (element.text ?? '').trim()
    const queue = groupReferences.get(id) ?? []
    queue.push(element)
    groupReferences.set(id, queue)
  }
  const ordered: XmlElement[] = []
  for (const entry of draft.entries) {
    if (entry.kind === 'column') {
      ordered.push(normalElements.get(entry.column)!)
      continue
    }
    const reference = groupReferences.get(entry.groupId)?.shift() ?? createLeaf('column_group', entry.groupId)
    reference.text = entry.groupId
    ordered.push(reference)
  }
  reorderKnownChildren(container, ordered, new Set(['normal_column', 'column_group']))

  // 索引：按草稿 origin 定位已有节点；删除未保留的索引，新增草稿创建 ERMaster 的历史标签 <inidex>
  const indexesContainer = ensureChild(table.source, 'indexes')
  const retainedOrigins = new Set(draft.indexes.flatMap((item) => (item.origin >= 0 ? [item.origin] : [])))
  table.indexes.forEach((current, position) => {
    if (retainedOrigins.has(position)) return
    const index = indexesContainer.children.indexOf(current.source)
    if (index >= 0) indexesContainer.children.splice(index, 1)
  })
  for (const indexDraft of draft.indexes) {
    const existing = indexDraft.origin >= 0 ? table.indexes[indexDraft.origin] : undefined
    const element = existing?.source ?? createElement('inidex')
    if (!existing) {
      element.parent = indexesContainer
      indexesContainer.children.push(element)
      indexesContainer.text = null
    }
    const fields: Array<[string, string | boolean]> = [
      ['name', indexDraft.name],
      ['type', indexDraft.type],
      ['non_unique', indexDraft.nonUnique],
      ['full_text', indexDraft.fullText],
      ['description', indexDraft.description],
    ]
    for (const [name, value] of fields) writeElementField(element, name, value)
    writeIndexColumns(element, indexDraft.columns, deletedIds)
  }

  // 组合唯一键：先移除草稿中已删除的节点，再原位更新已有键并为新增键创建节点
  const uniqueKeyContainer = ensureChild(table.source, 'complex_unique_key_list')
  for (const key of removedUniqueKeys) {
    const position = uniqueKeyContainer.children.indexOf(key.source)
    if (position >= 0) uniqueKeyContainer.children.splice(position, 1)
  }
  for (const keyDraft of draft.complexUniqueKeys) {
    const current = table.complexUniqueKeys.find((key) => key.source === keyDraft.source)
    const element = current?.source ?? keyDraft.source
    if (!current) {
      keyDraft.id = nextObjectId(model)
      element.parent = uniqueKeyContainer
      uniqueKeyContainer.children.push(element)
      uniqueKeyContainer.text = null
    }
    writeElementField(element, 'id', keyDraft.id)
    writeElementField(element, 'name', keyDraft.uniqueKeyName)
    writeUniqueKeyColumns(element, keyDraft.columnIds, deletedIds)
  }
  return true
}

/** 统计块引用数量，防止画布排序意外增删字段或组引用 */
function entryCounts(entries: TableEntryRef[]): Map<string, number> {
  const result = new Map<string, number>()
  for (const entry of entries) {
    const key = `${entry.kind}:${entry.id}`
    result.set(key, (result.get(key) ?? 0) + 1)
  }
  return result
}

/** 画布拖放后的块级排序，只接受原有字段和组引用的重排 */
export function writeTableEntryOrder(model: DiagramModel, tableId: string, entries: TableEntryRef[]): boolean {
  const table = model.tables.find((item) => item.id === tableId)
  if (!table) throw new Error(`表不存在：${tableId}`)
  const current = tableEntryRefs(table)
  if (
    current.map((entry) => `${entry.kind}:${entry.id}`).join('|') ===
    entries.map((entry) => `${entry.kind}:${entry.id}`).join('|')
  ) {
    return false
  }
  const beforeCounts = entryCounts(current)
  const afterCounts = entryCounts(entries)
  if (
    beforeCounts.size !== afterCounts.size ||
    [...beforeCounts].some(([key, count]) => afterCounts.get(key) !== count)
  ) {
    throw new Error('画布排序不能新增或删除字段与组引用')
  }

  const container = ensureChild(table.source, 'columns')
  const normalColumns = new Map(
    table.columns.filter((column) => !column.columnGroupId).map((column) => [column.id, column.source]),
  )
  const groupReferences = new Map<string, XmlElement[]>()
  for (const element of childrenOf(container, 'column_group')) {
    const id = (element.text ?? '').trim()
    const queue = groupReferences.get(id) ?? []
    queue.push(element)
    groupReferences.set(id, queue)
  }
  const ordered = entries.map((entry) => {
    if (entry.kind === 'column') {
      const element = normalColumns.get(entry.id)
      if (!element) throw new Error(`字段不存在：${entry.id}`)
      return element
    }
    const element = groupReferences.get(entry.id)?.shift()
    if (!element) throw new Error(`组引用不存在：${entry.id}`)
    return element
  })
  reorderKnownChildren(container, ordered, new Set(['normal_column', 'column_group']))
  return true
}
