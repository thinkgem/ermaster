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
 * 关系草稿与外键回写。
 *
 * 简单属性编辑只修改 relation 节点；父表、子表或引用项变化时才重绑外键，
 * 并优先复用引用相同列的现有外键，保留用户修改和其他关系引用。
 */
import { createNormalColumn, ensureChild, nextObjectId, writeElementField } from './editor'
import type { ColumnModel, DiagramModel, RelationModel, TableModel } from './types'
import { child, childrenOf, childText, createElement, createLeaf, type XmlElement } from '../xml/types'

/** 关系引用方式，与 Java 关系对话框的候选顺序一致 */
export type RelationReferenceKind = 'primaryKey' | 'complexUniqueKey' | 'column'

/** 可编辑的关系草稿；id 为空表示新增关系 */
export interface RelationDraft {
  id: string
  name: string
  sourceTableId: string
  targetTableId: string
  referenceKind: RelationReferenceKind
  referenceId: string
  /** 与引用字段顺序一一对应的子表字段 id；空字符串表示新建外键字段 */
  foreignKeyColumnIds: string[]
  parentCardinality: string
  childCardinality: string
  onDeleteAction: string
  onUpdateAction: string
}

/** 关系引用下拉选项 */
export interface RelationReferenceOption {
  kind: RelationReferenceKind
  id: string
  label: string
  columnIds: string[]
}

/** 返回父表的 PRIMARY KEY、组合唯一键和唯一普通字段候选 */
export function relationReferenceOptions(model: DiagramModel, tableId: string): RelationReferenceOption[] {
  const table = model.tables.find((item) => item.id === tableId)
  if (!table) return []
  const options: RelationReferenceOption[] = []
  const primaryKeys = table.columns.filter((column) => column.primaryKey && !column.columnGroupId)
  if (primaryKeys.length > 0) {
    options.push({
      kind: 'primaryKey',
      id: '',
      label: 'PRIMARY KEY',
      columnIds: primaryKeys.map((column) => column.id),
    })
  }
  for (const key of table.complexUniqueKeys) {
    const columns = key.columnIds.flatMap((id) => {
      const column = table.columns.find((item) => item.id === id && !item.columnGroupId)
      return column ? [column] : []
    })
    if (columns.length === 0) continue
    options.push({
      kind: 'complexUniqueKey',
      id: key.id,
      label: `${key.uniqueKeyName || key.id} (${columns.map((column) => column.physicalName).join(', ')})`,
      columnIds: columns.map((column) => column.id),
    })
  }
  for (const column of table.columns) {
    if (!column.uniqueKey || column.columnGroupId) continue
    options.push({
      kind: 'column',
      id: column.id,
      label: `${column.logicalName} / ${column.physicalName}`,
      columnIds: [column.id],
    })
  }
  return options
}

/** 按引用字段顺序查找当前关系已经使用的子表外键字段 */
function currentForeignKeyColumnIds(model: DiagramModel, relation: RelationModel, references: ColumnModel[]): string[] {
  const target = model.tables.find((table) => table.id === relation.targetTableId)
  const existing =
    target?.columns.filter((column) => !column.columnGroupId && column.relationIds.includes(relation.id)) ?? []
  const reused = new Set<string>()
  return references.map((referenced) => {
    const match = existing.find(
      (column) => !reused.has(column.id) && column.referencedColumnIds.includes(referenced.id),
    )
    if (match) reused.add(match.id)
    return match?.id ?? ''
  })
}

