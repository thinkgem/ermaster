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
 * 无第三方依赖的 ZIP 写入器。
 * XLSX 条目和多方言 DDL 压缩包都使用 STORED（不压缩）方式保存，
 * 避免把 Node zlib 带入浏览器沙箱。
 */

/** 一个 ZIP 文件条目；名称可用 / 表示目录结构 */
export interface ZipEntry {
  name: string
  data: Uint8Array
}

const encoder = new TextEncoder()
let crcTable: Uint32Array | undefined

/** 生成 CRC-32 查表数据 */
function getCrcTable(): Uint32Array {
  if (crcTable) return crcTable
  crcTable = new Uint32Array(256)
  for (let value = 0; value < 256; value += 1) {
    let crc = value
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
    crcTable[value] = crc >>> 0
  }
  return crcTable
}

/** 计算 ZIP 规范要求的 CRC-32 */
export function crc32(data: Uint8Array): number {
  const table = getCrcTable()
  let crc = 0xffffffff
  for (const byte of data) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

/** 合并多个字节数组 */
function concat(parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0))
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }
  return result
}

/** 写入小端序字段 */
function setValues(view: DataView, values: [offset: number, size: 2 | 4, value: number][]): void {
  for (const [offset, size, value] of values) {
    if (size === 2) view.setUint16(offset, value, true)
    else view.setUint32(offset, value >>> 0, true)
  }
}

/**
 * 创建标准 ZIP 字节流。
 * 固定 DOS 时间为 1980-01-01，让同一模型重复导出也得到相同字节。
 */
export function createZip(entries: ZipEntry[]): Uint8Array {
  if (entries.length > 0xffff) throw new Error('ZIP 条目数量超出格式限制')
  const localParts: Uint8Array[] = []
  const centralParts: Uint8Array[] = []
  let localOffset = 0

  for (const entry of entries) {
    if (entry.data.length > 0xffffffff) throw new Error(`ZIP 条目过大：${entry.name}`)
    const name = encoder.encode(entry.name)
    const checksum = crc32(entry.data)
    const local = new Uint8Array(30 + name.length)
    const localView = new DataView(local.buffer)
    setValues(localView, [
      [0, 4, 0x04034b50],
      [4, 2, 20],
      [6, 2, 0x0800],
      [8, 2, 0],
      [10, 2, 0],
      [12, 2, 33],
      [14, 4, checksum],
      [18, 4, entry.data.length],
      [22, 4, entry.data.length],
      [26, 2, name.length],
      [28, 2, 0],
    ])
    local.set(name, 30)
    localParts.push(local, entry.data)

    const central = new Uint8Array(46 + name.length)
    const centralView = new DataView(central.buffer)
    setValues(centralView, [
      [0, 4, 0x02014b50],
      [4, 2, 20],
      [6, 2, 20],
      [8, 2, 0x0800],
      [10, 2, 0],
      [12, 2, 0],
      [14, 2, 33],
      [16, 4, checksum],
      [20, 4, entry.data.length],
      [24, 4, entry.data.length],
      [28, 2, name.length],
      [30, 2, 0],
      [32, 2, 0],
      [34, 2, 0],
      [36, 2, 0],
      [38, 4, 0],
      [42, 4, localOffset],
    ])
    central.set(name, 46)
    centralParts.push(central)
    localOffset += local.length + entry.data.length
  }

  const centralDirectory = concat(centralParts)
  const end = new Uint8Array(22)
  setValues(new DataView(end.buffer), [
    [0, 4, 0x06054b50],
    [4, 2, 0],
    [6, 2, 0],
    [8, 2, entries.length],
    [10, 2, entries.length],
    [12, 4, centralDirectory.length],
    [16, 4, localOffset],
    [20, 2, 0],
  ])
  return concat([...localParts, centralDirectory, end])
}
