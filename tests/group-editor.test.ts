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

/** 列分组回归：组引用、组字段维护和不可分割的块级排序 */
import { describe, expect, it } from 'vitest'
import {
  createColumnDraft,
  createColumnGroupElement,
  removeColumnGroup,
  tableEntryRefs,
  toColumnGroupDraft,
  toTableDraft,
  writeColumnGroupDraft,
  writeTableDraft,
  writeTableEntryOrder,
} from '../src/core/model/editor'
import { projectDiagram } from '../src/core/model/projector'
import { ErmDocument } from '../src/core/parser/erm-document'

/** 创建包含普通字段、空未知节点和共享组的最小模型 */
function loadModel() {
  const document = ErmDocument.parse(`<?xml version="1.0" encoding="UTF-8"?>
<diagram>
  <settings><database>MySQL</database></settings>
  <contents>
    <table>
      <id>1</id><physical_name>orders</physical_name><logical_name>订单</logical_name>
      <columns>
        <normal_column><id>10</id><physical_name>id</physical_name><logical_name>编号</logical_name><type>integer</type></normal_column>
        <unknown_column><keep>table</keep></unknown_column>
        <column_group>20</column_group>
        <normal_column><id>11</id><physical_name>amount</physical_name><logical_name>金额</logical_name><type>integer</type></normal_column>
      </columns>
      <unknown_table><keep>yes</keep></unknown_table>
    </table>
  </contents>
  <column_groups>
    <column_group>
      <id>20</id><group_name>审计字段</group_name>
      <columns>
        <normal_column><id>30</id><physical_name>created_at</physical_name><logical_name>创建时间</logical_name><type>datetime</type></normal_column>
        <normal_column><id>31</id><physical_name>updated_at</physical_name><logical_name>更新时间</logical_name><type>datetime</type></normal_column>
        <unknown_group_column><keep>group</keep></unknown_group_column>
      </columns>
      <unknown_group><keep>yes</keep></unknown_group>
    </column_group>
  </column_groups>
</diagram>`)
  return { document, model: projectDiagram(document) }
}