/** 把已有关系投影复制为独立草稿，并保留每个引用字段当前绑定的外键 */
export function toRelationDraft(model: DiagramModel, relation: RelationModel): RelationDraft {
  const referenceKind: RelationReferenceKind = relation.referenceForPk
    ? 'primaryKey'
    : relation.referencedComplexUniqueKeyId
      ? 'complexUniqueKey'
      : 'column'
  const draft: RelationDraft = {
    id: relation.id,
    name: relation.name,
    sourceTableId: relation.sourceTableId,
    targetTableId: relation.targetTableId,
    referenceKind,
    referenceId:
      referenceKind === 'complexUniqueKey'
        ? relation.referencedComplexUniqueKeyId
        : referenceKind === 'column'
          ? relation.referencedColumnId
          : '',
    foreignKeyColumnIds: [],
    parentCardinality: relation.parentCardinality || '1',
    childCardinality: relation.childCardinality || '1..n',
    onDeleteAction: relation.onDeleteAction || 'RESTRICT',
    onUpdateAction: relation.onUpdateAction || 'RESTRICT',
  }
  const source = model.tables.find((table) => table.id === relation.sourceTableId)
  if (source) draft.foreignKeyColumnIds = currentForeignKeyColumnIds(model, relation, referencedColumns(source, draft))
  return draft
}

/**
 * 创建新增关系草稿。
 * 传入 preferredSourceId 时优先以该表为父表（如工具栏新增时选中的表）；
 * 该表没有可用引用项时，回退到第一张有引用候选的父表。
 */
export function createRelationDraft(model: DiagramModel, preferredSourceId = ''): RelationDraft {
  const preferred = preferredSourceId ? model.tables.find((table) => table.id === preferredSourceId) : undefined
  const source =
    preferred && relationReferenceOptions(model, preferred.id).length > 0
      ? preferred
      : (model.tables.find((table) => relationReferenceOptions(model, table.id).length > 0) ?? model.tables[0])
  const target = model.tables.find((table) => table.id !== source?.id) ?? source
  const reference = source ? relationReferenceOptions(model, source.id)[0] : undefined
  const draft: RelationDraft = {
    id: '',
    name: '',
    sourceTableId: source?.id ?? '',
    targetTableId: target?.id ?? '',
    referenceKind: reference?.kind ?? 'primaryKey',
    referenceId: reference?.id ?? '',
    foreignKeyColumnIds: [],
    parentCardinality: '1',
    childCardinality: '1..n',
    onDeleteAction: 'RESTRICT',
    onUpdateAction: 'RESTRICT',
  }
  // 新增关系默认全部为每个引用字段新建外键，与 ERMaster 新建关系一致。
  if (source) draft.foreignKeyColumnIds = referencedColumns(source, draft).map(() => '')
  return draft
}

/** 按草稿引用方式解析父表字段，组合键保持其字段顺序 */
function referencedColumns(table: TableModel, draft: RelationDraft): ColumnModel[] {
  if (draft.referenceKind === 'primaryKey') {
    return table.columns.filter((column) => column.primaryKey && !column.columnGroupId)
  }
  if (draft.referenceKind === 'complexUniqueKey') {
    const key = table.complexUniqueKeys.find((item) => item.id === draft.referenceId)
    if (!key) throw new Error(`组合唯一键不存在：${draft.referenceId}`)
    return key.columnIds.map((id) => {
      const column = table.columns.find((item) => item.id === id && !item.columnGroupId)
      if (!column) throw new Error(`组合唯一键字段不存在：${id}`)
      return column
    })
  }
  const column = table.columns.find((item) => item.id === draft.referenceId && !item.columnGroupId)
  if (!column) throw new Error(`引用字段不存在：${draft.referenceId}`)
  return [column]
}

/** 沿外键引用链找到根字段，候选规则与 ERMaster getRootReferencedColumn 一致 */
function rootReferencedColumnId(model: DiagramModel, column: ColumnModel): string {
  const columns = model.tables.flatMap((table) => table.columns)
  const seen = new Set<string>([column.id])
  let current = column
  while (current.referencedColumnIds[0]) {
    const referenced = columns.find((item) => item.id === current.referencedColumnIds[0])
    if (!referenced || seen.has(referenced.id)) break
    seen.add(referenced.id)
    current = referenced
  }
  return current.id
}

/**
 * 返回可映射到指定引用字段的子表字段。
 * 普通字段均可选择；已有外键必须与引用字段具有相同根引用，复刻
 * RelationByExistingColumnsDialog 的 candidateForeignKeyColumns / referencedMap 规则。
 */
