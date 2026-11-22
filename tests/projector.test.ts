/**
 * 领域投影回归：验证表、列、外键继承与类型渲染是否符合 ERMaster 语义。
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { projectDiagram, renderType } from '../src/core/model/projector'
import { ErmDocument } from '../src/core/parser/erm-document'

function load(name: string) {
  return projectDiagram(ErmDocument.parse(readFileSync(resolve(process.cwd(), 'fixtures', name), 'utf-8')))
}

describe('类型渲染', () => {
  it('替换长度与小数位占位符', () => {
    expect(renderType('varchar(n)', '255', '')).toBe('varchar(255)')
    expect(renderType('decimal(n,m)', '10', '2')).toBe('decimal(10,2)')
    expect(renderType('int', '', '')).toBe('int')
  })

  it('无长度时去掉参数括号', () => {
    expect(renderType('varchar(n)', '', '')).toBe('varchar')
    expect(renderType('varchar(n)', 'null', '')).toBe('varchar')
  })
})

describe('core.erm 投影', () => {
  const model = load('core.erm')

  it('读出表与词典', () => {
    // 固定样本的精确数量，防止解析范围悄悄变化
    expect(model.tables.length).toBe(36)
    expect(model.words.length).toBe(264)
    expect(model.database).toBeTruthy()
  })

  it('列分组在表内展开', () => {
    expect(model.columnGroups.length).toBeGreaterThan(0)
    const expanded = model.tables.flatMap((table) => table.columns).filter((column) => column.columnGroupId)
    expect(expanded.length).toBeGreaterThan(0)
    // 展开后所有列都能解析出物理名
    expect(expanded.every((column) => column.physicalName)).toBe(true)
    expect(model.tables.flatMap((table) => table.columns).filter((column) => !column.physicalName)).toHaveLength(0)
  })

  it('普通列从词典继承名称与类型', () => {
    const table = model.tables.find((item) => item.columns.some((column) => column.wordId))
    expect(table).toBeDefined()
    const column = table!.columns.find((item) => item.wordId)!
    expect(column.physicalName).not.toBe('')
    expect(column.type).not.toBe('')
  })

  it('外键列继承被引用列的名称', () => {
    const foreignColumns = model.tables.flatMap((table) => table.columns).filter((column) => column.foreignKey)
    expect(foreignColumns.length).toBeGreaterThan(0)
    const unnamed = foreignColumns.filter((column) => !column.physicalName)
    expect(unnamed.length).toBe(0)
  })

  it('关系按 id 去重', () => {
    const ids = model.relations.map((relation) => relation.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(model.relations.every((relation) => relation.sourceTableId && relation.targetTableId)).toBe(true)
  })
})

describe('关系折点投影', () => {
  it('保留绝对折点与相对折点的语义', () => {
    const document = ErmDocument.parse(`<?xml version="1.0" encoding="UTF-8"?>
<diagram>
	<contents>
		<table>
			<id>table-1</id>
			<connections>
				<relation>
					<id>relation-1</id>
					<source>table-1</source>
					<target>table-1</target>
					<bendpoint>
						<relative>false</relative>
						<x>120</x>
						<y>80</y>
					</bendpoint>
					<bendpoint>
						<relative>true</relative>
						<x>100</x>
						<y>50</y>
					</bendpoint>
				</relation>
			</connections>
		</table>
	</contents>
</diagram>
`)
    const relation = projectDiagram(document).relations[0]
    expect(relation.bendpoints).toEqual([
      { x: 120, y: 80, relative: false },
      { x: 100, y: 50, relative: true },
    ])
  })
})

describe('其余样本能完整投影', () => {
  for (const name of ['ai.erm', 'form.erm']) {
    it(`${name} 表列名称均可解析`, () => {
      const model = load(name)
      expect(model.tables.length).toBeGreaterThan(0)
      const unnamed = model.tables.flatMap((table) => table.columns).filter((column) => !column.physicalName)
      expect(unnamed.length).toBe(0)
    })
  }
})