describe('列分组与块级排序', () => {
  it('表草稿保留组边界，删除组条目只移除当前表引用', () => {
    const { document, model } = loadModel()
    const table = model.tables[0]
    const draft = toTableDraft(table, model.columnGroups)
    expect(tableEntryRefs(table)).toEqual([
      { kind: 'column', id: '10' },
      { kind: 'group', id: '20' },
      { kind: 'column', id: '11' },
    ])
    expect(draft.groups[0].columns.map((column) => column.id)).toEqual(['30', '31'])

    draft.entries = draft.entries.filter((entry) => entry.kind !== 'group')
    writeTableDraft(model, table.id, draft)
    const projected = projectDiagram(document)
    expect(projected.tables[0].columns.map((column) => column.physicalName)).toEqual(['id', 'amount'])
    expect(projected.columnGroups[0].columns).toHaveLength(2)
    expect(
      projected.tables[0].source.children.find((element) => element.name === 'unknown_table')?.children[0].text,
    ).toBe('yes')
  })

  it('画布排序把整组作为单个块移动，并拒绝增删条目', () => {
    const { document, model } = loadModel()
    const table = model.tables[0]
    const entries = tableEntryRefs(table)
    const reordered = [entries[1], entries[2], entries[0]]

    expect(writeTableEntryOrder(model, table.id, reordered)).toBe(true)
    let projected = projectDiagram(document)
    expect(tableEntryRefs(projected.tables[0])).toEqual(reordered)
    expect(projected.tables[0].columns.map((column) => column.physicalName)).toEqual([
      'created_at',
      'updated_at',
      'amount',
      'id',
    ])
    expect(
      projected.tables[0].source.children.find((element) => element.name === 'unknown_table')?.children[0].text,
    ).toBe('yes')

    const before = document.serialize()
    expect(() => writeTableEntryOrder(projected, table.id, reordered.slice(1))).toThrow(/不能新增或删除/)
    expect(document.serialize()).toBe(before)
    expect(writeTableEntryOrder(projected, table.id, tableEntryRefs(projected.tables[0]))).toBe(false)
    projected = projectDiagram(document)
    expect(
      projected.tables[0].source.children
        .find((element) => element.name === 'columns')
        ?.children.find((element) => element.name === 'unknown_column')?.children[0].text,
    ).toBe('table')
  })

  it('组管理支持改名、字段增删改和拖拽后的顺序回写', () => {
    const { document, model } = loadModel()
    const group = model.columnGroups[0]
    const draft = toColumnGroupDraft(group)
    const added = createColumnDraft()
    added.physicalName = 'created_by'
    added.logicalName = '创建人'
    draft.groupName = '公共审计字段'
    draft.columns[1].logicalName = '最后更新时间'
    draft.columns = [draft.columns[1], added]

    expect(writeColumnGroupDraft(model, draft)).toBe(true)
    const projected = projectDiagram(document)
    const saved = projected.columnGroups[0]
    expect(saved.groupName).toBe('公共审计字段')
    expect(saved.columns.map((column) => column.physicalName)).toEqual(['updated_at', 'created_by'])
    expect(saved.columns[0].logicalName).toBe('最后更新时间')
    expect(projected.tables[0].columns.find((column) => column.physicalName === 'created_by')?.columnGroupId).toBe(
      group.id,
    )
    expect(saved.source.children.find((element) => element.name === 'unknown_group')?.children[0].text).toBe('yes')
    expect(
      saved.source.children
        .find((element) => element.name === 'columns')
        ?.children.find((element) => element.name === 'unknown_group_column')?.children[0].text,
    ).toBe('group')
  })

  it('表内组修改与组引用排序在最外层保存时一次回写', () => {
    const { document, model } = loadModel()
    const table = model.tables[0]
    const draft = toTableDraft(table, model.columnGroups)
    draft.groups[0].columns.reverse()
    draft.entries = [draft.entries[2], draft.entries[1], draft.entries[0]]

    writeTableDraft(model, table.id, draft)
    const projected = projectDiagram(document)
    expect(tableEntryRefs(projected.tables[0])).toEqual([
      { kind: 'column', id: '11' },
      { kind: 'group', id: '20' },
      { kind: 'column', id: '10' },
    ])
    expect(projected.columnGroups[0].columns.map((column) => column.id)).toEqual(['31', '30'])
    expect(projected.tables[0].columns.map((column) => column.id)).toEqual(['11', '31', '30', '10'])
  })

  it('字段组管理支持新建组，并拒绝删除仍被引用的组', () => {
    const { document, model } = loadModel()
    const draft = { id: '', groupName: '业务字段', columns: [createColumnDraft()] }
    draft.columns[0].physicalName = 'biz_code'
    draft.columns[0].logicalName = '业务编码'

    const id = createColumnGroupElement(model, draft)
    const projected = projectDiagram(document)
    const created = projected.columnGroups.find((group) => group.id === id)!
    expect(created.groupName).toBe('业务字段')
    expect(created.columns.map((column) => column.physicalName)).toEqual(['biz_code'])
    // 新字段在写入时分配真实 id，并归属到新组
    expect(created.columns[0].id).toBeTruthy()
    expect(draft.columns[0].columnGroupId).toBe(id)

    // 被表引用的组不能删除，XML 保持原样
    const before = document.serialize()
    expect(() => removeColumnGroup(projected, '20')).toThrow(/引用/)
    expect(document.serialize()).toBe(before)

    // 未被引用的新组可以删除
    expect(removeColumnGroup(projected, id)).toBe(true)
    expect(projectDiagram(document).columnGroups.some((group) => group.id === id)).toBe(false)

    // 组名必填
    expect(() => createColumnGroupElement(projectDiagram(document), { id: '', groupName: ' ', columns: [] })).toThrow(
      /不能为空/,
    )
  })
})