export function relationForeignKeyColumns(
  model: DiagramModel,
  targetTableId: string,
  referencedColumnId: string,
): ColumnModel[] {
  const target = model.tables.find((table) => table.id === targetTableId)
  const referenced = model.tables.flatMap((table) => table.columns).find((column) => column.id === referencedColumnId)
  if (!target || !referenced) return []
  const rootId = rootReferencedColumnId(model, referenced)
  return target.columns.filter((column) => {
    if (column.columnGroupId) return false
    if (!column.foreignKey) return true
    return rootReferencedColumnId(model, column) === rootId
  })
}

/** 回写关系自身的全部已知属性，保留折点、颜色和未知 XML 节点 */
function writeSimpleFields(element: XmlElement, draft: RelationDraft): boolean {
  const fields: Array<[string, string | boolean]> = [
    ['source', draft.sourceTableId],
    ['target', draft.targetTableId],
    ['name', draft.name],
    ['parent_cardinality', draft.parentCardinality],
    ['child_cardinality', draft.childCardinality],
    ['on_delete_action', draft.onDeleteAction],
    ['on_update_action', draft.onUpdateAction],
    ['reference_for_pk', draft.referenceKind === 'primaryKey'],
    ['referenced_column', draft.referenceKind === 'column' ? draft.referenceId : ''],
    ['referenced_complex_unique_key', draft.referenceKind === 'complexUniqueKey' ? draft.referenceId : ''],
  ]
  let changed = false
  for (const [name, value] of fields) changed = writeElementField(element, name, value) || changed
  return changed
}

/** 新建关系节点并挂载到子表 connections，方向固定为父表到子表 */
function createRelationElement(model: DiagramModel, target: TableModel, draft: RelationDraft): XmlElement {
  const relation = createElement('relation')
  relation.parent = ensureChild(target.source, 'connections')
  writeElementField(relation, 'id', nextObjectId(model))
  writeElementField(relation, 'source', draft.sourceTableId)
  writeElementField(relation, 'target', draft.targetTableId)
  for (const name of ['source_xp', 'source_yp', 'target_xp', 'target_yp']) {
    writeElementField(relation, name, -1)
  }
  const color = createElement('color', [createLeaf('r', '0'), createLeaf('g', '0'), createLeaf('b', '0')])
  color.parent = relation
  relation.children.push(color)
  relation.parent.children.push(relation)
  relation.parent.text = null
  draft.id = child(relation, 'id')?.text ?? ''
  return relation
}

/** 根据被引用字段新建外键，复制名称、约束和 TypeData，但不绑定词典 */
function createForeignKeyColumn(
  model: DiagramModel,
  target: TableModel,
  referenced: ColumnModel,
  relationId: string,
  notNull: boolean,
): void {
  const container = ensureChild(target.source, 'columns')
  const column = createNormalColumn(nextObjectId(model))
  const wordId = child(column, 'word_id')
  if (wordId) column.children.splice(column.children.indexOf(wordId), 1)
  const fields: Array<[string, string | boolean]> = [
    ['referenced_column', referenced.id],
    ['relation', relationId],
    ['physical_name', referenced.physicalName],
    ['logical_name', referenced.logicalName],
    ['description', referenced.description],
    ['type', referenced.typeId],
    ['length', referenced.length],
    ['decimal', referenced.decimal],
    ['unsigned', referenced.unsigned],
    ['zerofill', referenced.zerofill],
    ['binary', referenced.binary],
    ['args', referenced.args],
    ['array', referenced.array],
    ['array_dimension', referenced.arrayDimension],
    ['char_semantics', referenced.charSemantics],
    ['default_value', referenced.defaultValue],
    ['constraint', referenced.constraint],
    ['unique_key_name', referenced.uniqueKeyName],
    ['not_null', notNull],
    ['primary_key', false],
    ['unique_key', referenced.uniqueKey],
    ['auto_increment', false],
    ['foreign_key', true],
    ['character_set', referenced.characterSet],
    ['collation', referenced.collation],
  ]
  for (const [name, value] of fields) writeElementField(column, name, value)
  column.parent = container
  container.children.push(column)
  container.text = null
}

