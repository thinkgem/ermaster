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
 * ELK 布局 Worker。
 * 使用无 eval 的 elk.bundled 构建，布局计算不阻塞画布交互，兼容插件 CSP。
 */
import ELK from 'elkjs/lib/elk.bundled.js'
import type { ElkNode } from 'elkjs'

interface WorkerScope {
  addEventListener: (type: 'message', listener: (event: MessageEvent<ElkNode>) => void) => void
  postMessage: (message: { result?: ElkNode; error?: string }) => void
}

const scope = self as unknown as WorkerScope
const elk = new ELK()

scope.addEventListener('message', async (event) => {
  try {
    const result = await elk.layout(event.data)
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Worker 作用域的 postMessage 没有 targetOrigin 参数
    scope.postMessage({ result })
  } catch (cause) {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Worker 作用域的 postMessage 没有 targetOrigin 参数
    scope.postMessage({ error: cause instanceof Error ? cause.message : String(cause) })
  }
})
