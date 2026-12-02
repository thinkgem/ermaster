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
 * .erm 文档封装。
 *
 * 采用「保真 XML 树 + 按需领域投影」策略：解析时保留全部标签与顺序，
 * 未识别的区块在写回时原样输出，避免因为模型覆盖不全而丢失用户数据。
 */
import { parseXml } from '../xml/parser'
import { serializeXml } from '../xml/serializer'
import { child, type XmlDocument, type XmlElement } from '../xml/types'

export class ErmDocument {
  private constructor(readonly xml: XmlDocument) {}

  /** 从 .erm 文本解析 */
  static parse(text: string): ErmDocument {
    const xml = parseXml(text)
    if (xml.root.name !== 'diagram') {
      throw new Error(`不是有效的 .erm 文件：根元素为 <${xml.root.name}>，期望 <diagram>`)
    }
    return new ErmDocument(xml)
  }

  /** 序列化为 .erm 文本 */
  serialize(): string {
    return serializeXml(this.xml)
  }

  /** 根元素 <diagram> */
  get root(): XmlElement {
    return this.xml.root
  }

  /** <settings> 区块，包含数据库类型、导出设置等 */
  get settings(): XmlElement | undefined {
    return child(this.root, 'settings')
  }

  /** <contents> 区块，包含全部表、视图、关系与注释 */
  get contents(): XmlElement | undefined {
    return child(this.root, 'contents')
  }

  /** 当前模型的目标数据库，如 MySQL、Oracle、StandardSQL */
  get database(): string {
    return child(this.settings ?? this.root, 'database')?.text ?? ''
  }

  /** 文件级统计信息，用于加载后的概要展示与自检 */
  get stats(): { tables: number; views: number; relations: number; words: number; sequences: number } {
    const contents = this.contents
    const dictionary = child(this.root, 'dictionary')
    return {
      tables: contents?.children.filter((item) => item.name === 'table').length ?? 0,
      views: contents?.children.filter((item) => item.name === 'view').length ?? 0,
      relations: contents?.children.filter((item) => item.name === 'relation').length ?? 0,
      words: dictionary?.children.filter((item) => item.name === 'word').length ?? 0,
      sequences: child(this.root, 'sequence_set')?.children.length ?? 0,
    }
  }
}
