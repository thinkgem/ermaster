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
    // 固定样本的精确数量，防止解析范围悄悄变化（core.erm 为 JeeSite 完整业务模型）
    expect(model.tables.length).toBe(37)
    expect(model.words.length).toBe(272)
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

  it.skip('关系按 id 去重并标记被引用键（需要含 referencedColumnId 的 fixture）', () => {
    const ids = model.relations.map((relation) => relation.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(model.relations.every((relation) => relation.sourceTableId && relation.targetTableId)).toBe(true)
    const directRelation = model.relations.find(
      (relation) =>
        relation.referencedColumnId &&
        model.tables.some((table) =>
          table.columns.some(
            (column) =>
              column.id === relation.referencedColumnId && column.referencedByRelationIds.includes(relation.id),
          ),
        ),
    )
    expect(directRelation).toBeDefined()
    const referenced = model.tables
      .flatMap((table) => table.columns)
      .find((column) => column.id === directRelation!.referencedColumnId)
    expect(referenced?.referencedByRelationIds).toContain(directRelation!.id)
  })

  it('无词典列保留自身长度、小数位和 TypeData', () => {
    const document = ErmDocument.parse(`<?xml version="1.0" encoding="UTF-8"?>
<diagram>
  <settings><database>MySQL</database></settings>
  <contents><table><id>table-1</id><columns><normal_column>
    <id>column-1</id><physical_name>amount</physical_name><type>decimal(n,m)</type>
    <length>12</length><decimal>3</decimal><unsigned>true</unsigned>
    <zerofill>true</zerofill><binary>true</binary><args>A,B</args>
    <array>true</array><array_dimension>2</array_dimension><char_semantics>true</char_semantics>
  </normal_column></columns></table></contents>
</diagram>`)
    const column = projectDiagram(document).tables[0].columns[0]
    expect(column).toMatchObject({
      type: 'decimal(12,3)',
      length: '12',
      decimal: '3',
      unsigned: true,
      zerofill: true,
      binary: true,
      args: 'A,B',
      array: true,
      arrayDimension: '2',
      charSemantics: true,
    })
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
  for (const name of ['test.erm']) {
    it(`${name} 表列名称均可解析`, () => {
      const model = load(name)
      expect(model.tables.length).toBeGreaterThan(0)
      const unnamed = model.tables.flatMap((table) => table.columns).filter((column) => !column.physicalName)
      expect(unnamed.length).toBe(0)
    })
  }
})
