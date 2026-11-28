/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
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