/**
 * 沿外键引用链找到根字段，与 ERMaster getFirstReferencedColumn 逐级回溯一致。
 * 根字段的词典承载了名称与类型，保留外键字段时需要以它为新的绑定来源。
 */
function rootReferencedColumn(model: DiagramModel, referenced: ColumnModel): ColumnModel {
  const columns = model.tables.flatMap((table) => table.columns)
  const seen = new Set<string>([referenced.id])
  let current = referenced
  while (current.referencedColumnIds[0]) {
    const next = columns.find((item) => item.id === current.referencedColumnIds[0])
    if (!next || seen.has(next.id)) break
    seen.add(next.id)
    current = next
  }
  return current
}

/**
 * 解除最后一个关系引用后恢复字段的显示信息（复刻 ERMaster removeReference）：
 * 优先绑定根引用字段的词典；根字段没有词典时，把继承来的名称与类型固化到当前字段，
 * 否则真实 .erm 中名称为空的外键列在解除引用后会变成空白无法显示。
 */
function restoreColumnBinding(model: DiagramModel, element: XmlElement, referencedId: string): void {
  const referenced = model.tables.flatMap((table) => table.columns).find((column) => column.id === referencedId)
  if (!referenced) return
  const root = rootReferencedColumn(model, referenced)
  if (root.wordId) {
    writeElementField(element, 'word_id', root.wordId)
    return
  }
  // 无词典时只补齐当前为空的字段，保留用户已填写的外键覆盖名称
  const fill = (name: string, value: string | boolean | number): void => {
    const current = childText(element, name)
    if (current === '' || current === 'null') writeElementField(element, name, value)
  }
  fill('physical_name', root.physicalName)
  fill('logical_name', root.logicalName)
  fill('description', root.description)
  fill('type', root.typeId)
  fill('length', root.length)
  fill('decimal', root.decimal)
  fill('args', root.args)
  fill('array_dimension', root.arrayDimension)
}

/** 从共享外键移除当前关系；仅删除完全由当前关系独占的外键字段。
 * keepColumn=true 时保留字段本身，仅解除其与当前关系的关联（字段转为普通字段）。 */
function detachRelation(model: DiagramModel, column: ColumnModel, relationId: string, keepColumn = false): void {
  const element = column.source
  const parent = element.parent
  if (column.relationIds.length <= 1 && !keepColumn) {
    const index = parent?.children.indexOf(element) ?? -1
    if (parent && index >= 0) parent.children.splice(index, 1)
    return
  }

  const relationIndex = column.relationIds.indexOf(relationId)
  const relationElements = childrenOf(element, 'relation')
  const relationElement = relationElements[relationIndex] ?? relationElements.find((item) => item.text === relationId)
  if (relationElement) element.children.splice(element.children.indexOf(relationElement), 1)

  // ERMaster 的两个列表通常一一对应；数量一致时可安全移除同位置引用。
  if (column.referencedColumnIds.length === column.relationIds.length && relationIndex >= 0) {
    const referencedElement = childrenOf(element, 'referenced_column')[relationIndex]
    if (referencedElement) element.children.splice(element.children.indexOf(referencedElement), 1)
  }

  // 保留字段且不再属于任何关系：清除外键标记并恢复词典绑定，转为可正常显示的普通字段
  if (keepColumn && column.relationIds.length <= 1) {
    writeElementField(element, 'foreign_key', false)
    const referencedId = column.referencedColumnIds[relationIndex >= 0 ? relationIndex : 0]
    if (referencedId) restoreColumnBinding(model, element, referencedId)
  }
}

/**
 * 删除关系节点，并按需处理子表外键字段。
 * removeColumns=true：独占外键字段一并删除（被多个关系共享的字段仅解除当前关系引用）；
 * removeColumns=false：保留字段，仅解除其与当前关系的关联（字段转为普通字段）。
 * store.commit 在写入异常时恢复完整 XML 快照。
 */
