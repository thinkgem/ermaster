/** 画布编辑回归：节点移动只能改变对应 XML 的 x/y 两行 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { writeElementField, writeNodePositions } from '../src/core/model/editor'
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
