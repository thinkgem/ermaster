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
 * 文件读写桥接。
 *
 * 桌面端走原生对话框与流式分块；Web 端宿主会把 pick 回退为浏览器文件选择器、
 * beginSave 回退为内存缓冲 + 浏览器下载，因此这里统一用同一套 API，
 * 只在宿主完全缺失 fileTransfer 时才自行降级为 <input type=file> / <a download>。
 */
import { getHost, type PickedFile } from './host'

const CHUNK_SIZE = 256 * 1024

/** 把 base64 分块解码为字节数组 */
function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** 把字节数组编码为 base64，分片处理避免大文件栈溢出 */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const slice = 0x8000
  for (let i = 0; i < bytes.length; i += slice) {
    binary += String.fromCharCode(...bytes.subarray(i, i + slice))
  }
  return btoa(binary)
}

/** 用户主动选择一个或多个文件，返回文件名与 UTF-8 文本内容 */
export async function pickTextFiles(options?: { multiple?: boolean }): Promise<{ name: string; text: string }[]> {
  const host = getHost()
  if (host?.fileTransfer) {
    const { files } = await host.fileTransfer.pick({ multiple: options?.multiple ?? false })
    const result: { name: string; text: string }[] = []
    for (const file of files) {
      try {
        // 读取与释放句柄必须按文件配对串行，避免句柄交叉取消
        // oxlint-disable-next-line eslint/no-await-in-loop
        const bytes = await readWholeFile(file)
        result.push({ name: file.name, text: new TextDecoder('utf-8').decode(bytes) })
      } finally {
        // oxlint-disable-next-line eslint/no-await-in-loop
        await host.fileTransfer.cancel(file.handleId)
      }
    }
    return result
  }
  return pickWithInput(options?.multiple ?? false)
}

/** 通过读句柄分块读取完整文件，避免一次性载入大文件 */
async function readWholeFile(file: PickedFile): Promise<Uint8Array> {
  const transfer = getHost()!.fileTransfer!
  const parts: Uint8Array[] = []
  let offset = 0
  for (;;) {
    // offset 依赖上一块长度，只能串行读取
    // oxlint-disable-next-line eslint/no-await-in-loop
    const chunk = await transfer.read(file.handleId, offset, CHUNK_SIZE)
    parts.push(base64ToBytes(chunk.dataBase64))
    if (chunk.eof) break
    offset += chunk.length
  }
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const merged = new Uint8Array(total)
  let cursor = 0
  for (const part of parts) {
    merged.set(part, cursor)
    cursor += part.length
  }
  return merged
}

/** 无 fileTransfer 时的浏览器降级实现 */
function pickWithInput(multiple: boolean): Promise<{ name: string; text: string }[]> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.erm'
    input.multiple = multiple
    input.addEventListener('change', async () => {
      try {
        const files = Array.from(input.files ?? [])
        resolve(await Promise.all(files.map(async (file) => ({ name: file.name, text: await file.text() }))))
      } catch (error) {
        reject(error)
      }
    })
    input.addEventListener('cancel', () => resolve([]))
    input.click()
  })
}

/** 保存文本文件；用户取消时返回 false */
export async function saveTextFile(name: string, text: string, contentType = 'application/xml'): Promise<boolean> {
  return saveBinaryFile(name, new TextEncoder().encode(text), contentType)
}

/**
 * 保存任意二进制文件。
 * 文本与 XLSX/PNG 共用 beginSave 分块通道，桌面端和 Web 端行为一致。
 */
export async function saveBinaryFile(name: string, bytes: Uint8Array, contentType: string): Promise<boolean> {
  const host = getHost()
  if (host?.fileTransfer) {
    const target = await host.fileTransfer.beginSave({ name, contentType, size: bytes.length })
    if (!target) return false
    try {
      let offset = 0
      while (offset < bytes.length) {
        const end = Math.min(offset + (target.chunkBytes || CHUNK_SIZE), bytes.length)
        // nextOffset 决定下一块起点，写入必须串行
        // oxlint-disable-next-line eslint/no-await-in-loop
        const { nextOffset } = await host.fileTransfer.write(
          target.handleId,
          offset,
          bytesToBase64(bytes.subarray(offset, end)),
        )
        offset = nextOffset
      }
      await host.fileTransfer.finish(target.handleId)
      return true
    } catch (error) {
      await host.fileTransfer.cancel(target.handleId)
      throw error
    }
  }
  // 复制一份精确字节视图，避免 ArrayBufferLike 与共享缓冲的类型差异，并防止宿主传入子视图时包含越界数据
  const copy = new Uint8Array(bytes)
  const url = URL.createObjectURL(new Blob([copy.buffer as ArrayBuffer], { type: contentType }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  // 连续导出多个文件时，立即回收会让后续下载拿不到数据；延迟回收保证每次下载都能读取完
  setTimeout(() => URL.revokeObjectURL(url), 4000)
  return true
}

/** 监听系统拖放（仅桌面端宿主会触发），返回取消订阅函数 */
export function onFilesDropped(listener: (files: { name: string; text: string }[]) => void): () => void {
  const host = getHost()
  if (!host?.fileTransfer?.onDrop) return () => {}
  return host.fileTransfer.onDrop(async (files) => {
    const result: { name: string; text: string }[] = []
    for (const file of files) {
      if (!file.name.toLowerCase().endsWith('.erm')) continue
      // 读取与释放句柄必须按文件配对串行，避免句柄交叉取消
      // oxlint-disable-next-line eslint/no-await-in-loop
      const bytes = await readWholeFile(file)
      result.push({ name: file.name, text: new TextDecoder('utf-8').decode(bytes) })
      // oxlint-disable-next-line eslint/no-await-in-loop
      await host.fileTransfer!.cancel(file.handleId)
    }
    if (result.length) listener(result)
  })
}
