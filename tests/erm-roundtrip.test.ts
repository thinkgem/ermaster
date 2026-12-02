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
 * .erm 解析与写回的保真回归。
 *
 * 验收标准：对三份真实样本，解析后重新序列化必须与原文逐字节一致，
 * 确保后续任何编辑都不会因为解析器本身而破坏文件。
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ErmDocument } from '../src/core/parser/erm-document'
import { escapeXml, unescapeXml } from '../src/core/xml/escape'

const fixtures = ['core.erm', 'test.erm']

function readFixture(name: string): string {
  return readFileSync(resolve(process.cwd(), 'fixtures', name), 'utf-8')
}

describe('.erm 字节级 round-trip', () => {
  for (const name of fixtures) {
    it(`${name} 解析后写回与原文一致`, () => {
      const original = readFixture(name)
      const document = ErmDocument.parse(original)
      expect(document.serialize()).toBe(original)
    })
  }
})

describe('文档结构读取', () => {
  it('core.erm 能读出数据库与元素统计', () => {
    const document = ErmDocument.parse(readFixture('core.erm'))
    expect(document.root.name).toBe('diagram')
    expect(document.database.length).toBeGreaterThan(0)
    expect(document.stats.tables).toBeGreaterThan(0)
  })

  it('拒绝非 .erm 文件', () => {
    expect(() => ErmDocument.parse('<?xml version="1.0"?><other/>')).toThrow(/diagram/)
  })
})

describe('XML 转义', () => {
  it('与 ERMaster 的转义规则一致', () => {
    expect(escapeXml('a<b>&"\'')).toBe('a&lt;b&gt;&amp;&quot;&apos;')
    expect(escapeXml('换行\n制表\t回车\r')).toBe('换行&#x0A;制表&#x09;回车&#x0D;')
    expect(escapeXml(null)).toBe('')
  })

  it('转义后可完整还原', () => {
    const source = '含 <标签> & "引号" 的\n多行\t文本'
    expect(unescapeXml(escapeXml(source))).toBe(source)
  })
})
