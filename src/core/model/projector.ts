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
 * 只读投影：把保真 XML 树映射为领域模型。
 *
 * 关键语义与 XMLLoader 保持一致：
 * - 列的名称/类型优先取词典（word_id），其次取列自身字段
 * - 外键列（referenced_column 非空）的名称与类型继承被引用列，可多级递归
 * - 文本 "null" 表示空值，索引标签名为历史拼写 inidex
 */
import type { ErmDocument } from '../parser/erm-document'
import { child, childrenOf, childText, type XmlElement } from '../xml/types'
import type {
  ColumnGroupModel,
  ColumnModel,
  DiagramModel,
  IndexModel,
  NodeGeometry,
  NoteModel,
  RelationModel,
  SequenceModel,
  TableModel,
  TablePropertiesModel,
  ViewModel,
  WordModel,
} from './types'

/** 空值归一化：ERMaster 用字符串 null 表示空 */
function nil(value: string): string {
  return value === 'null' ? '' : value
}

function bool(element: XmlElement, name: string, fallback = false): boolean {
  const target = child(element, name)
  if (!target?.text) return fallback
  return target.text === 'true'
}

function num(element: XmlElement, name: string, fallback = 0): number {
  const value = Number(childText(element, name))
  return Number.isFinite(value) ? value : fallback
}

/** 读取节点的画布几何信息（含字体） */
function readGeometry(element: XmlElement): NodeGeometry {
  const color = child(element, 'color')
  return {
    x: num(element, 'x'),
    y: num(element, 'y'),
    width: num(element, 'width'),
    height: num(element, 'height'),
    color: {
      r: color ? num(color, 'r', 255) : 255,
      g: color ? num(color, 'g', 255) : 255,
      b: color ? num(color, 'b', 255) : 255,
    },
    fontName: childText(element, 'font_name') || 'Arial',
    fontSize: Number(childText(element, 'font_size')) || 14,
  }
}

/** 组装显示用类型，例如 varchar(n) + 255 → varchar(255) */
export function renderType(type: string, length: string, decimal: string): string {
  if (!type) return ''
  if (!type.includes('(')) return type
  const len = nil(length)
  const dec = nil(decimal)
  if (!len) return type.replace(/\s*\([^)]*\)/, '')
  return type.replace(/\(([^)]*)\)/, (_whole, args: string) => {
    const replaced = args.replace(/\bn\b/, len).replace(/\bm\b/, dec || '0')
    return `(${replaced})`
  })
}

/** 投影上下文：词典与列索引，用于名称继承 */
interface ProjectContext {
  words: Map<string, WordModel>
  columnElements: Map<string, XmlElement>
  /** 全局列分组：组 id → 展开后的列，表内的 <column_group>id</column_group> 由此展开 */
  groups: Map<string, ColumnModel[]>
}

/** 解析列的显示名称、完整类型数据与描述，处理词典与外键继承。 */
function resolveColumn(
  element: XmlElement,
  context: ProjectContext,
  seen = new Set<string>(),
): {
  physicalName: string
  logicalName: string
  type: string
  typeId: string
  length: string
  decimal: string
  unsigned: boolean
  zerofill: boolean
  binary: boolean
  args: string
  array: boolean
  arrayDimension: string
  charSemantics: boolean
  description: string
} {
  const ownPhysical = nil(childText(element, 'physical_name'))
  const ownLogical = nil(childText(element, 'logical_name'))
  const ownDescription = nil(childText(element, 'description'))

  // 外键的名称和描述允许覆盖，但类型及 TypeData 始终继承被引用列。
  const referencedId = childText(element, 'referenced_column')
  if (referencedId && referencedId !== 'null' && !seen.has(referencedId)) {
    const referenced = context.columnElements.get(referencedId)
    if (referenced) {
      seen.add(referencedId)
      const resolved = resolveColumn(referenced, context, seen)
      // XMLLoader 会把 serial 外键降级为普通整数，避免子列隐式创建序列。
      const typeId =
        resolved.typeId === 'serial' ? 'integer' : resolved.typeId === 'bigserial' ? 'bigint' : resolved.typeId
      return {
        ...resolved,
        typeId,
        type: renderType(typeId, resolved.length, resolved.decimal),
        physicalName: ownPhysical || resolved.physicalName,
        logicalName: ownLogical || resolved.logicalName,
        description: ownDescription || resolved.description,
      }
    }
  }

  const wordId = childText(element, 'word_id')
  const word = wordId ? context.words.get(wordId) : undefined
  const typeId = word ? word.type : nil(childText(element, 'type'))
  const length = word ? word.length : nil(childText(element, 'length'))
  const decimal = word ? word.decimal : nil(childText(element, 'decimal'))
  return {
    physicalName: ownPhysical || word?.physicalName || '',
    logicalName: ownLogical || word?.logicalName || '',
    type: renderType(typeId, length, decimal),
    typeId,
    length,
    decimal,
    unsigned: word?.unsigned ?? bool(element, 'unsigned'),
    zerofill: word?.zerofill ?? bool(element, 'zerofill'),
    binary: word?.binary ?? bool(element, 'binary'),
    args: word?.args ?? nil(childText(element, 'args')),
    array: word?.array ?? bool(element, 'array'),
    arrayDimension: word?.arrayDimension ?? nil(childText(element, 'array_dimension')),
    charSemantics: word?.charSemantics ?? bool(element, 'char_semantics'),
    description: ownDescription || word?.description || '',
  }
}

