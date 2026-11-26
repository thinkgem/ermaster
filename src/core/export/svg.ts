/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

/** 将 DiagramModel 的原始坐标、尺寸、颜色和关系折点渲染为自包含 SVG。 */
import type { ColumnGroupModel, DiagramModel, NoteModel, RelationModel, TableModel, ViewModel } from '../model/types'
import { escapeXml } from '../xml/escape'
import { collectNodeGeoms, computeRelationOffsets, nodeGeomOf, type NodeGeom, type RelationOffset, type Side } from '../model/relation-layout'
import { tableEntryRefs, type TableEntryRef } from '../model/editor'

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
  /** 面板 / GROUP header 底色 */
  panel: string
}

/** 浅色主题默认值，与 style.css 中的 :root 变量保持一致 */
const DEFAULT_PALETTE: SvgPalette = {
  background: '#ffffff',
  border: '#e3e6eb',
  text: '#1f2329',
  muted: '#7a828e',
  accent: '#2f6fed',
  panel: '#f7f8fa',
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

/**
 * 计算导出节点尺寸：
 * - 表/视图：宽度按最宽字段行 + 类型列；高度按 blocks（普通列 + 组 header + 组内列）
 * - 备注：直接取 item.width/height（可手动 resize），缺省 180×80
 *
 * 画布上的真实尺寸由 CSS flex 计算，canvas override 会覆盖这里的估算值。
 */
function dimensionsOf(item: CanvasItem, columnGroups: ColumnGroupModel[] = []): { width: number; height: number } {
  if (item.kind === 'note') {
    return {
      width: Math.round(item.width > 0 ? item.width : 180),
      height: Math.round(item.height > 0 ? item.height : 80),
    }
  }
  // 宽度估算对齐 .diagram-node__column 的实际布局：
  // border-left 3 + padding-left 6 + flags 48 + gap 4 + 名称 + type 的 padding-left 12 + 右 padding 6
  const rowWidthOf = (column: { logicalName: string; physicalName: string; type: string }): number => {
    const logical = column.logicalName || column.physicalName
    const physical = column.logicalName && column.physicalName ? ` / ${column.physicalName}` : ''
    return 3 + 6 + FLAGS_WIDTH + 4 + textWidth(logical, 10) + textWidth(physical, 9) + 12 + textWidth(column.type, 9) + 6
  }
  const titleWidth = 14 + textWidth(displayNames(item), 10)

  let maxFieldRowWidth = 0
  let bodyRows = 0
  if (item.kind === 'view') {
    for (const column of item.columns) {
      maxFieldRowWidth = Math.max(maxFieldRowWidth, rowWidthOf(column))
    }
    bodyRows = item.columns.length
  } else {
    const table = item
    const refs = tableEntryRefs(table)
    for (const ref of refs) {
      if (ref.kind === 'column') {
        const col = table.columns.find((c) => c.id === ref.id)
        if (col) {
          maxFieldRowWidth = Math.max(maxFieldRowWidth, rowWidthOf(col))
          bodyRows += 1
        }
      } else {
        // GROUP block 总高 = 上下边框 2 + header 20 = 22，与普通列同高
        bodyRows += 1
        for (const col of table.columns.filter((c) => c.columnGroupId === ref.id)) {
          maxFieldRowWidth = Math.max(maxFieldRowWidth, rowWidthOf(col))
          bodyRows += 1
        }
      }
    }
  }
  const width = Math.round(Math.max(240, titleWidth, maxFieldRowWidth))
  return { width, height: HEADER_HEIGHT + 2 + bodyRows * ROW_HEIGHT + 2 }
}

/** edgePoint — 与 RelationEdge.vue 完全一致：在指定 side 上按百分比取点 */
function edgePoint(
  node: NodeGeom,
  side: Side,
  offsetPct: number,
): Point {
  const x = node.x
  const y = node.y
  const w = node.width
  const h = node.height
  switch (side) {
    case 'top':    return { x: x + w * offsetPct / 100, y }
    case 'bottom': return { x: x + w * offsetPct / 100, y: y + h }
    case 'left':   return { x,                           y: y + h * offsetPct / 100 }
    case 'right':  return { x: x + w,                    y: y + h * offsetPct / 100 }
  }
}

/** 自引用绕圈折线 — 与 RelationEdge.vue 一致 */
function selfLoopPoints(sp: Point, tp: Point, w: number, h: number): Point[] {
  const offset = Math.max(40, Math.min(w, h) * 0.3)
  const corner1X = sp.x + offset
  const corner1Y = sp.y
  const corner2X = corner1X
  const corner2Y = tp.y + offset
  const corner3X = tp.x
  const corner3Y = corner2Y
  return [sp, { x: corner1X, y: corner1Y }, { x: corner2X, y: corner2Y }, { x: corner3X, y: corner3Y }, tp]
}

/**
 * 展开关系线的全部折线点 — 与 RelationEdge.vue 的 points computed 完全一致。
 * - 有 bendpoints：按 bendpoints 展开（支持自引用的相对折点展开）
 * - 自引用：绕节点的折线
 * - 普通关系：直线（source → target 连接点）
 */
function computePoints(
  relation: RelationModel,
  source: NodeGeom,
  target: NodeGeom,
  sourceOffsetPct: number,
  targetOffsetPct: number,
): Point[] {
  const sp = edgePoint(source, sideOf(source, target).source, sourceOffsetPct)
  const tp = edgePoint(target, sideOf(source, target).target, targetOffsetPct)

  if (relation.bendpoints.length > 0) {
    const result: Point[] = [sp]
    for (const bendpoint of relation.bendpoints) {
      if (!bendpoint.relative) {
        result.push({ x: bendpoint.x, y: bendpoint.y })
      } else {
        const x = source.x + source.width * (1 + bendpoint.x / 100)
        const y = source.y + source.height * (1 + bendpoint.y / 100)
        result.push({ x, y: sp.y }, { x, y: sp.y }, { x, y })
      }
    }
    result.push(tp)
    return result
  }

  if (source.id === target.id) {
    return selfLoopPoints(sp, tp, source.width, source.height)
  }

  return [sp, tp]
}

/** 从 relation-layout 复用的 sideBetween — 边界框 gap 算法 */
function sideOf(source: NodeGeom, target: NodeGeom): { source: Side; target: Side } {
  return importSideBetween(source, target)
}

/** 通过 relation-layout.sideBetween 复用边界框判断 */
function importSideBetween(source: NodeGeom, target: NodeGeom): { source: Side; target: Side } {
  // relation-layout.ts 的 sideBetween 用边界框 gap 判断
  const sLeft = source.x, sRight = source.x + source.width, sTop = source.y, sBottom = source.y + source.height
  const tLeft = target.x, tRight = target.x + target.width, tTop = target.y, tBottom = target.y + target.height
  let dx = 0, dy = 0
  if (sRight < tLeft) dx = tLeft - sRight
  else if (tRight < sLeft) dx = sLeft - tRight
  if (sBottom < tTop) dy = tTop - sBottom
  else if (tBottom < sTop) dy = sTop - tBottom
  if (dx === 0 && dy > 0) return tTop > sBottom ? { source: 'bottom', target: 'top' } : { source: 'top', target: 'bottom' }
  if (dy === 0 && dx > 0) return tLeft > sRight ? { source: 'right', target: 'left' } : { source: 'left', target: 'right' }
  if (dx >= dy) return tLeft > sRight ? { source: 'right', target: 'left' } : { source: 'left', target: 'right' }
  return tTop > sBottom ? { source: 'bottom', target: 'top' } : { source: 'top', target: 'bottom' }
}

/** 计算折线沿连线方向的中点，供 SVG 基数/标签位置使用 */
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

/** RelationEdge.vue 同款：标签位置在 target 端沿连线退 48px + 法线偏移 */
function labelPoint(sp: Point, tp: Point, sourceCenter: Point, targetCenter: Point): Point {
  const dx = tp.x - sp.x, dy = tp.y - sp.y
  const len = Math.hypot(dx, dy) || 1
  const dir = { dx: dx / len, dy: dy / len }
  const nx = -dir.dy, ny = dir.dx
  const x = tp.x - dir.dx * 48
  const y = tp.y - dir.dy * 48
  const cand1X = x + nx * 8, cand1Y = y + ny * 8
  const cand2X = x - nx * 8, cand2Y = y - ny * 8
  const nodeCenterX = (sourceCenter.x + targetCenter.x) / 2
  const nodeCenterY = (sourceCenter.y + targetCenter.y) / 2
  const d1 = Math.hypot(cand1X - nodeCenterX, cand1Y - nodeCenterY)
  const d2 = Math.hypot(cand2X - nodeCenterX, cand2Y - nodeCenterY)
  return d1 >= d2 ? { x: cand1X, y: cand1Y } : { x: cand2X, y: cand2Y }
}

/** RelationEdge.vue 同款：source 端基数沿连线方向推 14px + 法线偏移 */
function sourceCardinalityPoint(sp: Point, tp: Point): Point {
  const dx = tp.x - sp.x, dy = tp.y - sp.y
  const len = Math.hypot(dx, dy) || 1
  const dir = { dx: dx / len, dy: dy / len }
  const nx = -dir.dy, ny = dir.dx
  const x = sp.x + dir.dx * 14
  const y = sp.y + dir.dy * 14
  return ny <= 0 ? { x: x + nx * 6, y: y + ny * 6 } : { x: x - nx * 6, y: y - ny * 6 }
}

/** RelationEdge.vue 同款：target 端基数沿连线反方向推 14px + 法线偏移 */
function targetCardinalityPoint(sp: Point, tp: Point): Point {
  const dx = tp.x - sp.x, dy = tp.y - sp.y
  const len = Math.hypot(dx, dy) || 1
  const dir = { dx: dx / len, dy: dy / len }
  const nx = -dir.dy, ny = dir.dx
  const x = tp.x - dir.dx * 14
  const y = tp.y - dir.dy * 14
  return ny <= 0 ? { x: x + nx * 6, y: y + ny * 6 } : { x: x - nx * 6, y: y - ny * 6 }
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

/** 解析 #rgb / #rrggbb / rgb() / rgba() 为 RGB 三元组 */
function parseColor(value: string): [number, number, number] {
  const text = value.trim()
  const rgbMatch = text.match(/^rgba?\(([^)]+)\)$/i)
  if (rgbMatch) {
    const parts = rgbMatch[1].split(/[,\s/]+/).filter(Boolean).map((part) => Number(part))
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0]
  }
  const hex = text.replace('#', '')
  const full = hex.length === 3 ? hex.split('').map((char) => char + char).join('') : hex
  return [
    parseInt(full.slice(0, 2), 16) || 0,
    parseInt(full.slice(2, 4), 16) || 0,
    parseInt(full.slice(4, 6), 16) || 0,
  ]
}

