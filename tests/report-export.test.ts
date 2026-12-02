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

/** HTML、XLSX、SVG 导出回归：内容完整、文本转义、ZIP 结构和原生 SVG 安全约束 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ErmDocument } from '../src/core/parser/erm-document'
import { projectDiagram } from '../src/core/model/projector'
import { generateExcel } from '../src/core/export/excel'
import { generateHtml, escapeHtml } from '../src/core/export/html'
import { generateSvg } from '../src/core/export/svg'
import { crc32 } from '../src/core/export/zip'

/** 从 fixtures 载入并投影真实模型 */
function loadModel(name: string) {
  const text = readFileSync(resolve(process.cwd(), 'fixtures', `${name}.erm`), 'utf8')
  return projectDiagram(ErmDocument.parse(text))
}

/** 解析 ZIP Local File Header，仅用于校验 STORED 条目的名称和数据 */
function parseStoredZip(bytes: Uint8Array): { name: string; data: Uint8Array }[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const entries: { name: string; data: Uint8Array }[] = []
  let offset = 0
  while (offset < bytes.length - 4 && view.getUint32(offset, true) === 0x04034b50) {
    const nameLength = view.getUint16(offset + 26, true)
    const extraLength = view.getUint16(offset + 28, true)
    const size = view.getUint32(offset + 22, true)
    const nameStart = offset + 30
    const dataStart = nameStart + nameLength + extraLength
    entries.push({
      name: new TextDecoder().decode(bytes.subarray(nameStart, nameStart + nameLength)),
      data: bytes.subarray(dataStart, dataStart + size),
    })
    offset = dataStart + size
  }
  return entries
}

describe('HTML 模型报告', () => {
  it('输出完整报告并转义用户内容，不允许注入脚本', () => {
    const model = loadModel('core')
    const originalPhysical = model.tables[0].physicalName
    model.tables[0].physicalName = '<script>alert(1)</script>'
    model.tables[0].columns[0].defaultValue = '<b>bold</b>'
    const html = generateHtml(model, { title: '<title>x', locale: 'zh-CN' })

    expect(html).toContain('<!doctype html>')
    expect(html).toContain(`表 (${model.tables.length})`)
    expect(html).toContain(`关系 (${model.relations.length})`)
    expect(html).toContain(`href="#table-0">${escapeHtml(model.tables[0].physicalName)}`)
    expect(html).toContain('&lt;title&gt;x')
    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).not.toContain('<b>bold</b>')
    expect(html).toContain('ERMaster')
    expect(originalPhysical).toBeTruthy()
  })
})

/** 读取工作簿内的 sheet 名称，验证顺序和命名规则 */
function sheetNames(bytes: Uint8Array): string[] {
  const workbook = parseStoredZip(bytes).find((entry) => entry.name === 'xl/workbook.xml')
  const text = Buffer.from(workbook!.data).toString('utf8')
  return [...text.matchAll(/<sheet name="([^"]+)"/g)].map((match) => match[1])
}

describe('XLSX 导出', () => {
  it('生成目录和逐表工作表，所有内容为 inlineStr 且不含公式注入', () => {
    const model = loadModel('test')
    model.tables[0].physicalName = '=1+1'
    if (model.views[0]) model.views[0].sql = "'=1+1"
    const bytes = generateExcel(model, { locale: 'en' })
    const text = Buffer.from(bytes).toString('utf8')
    const entries = parseStoredZip(bytes)
    const worksheetCount =
      1 +
      model.tables.length +
      [model.relations, model.views, model.sequences, model.words, model.columnGroups].filter(
        (items) => items.length > 0,
      ).length

    expect(Buffer.from(bytes.subarray(0, 4)).toString('utf8')).toBe('PK\u0003\u0004')
    expect(entries.map((entry) => entry.name)).toEqual(
      expect.arrayContaining([
        '[Content_Types].xml',
        'xl/workbook.xml',
        'xl/_rels/workbook.xml.rels',
        'xl/styles.xml',
        'xl/worksheets/sheet1.xml',
        'xl/worksheets/sheet2.xml',
        `xl/worksheets/sheet${worksheetCount}.xml`,
      ]),
    )
    expect(entries.filter((entry) => entry.name.startsWith('xl/worksheets/'))).toHaveLength(worksheetCount)
    expect(sheetNames(bytes)[0]).toBe('Object List')
    expect(sheetNames(bytes)).toContain(model.tables[0].logicalName)
    expect(sheetNames(bytes)).not.toContain('Tables')
    expect(sheetNames(bytes)).not.toContain('Columns')

    const tableSheet = Buffer.from(entries.find((entry) => entry.name === 'xl/worksheets/sheet2.xml')!.data).toString(
      'utf8',
    )
    expect(tableSheet).toContain('Table name (logical name)')
    expect(tableSheet).toContain('Column name (physical name)')
    expect(tableSheet).toContain('Foreign keys')
    expect(tableSheet).toContain('Indexes')
    expect(tableSheet).toContain('Complex unique keys')
    expect(tableSheet).toContain('<pane ySplit="6" topLeftCell="A7"')
    expect(tableSheet).toContain('<autoFilter ref="A6:M')
    expect(text).toContain('t="inlineStr"')
    expect(text).toContain('<name val="Arial"/>')
    expect(text).toContain('rgb="FFF7F9FC"')
    expect(text).toContain('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    expect(text).not.toContain('<f>')
    expect(text).toContain('<t xml:space="preserve">=1+1</t>')
  })

  it('按设置选择逻辑名或物理名，并清理、截断和去重工作表名称', () => {
    const model = loadModel('core')
    model.tables = model.tables.slice(0, 2)
    model.tables[0].logicalName = 'a/b'
    model.tables[1].logicalName = 'a:b'
    expect(sheetNames(generateExcel(model)).slice(1, 3)).toEqual(['a_b', 'a_b~2'])

    model.tables[0].physicalName = `${'x'.repeat(40)}:first`
    model.tables[1].physicalName = `${'x'.repeat(40)}:second`
    expect(sheetNames(generateExcel(model, { useLogicalName: false })).slice(1, 3)).toEqual([
      'x'.repeat(31),
      `${'x'.repeat(29)}~2`,
    ])
  })

  it('CRC32 与公开标准向量一致', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })
})

describe('SVG 图像导出', () => {
  it('使用原生几何元素渲染节点与关系，不使用 foreignObject', () => {
    const model = loadModel('test')
    model.tables[0].physicalName = '<injected>'
    if (model.notes[0]) model.notes[0].text = '<svg></svg>'
    const svg = generateSvg(model, { padding: 40 })

    expect(svg).toContain('<?xml version="1.0" encoding="UTF-8"?>')
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"')
    expect(svg).toContain('viewBox=')
    expect(svg).toContain(`data-node-id="${model.tables[0].id}"`)
    expect(svg).toContain('marker-end="url(#relation-arrow)"')
    expect(svg).toContain('&lt;injected&gt;')
    expect(svg).not.toContain('<injected>')
    expect(svg).not.toContain('foreignObject')
    expect((svg.match(/data-node-id=/g) ?? []).length).toBe(
      model.tables.length + model.views.length + model.notes.length,
    )
  })
})
