/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

/** 将 DiagramModel 的原始坐标、尺寸、颜色和关系折点渲染为自包含 SVG。 */
import type { DiagramModel, NoteModel, RelationModel, TableModel, ViewModel } from '../model/types'
import { escapeXml } from '../xml/escape'

/** 可绘制的画布节点，定义留在 core 内，不反向依赖 Vue 画布 */
type CanvasItem = TableModel | ViewModel | NoteModel

/** SVG 导出选项 */
export interface SvgExportOptions {
  padding?: number
  background?: string
}

interface Point {
  x: number
  y: number
}

type Side = 'top' | 'right' | 'bottom' | 'left'

interface RelationLayout {
  relation: RelationModel
  points: Point[]
  label: Point
}

/** 与画布一致，缺失尺寸时提供异常文件的显示兜底 */
function dimensionsOf(item: CanvasItem): { width: number; height: number } {
  return {
    width: item.width > 0 ? item.width : item.kind === 'note' ? 180 : 240,
    height: item.height > 0 ? item.height : item.kind === 'note' ? 80 : Math.max(52, 36 + item.columns.length * 17),
  }
}

/** 按节点相对位置选择最近的四向连接点 */
function sideBetween(source: CanvasItem, target: CanvasItem): { source: Side; target: Side } {
  const sourceSize = dimensionsOf(source)
  const targetSize = dimensionsOf(target)
  const dx = target.x + targetSize.width / 2 - source.x - sourceSize.width / 2
  const dy = target.y + targetSize.height / 2 - source.y - sourceSize.height / 2
  if (Math.abs(dx) > Math.abs(dy)) return dx >= 0 ? { source: 'right', target: 'left' } : { source: 'left', target: 'right' }
  return dy >= 0 ? { source: 'bottom', target: 'top' } : { source: 'top', target: 'bottom' }
}

/** 计算节点边缘连接点 */
function connectionPoint(item: CanvasItem, side: Side): Point {
  const { width, height } = dimensionsOf(item)
  if (side === 'top') return { x: item.x + width / 2, y: item.y }
  if (side === 'right') return { x: item.x + width, y: item.y + height / 2 }
  if (side === 'bottom') return { x: item.x + width / 2, y: item.y + height }
  return { x: item.x, y: item.y + height / 2 }
}

/** 计算折线按弧长取中点，关系名称不会全部堆在节点中点 */
function midpoint(points: Point[]): Point {
  const lengths = points.slice(1).map((point, index) => Math.hypot(point.x - points[index].x, point.y - points[index].y))
  const half = lengths.reduce((sum, length) => sum + length, 0) / 2
  let traversed = 0
  for (let index = 0; index < lengths.length; index += 1) {
    const next = traversed + lengths[index]
    if (next >= half && lengths[index] > 0) {
      const rate = (half - traversed) / lengths[index]
      return {
        x: points[index].x + (points[index + 1].x - points[index].x) * rate,
        y: points[index].y + (points[index + 1].y - points[index].y) * rate,
      }
    }
    traversed = next
  }
  return points[0] ?? { x: 0, y: 0 }
}

/** 展开绝对与相对折点；source 为父表，target 为外键子表 */
function layoutRelation(relation: RelationModel, items: Map<string, CanvasItem>): RelationLayout | undefined {
  const source = items.get(relation.sourceTableId)
  const target = items.get(relation.targetTableId)
  if (!source || !target) return undefined
  const sides = source.id === target.id ? { source: 'right' as Side, target: 'bottom' as Side } : sideBetween(source, target)
  const start = connectionPoint(source, sides.source)
  const end = connectionPoint(target, sides.target)
  const points = [start]
  for (const bendpoint of relation.bendpoints) {
    if (!bendpoint.relative) {
      points.push({ x: bendpoint.x, y: bendpoint.y })
      continue
    }
    const size = dimensionsOf(source)
    const x = source.x + size.width * (1 + bendpoint.x / 100)
    const y = source.y + size.height * (1 + bendpoint.y / 100)
    points.push({ x, y: start.y }, { x, y }, { x: end.x, y })
  }
  points.push(end)
  return { relation, points, label: midpoint(points) }
}