export function deleteRelation(model: DiagramModel, relationId: string, removeColumns: boolean): boolean {
  const relation = model.relations.find((item) => item.id === relationId)
  if (!relation) return false
  const target = model.tables.find((table) => table.id === relation.targetTableId)
  if (target) {
    const foreignKeys = target.columns.filter(
      (column) => !column.columnGroupId && column.relationIds.includes(relationId),
    )
    for (const column of foreignKeys) detachRelation(model, column, relationId, !removeColumns)
  }
  const element = relation.source
  const parent = element.parent
  const index = parent?.children.indexOf(element) ?? -1
  if (parent && index >= 0) parent.children.splice(index, 1)
  return true
}

/** 将关系节点移到新的子表 connections；同表改绑不改变节点位置 */
function moveRelation(relation: RelationModel, target: TableModel): void {
  const element = relation.source
  const oldConnections = element.parent
  const newConnections = ensureChild(target.source, 'connections')
  if (oldConnections === newConnections) return
  const index = oldConnections?.children.indexOf(element) ?? -1
  if (oldConnections && index >= 0) oldConnections.children.splice(index, 1)
  element.parent = newConnections
  newConnections.children.push(element)
  newConnections.text = null
}

/** 在字段上追加一组引用；同名字段已存在时保持引用链的顺序追加 */
function appendReference(element: XmlElement, name: 'referenced_column' | 'relation', value: string): void {
  const siblings = childrenOf(element, name)
  if (siblings.length === 0) {
    writeElementField(element, name, value)
    return
  }
  const leaf = createLeaf(name, value)
  leaf.parent = element
  const last = siblings[siblings.length - 1]
  element.children.splice(element.children.indexOf(last) + 1, 0, leaf)
  element.text = null
}

/** 把子表已有字段绑定为当前关系的外键，保留其他关系引用及字段自身名称 */
function attachForeignKey(
  model: DiagramModel,
  column: ColumnModel,
  referenced: ColumnModel,
  relationId: string,
  notNull: boolean,
): void {
  const element = column.source
  const wasNormalColumn = column.referencedColumnIds.length === 0 && column.relationIds.length === 0
  if (column.relationIds.includes(relationId)) detachRelation(model, column, relationId, true)

  // ERMaster addReference 会把普通字段原名称保存为外键覆盖名，再解除词典绑定。
  if (wasNormalColumn) {
    writeElementField(
      element,
      'physical_name',
      column.physicalName === referenced.physicalName ? '' : column.physicalName,
    )
    writeElementField(element, 'logical_name', column.logicalName === referenced.logicalName ? '' : column.logicalName)
    writeElementField(element, 'description', column.description === referenced.description ? '' : column.description)
  }
  const wordId = child(element, 'word_id')
  if (wordId) element.children.splice(element.children.indexOf(wordId), 1)
  appendReference(element, 'referenced_column', referenced.id)
  appendReference(element, 'relation', relationId)
  writeElementField(element, 'foreign_key', true)
  writeElementField(element, 'not_null', notNull)
}

/**
 * 按草稿显式指定的子表字段重绑外键；空 id 新建字段。
 * 未被继续使用的旧外键解除当前关系，共享字段的其他关系保持不变。
 */
function rebindForeignKeys(
  model: DiagramModel,
  relation: RelationModel,
  oldTarget: TableModel,
  newTarget: TableModel,
  references: ColumnModel[],
  foreignKeyColumnIds: string[],
  notNull: boolean,
): void {
  const selected = new Set<string>()
  const assignments = references.map((referenced, index) => {
    const columnId = foreignKeyColumnIds[index] ?? ''
    if (!columnId) return { referenced, column: undefined }
    if (selected.has(columnId)) throw new Error('每个引用字段必须选择不同的外键字段')
    selected.add(columnId)
    const column = newTarget.columns.find((item) => item.id === columnId && !item.columnGroupId)
    if (!column) throw new Error(`子表外键字段不存在：${columnId}`)
    return { referenced, column }
  })

  const existing = oldTarget.columns.filter(
    (column) => !column.columnGroupId && column.relationIds.includes(relation.id),
  )
  for (const column of existing) {
    if (!selected.has(column.id)) detachRelation(model, column, relation.id)
  }

  for (const { referenced, column } of assignments) {
    if (!column) {
      createForeignKeyColumn(model, newTarget, referenced, relation.id, notNull)
      continue
    }
    const relationIndex = column.relationIds.indexOf(relation.id)
    if (relationIndex >= 0 && column.referencedColumnIds[relationIndex] === referenced.id) continue
    attachForeignKey(model, column, referenced, relation.id, notNull)
  }
}

