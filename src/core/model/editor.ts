/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

/**
 * 领域模型编辑操作。
 *
 * 所有修改都直接回写模型对象的 source XML 节点，调用方随后重新投影，
 * 从而保留未建模字段，并让 XML 树继续作为文档的唯一数据源。
 */
import {
  child,
  childrenOf,
  childText,
  createElement,
  createLeaf,
  setChildText,
  type XmlElement,
} from '../xml/types'
import type {
  ColumnModel,
  ComplexUniqueKeyModel,
  DiagramModel,
  IndexModel,
  SequenceModel,
  TableModel,
  TablePropertiesModel,
} from './types'

/** ERMaster 用 null 文本表示空的可选数值或引用 */
const NULLABLE_FIELDS = new Set(['length', 'decimal', 'array_dimension', 'referenced_column', 'referenced_complex_unique_key'])

/** 新增叶子字段时的 canonical 顺序；已有节点不会因编辑而移动 */
const FIELD_ORDERS: Record<string, string[]> = {
  normal_column: [
    'word_id', 'id', 'referenced_column', 'relation', 'description', 'unique_key_name',
    'logical_name', 'physical_name', 'type', 'length', 'decimal', 'constraint', 'default_value',
    'auto_increment', 'foreign_key', 'not_null', 'primary_key', 'unique_key', 'character_set',
    'collation', 'sequence', 'auto_increment_setting',
  ],
  word: [
    'id', 'length', 'decimal', 'array', 'array_dimension', 'unsigned', 'zerofill', 'binary',
    'args', 'char_semantics', 'description', 'logical_name', 'physical_name', 'type',
  ],
  column_group: ['id', 'group_name', 'columns'],
  inidex: ['full_text', 'non_unique', 'name', 'type', 'description', 'columns'],
  index: ['full_text', 'non_unique', 'name', 'type', 'description', 'columns'],
  column: ['id', 'desc'],
  sequence: [
    'name', 'schema', 'increment', 'min_value', 'max_value', 'start', 'cache', 'nocache',
    'cycle', 'order', 'description', 'data_type', 'decimal_size',
  ],
  relation: [
    'id', 'source', 'target', 'source_xp', 'source_yp', 'target_xp', 'target_yp', 'color',
    'child_cardinality', 'parent_cardinality', 'reference_for_pk', 'name', 'on_delete_action',
    'on_update_action', 'referenced_column', 'referenced_complex_unique_key', 'bendpoint',
  ],
  table_properties: [
    'schema', 'tablespace_id', 'storage_engine', 'character_set', 'collation',
    'primary_key_length_of_text', 'without_oids',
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

/**
 * 批量回写表、视图或备注的画布坐标。
 * 坐标按 ERMaster 的整数格式保存；返回实际发生变化的节点数量。
 */
export function writeNodePositions(model: DiagramModel, positions: NodePosition[]): number {
  const nodes = new Map(
    [...model.tables, ...model.views, ...model.notes].map((node) => [node.id, node]),
  )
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

/** 表编辑草稿；索引和组合唯一键保留 source 以便原位更新未知 XML 字段 */
export interface TableDraft {
  physicalName: string
  logicalName: string
  description: string
  constraint: string
  primaryKeyName: string
  option: string
  columns: ColumnDraft[]
  indexes: IndexModel[]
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
      id: '', name: '', schema: '', increment: '', minValue: '', maxValue: '', start: '', cache: '',
      dataType: '', decimalSize: '0', nocache: false, cycle: false, order: false, description: '',
      source: createElement('sequence'),
    },
  }
}

/** 把表投影复制为完整草稿，避免弹窗输入过程中直接修改 XML */
export function toTableDraft(table: TableModel): TableDraft {
  return {
    physicalName: table.physicalName,
    logicalName: table.logicalName,
    description: table.description,
    constraint: table.constraint,
    primaryKeyName: table.primaryKeyName,
    option: table.option,
    columns: table.columns.map(toColumnDraft),
    indexes: table.indexes.map((index) => ({
      ...index,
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
function nextObjectId(model: DiagramModel): string {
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
function ensureChild(parent: XmlElement, name: string): XmlElement {
  const existing = child(parent, name)
  if (existing) return existing
  const created = createElement(name)
  created.parent = parent
  parent.children.push(created)
  parent.text = null
  return created
}

/** 新建完整 normal_column，默认值与 Java 字段对话框的空字段一致 */
function createNormalColumn(id: string): XmlElement {
  const column = createElement('normal_column')
  const defaults: Array<[string, string]> = [
    ['word_id', ''], ['id', id], ['description', ''], ['unique_key_name', ''],
    ['logical_name', ''], ['physical_name', ''], ['type', 'varchar(n)'],
    ['length', 'null'], ['decimal', 'null'], ['constraint', ''], ['default_value', ''],
    ['auto_increment', 'false'], ['foreign_key', 'false'], ['not_null', 'false'],
    ['primary_key', 'false'], ['unique_key', 'false'], ['character_set', ''], ['collation', ''],
  ]
  for (const [name, value] of defaults) setChildText(column, name, value, FIELD_ORDERS.normal_column)
  const sequence = createElement('sequence')
  sequence.parent = column
  for (const name of FIELD_ORDERS.sequence) {
    const value = ['nocache', 'cycle', 'order'].includes(name)
      ? 'false'
      : name === 'decimal_size' ? '0' : ''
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
    ['name', sequence.name], ['schema', sequence.schema], ['increment', sequence.increment],
    ['min_value', sequence.minValue], ['max_value', sequence.maxValue], ['start', sequence.start],
    ['cache', sequence.cache], ['nocache', sequence.nocache], ['cycle', sequence.cycle],
    ['order', sequence.order], ['description', sequence.description],
    ['data_type', sequence.dataType], ['decimal_size', sequence.decimalSize],
  ]
  for (const [name, value] of fields) writeElementField(target, name, value)
}

/** 将名称、类型和 TypeData 写入词典词条 */
function writeWord(element: XmlElement, draft: ColumnDraft): void {
  const fields: Array<[string, string | boolean]> = [
    ['physical_name', draft.physicalName], ['logical_name', draft.logicalName],
    ['description', draft.description], ['type', draft.typeId], ['length', draft.length],
    ['decimal', draft.decimal], ['unsigned', draft.unsigned], ['zerofill', draft.zerofill],
    ['binary', draft.binary], ['args', draft.args], ['array', draft.array],
    ['array_dimension', draft.arrayDimension], ['char_semantics', draft.charSemantics],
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
    return model.columnGroups.find((group) => group.id === draft.columnGroupId)
      ?.columns.find((column) => column.id === draft.id)
  }
  const owner = [...model.tables, ...model.views].find((item) => item.id === ownerId)
  return owner?.columns.find((column) => column.id === draft.id && !column.columnGroupId)
}

/** 将字段草稿写回已知列；外键的类型和 TypeData 始终继承，不直接修改 */
function applyColumnDraft(model: DiagramModel, element: XmlElement, draft: ColumnDraft): void {
  const foreignKey = childrenOf(element, 'referenced_column').some((item) => item.text && item.text !== 'null')
    || childrenOf(element, 'relation').some((item) => item.text && item.text !== 'null')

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
    ['default_value', draft.defaultValue], ['constraint', draft.constraint],
    ['unique_key_name', draft.uniqueKeyName], ['not_null', draft.notNull],
    ['primary_key', draft.primaryKey], ['unique_key', draft.uniqueKey],
    ['auto_increment', draft.autoIncrement], ['character_set', draft.characterSet],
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
    const referencing = model.relations.filter((relation) =>
      relation.referencedColumnId === column.id || column.relationIds.includes(relation.id),
    )
    if (referencing.length > 0 || column.referencedColumnIds.length > 0) {
      const relationNames = referencing.map((relation) => relation.name || relation.id).join('、')
      throw new Error(`字段“${column.logicalName || column.physicalName || column.id}”仍被关系使用${relationNames ? `：${relationNames}` : ''}，请先删除对应关系`)
    }
  }
}

/** 更新索引成员，只重建已建模的 column 子节点 */
function writeIndexColumns(index: XmlElement, columns: IndexModel['columns'], deleted: Set<string>): void {
  const container = ensureChild(index, 'columns')
  const existing = new Map(container.children.map((element) => [childText(element, 'id'), element]))
  const next = columns.filter((column) => !deleted.has(column.columnId)).map((column) => {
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
  const next = columnIds.filter((id) => !deleted.has(id)).map((id) => {
    const element = existing.get(id) ?? createElement('column', [createLeaf('id', id)])
    element.parent = container
    writeElementField(element, 'id', id)
    return element
  })
  container.children.splice(0, container.children.length, ...next)
}

/**
 * 原子回写整张表草稿，包括普通字段增删、共享字段编辑、索引及组合唯一键。
 * 所有危险删除在写入前统一校验；store.commit 负责异常时恢复完整 XML 快照。
 */
export function writeTableDraft(model: DiagramModel, tableId: string, draft: TableDraft): boolean {
  const table = model.tables.find((item) => item.id === tableId)
  if (!table) throw new Error(`表不存在：${tableId}`)
  if (!draft.physicalName.trim()) throw new Error('表物理名不能为空')

  const currentColumns = table.columns.filter((column) => !column.columnGroupId)
  const retainedIds = new Set(draft.columns.filter((column) => column.id && !column.columnGroupId).map((column) => column.id))
  const removed = currentColumns.filter((column) => !retainedIds.has(column.id))
  assertColumnsRemovable(model, removed)
  const deletedIds = new Set(removed.map((column) => column.id))

  const tableFields: Array<[string, string]> = [
    ['physical_name', draft.physicalName], ['logical_name', draft.logicalName],
    ['description', draft.description], ['constraint', draft.constraint],
    ['primary_key_name', draft.primaryKeyName], ['option', draft.option],
  ]
  for (const [name, value] of tableFields) writeElementField(table.source, name, value)

  const properties = ensureChild(table.source, 'table_properties')
  const propertyFields: Array<[string, string | boolean]> = [
    ['schema', draft.tableProperties.schema], ['tablespace_id', draft.tableProperties.tablespaceId],
    ['storage_engine', draft.tableProperties.storageEngine], ['character_set', draft.tableProperties.characterSet],
    ['collation', draft.tableProperties.collation],
    ['primary_key_length_of_text', draft.tableProperties.primaryKeyLengthOfText],
    ['without_oids', draft.tableProperties.withoutOids],
  ]
  for (const [name, value] of propertyFields) writeElementField(properties, name, value)

  const container = ensureChild(table.source, 'columns')
  for (const columnDraft of draft.columns) {
    if (columnDraft.columnGroupId) {
      const shared = model.columnGroups.find((group) => group.id === columnDraft.columnGroupId)
        ?.columns.find((column) => column.id === columnDraft.id)
      if (!shared) throw new Error(`共享字段不存在：${columnDraft.id}`)
      applyColumnDraft(model, shared.source, columnDraft)
      continue
    }

    let element = currentColumns.find((column) => column.id === columnDraft.id)?.source
    if (!element) {
      columnDraft.id = nextObjectId(model)
      element = createNormalColumn(columnDraft.id)
      element.parent = container
      container.children.push(element)
    }
    applyColumnDraft(model, element, columnDraft)
  }

  for (const column of removed) {
    const parent = column.source.parent
    const index = parent?.children.indexOf(column.source) ?? -1
    if (parent && index >= 0) parent.children.splice(index, 1)
  }

  for (const indexDraft of draft.indexes) {
    const current = table.indexes.find((index) => index.source === indexDraft.source)
    if (!current) continue
    const fields: Array<[string, string | boolean]> = [
      ['name', indexDraft.name], ['type', indexDraft.type], ['non_unique', indexDraft.nonUnique],
      ['full_text', indexDraft.fullText], ['description', indexDraft.description],
    ]
    for (const [name, value] of fields) writeElementField(current.source, name, value)
    writeIndexColumns(current.source, indexDraft.columns, deletedIds)
  }

  for (const keyDraft of draft.complexUniqueKeys) {
    const current = table.complexUniqueKeys.find((key) => key.source === keyDraft.source)
    if (!current) continue
    writeElementField(current.source, 'name', keyDraft.uniqueKeyName)
    writeUniqueKeyColumns(current.source, keyDraft.columnIds, deletedIds)
  }
  return true
}