/** 格式化坐标，避免浮点尾数让导出文件无意义膨胀 */
function n(value: number): string {
  return String(Math.round(value * 100) / 100)
}

/** 估算文本宽度，用于 SVG 无自动换行环境下的裁剪 */
function textWidth(value: string, fontSize: number): number {
  return [...value].reduce((width, char) => {
    const code = char.codePointAt(0)!
    return width + fontSize * (code >= 0x2e80 && code <= 0xffef ? 1 : 0.6)
  }, 0)
}

/** 将超长单行文本裁剪为带省略号的可显示文本 */
function fitText(value: string, width: number, fontSize: number): string {
  if (width <= 0) return ''
  if (textWidth(value, fontSize) <= width) return value
  let result = ''
  let used = 0
  for (const char of value) {
    const next = textWidth(char, fontSize)
    if (used + next + fontSize > width) break
    result += char
    used += next
  }
  return `${result}…`
}

/** 备注按原始宽度折行，保留显式换行 */
function wrapText(value: string, width: number, fontSize: number): string[] {
  const result: string[] = []
  for (const sourceLine of value.split(/\r?\n/)) {
    let line = ''
    for (const char of sourceLine) {
      if (line && textWidth(line + char, fontSize) > width) {
        result.push(line)
        line = char
      } else line += char
    }
    result.push(line)
  }
  return result
}

/** 根据表头 RGB 亮度选择可读文字颜色 */
function contrastText(color: { r: number; g: number; b: number }): string {
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b > 165 ? '#1f2329' : '#ffffff'
}

/** 渲染单个表、视图或备注节点 */
function renderNode(item: CanvasItem, index: number): string {
  const { width, height } = dimensionsOf(item)
  const color = `rgb(${item.color.r},${item.color.g},${item.color.b})`
  const clipId = `node-clip-${index}`
  const lines: string[] = [`<g data-node-id="${escapeXml(item.id)}" data-kind="${item.kind}">`,
    `<defs><clipPath id="${clipId}"><rect x="${n(item.x)}" y="${n(item.y)}" width="${n(width)}" height="${n(height)}" rx="3"/></clipPath></defs>`]
  if (item.kind === 'note') {
    lines.push(`<rect x="${n(item.x)}" y="${n(item.y)}" width="${n(width)}" height="${n(height)}" rx="3" fill="${color}" stroke="#a99b52"/>`)
    const textLines = wrapText(item.text, Math.max(0, width - 16), 11)
    const maxLines = Math.max(0, Math.floor((height - 12) / 15))
    const content = textLines.slice(0, maxLines).map((line, lineIndex) => `<tspan x="${n(item.x + 8)}" y="${n(item.y + 18 + lineIndex * 15)}">${escapeXml(line)}</tspan>`).join('')
    lines.push(`<text fill="#403b24" font-size="11" clip-path="url(#${clipId})">${content}</text>`, '</g>')
    return lines.join('')
  }

  const title = item.logicalName || item.physicalName || '(unnamed)'
  const subtitle = item.logicalName && item.physicalName ? item.physicalName : ''
  const headerHeight = Math.min(height, subtitle ? 42 : 28)
  const foreground = contrastText(item.color)
  lines.push(`<rect x="${n(item.x)}" y="${n(item.y)}" width="${n(width)}" height="${n(height)}" rx="3" fill="#ffffff" stroke="#8a939e"/>`,
    `<g clip-path="url(#${clipId})"><rect x="${n(item.x)}" y="${n(item.y)}" width="${n(width)}" height="${n(headerHeight)}" fill="${color}"/>`,
    `<text x="${n(item.x + 6)}" y="${n(item.y + 18)}" fill="${foreground}" font-size="8" font-weight="700" opacity="0.75">${item.kind === 'view' ? 'VIEW' : 'TABLE'}</text>`,
    `<text x="${n(item.x + 46)}" y="${n(item.y + 18)}" fill="${foreground}" font-size="11" font-weight="700">${escapeXml(fitText(title, width - 52, 11))}</text>`)
  if (subtitle && headerHeight >= 38) {
    lines.push(`<text x="${n(item.x + 6)}" y="${n(item.y + 34)}" fill="${foreground}" font-size="9" opacity="0.8">${escapeXml(fitText(subtitle, width - 12, 9))}</text>`)
  }
  const typeWidth = Math.min(110, Math.max(36, width * 0.36))
  item.columns.forEach((column, columnIndex) => {
    const y = item.y + headerHeight + 13 + columnIndex * 17
    if (y > item.y + height - 3) return
    const flags = [column.primaryKey ? 'PK' : '', column.foreignKey ? 'FK' : ''].filter(Boolean).join(',')
    const name = column.physicalName || column.logicalName
    lines.push(`<text x="${n(item.x + 6)}" y="${n(y)}" fill="#376fbd" font-size="8" font-weight="700">${flags}</text>`,
      `<text x="${n(item.x + 32)}" y="${n(y)}" fill="#1f2937" font-size="10">${escapeXml(fitText(name, width - typeWidth - 44, 10))}</text>`,
      `<text x="${n(item.x + width - 6)}" y="${n(y)}" fill="#667085" font-size="9" text-anchor="end">${escapeXml(fitText(column.type, typeWidth, 9))}</text>`)
  })
  lines.push('</g></g>')
  return lines.join('')
}

