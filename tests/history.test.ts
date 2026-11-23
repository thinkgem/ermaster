/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

/** 文档命令历史：真实样本的属性编辑、撤销、重做与共享列分组回归 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useDiagramStore } from '../src/stores/diagram'
import { toTableDraft } from '../src/core/model/editor'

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

  it('共享列分组只修改全局定义，所有引用表同步更新且可完整撤销', () => {
    const original = fixture('form')
    const store = useDiagramStore()
    store.loadText('form.erm', original)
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
    const table = store.model!.tables.find((item) => item.columns.some((column) =>
      !column.columnGroupId && !column.foreignKey && !column.referencedByRelationIds.length))!
    const column = table.columns.find((item) =>
      !item.columnGroupId && !item.foreignKey && !item.referencedByRelationIds.length)!
    store.select({ kind: 'column', ownerId: table.id, columnId: column.id })
    const draft = toTableDraft(table)
    draft.entries = draft.entries.filter((entry) => entry.kind !== 'column' || entry.column.id !== column.id)
    draft.physicalName = `${table.physicalName}_once`

    expect(store.saveTable(table.id, draft)).toBe(true)
    expect(store.selection).toEqual({ kind: 'table', id: table.id })
    store.undo()
    expect(store.selection).toEqual({ kind: 'column', ownerId: table.id, columnId: column.id })
    expect(store.model!.tables.find((item) => item.id === table.id)!
      .columns.some((item) => item.id === column.id)).toBe(true)
    store.redo()
    expect(store.selection).toEqual({ kind: 'table', id: table.id })
    store.undo()
    expect(store.canRedo).toBe(true)
  })
})
