/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

/** 静态部署 ?file= 参数解析与加载 */
import { describe, expect, it, vi } from 'vitest'
import { loadStaticFileFromQuery, resolveStaticFileTarget } from '../src/static-file'

const BASE = 'https://er.example.com/app/index.html'

describe('resolveStaticFileTarget', () => {
  it('file=test.erm 解析为 files/test.erm', () => {
    expect(resolveStaticFileTarget('?file=test.erm', BASE)).toEqual({
      name: 'test.erm',
      url: 'https://er.example.com/app/files/test.erm',
    })
  })

  it('支持子目录与 files/ 前缀写法', () => {
    expect(resolveStaticFileTarget('?file=sub/core.erm', BASE)?.url)
      .toBe('https://er.example.com/app/files/sub/core.erm')
    expect(resolveStaticFileTarget('?file=files/core.erm', BASE)?.url)
      .toBe('https://er.example.com/app/files/core.erm')
  })

  it('缺少参数或非 .erm 文件时返回 null', () => {
    expect(resolveStaticFileTarget('', BASE)).toBeNull()
    expect(resolveStaticFileTarget('?file=', BASE)).toBeNull()
    expect(resolveStaticFileTarget('?file=readme.txt', BASE)).toBeNull()
  })

  it('拒绝上级目录、绝对路径、协议和隐藏文件', () => {
    expect(resolveStaticFileTarget('?file=../etc/passwd.erm', BASE)).toBeNull()
    expect(resolveStaticFileTarget('?file=/etc/passwd.erm', BASE)).toBeNull()
    expect(resolveStaticFileTarget('?file=https://evil.test/a.erm', BASE)).toBeNull()
    expect(resolveStaticFileTarget('?file=.hidden.erm', BASE)).toBeNull()
  })
})

describe('loadStaticFileFromQuery', () => {
  it('按解析后的地址请求并返回文件名与文本', async () => {
    const fetchImpl = vi.fn(async () => new Response('<diagram/>', { status: 200 }))
    await expect(loadStaticFileFromQuery('?file=test.erm', BASE, fetchImpl as unknown as typeof fetch))
      .resolves.toEqual({ name: 'test.erm', text: '<diagram/>' })
    expect(fetchImpl).toHaveBeenCalledWith('https://er.example.com/app/files/test.erm', { cache: 'no-store' })
  })

  it('无 file 参数时不发起请求', async () => {
    const fetchImpl = vi.fn()
    await expect(loadStaticFileFromQuery('', BASE, fetchImpl as unknown as typeof fetch)).resolves.toBeNull()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('HTTP 失败时抛出带状态码的错误', async () => {
    const fetchImpl = vi.fn(async () => new Response('missing', { status: 404 }))
    await expect(loadStaticFileFromQuery('?file=test.erm', BASE, fetchImpl as unknown as typeof fetch))
      .rejects.toThrow('无法读取 test.erm（HTTP 404）')
  })
})
