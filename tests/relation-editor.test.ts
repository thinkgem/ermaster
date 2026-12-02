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

/** 关系编辑回归：外键生成、组合键、共享引用和目标表改绑 */
import { describe, expect, it } from 'vitest'
import {
  createRelationDraft,
  deleteRelation,
  toRelationDraft,
  writeRelationDraft,
} from '../src/core/model/relation-editor'
import { projectDiagram } from '../src/core/model/projector'
import { ErmDocument } from '../src/core/parser/erm-document'
import { createLeaf } from '../src/core/xml/types'

/** 创建包含主键、唯一字段、组合唯一键和两张子表的最小模型 */
function loadModel() {
  const document = ErmDocument.parse(`<?xml version="1.0" encoding="UTF-8"?>
<diagram>
  <settings><database>MySQL</database></settings>
  <contents>
    <table>
      <id>1</id><physical_name>parent</physical_name><logical_name>父表</logical_name>
      <columns>
        <normal_column>
          <id>10</id><physical_name>id</physical_name><logical_name>编号</logical_name>
          <type>integer</type><unsigned>true</unsigned><not_null>true</not_null>
          <primary_key>true</primary_key><unique_key>true</unique_key><constraint>pk_parent</constraint>
        </normal_column>
        <normal_column>
          <id>11</id><physical_name>code</physical_name><logical_name>编码</logical_name>
          <type>varchar(n)</type><length>32</length><unique_key>true</unique_key>
        </normal_column>
        <normal_column>
          <id>12</id><physical_name>tenant_id</physical_name><logical_name>租户</logical_name>
          <type>integer</type>
        </normal_column>
      </columns>
      <complex_unique_key_list>
        <complex_unique_key>
          <id>20</id><name>uq_code_tenant</name>
          <columns><column><id>11</id></column><column><id>12</id></column></columns>
        </complex_unique_key>
      </complex_unique_key_list>
      <unknown_parent><keep>yes</keep></unknown_parent>
    </table>
    <table>
      <id>2</id><physical_name>child</physical_name><logical_name>子表</logical_name>
      <columns><normal_column>
        <id>30</id><physical_name>keep_me</physical_name><logical_name>普通字段</logical_name><type>integer</type>
      </normal_column></columns>
    </table>
    <table>
      <id>3</id><physical_name>other_child</physical_name><logical_name>另一子表</logical_name>
      <columns></columns>
    </table>
  </contents>
</diagram>`)
  return { document, model: projectDiagram(document) }
}

/** 创建父表到第一张 child 表的主键关系草稿 */
function primaryDraft(model: ReturnType<typeof projectDiagram>) {
  const draft = createRelationDraft(model)
  draft.sourceTableId = '1'
  draft.targetTableId = '2'
  draft.referenceKind = 'primaryKey'
  draft.referenceId = ''
  return draft
}

/** 构造与真实 ERM 一致的外键列：名称留空，通过 referenced_column 或根字段词典继承显示 */
function loadForeignKeyModel(withWord: boolean) {
  const parentColumn = withWord
    ? `<normal_column>
        <word_id>w1</word_id><id>10</id>
        <description></description><unique_key_name></unique_key_name>
        <logical_name></logical_name><physical_name></physical_name>
        <type>varchar(n)</type><length>32</length>
        <primary_key>true</primary_key><unique_key>true</unique_key>
      </normal_column>`
    : `<normal_column>
        <id>10</id><logical_name>编号</logical_name><physical_name>id</physical_name>
        <type>varchar(n)</type><length>32</length>
        <primary_key>true</primary_key><unique_key>true</unique_key>
      </normal_column>`
  const dictionary = withWord
    ? `<dictionary><word>
        <id>w1</id><length>32</length><decimal>null</decimal>
        <logical_name>编号</logical_name><physical_name>id</physical_name>
        <type>varchar(n)</type>
      </word></dictionary>`
    : ''
  return ErmDocument.parse(`<?xml version="1.0" encoding="UTF-8"?>
<diagram>
  <settings><database>MySQL</database></settings>
  ${dictionary}
  <contents>
    <table>
      <id>1</id><physical_name>parent</physical_name><logical_name>父表</logical_name>
      <columns>${parentColumn}</columns>
      <connections></connections>
    </table>
    <table>
      <id>2</id><physical_name>child</physical_name><logical_name>子表</logical_name>
      <columns><normal_column>
        <id>30</id><referenced_column>10</referenced_column><relation>r1</relation>
        <description></description><unique_key_name></unique_key_name>
        <logical_name></logical_name><physical_name></physical_name>
        <type></type>
        <foreign_key>true</foreign_key>
      </normal_column></columns>
      <connections><relation>
        <id>r1</id><source>1</source><target>2</target>
        <color><r>0</r><g>0</g><b>0</b></color>
        <child_cardinality>1..n</child_cardinality><parent_cardinality>1</parent_cardinality>
        <reference_for_pk>true</reference_for_pk><name></name>
        <on_delete_action>RESTRICT</on_delete_action><on_update_action>RESTRICT</on_update_action>
        <referenced_column>null</referenced_column>
        <referenced_complex_unique_key>null</referenced_complex_unique_key>
      </relation></connections>
    </table>
  </contents>
</diagram>`)
}

