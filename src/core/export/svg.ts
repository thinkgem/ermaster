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
  /** 主题调色板；不传时使用与画布一致的浅色默认值 */
  palette?: Partial<SvgPalette>
  /**
   * 画布节点几何覆盖：key 为节点 id，值为 VueFlow 当前 computedPosition + dimensions。
   * 传入后，导出完全跟画布几何一致，而不是重新从 model 计算。
   */
  nodeOverrides?: Record<string, { x?: number; y?: number; width?: number; height?: number }>
}

/** 与画布主题变量一一对应的调色板，用于让导出图与画布风格保持视觉一致 */
export interface SvgPalette {
  /** 画布/卡片背景 */
  background: string
  /** 卡片边框 */
  border: string
  /** 正文文字 */
  text: string
  /** 次要文字（类型、物理名） */
  muted: string
  /** 强调色（主键标识等） */
  accent: string
}

/** 浅色主题默认值，与 style.css 中的 :root 变量保持一致 */
const DEFAULT_PALETTE: SvgPalette = {
  background: '#ffffff',
  border: '#e3e6eb',
  text: '#1f2329',
  muted: '#7a828e',
  accent: '#2f6fed',
}

/** 画布节点卡片尺寸常量，与 DiagramNode.vue 的 CSS 对齐 */
const CARD_RADIUS = 7
const HEADER_HEIGHT = 29
const ROW_HEIGHT = 22
const FLAGS_WIDTH = 48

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

/**
 * 计算导出节点尺寸：表格宽高由内容决定，不沿用画布上手动拖拽的尺寸，
 * 保证所有字段名、类型都能完整显示、不出现省略号。
 */
