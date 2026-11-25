/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

/** 浏览器端 PNG 导出：
 *   - 传入 VueFlow DOM 时 → 从画布快照导出（即见即所得，去除背景网格）
 *   - 否则从 model 重新渲染 SVG 再栅格化 */
import type { DiagramModel } from '../model/types'
import { generateSvg, type SvgExportOptions } from './svg'
import { generatePngFromDom } from './dom-snapshot'

/** PNG 导出选项 */
export interface PngExportOptions extends SvgExportOptions {
  scale?: number
}

/** 从 generateSvg 的根元素读取输出尺寸 */
function svgSize(svg: string): { width: number; height: number } {
  const match = svg.match(/<svg[^>]*\swidth="([\d.]+)"[^>]*\sheight="([\d.]+)"/)
  if (!match) throw new Error('无法读取 SVG 输出尺寸')
  return { width: Number(match[1]), height: Number(match[2]) }
}

/** 加载 SVG Blob，不访问网络也不使用 foreignObject */
function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('SVG 图像加载失败，无法导出 PNG'))
    image.src = url
  })
}

/** 将 SVG 字节栅格化为 PNG；Canvas 失败时保留明确错误而不生成空文件 */
async function rasterize(svg: string, scale: number, background = '#ffffff'): Promise<Uint8Array> {
  const { width, height } = svgSize(svg)
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = await loadImage(url)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.ceil(width * scale))
    canvas.height = Math.max(1, Math.ceil(height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('当前浏览器无法创建 Canvas 2D 上下文')
    context.fillStyle = background
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => result ? resolve(result) : reject(new Error('Canvas 未能生成 PNG 数据')), 'image/png')
    })
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** 默认按屏幕像素密度栅格化：布局尺寸仍是 100%，只是像素更密，避免图像发虚 */
function defaultScale(): number {
  if (typeof window === 'undefined') return 1
  return Math.max(1, Math.min(3, Math.round(window.devicePixelRatio || 1)))
}

/**
 * 生成 PNG 字节流。
 * @param model 领域模型（无 DOM 回退使用）
 * @param options 导出选项；可传入 vueFlowRootEl 实现即见即所得
 */
export async function generatePng(
  model: DiagramModel,
  options: PngExportOptions & { vueFlowRootEl?: HTMLElement } = {},
): Promise<Uint8Array> {
  const scale = options.scale ?? defaultScale()
  // 有 DOM 元素 → 从画布快照导出（即见即所得）
  if (options.vueFlowRootEl) {
    try {
      return await generatePngFromDom(options.vueFlowRootEl, scale)
    } catch {
      // DOM 栅格化失败 → 回退到 model→SVG→PNG（保证可用）
    }
  }
  // 无 DOM 或 DOM 栅格化失败 → 回退到 model 渲染
  const svg = generateSvg(model, { padding: options.padding, background: options.background, palette: options.palette })
  return rasterize(svg, scale, options.background ?? '#ffffff')
}
