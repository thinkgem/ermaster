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
 * 静态部署（nginx）下的 .erm 直链加载。
 *
 * 部署结构：
 *   index.html
 *   files/test.erm
 *   files/core.erm
 *
 * 通过查询参数打开：index.html?file=test.erm → 请求 files/test.erm。
 * 只允许 files/ 目录内的 .erm 相对路径，拒绝绝对路径、协议和上级目录，
 * 避免把 ?file= 变成任意文件读取。
 */

/** 静态文件加载目标 */
export interface StaticFileTarget {
  /** 展示用文件名，如 test.erm */
  name: string
  /** 实际请求地址（基于当前页面地址解析，兼容 nginx 子路径部署） */
  url: string
}

/** 静态文件目录名；与部署结构保持一致 */
const STATIC_FILE_DIR = 'files'

/** 最多展开的编码层数，用于挡住 %252e%252e 这类二次编码绕过 */
const MAX_DECODE_DEPTH = 3

/**
 * 允许的路径片段：字母、数字、下划线、连字符、点、空格和中文。
 * % : ? # \ 控制字符等一律拒绝，避免服务器解码后产生额外路径语义。
 */
const SAFE_SEGMENT = /^[A-Za-z0-9._\-\u4e00-\u9fff ]+$/

/**
 * 反复解码，直到不再变化；编码非法或层数用尽仍含编码时返回 null。
 * 浏览器与 nginx 都会对 URL 解码，只检查一次编码会被 %2e%2e 之类绕过。
 */
function fullyDecode(value: string): string | null {
  let current = value
  for (let depth = 0; depth < MAX_DECODE_DEPTH; depth++) {
    let decoded: string
    try {
      decoded = decodeURIComponent(current)
    } catch {
      return null
    }
    if (decoded === current) return current
    current = decoded
  }
  return current
}

/**
 * 解析 ?file= 参数为 files/ 目录下的静态文件地址。
 *
 * 校验顺序：多级解码 → 统一分隔符 → 拒绝绝对路径/协议 → 片段白名单。
 * 任何含 `..`、`.` 开头、`%`、`\`、控制字符的片段都会被拒绝，
 * 因此不存在编码变形绕过目录限制的空间。
 *
 * @param search 页面查询串，如 `?file=test.erm`
 * @param baseUrl 页面基地址（document.baseURI），用于兼容子路径部署
 * @returns 合法的 .erm 目标；无参数或非法路径返回 null
 */
export function resolveStaticFileTarget(search: string, baseUrl: string): StaticFileTarget | null {
  const raw = new URLSearchParams(search).get('file')?.trim()
  if (!raw) return null
  // 正常文件名远小于该长度，超长参数直接拒绝，避免畸形输入
  if (raw.length > 512) return null
  // 参数已被 URLSearchParams 解码一次，这里继续展开多层编码
  const decoded = fullyDecode(raw)
  if (decoded === null) return null
  // 统一分隔符，允许直接写 files/test.erm
  const normalized = decoded.replace(/\\/g, '/')
  // 拒绝绝对路径与协议（http:、file: 等）
  if (normalized.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(normalized)) return null
  const segments = normalized.split('/').filter(Boolean)
  if (segments[0] === STATIC_FILE_DIR) segments.shift()
  if (segments.length === 0) return null
  for (const segment of segments) {
    if (segment === '.' || segment === '..' || segment.startsWith('.') || !SAFE_SEGMENT.test(segment)) return null
  }
  const name = segments[segments.length - 1]
  if (!/\.erm$/i.test(name)) return null
  const url = new URL(`${STATIC_FILE_DIR}/${segments.join('/')}`, baseUrl)
  // 兜底：URL 解析后的路径必须仍以 files/ 下的同名片段结尾
  if (!decodeURIComponent(url.pathname).endsWith(`/${STATIC_FILE_DIR}/${segments.join('/')}`)) return null
  return { name, url: url.href }
}

/**
 * 读取 ?file= 指定的 .erm 内容。
 *
 * @param search 页面查询串
 * @param baseUrl 页面基地址
 * @param fetchImpl 便于测试注入的 fetch
 * @returns 无 file 参数时返回 null
 */
export async function loadStaticFileFromQuery(
  search: string,
  baseUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ name: string; text: string } | null> {
  const target = resolveStaticFileTarget(search, baseUrl)
  if (!target) return null
  // no-store：服务器上的 .erm 更新后刷新页面即可看到最新内容
  const response = await fetchImpl(target.url, { cache: 'no-store' })
  if (!response.ok) throw new Error(`无法读取 ${target.name}（HTTP ${response.status}）`)
  return { name: target.name, text: await response.text() }
}
