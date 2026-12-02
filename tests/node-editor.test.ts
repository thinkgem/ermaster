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

/** 画布节点尺寸与备注详情回归：只改宽高、文本和颜色，保留未知节点 */
import { describe, expect, it } from 'vitest'
import { toNoteDraft, writeNodeSize, writeNoteDraft } from '../src/core/model/editor'
import { projectDiagram } from '../src/core/model/projector'
import { ErmDocument } from '../src/core/parser/erm-document'

/** 创建包含表、备注和未知节点的小模型 */
function loadModel() {
  const document = ErmDocument.parse(`<?xml version="1.0" encoding="UTF-8"?>
<diagram>
  <settings><database>MySQL</database></settings>
  <contents>
    <table>
      <id>1</id><height>75</height><width>395</width>
      <font_name>Arial</font_name><font_size>14</font_size>
      <x>10</x><y>20</y>
      <color><r>128</r><g>128</g><b>192</b></color>
      <connections></connections>
      <physical_name>orders</physical_name><logical_name>订单</logical_name>
      <description></description><constraint></constraint>
      <primary_key_name></primary_key_name><option></option>
      <columns></columns><indexes></indexes>
      <complex_unique_key_list></complex_unique_key_list>
      <table_properties><schema></schema></table_properties>
    </table>
    <note>
      <id>2</id><height>85</height><width>289</width>
      <font_name>Arial</font_name><font_size>14</font_size>
      <x>30</x><y>40</y>
      <color><r>255</r><g>251</g><b>217</b></color>
      <connections></connections>
      <text>原始备注</text>
      <unknown_note><keep>yes</keep></unknown_note>
    </note>
  </contents>
</diagram>`)
  return { document, model: projectDiagram(document) }
}

describe('画布节点尺寸与备注', () => {
  it('调整尺寸只修改 width/height，重复提交不产生变化', () => {
    const { document, model } = loadModel()
    expect(writeNodeSize(model, { id: '1', width: 280, height: 120 })).toBe(true)
    let projected = projectDiagram(document)
    expect(projected.tables[0]).toMatchObject({ width: 280, height: 120, physicalName: 'orders' })
    expect(writeNodeSize(projected, { id: '1', width: 280, height: 120 })).toBe(false)
    expect(writeNodeSize(projected, { id: '1', width: 40, height: 10 })).toBe(true)
    projected = projectDiagram(document)
    // 表节点最小高度 72（表头 + 至少一行字段），备注才是 40
    expect(projected.tables[0]).toMatchObject({ width: 80, height: 72 })
  })

  it('备注详情一次写回文本、颜色和尺寸，并保留未知节点', () => {
    const { document, model } = loadModel()
    const draft = toNoteDraft(model.notes[0])
    draft.text = '更新后的备注\n第二行'
    draft.color = { r: 10, g: 20, b: 30 }
    draft.width = 320
    draft.height = 140
    draft.fontName = 'Times New Roman'
    draft.fontSize = 22

    expect(writeNoteDraft(model, '2', draft)).toBe(true)
    const projected = projectDiagram(document)
    expect(projected.notes[0]).toMatchObject({
      text: '更新后的备注\n第二行',
      color: { r: 10, g: 20, b: 30 },
      width: 320,
      height: 140,
      fontName: 'Times New Roman',
      fontSize: 22,
    })
    const unknown = projected.notes[0].source.children.find((element) => element.name === 'unknown_note')
    expect(unknown?.children[0].text).toBe('yes')
  })
})
