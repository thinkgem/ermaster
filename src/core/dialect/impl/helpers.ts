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

import type { TableModel } from '../../model/types'

/** 统一换行；基线固定 LF，未来 UI 可通过该函数扩展 CRLF */
export function lf(count = 1): string {
  return '\n'.repeat(count)
}

/** Java String.compareTo 的常用场景等价比较：先大写，再按 UTF-16 代码单元排序 */
export function compareText(left: string, right: string): number {
  const a = left.toUpperCase()
  const b = right.toUpperCase()
  return a < b ? -1 : a > b ? 1 : 0
}

/** 表及关系目标节点共用 TableView 的物理名比较器。 */
export function compareTables(left: TableModel, right: TableModel): number {
  return (
    compareText(left.schema, right.schema) ||
    compareText(left.physicalName, right.physicalName) ||
    compareText(left.logicalName, right.logicalName)
  )
}

/** SQL 字符串字面量转义，顺序与 Format.escapeSQL 一致 */
export function escapeSql(value: string): string {
  return value.replace(/'/g, "''").replace(/\\/g, '\\\\')
}

/** Format.getFileSizeStr：以 1024 为进制，且仅在严格大于时进位 */
export function formatFileSize(value: number): string {
  let size = Math.trunc(value)
  let unit = ''
  if (size > 1024) {
    size = Math.trunc(size / 1024)
    unit = 'K'
    if (size > 1024) {
      size = Math.trunc(size / 1024)
      unit = 'M'
      if (size > 1024) {
        size = Math.trunc(size / 1024)
        unit = 'G'
      }
    }
  }
  return `${size}${unit}`
}

/** 规范换行并替换，对应 DDLCreator.replaceLF */
export function replaceLf(value: string, replacement: string): string {
  return value.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n/g, replacement)
}