/** 投影单个列元素 */
function projectColumn(element: XmlElement, context: ProjectContext): ColumnModel {
  const resolved = resolveColumn(element, context)
  const referenced = childText(element, 'referenced_column')
  return {
    id: childText(element, 'id'),
    wordId: childText(element, 'word_id'),
    columnGroupId: '',
    ...resolved,
    defaultValue: nil(childText(element, 'default_value')),
    constraint: nil(childText(element, 'constraint')),
    uniqueKeyName: nil(childText(element, 'unique_key_name')),
    notNull: bool(element, 'not_null'),
    primaryKey: bool(element, 'primary_key'),
    uniqueKey: bool(element, 'unique_key'),
    autoIncrement: bool(element, 'auto_increment'),
    foreignKey: bool(element, 'foreign_key') || (referenced !== '' && referenced !== 'null'),
    characterSet: nil(childText(element, 'character_set')),
    collation: nil(childText(element, 'collation')),
    referencedColumnIds: childrenOf(element, 'referenced_column')
      .map((item) => item.text ?? '')
      .filter((id) => id && id !== 'null'),
    relationIds: childrenOf(element, 'relation')
      .map((item) => item.text ?? '')
      .filter((id) => id && id !== 'null'),
    referencedByRelationIds: [],
    autoIncrementSetting: projectSequence(child(element, 'sequence'), element),
    source: element,
  }
}

/** 投影表内索引 */
function projectIndexes(table: XmlElement, context: ProjectContext): IndexModel[] {
  const container = child(table, 'indexes')
  if (!container) return []
  return container.children.map((element) => {
    const columns = child(element, 'columns')?.children.map((columnElement) => {
      const columnId = childText(columnElement, 'id')
      const referenced = context.columnElements.get(columnId)
      return {
        columnId,
        columnName: referenced ? resolveColumn(referenced, context).physicalName : columnId,
        desc: bool(columnElement, 'desc', true),
      }
    })
    return {
      name: nil(childText(element, 'name')),
      type: nil(childText(element, 'type')),
      nonUnique: bool(element, 'non_unique', true),
      fullText: bool(element, 'full_text'),
      description: nil(childText(element, 'description')),
      columns: columns ?? [],
      source: element,
    }
  })
}

/**
 * 投影 columns 容器：普通列直接投影，<column_group> 引用展开为全局分组的列。
 * 展开列是分组列的浅拷贝，source 仍指向分组定义节点，编辑时需注意共享语义。
 */
function projectColumns(container: XmlElement | undefined, context: ProjectContext): ColumnModel[] {
  const result: ColumnModel[] = []
  for (const element of container?.children ?? []) {
    if (element.name === 'normal_column') {
      result.push(projectColumn(element, context))
    } else if (element.name === 'column_group') {
      const groupId = (element.text ?? '').trim()
      for (const column of context.groups.get(groupId) ?? []) {
        result.push({ ...column, columnGroupId: groupId })
      }
    }
  }
  return result
}

/** 读取方言表属性；不存在的字段按 ERMaster 默认值处理。 */
export function projectTableProperties(element: XmlElement | undefined): TablePropertiesModel {
  return {
    schema: element ? nil(childText(element, 'schema')) : '',
    tablespaceId: element ? nil(childText(element, 'tablespace_id')) : '',
    storageEngine: element ? nil(childText(element, 'storage_engine')) : '',
    characterSet: element ? nil(childText(element, 'character_set')) : '',
    collation: element ? nil(childText(element, 'collation')) : '',
    primaryKeyLengthOfText: element ? nil(childText(element, 'primary_key_length_of_text')) : '',
    withoutOids: element ? bool(element, 'without_oids') : false,
  }
}

