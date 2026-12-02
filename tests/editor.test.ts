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

/** 画布编辑回归：节点移动只能改变对应 XML 的 x/y 两行 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createColumnDraft,
  createComplexUniqueKeyDraft,
  defaultIndexName,
  toColumnDraft,
  toTableDraft,
  writeColumnDraft,
  writeElementField,
  writeNodePositions,
  writeTableDraft,
} from '../src/core/model/editor'
import { projectDiagram } from '../src/core/model/projector'
import { ErmDocument } from '../src/core/parser/erm-document'
import { createElement, createLeaf } from '../src/core/xml/types'

/** 加载真实样本及其只读投影 */
function loadFixture() {
  const original = readFileSync(resolve(process.cwd(), 'fixtures', 'core.erm'), 'utf-8')
  const document = ErmDocument.parse(original)
  return { original, document, model: projectDiagram(document) }
}

describe('画布坐标回写', () => {
  it('拖动节点后仅 x/y 两行发生变化', () => {
    const { original, document, model } = loadFixture()
    const table = model.tables[0]
    const x = table.x + 37
    const y = table.y - 19

    expect(writeNodePositions(model, [{ id: table.id, x, y }])).toBe(1)
    const serialized = document.serialize()
    const originalLines = original.split('\n')
    const serializedLines = serialized.split('\n')
    expect(serializedLines).toHaveLength(originalLines.length)

    const differences = originalLines.flatMap((line, index) =>
      line === serializedLines[index] ? [] : [{ before: line, after: serializedLines[index] }],
    )
    expect(differences).toEqual([
      { before: `\t\t\t<x>${table.x}</x>`, after: `\t\t\t<x>${x}</x>` },
      { before: `\t\t\t<y>${table.y}</y>`, after: `\t\t\t<y>${y}</y>` },
    ])
    const moved = projectDiagram(document).tables[0]
    expect([moved.x, moved.y]).toEqual([x, y])
  })

  it('坐标取整后没有变化时不改写文档', () => {
    const { original, document, model } = loadFixture()
    const table = model.tables[0]
    expect(writeNodePositions(model, [{ id: table.id, x: table.x + 0.2, y: table.y - 0.2 }])).toBe(0)
    expect(document.serialize()).toBe(original)
  })
})

describe('XML 属性回写', () => {
  it('普通属性只改变目标行，重复写入不修改文档', () => {
    const { original, document, model } = loadFixture()
    const table = model.tables[0]
    expect(writeElementField(table.source, 'physical_name', `${table.physicalName}_new`)).toBe(true)
    const linesBefore = original.split('\n')
    const linesAfter = document.serialize().split('\n')
    const differences = linesBefore.filter((line, index) => line !== linesAfter[index])
    expect(differences).toEqual([`\t\t\t<physical_name>${table.physicalName}</physical_name>`])
    expect(writeElementField(table.source, 'physical_name', `${table.physicalName}_new`)).toBe(false)
  })

  it('可空数值清空后写为 null', () => {
    const { document, model } = loadFixture()
    const word = model.words.find((item) => item.length)!
    expect(writeElementField(word.source, 'length', '')).toBe(true)
    expect(document.serialize()).toContain(`<id>${word.id}</id>\n\t\t\t<length>null</length>`)
    expect(writeElementField(word.source, 'length', '')).toBe(false)
  })

  it('缺失字段按 normal_column 字段顺序插入并维护父节点', () => {
    const column = createElement('normal_column', [
      createLeaf('id', 'column-1'),
      createLeaf('type', 'varchar(n)'),
      createLeaf('constraint', ''),
    ])
    expect(writeElementField(column, 'length', '64')).toBe(true)
    expect(column.children.map((item) => item.name)).toEqual(['id', 'type', 'length', 'constraint'])
    expect(column.children[2].parent).toBe(column)
    expect(writeElementField(column, 'length', '')).toBe(true)
    expect(column.children[2].text).toBe('null')
  })
})

