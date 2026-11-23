/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

/** 浏览器端 PNG 导出：把原生 SVG 加载为图片，再通过 Canvas 栅格化。 */
import type { DiagramModel } from '../model/types'
import { generateSvg, type SvgExportOptions } from './svg'

/** PNG 导出选项，scale 用于提高位图清晰度 */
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
async function rasterize(svg: string, scale: number): Promise<Uint8Array> {
  const { width, height } = svgSize(svg)
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = await loadImage(url)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.ceil(width * scale))
    canvas.height = Math.max(1, Math.ceil(height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('当前浏览器无法创建 Canvas 2D 上下文')
    context.fillStyle = '#ffffff'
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

/** 生成模型的 PNG 字节流，仅在具有 DOM 与 Canvas 的宿主/Web 环境调用 */
export async function generatePng(model: DiagramModel, options: PngExportOptions = {}): Promise<Uint8Array> {
  const svg = generateSvg(model, { padding: options.padding, background: options.background })
  return rasterize(svg, options.scale ?? 2)
}
