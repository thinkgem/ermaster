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

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useDiagramStore } from '../src/stores/diagram'
import { toSettingsDraft } from '../src/core/model/settings'

/** 读取真实 Java ERMaster 样本 */
function fixture(name: string): string {
  return readFileSync(resolve(process.cwd(), 'fixtures', `${name}.erm`), 'utf-8')
}

describe('ERM 全局设置', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('草稿编辑不影响文档，保存只产生一条历史并可完整撤销', () => {
    const original = fixture('core')
    const store = useDiagramStore()
    store.loadText('core.erm', original)
    const draft = store.createSettingsDraft()
    expect(draft.page.paperSize).toBe('A4 210 x 297 mm')
    expect(draft.database).toBe('StandardSQL')

    draft.page.directionHorizontal = false
    draft.page.scale = '125'
    draft.page.paperSize = 'B0 1000 x 1414 mm'
    draft.page.topMargin = '45'
    draft.page.leftMargin = '50'
    draft.page.bottomMargin = '55'
    draft.page.rightMargin = '60'
    draft.database = 'MySQL'
    draft.ddlTarget.createForeignKey = true
    draft.ddlTarget.commentReplaceLineFeed = true
    draft.ddlTarget.commentReplaceString = '<br>'
    draft.excelUseLogicalName = false

    // 模拟取消：只修改本地草稿，文档和保存基线均不变化
    expect(store.document!.serialize()).toBe(original)
    expect(store.dirty).toBe(false)

    expect(store.saveSettings(draft)).toBe(true)
    const edited = store.document!.serialize()
    const saved = toSettingsDraft(store.document!)
    expect(saved.page).toEqual(draft.page)
    expect(saved.database).toBe('MySQL')
    expect(saved.ddlTarget.createForeignKey).toBe(true)
    expect(saved.ddlTarget.commentReplaceLineFeed).toBe(true)
    expect(saved.ddlTarget.commentReplaceString).toBe('<br>')
    expect(saved.excelUseLogicalName).toBe(false)
    expect(store.model!.database).toBe('MySQL')
    expect(store.canUndo).toBe(true)

    store.undo()
    expect(store.document!.serialize()).toBe(original)
    expect(store.dirty).toBe(false)
    store.redo()
    expect(store.document!.serialize()).toBe(edited)
  })

  it('高级选项写入全局 table_properties，并位于 environment_setting 之前', () => {
    const store = useDiagramStore()
    store.loadText('core.erm', fixture('core'))
    const draft = store.createSettingsDraft()
    expect(draft.tableProperties.schema).toBe('')

    draft.tableProperties.schema = 'core_schema'
    draft.tableProperties.storageEngine = 'InnoDB'
    draft.tableProperties.characterSet = 'utf8mb4'
    draft.tableProperties.collation = 'utf8mb4_general_ci'
    draft.tableProperties.primaryKeyLengthOfText = '64'
    draft.tableProperties.withoutOids = true
    expect(store.saveSettings(draft)).toBe(true)

    expect(toSettingsDraft(store.document!).tableProperties).toEqual({
      schema: 'core_schema',
      tablespaceId: '',
      storageEngine: 'InnoDB',
      characterSet: 'utf8mb4',
      collation: 'utf8mb4_general_ci',
      primaryKeyLengthOfText: '64',
      withoutOids: true,
    })
    const xml = store.document!.serialize()
    expect(xml.indexOf('<table_properties>')).toBeLessThan(xml.indexOf('<environment_setting>'))
    expect(xml).toContain('<storage_engine>InnoDB</storage_engine>')
    expect(xml).toContain('<without_oids>true</without_oids>')
  })

  it('相同设置重复提交不会新增历史', () => {
    const store = useDiagramStore()
    store.loadText('core.erm', fixture('core'))
    expect(store.saveSettings(store.createSettingsDraft())).toBe(false)
    expect(store.canUndo).toBe(false)
    expect(store.dirty).toBe(false)
  })
})
