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

/** DDL 导出与宿主文件通道回归：内容逐字符一致，且不改变文档保存状态 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { generateDdl } from '../src/core/dialect/ddl'
import { useDiagramStore } from '../src/stores/diagram'

/** 建立可控的 beginSave 宿主，捕获所有分块写入 */
function mockSaveHost(
  target: { handleId: string; chunkBytes: number } | null = { handleId: 'save-1', chunkBytes: 31 },
) {
  const chunks: Buffer[] = []
  const beginSave = vi.fn(async () => target)
  const write = vi.fn(async (_handleId: string, offset: number, data: string | Uint8Array) => {
    const bytes = typeof data === 'string' ? Buffer.from(data, 'base64') : Buffer.from(data)
    chunks.push(bytes)
    return { written: bytes.length, nextOffset: offset + bytes.length }
  })
  const finish = vi.fn(async () => {})
  const cancel = vi.fn(async () => {})
  vi.stubGlobal('window', {
    dbxPlugin: {
      locale: 'zh-CN',
      capabilities: { fileTransfer: { beginSave: true } },
      fileTransfer: { beginSave, write, finish, cancel },
    },
  })
  return {
    beginSave,
    write,
    finish,
    cancel,
    content: () => Buffer.concat(chunks).toString('utf8'),
    bytes: () => Buffer.concat(chunks),
  }
}

/** 建立逐文件捕获的批量保存宿主，可模拟指定次序的取消或写入失败 */
function mockBatchSaveHost(
  options: {
    cancelAt?: number
    failAt?: number
    onFinish?: (index: number) => void
  } = {},
) {
  const files: { name: string; chunks: Buffer[] }[] = []
  const handles = new Map<string, number>()
  const events: string[] = []
  let attempts = 0
  const beginSave = vi.fn(async ({ name }: { name: string }) => {
    const index = attempts++
    events.push(`begin:${name}`)
    if (index === options.cancelAt) return null
    const handleId = `save-${index + 1}`
    handles.set(handleId, files.length)
    files.push({ name, chunks: [] })
    return { handleId, chunkBytes: 4096 }
  })
  const write = vi.fn(async (handleId: string, offset: number, data: string | Uint8Array) => {
    const index = handles.get(handleId)!
    if (index === options.failAt) throw new Error('模拟写入失败')
    const bytes = typeof data === 'string' ? Buffer.from(data, 'base64') : Buffer.from(data)
    files[index].chunks.push(bytes)
    return { written: bytes.length, nextOffset: offset + bytes.length }
  })
  const finish = vi.fn(async (handleId: string) => {
    const index = handles.get(handleId)!
    events.push(`finish:${files[index].name}`)
    options.onFinish?.(index)
  })
  const cancel = vi.fn(async () => {})
  vi.stubGlobal('window', {
    dbxPlugin: {
      locale: 'zh-CN',
      capabilities: { fileTransfer: { beginSave: true } },
      fileTransfer: { beginSave, write, finish, cancel },
    },
  })
  return {
    beginSave,
    write,
    finish,
    cancel,
    files,
    events,
    content: (index: number) => Buffer.concat(files[index].chunks).toString('utf8'),
    bytes: (index: number) => Buffer.concat(files[index].chunks),
  }
}

