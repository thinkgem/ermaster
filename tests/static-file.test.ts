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
    expect(resolveStaticFileTarget('?file=sub/core.erm', BASE)?.url).toBe(
      'https://er.example.com/app/files/sub/core.erm',
    )
    expect(resolveStaticFileTarget('?file=files/core.erm', BASE)?.url).toBe('https://er.example.com/app/files/core.erm')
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

  it('拒绝单次与多次 URL 编码的穿越写法', () => {
    // URLSearchParams 解码一次后仍是 ../secret.erm
    expect(resolveStaticFileTarget('?file=%2e%2e%2fsecret.erm', BASE)).toBeNull()
    // 二次编码：解码一次得到 %2e%2e%2f，需要继续展开才能识别
    expect(resolveStaticFileTarget('?file=%252e%252e%252fsecret.erm', BASE)).toBeNull()
    // 编码的反斜杠
    expect(resolveStaticFileTarget('?file=..%5C..%5Csecret.erm', BASE)).toBeNull()
    // 带 files 前缀的穿越
    expect(resolveStaticFileTarget('?file=files%2F..%2Findex.html', BASE)).toBeNull()
    // 空字节与控制字符
    expect(resolveStaticFileTarget('?file=%2500test.erm', BASE)).toBeNull()
  })

  it('允许中文与空格文件名', () => {
    const chinese = resolveStaticFileTarget('?file=测试.erm', BASE)
    expect(chinese?.name).toBe('测试.erm')
    expect(chinese?.url.startsWith('https://er.example.com/app/files/')).toBe(true)
    expect(resolveStaticFileTarget('?file=core copy.erm', BASE)?.name).toBe('core copy.erm')
  })
})

describe('loadStaticFileFromQuery', () => {
  it('按解析后的地址请求并返回文件名与文本', async () => {
    const fetchImpl = vi.fn(async () => new Response('<diagram/>', { status: 200 }))
    await expect(
      loadStaticFileFromQuery('?file=test.erm', BASE, fetchImpl as unknown as typeof fetch),
    ).resolves.toEqual({ name: 'test.erm', text: '<diagram/>' })
    expect(fetchImpl).toHaveBeenCalledWith('https://er.example.com/app/files/test.erm', { cache: 'no-store' })
  })

  it('无 file 参数时不发起请求', async () => {
    const fetchImpl = vi.fn()
    await expect(loadStaticFileFromQuery('', BASE, fetchImpl as unknown as typeof fetch)).resolves.toBeNull()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('HTTP 失败时抛出带状态码的错误', async () => {
    const fetchImpl = vi.fn(async () => new Response('missing', { status: 404 }))
    await expect(loadStaticFileFromQuery('?file=test.erm', BASE, fetchImpl as unknown as typeof fetch)).rejects.toThrow(
      '无法读取 test.erm（HTTP 404）',
    )
  })
})
