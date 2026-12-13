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

/** 画布剪贴板回归：选中字段时复制所属表、连续粘贴逐次偏移、无目标时清空剪贴板 */
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useDiagramStore } from '../src/stores/diagram'

/** 创建一张表（含一个字段）的最小模型 */
function clipboardFixture(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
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
      <columns><normal_column>
        <id>10</id><physical_name>id</physical_name><logical_name>编号</logical_name>
        <type>integer</type><not_null>true</not_null><primary_key>true</primary_key>
      </normal_column></columns><indexes></indexes>
      <complex_unique_key_list></complex_unique_key_list>
      <table_properties><schema></schema></table_properties>
    </table>
  </contents>
</diagram>`
}

describe('画布剪贴板', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('选中字段时复制，粘贴出所属表而不是静默失败', () => {
    const store = useDiagramStore()
    store.loadText('clipboard.erm', clipboardFixture())
    store.select({ kind: 'column', ownerId: '1', columnId: '10' })
    expect(store.copyNode()).toBe(true)
    const pasted = store.pasteNode()
    expect(pasted).toMatchObject({ kind: 'table' })
    const copied = store.model!.tables.find((table) => table.id === pasted!.id)!
    expect(copied.physicalName).toBe('orders_copy')
    expect(copied.x).toBe(50)
    expect(copied.y).toBe(60)
  })

  it('连续粘贴逐次偏移，第二次不与第一次重叠', () => {
    const store = useDiagramStore()
    store.loadText('clipboard.erm', clipboardFixture())
    store.select({ kind: 'table', id: '1' })
    expect(store.copyNode()).toBe(true)
    const first = store.pasteNode()!
    const second = store.pasteNode()!
    const firstNode = store.model!.tables.find((table) => table.id === first.id)!
    const secondNode = store.model!.tables.find((table) => table.id === second.id)!
    expect({ x: firstNode.x, y: firstNode.y }).toEqual({ x: 50, y: 60 })
    expect({ x: secondNode.x, y: secondNode.y }).toEqual({ x: 90, y: 100 })
    expect(secondNode.physicalName).not.toBe(firstNode.physicalName)
  })

  it('没有可复制节点时清空剪贴板，粘贴不会插入旧节点', () => {
    const store = useDiagramStore()
    store.loadText('clipboard.erm', clipboardFixture())
    store.select({ kind: 'table', id: '1' })
    expect(store.copyNode()).toBe(true)
    store.select({ kind: 'diagram' })
    expect(store.copyNode()).toBe(false)
    expect(store.pasteNode()).toBeNull()
    expect(store.model!.tables).toHaveLength(1)
  })
})
