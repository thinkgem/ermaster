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
 * 即见即所得 PNG 导出：从 VueFlow 画布 DOM 快照生成 PNG。
 *
 * 原理：
 *   1. 克隆 .vue-flow 容器，隐藏背景层与操作面板
 *   2. 把 edges SVG 直接拷到新 SVG 根（vue-flow 边本身就是 <path>）
 *   3. 把 nodes DOM 用 <foreignObject> 包起来，内联关键 CSS
 *      （foreignObject 加载时不会解析外部样式表，必须 inline）
 *   4. 序列化 → Blob → Image → Canvas rasterize
 *
 * 为什么不直接 generateSvg(model)：
 *   generateSvg 重新从模型渲染，跟 vue-flow 画布可能不同步
 *   （fitView/缩放/调整后的节点位置、用户实时样式变更等）
 */

/** 需要导出的 DOM 元素上，哪些选择器要隐藏 */
const HIDE_SELECTORS = [
  '.vue-flow__background', // 网格背景（用户明确要求去掉）
  '.vue-flow__controls', // 控制按钮
  '.diagram-canvas__panel', // 画布操作面板（自动布局/fit/缩放）
  '.diagram-canvas__hint', // 底部提示文字
  '.diagram-canvas__placement', // 放置模式覆盖层
]

/** 要内联到 foreignObject 里的关键 CSS 属性。
 * 这些是 scoped CSS 应用的样式，foreignObject 加载时不会带外部样式表，
 * 必须 inline 才能保证导出效果一致。 */
const INLINE_STYLE_PROPS = [
  // 盒模型与布局
  'box-sizing',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'width',
  'height',
  'min-width',
  'min-height',
  'max-width',
  'max-height',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'display',
  'flex',
  'flex-direction',
  'flex-wrap',
  'align-items',
  'justify-content',
  'gap',
  // 背景与边框
  'background',
  'background-color',
  'background-image',
  'background-repeat',
  'background-position',
  'background-size',
  'border',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-radius',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'box-shadow',
  // 文字
  'color',
  'font',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'text-align',
  'text-decoration',
  'text-transform',
  'white-space',
  'word-break',
  'letter-spacing',
  'font-variant',
  // 可见性
  'opacity',
  'visibility',
  'cursor',
  'overflow',
  'z-index',
  // 变换
  'transform',
  'transform-origin',
]

/** 递归内联关键 CSS 到元素的 style 属性 */
function inlineStyles(el: Element): void {
  if (!(el instanceof HTMLElement) && !(el instanceof SVGElement)) return
  const computed = getComputedStyle(el)
  for (const prop of INLINE_STYLE_PROPS) {
    const value = computed.getPropertyValue(prop)
    if (value) {
      el.style.setProperty(prop, value)
    }
  }
  // SVG 元素额外处理 stroke/fill/opacity
  if (el instanceof SVGElement) {
    for (const attr of [
      'stroke',
      'fill',
      'stroke-width',
      'stroke-linecap',
      'stroke-linejoin',
      'opacity',
      'marker-end',
    ]) {
      const value = computed.getPropertyValue(attr)
      if (value) el.setAttribute(attr, value)
    }
  }
  // VueFlow transform 处理
  if (el.classList.contains('vue-flow__node')) {
    const transform = computed.getPropertyValue('transform')
    if (transform) el.style.setProperty('transform', transform)
  }
  for (const child of Array.from(el.children)) inlineStyles(child)
}

/** 移除要隐藏的元素（背景、面板等） */
function removeHidden(root: Element): void {
  for (const selector of HIDE_SELECTORS) {
    root.querySelectorAll(selector).forEach((el) => el.remove())
  }
  // 同时移除根上的隐藏类
  if (HIDE_SELECTORS.some((sel) => root.matches?.(sel))) root.remove()
}

/** 克隆 VueFlow 容器并准备导出：隐藏背景/面板 + 内联样式 */
function prepareVueFlowClone(source: HTMLElement): HTMLElement {
  const clone = source.cloneNode(true) as HTMLElement
  removeHidden(clone)
  inlineStyles(clone)
  return clone
}

/** 从克隆体中提取 edges SVG（vue-flow 边本身就是 SVG path） */
function extractEdgesSvg(clone: HTMLElement): string {
  const edgesSvg = clone.querySelector('.vue-flow__edges svg') ?? clone.querySelector('svg')
  if (!edgesSvg) return ''
  // 克隆一份，保留 viewBox 等属性
  const copy = edgesSvg.cloneNode(true) as SVGElement
  // 移除 width/height（由外层 SVG 控制）
  copy.removeAttribute('width')
  copy.removeAttribute('height')
  return new XMLSerializer().serializeToString(copy)
}

