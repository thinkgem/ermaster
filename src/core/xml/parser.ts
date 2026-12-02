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
 * 轻量 XML 解析器。
 *
 * .erm 是无属性、无命名空间、文本单行的规整 XML，但这里仍按通用子集实现，
 * 支持声明、注释、属性与自闭合标签，便于读取手工编辑过的文件。
 * 容器节点中的纯空白文本（缩进）会被丢弃，序列化时按 ERMaster 风格重新生成。
 */
import { unescapeXml } from './escape'
import type { XmlDocument, XmlElement } from './types'

/** 解析错误，携带偏移量便于定位 */
export class XmlParseError extends Error {
  constructor(
    message: string,
    readonly offset: number,
  ) {
    super(`${message} (offset ${offset})`)
    this.name = 'XmlParseError'
  }
}

/** 解析完整 XML 文本为文档树 */
export function parseXml(input: string): XmlDocument {
  const source = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input
  const cursor = { index: 0 }
  let declaration = '<?xml version="1.0" encoding="UTF-8"?>'

  skipWhitespace(source, cursor)
  if (source.startsWith('<?xml', cursor.index)) {
    const end = source.indexOf('?>', cursor.index)
    if (end < 0) throw new XmlParseError('XML 声明未闭合', cursor.index)
    declaration = source.slice(cursor.index, end + 2)
    cursor.index = end + 2
  }

  skipMisc(source, cursor)
  const root = parseElement(source, cursor)
  root.parent = undefined
  return { declaration, root }
}

/** 解析单个元素及其子树 */
function parseElement(source: string, cursor: { index: number }): XmlElement {
  if (source[cursor.index] !== '<') throw new XmlParseError('期望 <', cursor.index)

  // 记录该行 < 之前的原始缩进，保留源文件的排版细节
  const lineStart = source.lastIndexOf('\n', cursor.index - 1) + 1
  const prefix = source.slice(lineStart, cursor.index)
  const indent = /^[\t ]*$/.test(prefix) ? prefix : undefined

  cursor.index++

  const name = readName(source, cursor)
  const element: XmlElement = { name, attributes: {}, text: null, children: [], indent }

  // 属性
  for (;;) {
    skipWhitespace(source, cursor)
    const char = source[cursor.index]
    if (char === '/' || char === '>') break
    const attrName = readName(source, cursor)
    skipWhitespace(source, cursor)
    if (source[cursor.index] !== '=') throw new XmlParseError(`属性 ${attrName} 缺少 =`, cursor.index)
    cursor.index++
    skipWhitespace(source, cursor)
    const quote = source[cursor.index]
    if (quote !== '"' && quote !== "'") throw new XmlParseError('属性值缺少引号', cursor.index)
    cursor.index++
    const end = source.indexOf(quote, cursor.index)
    if (end < 0) throw new XmlParseError('属性值未闭合', cursor.index)
    element.attributes[attrName] = unescapeXml(source.slice(cursor.index, end))
    cursor.index = end + 1
  }

  // 自闭合标签：统一视为空叶子，写回时输出 <tag></tag>
  if (source[cursor.index] === '/') {
    cursor.index++
    expect(source, cursor, '>')
    element.text = ''
    return element
  }
  expect(source, cursor, '>')

  // 内容：文本与子元素
  const textParts: string[] = []
  for (;;) {
    if (cursor.index >= source.length) throw new XmlParseError(`元素 <${name}> 未闭合`, cursor.index)

    if (source.startsWith('<!--', cursor.index)) {
      const end = source.indexOf('-->', cursor.index)
      if (end < 0) throw new XmlParseError('注释未闭合', cursor.index)
      cursor.index = end + 3
      continue
    }

    if (source.startsWith('</', cursor.index)) {
      cursor.index += 2
      const closing = readName(source, cursor)
      if (closing !== name) throw new XmlParseError(`闭合标签不匹配：期望 ${name}，实际 ${closing}`, cursor.index)
      skipWhitespace(source, cursor)
      expect(source, cursor, '>')
      break
    }

    if (source[cursor.index] === '<') {
      const childElement = parseElement(source, cursor)
      childElement.parent = element
      element.children.push(childElement)
      continue
    }

    const next = source.indexOf('<', cursor.index)
    const end = next < 0 ? source.length : next
    textParts.push(source.slice(cursor.index, end))
    cursor.index = end
  }

  const rawText = textParts.join('')
  if (element.children.length === 0) {
    // 区分两种空元素写法：<tag></tag> 是空叶子，<tag>\n</tag> 是无子节点的容器。
    // ERMaster 对空容器（如 categories）使用后者，必须保留该形态才能逐字节还原。
    element.text = /[\r\n]/.test(rawText) ? null : unescapeXml(rawText)
  } else if (rawText.trim().length > 0) {
    // 混合内容：.erm 不会出现，保留文本以免丢数据
    element.text = unescapeXml(rawText.trim())
  }
  return element
}

/** 跳过空白字符 */
function skipWhitespace(source: string, cursor: { index: number }): void {
  while (cursor.index < source.length && /\s/.test(source[cursor.index])) cursor.index++
}

/** 跳过根元素之前的空白与注释 */
function skipMisc(source: string, cursor: { index: number }): void {
  for (;;) {
    skipWhitespace(source, cursor)
    if (source.startsWith('<!--', cursor.index)) {
      const end = source.indexOf('-->', cursor.index)
      if (end < 0) throw new XmlParseError('注释未闭合', cursor.index)
      cursor.index = end + 3
      continue
    }
    return
  }
}

/** 读取标签或属性名 */
function readName(source: string, cursor: { index: number }): string {
  const start = cursor.index
  while (cursor.index < source.length && /[^\s=/>]/.test(source[cursor.index])) cursor.index++
  if (start === cursor.index) throw new XmlParseError('缺少名称', cursor.index)
  return source.slice(start, cursor.index)
}

/** 断言当前字符 */
function expect(source: string, cursor: { index: number }, char: string): void {
  if (source[cursor.index] !== char) throw new XmlParseError(`期望 ${char}`, cursor.index)
  cursor.index++
}
