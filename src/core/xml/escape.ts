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
 * XML 文本转义，规则与 ERMaster 的 PersistentXmlImpl.escape 完全一致。
 *
 * 除五个预定义实体外，还转义 \r \n \t，避免反序列化时空白被规范化，
 * 这也是 .erm 文件中所有文本都能保持单行的原因。
 */
const ESCAPE_MAP: Record<string, string> = {
  '<': 'lt',
  '>': 'gt',
  '"': 'quot',
  "'": 'apos',
  '&': 'amp',
  '\r': '#x0D',
  '\n': '#x0A',
  '\t': '#x09',
}

const UNESCAPE_MAP: Record<string, string> = {
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  amp: '&',
  '#x0D': '\r',
  '#x0A': '\n',
  '#x09': '\t',
}

/** 转义文本；null/undefined 统一转为空串，与 Format.null2blank 行为一致 */
export function escapeXml(value: string | null | undefined): string {
  if (value == null) return ''
  let result = ''
  for (const char of value) {
    const replacement = ESCAPE_MAP[char]
    result += replacement ? `&${replacement};` : char
  }
  return result
}

/** 反转义，支持预定义实体、数字字符引用与 ERMaster 的空白实体 */
export function unescapeXml(value: string): string {
  if (!value.includes('&')) return value
  return value.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, entity: string) => {
    const mapped = UNESCAPE_MAP[entity]
    if (mapped !== undefined) return mapped
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      return String.fromCodePoint(Number.parseInt(entity.slice(2), 16))
    }
    if (entity.startsWith('#')) {
      return String.fromCodePoint(Number.parseInt(entity.slice(1), 10))
    }
    return whole
  })
}