/** 投影表 */
function projectTable(element: XmlElement, context: ProjectContext): TableModel {
  const columns = child(element, 'columns')?.children ?? []
  for (const column of columns) context.columnElements.set(childText(column, 'id'), column)
  return {
    kind: 'table',
    id: childText(element, 'id'),
    ...readGeometry(element),
    physicalName: nil(childText(element, 'physical_name')),
    logicalName: nil(childText(element, 'logical_name')),
    description: nil(childText(element, 'description')),
    schema: nil(childText(child(element, 'table_properties') ?? element, 'schema')),
    constraint: nil(childText(element, 'constraint')),
    primaryKeyName: nil(childText(element, 'primary_key_name')),
    option: nil(childText(element, 'option')),
    columns: projectColumns(child(element, 'columns'), context),
    indexes: projectIndexes(element, context),
    complexUniqueKeys: (child(element, 'complex_unique_key_list')?.children ?? []).map((uniqueKey) => ({
      id: childText(uniqueKey, 'id'),
      uniqueKeyName: nil(childText(uniqueKey, 'name')),
      columnIds: (child(uniqueKey, 'columns')?.children ?? []).map((column) => childText(column, 'id')),
      source: uniqueKey,
    })),
    tableProperties: projectTableProperties(child(element, 'table_properties')),
    source: element,
  }
}

/** 投影视图 */
function projectView(element: XmlElement, context: ProjectContext): ViewModel {
  return {
    kind: 'view',
    id: childText(element, 'id'),
    ...readGeometry(element),
    physicalName: nil(childText(element, 'physical_name')),
    logicalName: nil(childText(element, 'logical_name')),
    description: nil(childText(element, 'description')),
    sql: childText(element, 'sql'),
    schema: nil(childText(child(element, 'view_properties') ?? element, 'schema')),
    columns: projectColumns(child(element, 'columns'), context),
    source: element,
  }
}

/** 投影备注 */
function projectNote(element: XmlElement): NoteModel {
  const referencedTableId = childText(element, 'referenced_table_id') || undefined
  return {
    kind: 'note',
    id: childText(element, 'id'),
    ...readGeometry(element),
    text: childText(element, 'text'),
    referencedTableId,
    source: element,
  }
}

/** 读取 xp/yp 百分比：ERMaster 用 -1 表示未设置；返回 undefined 时调用方视为自动 */
function readLocationp(element: XmlElement, name: string): number | undefined {
  const value = childText(element, name)
  if (!value) return undefined
  const n = Number(value)
  if (!Number.isFinite(n) || n === -1) return undefined
  return n
}

/** 投影表间关系，按 id 去重（同一关系会在多张表的 connections 中重复出现） */
function projectRelations(element: XmlElement, into: Map<string, RelationModel>): void {
  for (const relation of childrenOf(child(element, 'connections') ?? element, 'relation')) {
    const id = childText(relation, 'id')
    if (!id || into.has(id)) continue
    into.set(id, {
      id,
      name: nil(childText(relation, 'name')),
      sourceTableId: childText(relation, 'source'),
      targetTableId: childText(relation, 'target'),
      referencedColumnId: nil(childText(relation, 'referenced_column')),
      referencedComplexUniqueKeyId: nil(childText(relation, 'referenced_complex_unique_key')),
      parentCardinality: nil(childText(relation, 'parent_cardinality')),
      childCardinality: nil(childText(relation, 'child_cardinality')),
      referenceForPk: bool(relation, 'reference_for_pk'),
      onDeleteAction: nil(childText(relation, 'on_delete_action')),
      onUpdateAction: nil(childText(relation, 'on_update_action')),
      sourceXp: readLocationp(relation, 'source_xp'),
      sourceYp: readLocationp(relation, 'source_yp'),
      targetXp: readLocationp(relation, 'target_xp'),
      targetYp: readLocationp(relation, 'target_yp'),
      bendpoints: childrenOf(relation, 'bendpoint').map((bendpoint) => ({
        x: num(bendpoint, 'x'),
        y: num(bendpoint, 'y'),
        relative: bool(bendpoint, 'relative'),
      })),
      sourceTable: '',
      targetTable: '',
      referencedColumn: '',
      source: relation,
    })
  }
}

/** 投影序列；列缺少自动增量设置时返回空设置，source 指向列本身。 */
function projectSequence(element: XmlElement | undefined, fallbackSource?: XmlElement): SequenceModel {
  return {
    id: element ? nil(childText(element, 'id')) : '',
    name: element ? nil(childText(element, 'name')) : '',
    schema: element ? nil(childText(element, 'schema')) : '',
    increment: element ? nil(childText(element, 'increment')) : '',
    minValue: element ? nil(childText(element, 'min_value')) : '',
    maxValue: element ? nil(childText(element, 'max_value')) : '',
    start: element ? nil(childText(element, 'start')) : '',
    cache: element ? nil(childText(element, 'cache')) : '',
    dataType: element ? nil(childText(element, 'data_type')) : '',
    decimalSize: element ? nil(childText(element, 'decimal_size')) : '',
    nocache: element ? bool(element, 'nocache') : false,
    cycle: element ? bool(element, 'cycle') : false,
    order: element ? bool(element, 'order') : false,
    description: element ? nil(childText(element, 'description')) : '',
    source: element ?? fallbackSource!,
  }
}

