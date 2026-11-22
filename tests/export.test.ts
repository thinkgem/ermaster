/** DDL 导出与宿主文件通道回归：内容逐字符一致，且不改变文档保存状态 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { generateDdl } from '../src/core/dialect/ddl'
import { useDiagramStore } from '../src/stores/diagram'

/** 建立可控的 beginSave 宿主，捕获所有分块写入 */
function mockSaveHost(target: { handleId: string; chunkBytes: number } | null = { handleId: 'save-1', chunkBytes: 31 }) {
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
    store.loadText('form.erm', readFileSync(resolve(process.cwd(), 'fixtures', 'form.erm'), 'utf8'))
    store.editElement(store.model!.tables[0].source, 'description', '导出前修改')

    await expect(store.exportFile('xlsx')).resolves.toBe(true)
    expect(host.beginSave).toHaveBeenCalledWith({
      name: 'form.xlsx',
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      size: host.bytes().length,
    })
    expect(host.write.mock.calls.length).toBeGreaterThan(1)
    expect(host.finish).toHaveBeenCalledWith('save-1')
    expect(host.cancel).not.toHaveBeenCalled()
    expect(host.bytes().subarray(0, 4).toString('utf8')).toBe('PK\u0003\u0004')
    expect(store.dirty).toBe(true)
    expect(store.status).toBe('已导出 form.xlsx')
  })

  it('用户取消另存时不写入文件', async () => {
    const host = mockSaveHost(null)
    const store = useDiagramStore()
    store.loadText('form.erm', readFileSync(resolve(process.cwd(), 'fixtures', 'form.erm'), 'utf8'))

    await expect(store.exportDdl('MySQL')).resolves.toBe(false)
    expect(host.write).not.toHaveBeenCalled()
    expect(host.finish).not.toHaveBeenCalled()
    expect(store.status).toBe('')
  })
})
