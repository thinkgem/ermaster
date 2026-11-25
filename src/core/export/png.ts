/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

/** 浏览器端 PNG 导出：由 model 渲染矢量 SVG 后按 1:1 布局栅格化，文字始终清晰 */
import type { DiagramModel } from '../model/types'
import { generateSvg, type SvgExportOptions } from './svg'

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

/**
 * 生成 PNG 字节流。
 *
 * 统一走“模型 → 矢量 SVG → 栅格化”的路径，并按画布 100% 布局输出（scale=1）：
 * foreignObject 快照在 Chromium 里会先按 CSS 尺寸把 HTML 画成位图再放大，文字因此
 * 发虚；矢量路径在目标分辨率下重新排版字形，半像素坐标也已在 SVG 侧取整，所以
 * 1:1 输出同样清晰。
 * @param model 领域模型
 * @param options 导出选项；未传 scale 时按 100%（1:1）输出
 */
export async function generatePng(
  model: DiagramModel,
  options: PngExportOptions = {},
): Promise<Uint8Array> {
  const scale = options.scale ?? 1
  const svg = generateSvg(model, { padding: options.padding, background: options.background, palette: options.palette })
  return rasterize(svg, scale, options.background ?? '#ffffff')
}