/** 把整个文档投影为领域模型 */
export function projectDiagram(document: ErmDocument): DiagramModel {
  const context: ProjectContext = { words: new Map(), columnElements: new Map(), groups: new Map() }

  const words = childrenOf(document.root, 'dictionary').flatMap((dictionary) =>
    childrenOf(dictionary, 'word').map((element) => {
      const word: WordModel = {
        id: childText(element, 'id'),
        physicalName: nil(childText(element, 'physical_name')),
        logicalName: nil(childText(element, 'logical_name')),
        type: nil(childText(element, 'type')),
        length: nil(childText(element, 'length')),
        decimal: nil(childText(element, 'decimal')),
        description: nil(childText(element, 'description')),
        unsigned: bool(element, 'unsigned'),
        zerofill: bool(element, 'zerofill'),
        binary: bool(element, 'binary'),
        args: nil(childText(element, 'args')),
        array: bool(element, 'array'),
        arrayDimension: nil(childText(element, 'array_dimension')),
        charSemantics: bool(element, 'char_semantics'),
        source: element,
      }
      context.words.set(word.id, word)
      return word
    }),
  )

  const contents = document.contents
  const nodes = contents?.children ?? []

  // 先登记全部列，保证外键继承可以跨表解析
  for (const node of nodes) {
    for (const column of childrenOf(child(node, 'columns') ?? node, 'normal_column')) {
      context.columnElements.set(childText(column, 'id'), column)
    }
  }

  // 全局列分组必须先于表投影：表内的分组引用要在这里展开
  const columnGroups: ColumnGroupModel[] = childrenOf(
    child(document.root, 'column_groups') ?? document.root,
    'column_group',
  ).map((element) => {
    const columns = childrenOf(child(element, 'columns') ?? element, 'normal_column').map((column) => {
      context.columnElements.set(childText(column, 'id'), column)
      return projectColumn(column, context)
    })
    const group: ColumnGroupModel = {
      id: childText(element, 'id'),
      groupName: nil(childText(element, 'group_name')),
      columns,
      source: element,
    }
    context.groups.set(group.id, columns)
    return group
  })

  const relations = new Map<string, RelationModel>()
  for (const node of nodes) projectRelations(node, relations)

  const tables = nodes.filter((node) => node.name === 'table').map((node) => projectTable(node, context))
  const views = nodes.filter((node) => node.name === 'view').map((node) => projectView(node, context))
  const notes = nodes.filter((node) => node.name === 'note').map(projectNote)

  const sequences = childrenOf(child(document.root, 'sequence_set') ?? document.root, 'sequence').map((element) =>
    projectSequence(element),
  )

  // 第二遍：把关系中的节点/列 id 翻译成物理名，并标记全部被引用键。
  const tableById = new Map(tables.map((table) => [table.id, table]))
  for (const relation of relations.values()) {
    // 连接线的 source 是父表（被引用侧），target 是子表（外键侧）
    const source = tableById.get(relation.sourceTableId)
    relation.sourceTable = source?.physicalName ?? ''
    relation.targetTable = tableById.get(relation.targetTableId)?.physicalName ?? ''
    let referencedColumns: ColumnModel[] = []
    if (relation.referenceForPk) {
      referencedColumns = source?.columns.filter((column) => column.primaryKey && !column.columnGroupId) ?? []
    } else if (relation.referencedComplexUniqueKeyId) {
      const key = source?.complexUniqueKeys.find((item) => item.id === relation.referencedComplexUniqueKeyId)
      referencedColumns =
        key?.columnIds.flatMap((id) => {
          const column = source?.columns.find((item) => item.id === id)
          return column ? [column] : []
        }) ?? []
    } else if (relation.referencedColumnId) {
      const column = source?.columns.find((item) => item.id === relation.referencedColumnId)
      if (column) referencedColumns = [column]
    }
    relation.referencedColumn = referencedColumns.map((column) => column.physicalName).join(', ')
    for (const column of referencedColumns) column.referencedByRelationIds.push(relation.id)
  }

  return {
    source: document.root,
    database: document.database,
    tables,
    views,
    notes,
    words,
    relations: [...relations.values()],
    sequences,
    columnGroups,
  }
}
