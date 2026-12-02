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

/** 文档命令历史：真实样本的属性编辑、撤销、重做与共享列分组回归 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useDiagramStore } from '../src/stores/diagram'
import { toTableDraft } from '../src/core/model/editor'
import { createRelationDraft } from '../src/core/model/relation-editor'

/** 创建包含关联表、视图、备注和分类引用的最小模型 */
function nodeDeletionFixture(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<diagram>
  <settings>
    <database>MySQL</database>
    <category_settings><categories><category>
      <name>全部节点</name>
      <node_element>1</node_element><node_element>2</node_element>
      <node_element>4</node_element><node_element>5</node_element>
    </category></categories></category_settings>
  </settings>
  <contents>
    <table>
      <id>1</id><physical_name>parent</physical_name><logical_name>父表</logical_name>
      <columns><normal_column>
        <id>10</id><physical_name>id</physical_name><logical_name>编号</logical_name>
        <type>integer</type><not_null>true</not_null><primary_key>true</primary_key>
      </normal_column></columns><connections></connections>
    </table>
    <table>
      <id>2</id><physical_name>child</physical_name><logical_name>子表</logical_name>
      <columns><normal_column>
        <id>20</id><physical_name>keep_me</physical_name><logical_name>普通字段</logical_name><type>integer</type>
      </normal_column></columns><connections></connections>
    </table>
    <view>
      <id>4</id><physical_name>report_view</physical_name><logical_name>报表视图</logical_name>
      <columns></columns><connections></connections>
    </view>
    <note><id>5</id><text>待删除备注</text><connections></connections></note>
  </contents>
</diagram>`
}

/** 从 fixtures 加载指定真实模型 */
function fixture(name: string): string {
  return readFileSync(resolve(process.cwd(), 'fixtures', `${name}.erm`), 'utf-8')
}

describe('文档编辑历史', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('属性编辑可撤销重做，回到保存基线时逐字节一致', () => {
    const original = fixture('core')
    const store = useDiagramStore()
    store.loadText('core.erm', original)
    const table = store.model!.tables[0]
    const oldName = table.physicalName
    const nextName = `${oldName}_edited`

    expect(store.editElement(table.source, 'physical_name', nextName)).toBe(true)
    expect(store.model!.tables[0].physicalName).toBe(nextName)
    expect(store.dirty).toBe(true)
    expect(store.canUndo).toBe(true)
    expect(store.canRedo).toBe(false)

    const edited = store.document!.serialize()
    expect(store.editElement(store.model!.tables[0].source, 'physical_name', nextName)).toBe(false)
    expect(store.document!.serialize()).toBe(edited)

    store.undo()
    expect(store.document!.serialize()).toBe(original)
    expect(store.model!.tables[0].physicalName).toBe(oldName)
    expect(store.dirty).toBe(false)
    expect(store.canRedo).toBe(true)

    store.redo()
    expect(store.document!.serialize()).toBe(edited)
    expect(store.model!.tables[0].physicalName).toBe(nextName)
    expect(store.dirty).toBe(true)
  })

  it('撤销后的新命令会清空重做分支，节点移动也只占一条历史', () => {
    const original = fixture('core')
    const store = useDiagramStore()
    store.loadText('core.erm', original)
    const first = store.model!.tables[0]
    store.moveNodes([{ id: first.id, x: first.x + 10, y: first.y + 20 }])
    const moved = store.document!.serialize()
    store.editElement(store.model!.tables[0].source, 'logical_name', '第一次修改')
    store.undo()
    expect(store.document!.serialize()).toBe(moved)

    store.editElement(store.model!.tables[0].source, 'description', '新的编辑分支')
    expect(store.canRedo).toBe(false)
    store.undo()
    expect(store.document!.serialize()).toBe(moved)
    store.undo()
    expect(store.document!.serialize()).toBe(original)
    expect(store.canUndo).toBe(false)
  })

  it.skip('共享列分组只修改全局定义，所有引用表同步更新且可完整撤销（需要列分组被多表引用的 fixture）', () => {
    const original = fixture('test')
    const store = useDiagramStore()
    store.loadText('test.erm', original)
    const group = store.model!.columnGroups[0]
    const column = group.columns[0]
    const referencingTables = store.model!.tables.filter((table) =>
      table.columns.some((item) => item.columnGroupId === group.id && item.id === column.id),
    )
    expect(referencingTables.length).toBeGreaterThan(1)

    const nextName = `${column.physicalName}_shared`
    store.editElement(column.source, 'physical_name', nextName)
    const affected = store.model!.tables.filter((table) =>
      table.columns.some((item) => item.columnGroupId === group.id && item.id === column.id),
    )
    expect(affected).toHaveLength(referencingTables.length)
    for (const table of affected) {
      expect(table.columns.find((item) => item.id === column.id)?.physicalName).toBe(nextName)
    }

    store.undo()
    expect(store.document!.serialize()).toBe(original)
    expect(store.model!.columnGroups[0].columns[0].physicalName).toBe(column.physicalName)
  })

  it('表和字段按稳定 id 恢复选择，删除撤销只产生一条历史', () => {
    const store = useDiagramStore()
    store.loadText('core.erm', fixture('core'))
    const table = store.model!.tables.find((item) =>
      item.columns.some(
        (column) => !column.columnGroupId && !column.foreignKey && !column.referencedByRelationIds.length,
      ),
    )!
    const column = table.columns.find(
      (item) => !item.columnGroupId && !item.foreignKey && !item.referencedByRelationIds.length,
    )!
    store.select({ kind: 'column', ownerId: table.id, columnId: column.id })
    const draft = toTableDraft(table)
    draft.entries = draft.entries.filter((entry) => entry.kind !== 'column' || entry.column.id !== column.id)
    draft.physicalName = `${table.physicalName}_once`

    expect(store.saveTable(table.id, draft)).toBe(true)
    expect(store.selection).toEqual({ kind: 'table', id: table.id })
    store.undo()
    expect(store.selection).toEqual({ kind: 'column', ownerId: table.id, columnId: column.id })
    expect(
      store.model!.tables.find((item) => item.id === table.id)!.columns.some((item) => item.id === column.id),
    ).toBe(true)
    store.redo()
    expect(store.selection).toEqual({ kind: 'table', id: table.id })
    store.undo()
    expect(store.canRedo).toBe(true)
  })

  it('删除表级联清理关系、共享外键和分类引用，一次撤销即可完整恢复', () => {
    const store = useDiagramStore()
    store.loadText('delete.erm', nodeDeletionFixture())

    const first = createRelationDraft(store.model!)
    first.sourceTableId = '1'
    first.targetTableId = '2'
    first.referenceKind = 'primaryKey'
    first.referenceId = ''
    first.foreignKeyColumnIds = ['']
    expect(store.saveRelation(first)).toBe(true)
    const foreignKeyId = store
      .model!.tables.find((table) => table.id === '2')!
      .columns.find((column) => column.relationIds.includes(first.id))!.id

    // 第二条关系复用同一外键，验证连续删除时不会沿用旧的共享引用计数。
    const second = createRelationDraft(store.model!)
    second.sourceTableId = '1'
    second.targetTableId = '2'
    second.referenceKind = 'primaryKey'
    second.referenceId = ''
    second.foreignKeyColumnIds = [foreignKeyId]
    expect(store.saveRelation(second)).toBe(true)

    const self = createRelationDraft(store.model!)
    self.sourceTableId = '1'
    self.targetTableId = '1'
    self.referenceKind = 'primaryKey'
    self.referenceId = ''
    self.foreignKeyColumnIds = ['']
    expect(store.saveRelation(self)).toBe(true)
    expect(store.model!.relations).toHaveLength(3)

    store.select({ kind: 'table', id: '1' })
    const beforeDelete = store.document!.serialize()
    expect(store.deleteNode('table', '1')).toBe(true)
    const deleted = store.document!.serialize()
    expect(store.model!.tables.map((table) => table.id)).toEqual(['2'])
    expect(store.model!.relations).toHaveLength(0)
    expect(store.model!.tables[0].columns.map((column) => column.id)).toEqual(['20'])
    expect(deleted).not.toContain('<node_element>1</node_element>')
    expect(deleted).toContain('<node_element>2</node_element>')
    expect(store.selection).toEqual({ kind: 'diagram' })

    store.undo()
    expect(store.document!.serialize()).toBe(beforeDelete)
    expect(store.model!.relations).toHaveLength(3)
    expect(store.selection).toEqual({ kind: 'table', id: '1' })
    store.redo()
    expect(store.document!.serialize()).toBe(deleted)
    expect(store.selection).toEqual({ kind: 'diagram' })
  })

  it('删除备注和视图会移除分类引用，并保留各自独立的撤销历史', () => {
    const store = useDiagramStore()
    store.loadText('delete.erm', nodeDeletionFixture())

    store.select({ kind: 'note', id: '5' })
    const beforeNoteDelete = store.document!.serialize()
    expect(store.deleteNode('note', '5')).toBe(true)
    expect(store.model!.notes).toHaveLength(0)
    expect(store.document!.serialize()).not.toContain('<node_element>5</node_element>')
    expect(store.selection).toEqual({ kind: 'diagram' })
    store.undo()
    expect(store.document!.serialize()).toBe(beforeNoteDelete)
    expect(store.selection).toEqual({ kind: 'note', id: '5' })

    store.select({ kind: 'view', id: '4' })
    const beforeViewDelete = store.document!.serialize()
    expect(store.deleteNode('view', '4')).toBe(true)
    expect(store.model!.views).toHaveLength(0)
    expect(store.model!.notes).toHaveLength(1)
    expect(store.document!.serialize()).not.toContain('<node_element>4</node_element>')
    expect(store.selection).toEqual({ kind: 'diagram' })
    store.undo()
    expect(store.document!.serialize()).toBe(beforeViewDelete)
    expect(store.selection).toEqual({ kind: 'view', id: '4' })
  })
})