describe('关系编辑', () => {
  it('新增主键关系时生成继承名称和 TypeData 的外键，并保留未知节点', () => {
    const { document, model } = loadModel()
    const draft = primaryDraft(model)
    draft.name = 'fk_child_parent'

    expect(writeRelationDraft(model, draft)).toBe(true)
    expect(draft.id).not.toBe('')
    const projected = projectDiagram(document)
    const relation = projected.relations.find((item) => item.id === draft.id)!
    const child = projected.tables.find((table) => table.id === '2')!
    const foreignKey = child.columns.find((column) => column.relationIds.includes(draft.id))!
    expect(relation).toMatchObject({
      sourceTableId: '1',
      targetTableId: '2',
      referenceForPk: true,
      referencedColumn: 'id',
      name: 'fk_child_parent',
    })
    expect(foreignKey).toMatchObject({
      physicalName: 'id',
      logicalName: '编号',
      typeId: 'integer',
      unsigned: true,
      notNull: true,
      primaryKey: false,
      foreignKey: true,
      referencedColumnIds: ['10'],
      relationIds: [draft.id],
      wordId: '',
    })
    expect(child.columns.find((column) => column.id === '30')?.physicalName).toBe('keep_me')
    const unknown = projected.tables[0].source.children.find((element) => element.name === 'unknown_parent')
    expect(unknown?.children.find((element) => element.name === 'keep')?.text).toBe('yes')
    expect(projected.tables[0].columns[0].referencedByRelationIds).toContain(draft.id)
  })

  it('仅编辑名称和基数不会重建外键字段', () => {
    const { document, model } = loadModel()
    const draft = primaryDraft(model)
    writeRelationDraft(model, draft)
    let projected = projectDiagram(document)
    const relation = projected.relations[0]
    const foreignElement = projected.tables
      .find((table) => table.id === '2')!
      .columns.find((column) => column.relationIds.includes(draft.id))!.source
    const editing = toRelationDraft(projected, relation)
    editing.name = 'renamed'
    editing.childCardinality = '0..1'
    editing.onDeleteAction = 'CASCADE'

    expect(writeRelationDraft(projected, editing)).toBe(true)
    projected = projectDiagram(document)
    const foreignKey = projected.tables
      .find((table) => table.id === '2')!
      .columns.find((column) => column.relationIds.includes(draft.id))!
    expect(foreignKey.source).toBe(foreignElement)
    expect(projected.relations[0]).toMatchObject({
      name: 'renamed',
      childCardinality: '0..1',
      onDeleteAction: 'CASCADE',
    })
  })

  it('切换到组合唯一键时复用匹配外键并补齐其他组合字段', () => {
    const { document, model } = loadModel()
    const draft = primaryDraft(model)
    draft.referenceKind = 'column'
    draft.referenceId = '11'
    writeRelationDraft(model, draft)
    let projected = projectDiagram(document)
    const originalCodeKey = projected.tables
      .find((table) => table.id === '2')!
      .columns.find((column) => column.referencedColumnIds.includes('11'))!

    const editing = toRelationDraft(projected, projected.relations[0])
    editing.referenceKind = 'complexUniqueKey'
    editing.referenceId = '20'
    writeRelationDraft(projected, editing)
    projected = projectDiagram(document)
    const relation = projected.relations[0]
    const child = projected.tables.find((table) => table.id === '2')!
    const relationColumns = child.columns.filter((column) => column.relationIds.includes(relation.id))
    expect(relation).toMatchObject({
      referenceForPk: false,
      referencedComplexUniqueKeyId: '20',
      referencedColumn: 'code, tenant_id',
    })
    expect(relationColumns.map((column) => column.referencedColumnIds)).toEqual([['11'], ['12']])
    expect(relationColumns[0].id).toBe(originalCodeKey.id)
    expect(projected.tables[0].columns[1].referencedByRelationIds).toContain(relation.id)
    expect(projected.tables[0].columns[2].referencedByRelationIds).toContain(relation.id)
  })

  it('改绑引用时保留共享外键的其他关系，并且绝不删除普通字段', () => {
    const { document, model } = loadModel()
    const first = primaryDraft(model)
    first.referenceKind = 'column'
    first.referenceId = '11'
    writeRelationDraft(model, first)
    let projected = projectDiagram(document)
    const second = createRelationDraft(projected)
    second.sourceTableId = '1'
    second.targetTableId = '2'
    second.referenceKind = 'column'
    second.referenceId = '11'
    writeRelationDraft(projected, second)

    // 构造一个同时服务两条关系的共享外键，模拟 Java 中重复引用同一父列的情况。
    projected = projectDiagram(document)
    const child = projected.tables.find((table) => table.id === '2')!
    const shared = child.columns.find((column) => column.relationIds.includes(first.id))!
    const duplicate = child.columns.find((column) => column.relationIds.includes(second.id))!
    const secondReference = createLeaf('relation', second.id)
    secondReference.parent = shared.source
    shared.source.children.push(secondReference)
    duplicate.source.parent!.children.splice(duplicate.source.parent!.children.indexOf(duplicate.source), 1)

    projected = projectDiagram(document)
    const editing = toRelationDraft(
      projected,
      projected.relations.find((relation) => relation.id === first.id)!,
    )
    editing.referenceKind = 'primaryKey'
    editing.referenceId = ''
    editing.foreignKeyColumnIds = ['']
    writeRelationDraft(projected, editing)

    projected = projectDiagram(document)
    const nextChild = projected.tables.find((table) => table.id === '2')!
    const retained = nextChild.columns.find((column) => column.id === shared.id)!
    expect(retained.relationIds).toEqual([second.id])
    expect(retained.referencedColumnIds).toEqual(['11'])
    expect(nextChild.columns.some((column) => column.id === '30')).toBe(true)
    expect(
      nextChild.columns.some(
        (column) => column.relationIds.includes(first.id) && column.referencedColumnIds.includes('10'),
      ),
    ).toBe(true)
  })

  it('改绑子表时移动关系节点并只在新子表创建外键', () => {
    const { document, model } = loadModel()
    const draft = primaryDraft(model)
    writeRelationDraft(model, draft)
    const projected = projectDiagram(document)
    const editing = toRelationDraft(projected, projected.relations[0])
    editing.targetTableId = '3'
    editing.foreignKeyColumnIds = ['']

    writeRelationDraft(projected, editing)
    const next = projectDiagram(document)
    const oldChild = next.tables.find((table) => table.id === '2')!
    const newChild = next.tables.find((table) => table.id === '3')!
    expect(oldChild.columns.map((column) => column.id)).toEqual(['30'])
    expect(
      newChild.columns.some(
        (column) => column.relationIds.includes(draft.id) && column.referencedColumnIds.includes('10'),
      ),
    ).toBe(true)
    expect(next.relations[0].source.parent?.parent).toBe(newChild.source)
    expect(next.tables[0].columns.some((column) => column.id === '30')).toBe(false)
  })
})