/** 复刻 CSS color-mix：ratio 为 from 的占比（GROUP 行是 panel 72% + bg 28%） */
function mixColor(from: string, to: string, ratio: number): string {
  const a = parseColor(from)
  const b = parseColor(to)
  const mixed = a.map((channel, index) => Math.round(channel * ratio + b[index] * (1 - ratio)))
  return `rgb(${mixed[0]},${mixed[1]},${mixed[2]})`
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
  columnGroups: ColumnGroupModel[],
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
  lines.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}" rx="${CARD_RADIUS}" fill="${background}" stroke="${palette.border}"/>`,
    `<g clip-path="url(#${clipId})"><rect x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(HEADER_HEIGHT)}" fill="${color}"/>`,
    `<text x="${n(x + 7)}" y="${n(y + 18)}" fill="${foreground}" font-size="10" font-weight="700">${escapeXml(title)}</text>`,
    '</g>')

  // 构造 blocks：与 DiagramNode.vue 的 blocks computed 完全一致。
  // - 视图：所有列都是普通块
  // - 表：按 tableEntryRefs 顺序（普通列 + 组入口），组展开其内部所有列
  interface Block {
    entry: TableEntryRef
    groupName: string
    columns: typeof item.columns
  }
  let blocks: Block[]
  if (item.kind === 'view') {
    blocks = item.columns.map((column) => ({ entry: { kind: 'column', id: column.id }, groupName: '', columns: [column] }))
  } else {
    const table = item
    const normalColumns = new Map(table.columns.filter((c) => !c.columnGroupId).map((c) => [c.id, c]))
    const groupNames = new Map(columnGroups.map((g) => [g.id, g.groupName]))
    const refs = tableEntryRefs(table)
    blocks = refs.map((ref) => {
      if (ref.kind === 'column') {
        const col = normalColumns.get(ref.id)
        return { entry: ref, groupName: '', columns: col ? [col] : [] }
      }
      return {
        entry: ref,
        groupName: groupNames.get(ref.id) ?? ref.id,
        columns: table.columns.filter((c) => c.columnGroupId === ref.id),
      }
    })
  }

  // 按 blocks 渲染表体，逐项对齐 DiagramNode.vue 的 CSS：
  // columns 容器 padding: 2px 0；普通列 height 22px / padding 2px 6px / border-left 3px；
  // GROUP block = 上下各 1px 边框 + 20px header（padding 2px 7px，accent 9px 600）。
  const bodyStartY = y + HEADER_HEIGHT + 2
  let cursorY = bodyStartY
  const groupBackground = mixColor(palette.panel, background, 0.72)
  for (let blockIndex = 0; blockIndex < blocks.length; blockIndex += 1) {
    const block = blocks[blockIndex]
    if (block.entry.kind === 'group' && block.columns.length > 0) {
      const blockTop = cursorY
      const blockHeight = ROW_HEIGHT  // 1 + 20 + 1，与普通列同高，保持行距一致
      const previousIsGroup = blockIndex > 0 && blocks[blockIndex - 1].entry.kind === 'group'
      const isLastBlock = blockIndex === blocks.length - 1
      lines.push(`<g clip-path="url(#${clipId})">`)
      // 组头底色：panel 72% 与画布背景混合
      lines.push(`<rect x="${n(x)}" y="${n(blockTop + 1)}" width="${n(width)}" height="20" fill="${groupBackground}"/>`)
      // 上下 1px 分隔线；相邻组去重、末组去下边框，与 CSS 规则一致
      if (!previousIsGroup) {
        lines.push(`<rect x="${n(x)}" y="${n(blockTop)}" width="${n(width)}" height="1" fill="${palette.border}"/>`)
      }
      if (!isLastBlock) {
        lines.push(`<rect x="${n(x)}" y="${n(blockTop + 21)}" width="${n(width)}" height="1" fill="${palette.border}"/>`)
      }
      const groupBaseline = blockTop + 14
      // GROUP 小标签：7px、letter-spacing 0.06em、opacity 0.75、accent 色
      lines.push(`<text x="${n(x + 7)}" y="${n(groupBaseline)}" fill="${palette.accent}" fill-opacity="0.75" font-size="7" font-weight="700" letter-spacing="0.06em">GROUP</text>`)
      // 组名：9px、600、accent 色（与 .diagram-node__group-header 一致）
      const groupNameX = x + 7 + textWidth('GROUP', 7) + 11
      lines.push(`<text x="${n(groupNameX)}" y="${n(groupBaseline)}" fill="${palette.accent}" font-size="9" font-weight="600">${escapeXml(block.groupName)}</text>`)
      // 拖动手柄 ⋮⋮：margin-left auto，右内边距 7px
      lines.push(`<text x="${n(x + width - 7)}" y="${n(groupBaseline)}" fill="${palette.muted}" font-size="9" text-anchor="end">⋮⋮</text>`)
      lines.push('</g>')
      cursorY += blockHeight
    }
    for (const column of block.columns) {
      const rowTop = cursorY
      cursorY += ROW_HEIGHT
      if (rowTop > y + height - 4) break
      const baseline = rowTop + 15
      // 行背景：主键淡黄、被引用淡绿（CSS 作用于整行）
      if (column.primaryKey) {
        lines.push(`<rect x="${n(x)}" y="${n(rowTop)}" width="${n(width)}" height="${ROW_HEIGHT}" fill="#f2b705" fill-opacity="0.08"/>`)
      } else if (column.referencedByRelationIds.length > 0) {
        lines.push(`<rect x="${n(x)}" y="${n(rowTop)}" width="${n(width)}" height="${ROW_HEIGHT}" fill="#10b981" fill-opacity="0.08"/>`)
      }
      // 外键 3px 左边条（对应 border-left: 3px solid #3b82f6）
      if (column.foreignKey) {
        lines.push(`<rect x="${n(x)}" y="${n(rowTop)}" width="3" height="${ROW_HEIGHT}" fill="#3b82f6"/>`)
      }
      // 标志位：padding-left 6 + border-left 3，flex 0 0 48px，gap 3，8px 700
      const flags: Array<{ text: string; color: string }> = []
      if (column.primaryKey) flags.push({ text: 'PK', color: '#b45309' })
      else if (column.referencedByRelationIds.length > 0) flags.push({ text: 'RK', color: '#059669' })
      if (column.foreignKey) flags.push({ text: 'FK', color: '#2563eb' })
      if (column.notNull) flags.push({ text: 'NN', color: palette.muted })
      if (column.uniqueKey) flags.push({ text: 'U', color: palette.muted })
      let flagX = x + 9
      for (const flag of flags) {
        lines.push(`<text x="${n(flagX)}" y="${n(baseline)}" fill="${flag.color}" font-size="8" font-weight="700">${flag.text}</text>`)
        flagX += textWidth(flag.text, 8) + 3
      }
      // 名称：逻辑名 10px 500（正文色）+ 物理名 9px mono（次要色），起点 = 3 + 6 + 48 + 4
      const logical = column.logicalName || column.physicalName
      const nameX = x + 61
      lines.push(`<text x="${n(nameX)}" y="${n(baseline)}" fill="${palette.text}" font-size="10" font-weight="500">${escapeXml(logical)}</text>`)
      if (column.logicalName && column.physicalName) {
        const physicalX = nameX + textWidth(logical, 10) + 5
        lines.push(`<text x="${n(physicalX)}" y="${n(baseline)}" fill="${palette.muted}" font-size="9" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">/ ${escapeXml(column.physicalName)}</text>`)
      }
      // 类型：margin-left auto + padding-left 12，右内边距 6
      lines.push(`<text x="${n(x + width - 6)}" y="${n(baseline)}" fill="${palette.muted}" font-size="9" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" text-anchor="end">${escapeXml(column.type)}</text>`)
    }
  }
  lines.push('</g>')
  return lines.join('')
}

