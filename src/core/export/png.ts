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
    image.addEventListener('load', () => resolve(image), { once: true })
    image.addEventListener('error', () => reject(new Error('SVG 图像加载失败，无法导出 PNG')), { once: true })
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
    context.imageSmoothingQuality = 'high'
    context.fillStyle = background
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('Canvas 未能生成 PNG 数据'))), 'image/png')
    })
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * 默认按屏幕像素密度输出：布局保持画布 1:1，像素密度跟随屏幕（Retina 为 2×）。
 * 这一点很关键——10px 的中文在 1 倍像素下只有 10 个像素高，无论用什么渲染器都会
 * 显得单薄发虚；画布本身是按屏幕密度（2×）绘制的，导出图必须同样是 2× 才能与画布
 * 一样清晰。
 */
function defaultScale(): number {
  if (typeof window === 'undefined') return 1
  return Math.max(1, Math.min(3, Math.round(window.devicePixelRatio || 1)))
}

/**
 * 生成 PNG 字节流。
 *
 * 统一走“模型 → 矢量 SVG → 栅格化”的路径：foreignObject 快照在 Chromium 里
 * 会先按 CSS 尺寸把 HTML 画成位图再放大，文字因此发虚；矢量路径在目标分辨率下
 * 重新排版字形，配合整数视口与整数坐标，任意像素密度都不会重采样。
 * @param model 领域模型
 * @param options 导出选项；未传 scale 时按屏幕像素密度输出（布局仍为 1:1）
 */
export async function generatePng(model: DiagramModel, options: PngExportOptions = {}): Promise<Uint8Array> {
  const scale = options.scale ?? defaultScale()
  const svg = generateSvg(model, {
    padding: options.padding,
    background: options.background,
    palette: options.palette,
    nodeOverrides: options.nodeOverrides,
  })
  return rasterize(svg, scale, options.background ?? '#ffffff')
}