describe('选择已有外键字段', () => {
  it('新增关系可复用子表普通字段，不再创建重复外键', () => {
    const { document, model } = loadModel()
    const draft = primaryDraft(model)
    draft.foreignKeyColumnIds = ['30']

    expect(writeRelationDraft(model, draft)).toBe(true)
    const projected = projectDiagram(document)
    const child = projected.tables.find((table) => table.id === '2')!
    expect(child.columns).toHaveLength(1)
    expect(child.columns[0]).toMatchObject({
      id: '30',
      physicalName: 'keep_me',
      logicalName: '普通字段',
      referencedColumnIds: ['10'],
      relationIds: [draft.id],
      foreignKey: true,
      notNull: true,
      wordId: '',
    })
  })

  it('已有外键可服务多条关系，删除其中一条仍保留其他引用', () => {
    const { document, model } = loadModel()
    const first = primaryDraft(model)
    writeRelationDraft(model, first)
    let projected = projectDiagram(document)
    const foreignKeyId = projected.tables
      .find((table) => table.id === '2')!
      .columns.find((column) => column.relationIds.includes(first.id))!.id

    const second = createRelationDraft(projected)
    second.sourceTableId = '1'
    second.targetTableId = '2'
    second.referenceKind = 'primaryKey'
    second.referenceId = ''
    second.foreignKeyColumnIds = [foreignKeyId]
    writeRelationDraft(projected, second)

    projected = projectDiagram(document)
    const shared = projected.tables
      .find((table) => table.id === '2')!
      .columns.find((column) => column.id === foreignKeyId)!
    expect(shared.relationIds).toEqual([first.id, second.id])
    expect(shared.referencedColumnIds).toEqual(['10', '10'])

    expect(deleteRelation(projected, second.id, true)).toBe(true)
    const retained = projectDiagram(document)
      .tables.find((table) => table.id === '2')!
      .columns.find((column) => column.id === foreignKeyId)!
    expect(retained.relationIds).toEqual([first.id])
    expect(retained.referencedColumnIds).toEqual(['10'])
  })

  it('组合键的每个引用字段必须选择不同的子表字段', () => {
    const { model } = loadModel()
    const draft = primaryDraft(model)
    draft.referenceKind = 'complexUniqueKey'
    draft.referenceId = '20'
    draft.foreignKeyColumnIds = ['30', '30']
    expect(() => writeRelationDraft(model, draft)).toThrow('每个引用字段必须选择不同的外键字段')
  })

  it('新增关系时优先使用指定的父表，未指定时仍取第一张可引用表', () => {
    const document = ErmDocument.parse(`<?xml version="1.0" encoding="UTF-8"?>
<diagram>
  <settings><database>MySQL</database></settings>
  <contents>
    <table>
      <id>1</id><physical_name>first</physical_name><logical_name>第一张</logical_name>
      <columns><normal_column>
        <id>10</id><physical_name>id</physical_name><type>integer</type><primary_key>true</primary_key>
      </normal_column></columns>
    </table>
    <table>
      <id>2</id><physical_name>second</physical_name><logical_name>第二张</logical_name>
      <columns><normal_column>
        <id>20</id><physical_name>id</physical_name><type>integer</type><primary_key>true</primary_key>
      </normal_column></columns>
    </table>
  </contents>
</diagram>`)
    const model = projectDiagram(document)

    const preferred = createRelationDraft(model, '2')
    expect(preferred.sourceTableId).toBe('2')
    expect(preferred.targetTableId).toBe('1')
    expect(preferred.foreignKeyColumnIds).toEqual([''])

    const fallback = createRelationDraft(model)
    expect(fallback.sourceTableId).toBe('1')
    expect(fallback.targetTableId).toBe('2')
  })
})

