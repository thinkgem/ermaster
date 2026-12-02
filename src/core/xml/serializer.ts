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
 * XML 序列化器，输出风格与 ERMaster 的 PersistentXmlImpl 完全一致：
 * - 每个元素独占一行，缩进为深度个制表符
 * - 叶子写作 <tag>text</tag>，空叶子写作 <tag></tag>
 * - 全文使用 \n 换行，末尾保留换行
 */
import { escapeXml } from './escape'
import type { XmlDocument, XmlElement } from './types'

/** 序列化整个文档 */
export function serializeXml(document: XmlDocument): string {
  return `${document.declaration}\n${serializeElement(document.root, 0)}`
}

/** 序列化单个元素及其子树 */
export function serializeElement(element: XmlElement, depth: number): string {
  const indent = element.indent ?? '\t'.repeat(depth)
  const attributes = Object.entries(element.attributes)
    .map(([key, value]) => ` ${key}="${escapeXml(value)}"`)
    .join('')

  // text 为 null 表示容器形态：即使没有子节点，也要输出成两行，
  // 与 ERMaster 对空集合（如 <categories>）的写法保持一致
  if (element.text !== null) {
    return `${indent}<${element.name}${attributes}>${escapeXml(element.text ?? '')}</${element.name}>\n`
  }

  let result = `${indent}<${element.name}${attributes}>\n`
  // 混合内容兜底：先输出文本，再输出子元素
  if (element.text) result += `${indent}\t${escapeXml(element.text)}\n`
  for (const child of element.children) result += serializeElement(child, depth + 1)
  result += `${indent}</${element.name}>\n`
  return result
}