function dimensionsOf(item: CanvasItem): { width: number; height: number } {
  if (item.kind === 'note') {
    return {
      width: Math.round(item.width > 0 ? item.width : 180),
      height: Math.round(item.height > 0 ? item.height : 80),
    }
  }
  // type 区域固定上限 110px，与 renderNode 中 typeWidth 的上界对齐
  const TYPE_MAX = 110
  const NAME_TYPE_GAP = 20
  // 宽度至少容纳：左侧内边距 + 标志位 + 字段名 + 间隔 + 类型区 + 右侧内边距
  const titleWidth = 12 + textWidth(displayNames(item), 11)
  const columnWidth = item.columns.reduce((max, column) => {
    const name = item.kind === 'view' ? column.logicalName || column.physicalName : displayNames(column)
    const needed = 6 + FLAGS_WIDTH + textWidth(name, 10) + NAME_TYPE_GAP + TYPE_MAX + 6
    return Math.max(max, needed)
  }, 0)
  // 节点宽度由内容决定，不再硬上限，也不被画布上手动拉窄的尺寸锁死
  const width = Math.round(Math.max(240, titleWidth, columnWidth))
  return { width, height: HEADER_HEIGHT + 2 + item.columns.length * ROW_HEIGHT + 4 }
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

/** 名称显示规则与画布一致：逻辑名 / 物理名 */
function displayNames(value: { logicalName: string; physicalName: string }): string {
  if (value.logicalName && value.physicalName) return `${value.logicalName} / ${value.physicalName}`
  return value.logicalName || value.physicalName || '(未命名)'
}

/** 导出前把节点坐标取整，避免文字与线条落在半像素上产生发虚的边缘 */
function snapItem<T extends CanvasItem>(item: T): T {
  return Object.assign({}, item, { x: Math.round(item.x), y: Math.round(item.y) })
}

/** 渲染单个表、视图或备注节点，样式对齐画布卡片 */
function renderNode(
  item: CanvasItem,
  index: number,
  palette: SvgPalette,
  background: string,
  override?: { x?: number; y?: number; width?: number; height?: number },
): string {
  const dim = dimensionsOf(item)
  const x = Math.round(override?.x ?? item.x)
  const y = Math.round(override?.y ?? item.y)
  const width = Math.round(override?.width ?? dim.width)
  const height = Math.round(override?.height ?? dim.height)
  const color = `rgb(${item.color.r},${item.color.g},${item.color.b})`
  const clipId = `node-clip-${index}`
  const lines: string[] = [`<g data-node-id="${escapeXml(item.id)}" data-kind="${item.kind}">`,
    `<defs><clipPath id="${clipId}"><rect x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}" rx="${CARD_RADIUS}"/></clipPath></defs>`]
  if (item.kind === 'note') {
    // 备注：与画布一致，使用节点颜色做底色、按对比度选文字颜色
    lines.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}" rx="${CARD_RADIUS}" fill="${color}" stroke="${palette.border}"/>`)
    const fontSize = item.fontSize > 0 ? item.fontSize : 11
    const lineHeight = Math.round(fontSize * 1.4)
    const textLines = wrapText(item.text, Math.max(0, width - 16), fontSize)
    const maxLines = Math.max(0, Math.floor((height - 16) / lineHeight))
    const content = textLines.slice(0, maxLines)
      .map((line, lineIndex) => `<tspan x="${n(x + 8)}" y="${n(y + 8 + fontSize + lineIndex * lineHeight)}">${escapeXml(line)}</tspan>`)
      .join('')
    lines.push(`<text fill="${contrastText(item.color)}" font-size="${fontSize}" font-family="${escapeXml(item.fontName || 'inherit')}" clip-path="url(#${clipId})">${content}</text>`, '</g>')
    return lines.join('')
  }

  const title = displayNames(item)
  const foreground = contrastText(item.color)
  // 卡片：白底（或当前主题背景）+ 细边框 + 圆角，与画布卡片一致
  lines.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}" rx="${CARD_RADIUS}" fill="${background}" stroke="${palette.border}"/>`,
    `<g clip-path="url(#${clipId})"><rect x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(HEADER_HEIGHT)}" fill="${color}"/>`,
    `<text x="${n(x + 7)}" y="${n(y + 19)}" fill="${foreground}" font-size="11" font-weight="700">${escapeXml(fitText(title, width - 14, 11))}</text>`,
    '</g>')
  const typeWidth = Math.min(110, Math.max(36, width * 0.36))
  item.columns.forEach((column, columnIndex) => {
    const rowTop = y + HEADER_HEIGHT + 2 + columnIndex * ROW_HEIGHT
    if (rowTop > y + height - 4) return
    const baseline = rowTop + 15
    // 行背景：主键淡黄、被引用淡绿，外键左侧 3px 蓝条，与画布高亮规则一致
    if (column.primaryKey) {
      lines.push(`<rect x="${n(x + 1)}" y="${n(rowTop)}" width="${n(width - 2)}" height="${ROW_HEIGHT}" fill="#f2b705" fill-opacity="0.08"/>`)
    } else if (column.referencedByRelationIds.length > 0) {
      lines.push(`<rect x="${n(x + 1)}" y="${n(rowTop)}" width="${n(width - 2)}" height="${ROW_HEIGHT}" fill="#10b981" fill-opacity="0.08"/>`)
    }
    if (column.foreignKey) {
      lines.push(`<rect x="${n(x + 1)}" y="${n(rowTop)}" width="3" height="${ROW_HEIGHT}" fill="#3b82f6"/>`)
    }
    // 标志位：PK / RK / FK / NN，颜色与画布一致
    const flags: Array<{ text: string; color: string }> = []
    if (column.primaryKey) flags.push({ text: 'PK', color: '#b45309' })
    else if (column.referencedByRelationIds.length > 0) flags.push({ text: 'RK', color: '#059669' })
    if (column.foreignKey) flags.push({ text: 'FK', color: '#2563eb' })
    if (column.notNull) flags.push({ text: 'NN', color: palette.muted })
    flags.forEach((flag, flagIndex) => {
      lines.push(`<text x="${n(x + 6 + flagIndex * 17)}" y="${n(baseline)}" fill="${flag.color}" font-size="8" font-weight="700">${flag.text}</text>`)
    })
    // 字段名：逻辑名（正文色）+ 物理名（等宽、次要色），右侧类型右对齐
    const nameX = x + 6 + FLAGS_WIDTH
    const nameWidth = Math.max(0, width - FLAGS_WIDTH - typeWidth - 20)
    const logical = item.kind === 'view' ? column.logicalName || column.physicalName : displayNames(column)
    lines.push(`<text x="${n(nameX)}" y="${n(baseline)}" fill="${palette.text}" font-size="10">${escapeXml(fitText(logical, nameWidth, 10))}</text>`,
      `<text x="${n(x + width - 6)}" y="${n(baseline)}" fill="${palette.muted}" font-size="9" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" text-anchor="end">${escapeXml(fitText(column.type, typeWidth, 9))}</text>`)
  })
  lines.push('</g>')
  return lines.join('')
}