describe('表与字段草稿编辑', () => {
  it('新增普通字段时创建完整列和新词典，id 不冲突', () => {
    const { document, model } = loadFixture()
    const table = model.tables[0]
    const draft = toTableDraft(table)
    const column = createColumnDraft()
    column.physicalName = 'added_by_test'
    column.logicalName = '测试新增字段'
    draft.entries.push({ kind: 'column', column })
    const oldWordCount = model.words.length
    const oldIds = new Set([
      ...model.tables.flatMap((item) => item.columns.map((col) => col.id)),
      ...model.words.map((item) => item.id),
    ])

    expect(writeTableDraft(model, table.id, draft)).toBe(true)
    const projected = projectDiagram(document)
    const added = projected.tables[0].columns.find((item) => item.physicalName === 'added_by_test')
    expect(added).toBeDefined()
    expect(added?.logicalName).toBe('测试新增字段')
    expect(added?.type).toBe('varchar(255)')
    expect(oldIds.has(added!.id)).toBe(false)
    expect(oldIds.has(added!.wordId)).toBe(false)
    expect(added!.id).not.toBe(added!.wordId)
    expect(projected.words).toHaveLength(oldWordCount + 1)
    expect(() => ErmDocument.parse(document.serialize())).not.toThrow()
  })

  it.skip('删除普通字段不会影响共享分组，危险关系依赖会阻止删除（需要含 referencedByRelationIds 的 fixture）', () => {
    const { document, model } = loadFixture()
    const table = model.tables.find((item) =>
      item.columns.some(
        (column) => !column.columnGroupId && !column.foreignKey && !column.referencedByRelationIds.length,
      ),
    )!
    const removed = table.columns.find(
      (column) => !column.columnGroupId && !column.foreignKey && !column.referencedByRelationIds.length,
    )!
    const draft = toTableDraft(table)
    draft.entries = draft.entries.filter((entry) => entry.kind !== 'column' || entry.column.id !== removed.id)
    writeTableDraft(model, table.id, draft)
    expect(
      projectDiagram(document)
        .tables.find((item) => item.id === table.id)!
        .columns.some((column) => column.id === removed.id),
    ).toBe(false)

    const dependent = model.tables
      .flatMap((item) => item.columns)
      .find((column) => column.referencedByRelationIds.length > 0 || column.relationIds.length > 0)!
    const owner =
      model.tables.find(
        (item) =>
          item.id === dependent.source.parent?.parent?.parent?.children.find((child) => child.name === 'id')?.text,
      ) ?? model.tables.find((item) => item.columns.some((column) => column.id === dependent.id))!
    const blockedDraft = toTableDraft(owner)
    blockedDraft.entries = blockedDraft.entries.filter(
      (entry) => entry.kind !== 'column' || entry.column.id !== dependent.id,
    )
    const before = document.serialize()
    expect(() => writeTableDraft(model, owner.id, blockedDraft)).toThrow(/关系/)
    expect(document.serialize()).toBe(before)
  })

  it('默认索引名去掉表名首个下划线前缀并顺延序号', () => {
    // 表名 js_core_user 去掉 js_ 前缀后生成 idx_core_user_1
    expect(defaultIndexName('js_core_user', [])).toBe('idx_core_user_1')
    // 已占用时顺延到下一个未使用的序号
    expect(defaultIndexName('js_core_user', ['idx_core_user_1', 'idx_core_user_2'])).toBe('idx_core_user_3')
    // 表名不含下划线时保持完整表名
    expect(defaultIndexName('user', ['idx_user_1'])).toBe('idx_user_2')
    // 空表名回退为 table，避免生成 idx__1
    expect(defaultIndexName('', [])).toBe('idx_table_1')
  })

  it.skip('新增和删除索引在保存时一次生效，新索引沿用 inidex 标签（需要含 indexes 的 fixture）', () => {
    const { document, model } = loadFixture()
    const table = model.tables.find((item) => item.indexes.length > 0)!
    const draft = toTableDraft(table)
    draft.indexes = draft.indexes.slice(1)
    const column = table.columns.find((item) => !item.columnGroupId)!
    draft.indexes.push({
      origin: -1,
      name: 'idx_added_test',
      type: '',
      nonUnique: true,
      fullText: false,
      description: '新增索引',
      columns: [{ columnId: column.id, columnName: column.physicalName, desc: true }],
    })

    expect(writeTableDraft(model, table.id, draft)).toBe(true)
    const next = projectDiagram(document).tables.find((item) => item.id === table.id)!
    // 保留的索引按原顺序留在原位，被删除的索引消失，新索引追加到末尾
    expect(next.indexes.map((index) => index.name)).toEqual(draft.indexes.map((index) => index.name))
    const added = next.indexes.find((index) => index.name === 'idx_added_test')!
    expect(added.nonUnique).toBe(true)
    expect(added.description).toBe('新增索引')
    expect(added.columns).toEqual([{ columnId: column.id, columnName: column.physicalName, desc: true }])

    const xml = document.serialize()
    expect(xml).toContain('<inidex>')
    expect(xml).not.toContain('<index>')
    expect(() => ErmDocument.parse(xml)).not.toThrow()
  })

  it('新增与删除组合唯一键在保存时一次生效，并写入 ERMaster 的 complex_unique_key 节点', () => {
    const { document, model } = loadFixture()
    const table = model.tables.find((item) => item.columns.filter((column) => !column.columnGroupId).length >= 2)!
    const [first, second] = table.columns.filter((column) => !column.columnGroupId)
    const draft = toTableDraft(table)
    const key = createComplexUniqueKeyDraft()
    key.uniqueKeyName = 'uk_added_test'
    key.columnIds = [first.id, second.id]
    draft.complexUniqueKeys.push(key)

    expect(writeTableDraft(model, table.id, draft)).toBe(true)
    const html = document.serialize()
    expect(html).toContain('<complex_unique_key>')
    expect(html).toContain('<name>uk_added_test</name>')
    const next = projectDiagram(document).tables.find((item) => item.id === table.id)!
    const added = next.complexUniqueKeys.find((item) => item.uniqueKeyName === 'uk_added_test')!
    expect(added.id).toBeTruthy()
    expect(added.columnIds).toEqual([first.id, second.id])

    // 删除草稿中的新增键后，XML 节点同步移除并恢复为空列表
    const removeDraft = toTableDraft(next)
    removeDraft.complexUniqueKeys = removeDraft.complexUniqueKeys.filter(
      (item) => item.uniqueKeyName !== 'uk_added_test',
    )
    expect(writeTableDraft(projectDiagram(document), table.id, removeDraft)).toBe(true)
    expect(projectDiagram(document).tables.find((item) => item.id === table.id)!.complexUniqueKeys).toEqual([])
  })

  it('被关系引用的组合唯一键不能删除', () => {
    const { document, model } = loadFixture()
    const table = model.tables.find((item) => item.columns.filter((column) => !column.columnGroupId).length >= 2)!
    const draft = toTableDraft(table)
    const key = createComplexUniqueKeyDraft()
    key.uniqueKeyName = 'uk_referenced'
    key.columnIds = [table.columns[0].id]
    draft.complexUniqueKeys.push(key)
    writeTableDraft(model, table.id, draft)

    const projected = projectDiagram(document)
    const nextTable = projected.tables.find((item) => item.id === table.id)!
    const added = nextTable.complexUniqueKeys[0]
    projected.relations.push({ referencedComplexUniqueKeyId: added.id } as (typeof projected.relations)[number])
    const removeDraft = toTableDraft(nextTable)
    removeDraft.complexUniqueKeys = []
    expect(() => writeTableDraft(projected, table.id, removeDraft)).toThrow(/组合唯一键/)
  })

  it('保留词典时更新原词典，取消词典时仅当前列换绑新词典', () => {
    const { document, model } = loadFixture()
    const allColumns = model.tables.flatMap((table) => table.columns)
    const selected = allColumns.find(
      (column) => column.wordId && allColumns.filter((item) => item.wordId === column.wordId).length > 1,
    )!
    const owner = model.tables.find((table) => table.columns.some((column) => column.id === selected.id))!
    const oldWord = model.words.find((word) => word.id === selected.wordId)!
    const draft = toColumnDraft(selected)
    draft.physicalName = 'shared_word_edited'

    writeColumnDraft(model, owner.id, draft)
    let projected = projectDiagram(document)
    expect(projected.words.find((word) => word.id === oldWord.id)?.physicalName).toBe('shared_word_edited')
    const synchronized = projected.tables
      .flatMap((table) => table.columns)
      .filter((column) => column.wordId === oldWord.id)
    expect(synchronized.length).toBeGreaterThan(1)
    expect(synchronized.every((column) => column.physicalName === 'shared_word_edited')).toBe(true)

    const current = projected.tables.flatMap((table) => table.columns).find((column) => column.id === selected.id)!
    const unbound = toColumnDraft(current)
    unbound.wordId = ''
    unbound.physicalName = 'new_private_word'
    writeColumnDraft(projected, owner.id, unbound)
    projected = projectDiagram(document)
    const rebound = projected.tables.flatMap((table) => table.columns).find((column) => column.id === selected.id)!
    expect(rebound.wordId).not.toBe(oldWord.id)
    expect(rebound.physicalName).toBe('new_private_word')
    expect(projected.words.find((word) => word.id === oldWord.id)?.physicalName).toBe('shared_word_edited')
    expect(
      projected.tables
        .flatMap((table) => table.columns)
        .filter((column) => column.id !== selected.id && column.wordId === oldWord.id)
        .every((column) => column.physicalName === 'shared_word_edited'),
    ).toBe(true)
  })
})