/** 生成完整 SVG 图像；所有图形均为原生 SVG 元素，不使用 foreignObject */
export function generateSvg(model: DiagramModel, options: SvgExportOptions = {}): string {
  const items: CanvasItem[] = [...model.tables, ...model.views, ...model.notes]
  const itemMap = new Map(items.map((item) => [item.id, item]))
  const relations = model.relations.map((relation) => layoutRelation(relation, itemMap)).filter((item): item is RelationLayout => Boolean(item))
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  const include = (point: Point): void => {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }
  for (const item of items) {
    include(item)
    const size = dimensionsOf(item)
    include({ x: item.x + size.width, y: item.y + size.height })
  }
  for (const relation of relations) relation.points.forEach(include)
  if (!Number.isFinite(minX)) {
    minX = 0
    minY = 0
    maxX = 100
    maxY = 100
  }
  const padding = options.padding ?? 32
  const width = Math.max(1, maxX - minX + padding * 2)
  const height = Math.max(1, maxY - minY + padding * 2)
  const viewX = minX - padding
  const viewY = minY - padding
  const relationSvg = relations.map(({ relation, points, label }) => {
    const path = points.map((point, index) => `${index ? 'L' : 'M'}${n(point.x)},${n(point.y)}`).join(' ')
    const start = points[0]
    const end = points[points.length - 1]
    return `<g data-relation-id="${escapeXml(relation.id)}"><path d="${path}" fill="none" stroke="#6f7782" stroke-width="1.2" marker-end="url(#relation-arrow)"/>${relation.name ? `<text x="${n(label.x)}" y="${n(label.y - 6)}" fill="#344054" font-size="10" text-anchor="middle" stroke="#ffffff" stroke-width="3" paint-order="stroke">${escapeXml(relation.name)}</text>` : ''}${relation.parentCardinality ? `<text x="${n(start.x)}" y="${n(start.y - 7)}" fill="#475467" font-size="10" text-anchor="middle" stroke="#ffffff" stroke-width="3" paint-order="stroke">${escapeXml(relation.parentCardinality)}</text>` : ''}${relation.childCardinality ? `<text x="${n(end.x)}" y="${n(end.y - 7)}" fill="#475467" font-size="10" text-anchor="middle" stroke="#ffffff" stroke-width="3" paint-order="stroke">${escapeXml(relation.childCardinality)}</text>` : ''}</g>`
  }).join('')
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${n(width)}" height="${n(height)}" viewBox="${n(viewX)} ${n(viewY)} ${n(width)} ${n(height)}" role="img" aria-label="ER diagram" font-family="Arial, 'PingFang SC', 'Microsoft YaHei', sans-serif">
<title>${escapeXml(model.database)} ER diagram</title>
<defs><marker id="relation-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L8,4 L0,8 Z" fill="#6f7782"/></marker></defs>
<rect x="${n(viewX)}" y="${n(viewY)}" width="${n(width)}" height="${n(height)}" fill="${escapeXml(options.background ?? '#ffffff')}"/>
<g id="relations">${relationSvg}</g>
<g id="nodes">${items.map(renderNode).join('')}</g>
</svg>
`
}