/** 生成完整 SVG 图像；所有图形均为原生 SVG 元素，不使用 foreignObject。
 * 节点几何 = collectNodeGeoms + canvas override；关系线 = computeRelationOffsets + RelationEdge.vue 同款折点展开。 */
export function generateSvg(model: DiagramModel, options: SvgExportOptions = {}): string {
  const palette: SvgPalette = { ...DEFAULT_PALETTE, ...options.palette }
  const background = options.background ?? palette.background
  const nodeOverrides = options.nodeOverrides ?? {}

  // 1. 节点几何：先用 relation-layout.ts 的 nodeGeomOf（与画布 edges computed 同源），
  //    再用 canvas 实际值覆盖（位置 + 宽高都对齐 canvas 的 CSS flex 渲染结果）。
  const baseNodes = collectNodeGeoms(model)
  const nodes = new Map<string, NodeGeom>()
  for (const [id, geom] of baseNodes) {
    const ov = nodeOverrides[id]
    nodes.set(id, {
      id,
      x: Math.round(ov?.x ?? geom.x),
      y: Math.round(ov?.y ?? geom.y),
      // width/height 也优先用 canvas 实际值，保证与 CSS flex 渲染出的尺寸完全一致；
      // 无 override 时退回 collectNodeGeoms 的估算值（浏览器预览兜底）。
      width: Math.round(ov?.width ?? geom.width),
      height: Math.round(ov?.height ?? geom.height),
    })
  }

  // 2. 每条关系的 side + 散开百分比 —— 和 RelationEdge.vue 同款算法
  const offsets = computeRelationOffsets(model.relations, nodes)

  // 3. 构造渲染数据：节点（给 renderNode 用）+ 关系折线（给 SVG path 用）
  const canvasItems: CanvasItem[] = [...model.tables, ...model.views, ...model.notes].map(snapItem)
  const itemMap = new Map(canvasItems.map((item) => [item.id, item]))
  const itemsWithGeom = canvasItems.map((item) => {
    const geom = nodes.get(item.id)!
    return { item, x: geom.x, y: geom.y, width: geom.width, height: geom.height }
  })

  const relationPaths = model.relations
    .map((relation) => {
      const source = nodes.get(relation.sourceTableId)
      const target = nodes.get(relation.targetTableId)
      if (!source || !target) return null
      const off = offsets.get(relation.id)
      const sp = edgePoint(source, off?.sourceSide ?? sideOf(source, target).source, off?.sourceOffsetPct ?? 50)
      const tp = edgePoint(target, off?.targetSide ?? sideOf(source, target).target, off?.targetOffsetPct ?? 50)
      const points = computePoints(relation, source, target, off?.sourceOffsetPct ?? 50, off?.targetOffsetPct ?? 50)
      const sourceCenter = { x: source.x + source.width / 2, y: source.y + source.height / 2 }
      const targetCenter = { x: target.x + target.width / 2, y: target.y + target.height / 2 }
      return { relation, points, label: labelPoint(sp, tp, sourceCenter, targetCenter),
        srcCard: sourceCardinalityPoint(sp, tp), tgtCard: targetCardinalityPoint(sp, tp) }
    })
    .filter((r): r is NonNullable<typeof r> => Boolean(r))

  // 4. 计算 SVG 视口（所有节点 + 所有关系点的边界框）
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  const include = (point: Point): void => {
    minX = Math.min(minX, point.x); minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x); maxY = Math.max(maxY, point.y)
  }
  for (const geom of itemsWithGeom) {
    include({ x: geom.x, y: geom.y })
    include({ x: geom.x + geom.width, y: geom.y + geom.height })
  }
  for (const rel of relationPaths) rel.points.forEach(include)
  if (!Number.isFinite(minX)) { minX = 0; minY = 0; maxX = 100; maxY = 100 }

  const padding = options.padding ?? 32
  const viewX = Math.floor(minX - padding)
  const viewY = Math.floor(minY - padding)
  const width = Math.max(1, Math.ceil(maxX + padding) - viewX)
  const height = Math.max(1, Math.ceil(maxY + padding) - viewY)

  // 5. 序列化 SVG：关系线用 path，节点用原生 <rect> + <text>
  const relationSvg = relationPaths.map(({ relation, points, label, srcCard, tgtCard }) => {
    const path = points.map((point, index) => `${index ? 'L' : 'M'}${n(point.x)},${n(point.y)}`).join(' ')
    let svg = `<g data-relation-id="${escapeXml(relation.id)}"><path d="${path}" fill="none" stroke="${palette.muted}" stroke-width="1.2" marker-end="url(#relation-arrow)"/>`
    if (relation.name) {
      svg += `<text x="${n(label.x)}" y="${n(label.y)}" fill="${palette.text}" font-size="10" text-anchor="middle" dominant-baseline="middle">${escapeXml(relation.name)}</text>`
    }
    if (relation.parentCardinality) {
      svg += `<text x="${n(srcCard.x)}" y="${n(srcCard.y)}" fill="${palette.muted}" font-size="10" text-anchor="middle" dominant-baseline="middle">${escapeXml(relation.parentCardinality)}</text>`
    }
    if (relation.childCardinality) {
      svg += `<text x="${n(tgtCard.x)}" y="${n(tgtCard.y)}" fill="${palette.muted}" font-size="10" text-anchor="middle" dominant-baseline="middle">${escapeXml(relation.childCardinality)}</text>`
    }
    svg += '</g>'
    return svg
  }).join('')

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${n(width)}" height="${n(height)}" viewBox="${n(viewX)} ${n(viewY)} ${n(width)} ${n(height)}" role="img" aria-label="ER diagram · JeeSite" font-family="Arial, 'PingFang SC', 'Microsoft YaHei', sans-serif">
<title>${escapeXml(model.database)} ER diagram · JeeSite</title>
<defs><marker id="relation-arrow" markerWidth="10" markerHeight="10" refX="9" refY="5" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L10,5 L0,10 Z" fill="${palette.muted}"/></marker></defs>
<rect x="${n(viewX)}" y="${n(viewY)}" width="${n(width)}" height="${n(height)}" fill="${escapeXml(background)}"/>
<g id="relations">${relationSvg}</g>
<g id="nodes">${itemsWithGeom.map((geom, index) => renderNode(geom.item, index, palette, background, model.columnGroups, { x: geom.x, y: geom.y, width: geom.width, height: geom.height })).join('')}</g>
</svg>
`
}