describe('DDL 导出', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => vi.unstubAllGlobals())

  it('按目标方言通过 beginSave 输出 UTF-8 SQL，并保持未保存修改状态', async () => {
    const host = mockSaveHost()
    const store = useDiagramStore()
    const original = readFileSync(resolve(process.cwd(), 'fixtures', 'core.erm'), 'utf8')
    store.loadText('core.erm', original)
    store.editElement(store.model!.tables[0].source, 'description', '导出前修改')
    const expected = generateDdl(store.document!, 'Oracle')

    await expect(store.exportDdl('Oracle')).resolves.toBe(true)
    expect(host.beginSave).toHaveBeenCalledWith({
      name: 'core.sql',
      contentType: 'application/sql;charset=utf-8',
      size: Buffer.byteLength(expected),
    })
    expect(host.write.mock.calls.length).toBeGreaterThan(1)
    expect(host.finish).toHaveBeenCalledWith('save-1')
    expect(host.cancel).not.toHaveBeenCalled()
    expect(host.content()).toBe(expected)
    expect(store.dirty).toBe(true)
    expect(store.status).toBe('已导出 core.sql')
  })

  it('按格式通过同一二进制分块通道导出 XLSX，并保持未保存修改状态', async () => {
    const host = mockSaveHost()
    const store = useDiagramStore()
    store.loadText('test.erm', readFileSync(resolve(process.cwd(), 'fixtures', 'test.erm'), 'utf8'))
    store.editElement(store.model!.tables[0].source, 'description', '导出前修改')

    await expect(store.exportFile('xlsx')).resolves.toBe(true)
    expect(host.beginSave).toHaveBeenCalledWith({
      name: 'test.xlsx',
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      size: host.bytes().length,
    })
    expect(host.write.mock.calls.length).toBeGreaterThan(1)
    expect(host.finish).toHaveBeenCalledWith('save-1')
    expect(host.cancel).not.toHaveBeenCalled()
    expect(host.bytes().subarray(0, 4).toString('utf8')).toBe('PK\u0003\u0004')
    expect(store.dirty).toBe(true)
    expect(store.status).toBe('已导出 test.xlsx')
  })

  it('用户取消另存时不写入文件', async () => {
    const host = mockSaveHost(null)
    const store = useDiagramStore()
    store.loadText('test.erm', readFileSync(resolve(process.cwd(), 'fixtures', 'test.erm'), 'utf8'))

    await expect(store.exportDdl('MySQL')).resolves.toBe(false)
    expect(host.write).not.toHaveBeenCalled()
    expect(host.finish).not.toHaveBeenCalled()
    expect(store.status).toBe('')
  })

  it('多个方言打包为单个 zip，包内按方言分目录且不改变 XML、历史和 dirty 基线', async () => {
    const host = mockBatchSaveHost()
    const store = useDiagramStore()
    store.loadText('core.erm', readFileSync(resolve(process.cwd(), 'fixtures', 'core.erm'), 'utf8'))
    store.editElement(store.model!.tables[0].source, 'description', '批量导出前修改')
    const before = store.document!.serialize()
    const canUndo = store.canUndo
    const targets = ['Oracle', 'MySQL', 'PostgreSQL']
    const expected = targets.map((target) => generateDdl(store.document!, target))

    await expect(store.exportDdlBatch(targets)).resolves.toBe(true)
    expect(host.files.map((file) => file.name)).toEqual(['core-sql.zip'])
    expect(host.events).toEqual(['begin:core-sql.zip', 'finish:core-sql.zip'])
    const archive = host.bytes(0)
    expect(archive.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]))
    targets.forEach((target, index) => {
      expect(archive.includes(Buffer.from(`${target === 'Oracle' ? 'oracle' : target.toLowerCase()}/core.sql`))).toBe(
        true,
      )
      expect(archive.includes(Buffer.from(expected[index], 'utf8'))).toBe(true)
    })
    expect(store.document!.serialize()).toBe(before)
    expect(store.dirty).toBe(true)
    expect(store.canUndo).toBe(canUndo)
    expect(store.error).toBe('')
    expect(store.status).toBe('已导出 core-sql.zip（3 个方言）')
  })

  it('SQLServer 系列按 Java 版规则映射为 mssql 子目录', async () => {
    const host = mockBatchSaveHost()
    const store = useDiagramStore()
    store.loadText('test.erm', readFileSync(resolve(process.cwd(), 'fixtures', 'test.erm'), 'utf8'))

    await expect(store.exportDdlBatch(['SQLServer', 'SQLServer 2008', 'StandardSQL'])).resolves.toBe(true)
    expect(host.files.map((file) => file.name)).toEqual(['test-sql.zip'])
    const archive = host.bytes(0)
    for (const name of ['mssql/test.sql', 'mssql2008/test.sql', 'standardsql/test.sql']) {
      expect(archive.includes(Buffer.from(name))).toBe(true)
    }
  })

  it('单库导出取消时保留面板状态并报告取消', async () => {
    const host = mockBatchSaveHost({ cancelAt: 0 })
    const store = useDiagramStore()
    store.loadText('test.erm', readFileSync(resolve(process.cwd(), 'fixtures', 'test.erm'), 'utf8'))

    await expect(store.exportDdlBatch(['MySQL'])).resolves.toBe(false)
    expect(host.beginSave).toHaveBeenCalledTimes(1)
    expect(host.finish).not.toHaveBeenCalled()
    expect(store.status).toBe('已取消 test.sql')
    expect(store.error).toBe('')
  })

  it('单库导出写入失败时取消当前句柄并保留错误', async () => {
    const host = mockBatchSaveHost({ failAt: 0 })
    const store = useDiagramStore()
    store.loadText('test.erm', readFileSync(resolve(process.cwd(), 'fixtures', 'test.erm'), 'utf8'))

    await expect(store.exportDdlBatch(['MySQL'])).resolves.toBe(false)
    expect(host.beginSave).toHaveBeenCalledTimes(1)
    expect(host.cancel).toHaveBeenCalledWith('save-1')
    expect(host.finish).not.toHaveBeenCalled()
    expect(store.error).toBe('模拟写入失败')
  })

  it('打包期间发生的文档修改不会污染压缩包内的快照', async () => {
    let store: ReturnType<typeof useDiagramStore> | undefined
    const host = mockBatchSaveHost({
      onFinish: (index) => {
        if (index === 0) store?.editElement(store.model!.tables[0].source, 'description', '保存期间修改')
      },
    })
    store = useDiagramStore()
    store.loadText('test.erm', readFileSync(resolve(process.cwd(), 'fixtures', 'test.erm'), 'utf8'))
    const expected = generateDdl(store.document!, 'Oracle')

    await expect(store.exportDdlBatch(['MySQL', 'Oracle'])).resolves.toBe(true)
    expect(host.bytes(0).includes(Buffer.from(expected, 'utf8'))).toBe(true)
    expect(store.model!.tables[0].description).toBe('保存期间修改')
  })

  it('通过宿主 storage 记忆选择，无宿主时保留模块会话记忆', async () => {
    const host = mockSaveHost()
    const values = new Map<string, unknown>()
    const storage = {
      get: vi.fn(async (key: string) => values.get(key) ?? null) as unknown as <T = unknown>(
        key: string,
      ) => Promise<T | null>,
      set: vi.fn(async (key: string, value: unknown) => {
        values.set(key, value)
      }),
      delete: vi.fn(async (key: string) => {
        values.delete(key)
      }),
    }
    window.dbxPlugin!.storage = storage
    window.dbxPlugin!.capabilities.storage = true
    const store = useDiagramStore()

    await store.rememberDdlDatabases(['Oracle', 'MySQL', 'Oracle'])
    expect(storage.set).toHaveBeenCalledWith('erm.export.ddlDatabases', ['Oracle', 'MySQL'])
    setActivePinia(createPinia())
    await expect(useDiagramStore().loadDdlDatabases()).resolves.toEqual(['Oracle', 'MySQL'])

    vi.stubGlobal('window', {})
    await useDiagramStore().rememberDdlDatabases(['H2'])
    setActivePinia(createPinia())
    await expect(useDiagramStore().loadDdlDatabases()).resolves.toEqual(['H2'])
    expect(host.beginSave).not.toHaveBeenCalled()
  })
})