describe('父表基数与外键必填', () => {
  it('父表基数为 1 时外键必填，改为 0..1 后外键变为可空', () => {
    const { document, model } = loadModel()
    const draft = primaryDraft(model)
    writeRelationDraft(model, draft)
    const fkId = projectDiagram(document)
      .tables.find((t) => t.id === '2')!
      .columns.find((c) => c.relationIds.includes(draft.id))!.id
    const notNullOf = (): boolean =>
      projectDiagram(document)
        .tables.find((t) => t.id === '2')!
        .columns.find((c) => c.id === fkId)!.notNull
    expect(notNullOf()).toBe(true)
    // 仅修改父表基数为 0..1，外键应同步变为可空
    const projected = projectDiagram(document)
    const edit = toRelationDraft(
      projected,
      projected.relations.find((r) => r.id === draft.id)!,
    )
    edit.parentCardinality = '0..1'
    writeRelationDraft(projected, edit)
    expect(notNullOf()).toBe(false)
  })
})

describe('删除关系', () => {
  it('删除外键字段：独占外键随关系一起删除', () => {
    const { document, model } = loadModel()
    const draft = primaryDraft(model)
    writeRelationDraft(model, draft)
    const projected = projectDiagram(document)
    const child = projected.tables.find((table) => table.id === '2')!
    expect(child.columns.some((column) => column.relationIds.includes(draft.id))).toBe(true)

    expect(deleteRelation(projected, draft.id, true)).toBe(true)
    const next = projectDiagram(document)
    expect(next.relations).toHaveLength(0)
    const nextChild = next.tables.find((table) => table.id === '2')!
    expect(nextChild.columns.some((column) => column.relationIds.includes(draft.id))).toBe(false)
    // 独占外键字段被删除，只剩原有的普通字段 keep_me
    expect(nextChild.columns.map((column) => column.id)).toEqual(['30'])
  })

  it('保留外键字段：仅删除关系，字段保留并转为普通字段', () => {
    const { document, model } = loadModel()
    const draft = primaryDraft(model)
    writeRelationDraft(model, draft)
    const projected = projectDiagram(document)
    const before = projected.tables.find((table) => table.id === '2')!.columns.length

    expect(deleteRelation(projected, draft.id, false)).toBe(true)
    const next = projectDiagram(document)
    expect(next.relations).toHaveLength(0)
    const nextChild = next.tables.find((table) => table.id === '2')!
    // 字段数量不变（外键字段保留），但都不再关联任何关系、不再是外键
    expect(nextChild.columns.length).toBe(before)
    expect(nextChild.columns.every((column) => column.relationIds.length === 0)).toBe(true)
    expect(nextChild.columns.every((column) => !column.foreignKey)).toBe(true)
  })

  it('保留外键时恢复根字段的词典绑定，字段名称与类型仍可显示', () => {
    const document = loadForeignKeyModel(true)
    const model = projectDiagram(document)
    const foreignKey = model.tables.find((table) => table.id === '2')!.columns[0]
    // 外键阶段名称为空，通过 referenced_column 继承父表字段
    expect(foreignKey.physicalName).toBe('id')
    expect(foreignKey.typeId).toBe('varchar(n)')

    expect(deleteRelation(model, 'r1', false)).toBe(true)
    const kept = projectDiagram(document).tables.find((table) => table.id === '2')!.columns[0]
    expect(kept.referencedColumnIds).toEqual([])
    expect(kept.relationIds).toEqual([])
    expect(kept.foreignKey).toBe(false)
    // 解除引用后绑定根字段词典，名称和类型继续从词典解析
    expect(kept.wordId).toBe('w1')
    expect(kept.physicalName).toBe('id')
    expect(kept.logicalName).toBe('编号')
    expect(kept.typeId).toBe('varchar(n)')
  })

  it('根字段没有词典时，保留外键会把继承的名称与类型固化到字段', () => {
    const document = loadForeignKeyModel(false)
    const model = projectDiagram(document)
    expect(deleteRelation(model, 'r1', false)).toBe(true)

    const kept = projectDiagram(document).tables.find((table) => table.id === '2')!.columns[0]
    expect(kept.foreignKey).toBe(false)
    expect(kept.wordId).toBe('')
    expect(kept.physicalName).toBe('id')
    expect(kept.logicalName).toBe('编号')
    expect(kept.typeId).toBe('varchar(n)')
    expect(kept.length).toBe('32')
  })
})