/** 提取节点 DOM（foreignObject 里的内容） */
function extractNodesDom(clone: HTMLElement): string {
  const nodesContainer = clone.querySelector('.vue-flow__nodes')
  if (!nodesContainer) return ''
  // 递归内联关键样式
  inlineStyles(nodesContainer)
  return new XMLSerializer().serializeToString(nodesContainer)
}

/** 从 VueFlow 根容器生成完整 SVG 字符串 */
export function vueFlowToSvg(vueFlowEl: HTMLElement): {
  svg: string
  width: number
  height: number
  dom: SVGSVGElement
} {
  // 用原始容器的 bounding rect（克隆体尺寸一致）
  const rect = vueFlowEl.getBoundingClientRect()
  const width = Math.ceil(rect.width)
  const height = Math.ceil(rect.height)

  if (width <= 0 || height <= 0) {
    throw new Error('画布尺寸无效，无法导出')
  }

  const clone = prepareVueFlowClone(vueFlowEl)

  // VueFlow 的 viewport transform（缩放+平移）
  const viewportTransform =
    vueFlowEl.querySelector('.vue-flow__viewport') instanceof HTMLElement
      ? getComputedStyle(vueFlowEl.querySelector('.vue-flow__viewport')!).transform
      : 'none'

  const edgesSvg = extractEdgesSvg(clone)
  const nodesDom = extractNodesDom(clone)

  // 把 edges 包在 <g transform="..."> 里（跟随 viewport）
  const edgesGroup = edgesSvg ? `<g transform="${viewportTransform}">${edgesSvg}</g>` : ''

  // foreignObject 节点也用同样的 transform
  const nodesContent = nodesDom
    ? `<foreignObject x="0" y="0" width="${width}" height="${height}">
         <div xmlns="http://www.w3.org/1999/xhtml" style="width:${width}px;height:${height}px;transform:${viewportTransform};transform-origin:top left;">
           ${nodesDom}
         </div>
       </foreignObject>`
    : ''

  // 画布底色（与 CSS var(--bg) 一致，用白色兜底）
  const bgColor = getComputedStyle(vueFlowEl).backgroundColor || '#ffffff'

  const svgString = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect width="100%" height="100%" fill="${bgColor}" />
    ${edgesGroup}
    ${nodesContent}
  </svg>`

  // 解析为 DOM SVG 元素——同源，drawImage 不会污染 canvas
  const parser = new DOMParser()
  const xmlDoc = parser.parseFromString(svgString, 'image/svg+xml')
  const dom = xmlDoc.documentElement as unknown as SVGSVGElement
  return { svg: svgString, width, height, dom }
}

/** 将 DOM SVG 元素栅格化——同源 drawImage，不会触发 canvas 污染 */
async function rasterizeDomSvg(
  svgDom: SVGSVGElement,
  width: number,
  height: number,
  scale: number,
): Promise<Uint8Array> {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(width * scale))
  canvas.height = Math.max(1, Math.ceil(height * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('当前浏览器无法创建 Canvas 2D 上下文')
  context.imageSmoothingQuality = 'high'
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  // cloneNode 避免影响原始 DOM
  const clone = svgDom.cloneNode(true) as SVGSVGElement
  clone.setAttribute('width', String(width))
  clone.setAttribute('height', String(height))
  // 挂到当前文档里让 foreignObject 正常渲染，drawImage 才能正确绘制
  clone.style.position = 'fixed'
  clone.style.left = '-10000px'
  clone.style.top = '-10000px'
  clone.style.width = `${width}px`
  clone.style.height = `${height}px`
  document.body.appendChild(clone)
  // 等一帧让浏览器 layout，foreignObject 内容才能被 drawImage 正确抓取
  await new Promise((r) => requestAnimationFrame(() => r(0)))
  try {
    // Chromium 允许 drawImage 接受 SVG 元素作为源；类型定义没覆盖但运行时可用
    context.drawImage(clone as unknown as CanvasImageSource, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('Canvas 未能生成 PNG 数据'))), 'image/png')
    })
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    if (clone.parentNode) clone.parentNode.removeChild(clone)
  }
}

/**
 * 即见即所得 PNG 导出。
 * @param rootEl VueFlow 容器元素（.vue-flow）
 * @param scale 放大倍数，默认 2x 提高清晰度
 */
export async function generatePngFromDom(rootEl: HTMLElement, scale = 2): Promise<Uint8Array> {
  const { dom, width, height } = vueFlowToSvg(rootEl)
  return rasterizeDomSvg(dom, width, height, scale)
}