/**
 * 按父表基数同步该关系所有已存在外键列的必填（复刻 ERMaster ChangeRelationPropertyCommand）：
 * 父表基数为 1 表示每个子记录必须关联父记录 → 外键必填；0..1 表示可选 → 外键可空。
 * 仅处理投影中已存在的列，新建列由 createForeignKeyColumn 直接设定。
 */
function syncForeignKeyNotNull(target: TableModel, relationId: string, parentCardinality: string): boolean {
  const notNull = parentCardinality === '1'
  let changed = false
  for (const column of target.columns) {
    if (column.columnGroupId || !column.relationIds.includes(relationId)) continue
    changed = writeElementField(column.source, 'not_null', notNull) || changed
  }
  return changed
}

/**
 * 原子回写关系草稿。新增或改绑返回 true；纯属性保存按实际文本变化返回布尔值。
 * store.commit 在任一校验或写入异常时恢复完整 XML 快照。
 */
export function writeRelationDraft(model: DiagramModel, draft: RelationDraft): boolean {
  const source = model.tables.find((table) => table.id === draft.sourceTableId)
  const target = model.tables.find((table) => table.id === draft.targetTableId)
  if (!source) throw new Error(`父表不存在：${draft.sourceTableId}`)
  if (!target) throw new Error(`子表不存在：${draft.targetTableId}`)
  const references = referencedColumns(source, draft)
  if (references.length === 0) throw new Error('引用项至少需要一个字段')

  const relation = draft.id ? model.relations.find((item) => item.id === draft.id) : undefined
  if (draft.id && !relation) throw new Error(`关系不存在：${draft.id}`)
  if (!relation) {
    const selected = new Set<string>()
    for (const columnId of draft.foreignKeyColumnIds) {
      if (!columnId) continue
      if (selected.has(columnId)) throw new Error('每个引用字段必须选择不同的外键字段')
      selected.add(columnId)
    }
    const element = createRelationElement(model, target, draft)
    writeSimpleFields(element, draft)
    for (const [index, referenced] of references.entries()) {
      const columnId = draft.foreignKeyColumnIds[index] ?? ''
      if (!columnId) {
        createForeignKeyColumn(model, target, referenced, draft.id, draft.parentCardinality === '1')
        continue
      }
      const column = target.columns.find((item) => item.id === columnId && !item.columnGroupId)
      if (!column) throw new Error(`子表外键字段不存在：${columnId}`)
      attachForeignKey(model, column, referenced, draft.id, draft.parentCardinality === '1')
    }
    return true
  }

  const current = toRelationDraft(model, relation)
  const structureChanged =
    current.sourceTableId !== draft.sourceTableId ||
    current.targetTableId !== draft.targetTableId ||
    current.referenceKind !== draft.referenceKind ||
    current.referenceId !== draft.referenceId ||
    current.foreignKeyColumnIds.length !== draft.foreignKeyColumnIds.length ||
    current.foreignKeyColumnIds.some((id, index) => id !== draft.foreignKeyColumnIds[index])
  if (!structureChanged) {
    const fieldsChanged = writeSimpleFields(relation.source, draft)
    // 父表基数变化时同步已存在外键的必填，与 ERMaster 行为一致
    const synced = syncForeignKeyNotNull(target, relation.id, draft.parentCardinality)
    return fieldsChanged || synced
  }

  const oldTarget = model.tables.find((table) => table.id === relation.targetTableId)
  if (!oldTarget) throw new Error(`原子表不存在：${relation.targetTableId}`)
  writeSimpleFields(relation.source, draft)
  moveRelation(relation, target)
  rebindForeignKeys(
    model,
    relation,
    oldTarget,
    target,
    references,
    draft.foreignKeyColumnIds,
    draft.parentCardinality === '1',
  )
  syncForeignKeyNotNull(target, relation.id, draft.parentCardinality)
  return true
}