/** 生成完整 SVG 图像；所有图形均为原生 SVG 元素，不使用 foreignObject */
export function generateSvg(model: DiagramModel, options: SvgExportOptions = {}): string {
  const palette: SvgPalette = { ...DEFAULT_PALETTE, ...options.palette }
  const background = options.background ?? palette.background
  const nodeOverrides = options.nodeOverrides ?? {}
  // 合并 override 后的节点几何
  const items: CanvasItem[] = [...model.tables, ...model.views, ...model.notes].map(snapItem)
  const mergedItems = items.map((item) => {
    const ov = nodeOverrides[item.id]
    if (!ov) return null
    const dim = dimensionsOf(item)
    return {
      item,
      x: Math.round(ov.x ?? item.x),
      y: Math.round(ov.y ?? item.y),
      width: Math.round(ov.width ?? dim.width),
      height: Math.round(ov.height ?? dim.height),
    }
  }).filter((v): v is NonNullable<typeof v> => Boolean(v))
  // 如果没有任何 override（浏览器预览），退回默认
  const itemsWithGeom = mergedItems.length === 0
    ? items.map((item) => {
        const dim = dimensionsOf(item)
        return { item, x: item.x, y: item.y, width: dim.width, height: dim.height }
      })
    : mergedItems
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
  for (const geom of itemsWithGeom) {
    include({ x: geom.x, y: geom.y })
    include({ x: geom.x + geom.width, y: geom.y + geom.height })
  }
  for (const relation of relations) relation.points.forEach(include)
  if (!Number.isFinite(minX)) {
    minX = 0
    minY = 0
    maxX = 100
    maxY = 100
  }
  const padding = options.padding ?? 32
  // 视口起点向下取整、尺寸向上取整：保证 SVG 根尺寸为整数，
  // 栅格化时不会因为 0.x 像素的缩放而重采样整张图（发虚的主因）。
  const viewX = Math.floor(minX - padding)
  const viewY = Math.floor(minY - padding)
  const width = Math.max(1, Math.ceil(maxX + padding) - viewX)
  const height = Math.max(1, Math.ceil(maxY + padding) - viewY)
  const relationSvg = relations.map(({ relation, points, label }) => {
    const path = points.map((point, index) => `${index ? 'L' : 'M'}${n(point.x)},${n(point.y)}`).join(' ')
    const start = points[0]
    const end = points[points.length - 1]
    return `<g data-relation-id="${escapeXml(relation.id)}"><path d="${path}" fill="none" stroke="${palette.muted}" stroke-width="1.2" marker-end="url(#relation-arrow)"/>${relation.name ? `<text x="${n(label.x)}" y="${n(label.y - 6)}" fill="${palette.text}" font-size="10" text-anchor="middle" stroke="${background}" stroke-width="3" paint-order="stroke">${escapeXml(relation.name)}</text>` : ''}${relation.parentCardinality ? `<text x="${n(start.x)}" y="${n(start.y - 7)}" fill="${palette.muted}" font-size="10" text-anchor="middle" stroke="${background}" stroke-width="3" paint-order="stroke">${escapeXml(relation.parentCardinality)}</text>` : ''}${relation.childCardinality ? `<text x="${n(end.x)}" y="${n(end.y - 7)}" fill="${palette.muted}" font-size="10" text-anchor="middle" stroke="${background}" stroke-width="3" paint-order="stroke">${escapeXml(relation.childCardinality)}</text>` : ''}</g>`
  }).join('')
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${n(width)}" height="${n(height)}" viewBox="${n(viewX)} ${n(viewY)} ${n(width)} ${n(height)}" role="img" aria-label="ER diagram" font-family="Arial, 'PingFang SC', 'Microsoft YaHei', sans-serif">
<title>${escapeXml(model.database)} ER diagram</title>
<defs><marker id="relation-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L8,4 L0,8 Z" fill="${palette.muted}"/></marker></defs>
<rect x="${n(viewX)}" y="${n(viewY)}" width="${n(width)}" height="${n(height)}" fill="${escapeXml(background)}"/>
<g id="relations">${relationSvg}</g>
<g id="nodes">${itemsWithGeom.map((geom, index) => renderNode(geom.item, index, palette, background, { x: geom.x, y: geom.y, width: geom.width, height: geom.height })).join('')}</g>
</svg>
`
}
