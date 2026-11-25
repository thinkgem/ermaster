/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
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

/**
 * 解析 ?file= 参数为 files/ 目录下的静态文件地址。
 *
 * @param search 页面查询串，如 `?file=test.erm`
 * @param baseUrl 页面基地址（document.baseURI），用于兼容子路径部署
 * @returns 合法的 .erm 目标；无参数或非法路径返回 null
 */
export function resolveStaticFileTarget(search: string, baseUrl: string): StaticFileTarget | null {
  const raw = new URLSearchParams(search).get('file')?.trim()
  if (!raw) return null
  // 统一分隔符，允许直接写 files/test.erm
  const normalized = raw.replace(/\\/g, '/')
  // 拒绝绝对路径与协议（http:、file: 等）
  if (normalized.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(normalized)) return null
  const segments = normalized.split('/').filter(Boolean)
  if (segments[0] === STATIC_FILE_DIR) segments.shift()
  if (segments.length === 0) return null
  // 只允许普通目录与文件名，过滤 . / .. 和隐藏文件
  if (segments.some((segment) => segment === '.' || segment === '..' || segment.startsWith('.'))) return null
  const name = segments[segments.length - 1]
  if (!/\.erm$/i.test(name)) return null
  return {
    name,
    url: new URL(`${STATIC_FILE_DIR}/${segments.join('/')}`, baseUrl).href,
  }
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
