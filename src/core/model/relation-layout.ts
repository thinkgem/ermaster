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
 * 关系线连接点分配。
 *
 * ERMaster Java 的 ConnectionElement 有 sourceXp/sourceYp/targetXp/targetYp 四个字段，
 * 默认 -1 表示未设置。每条关系在创建或用户手动调整时把百分比存入模型。
 *
 * 这里提供两层 API：
 * 1. computeRelationOffsets — 纯函数，根据当前布局自动计算散开百分比，供 edges computed 使用
 * 2. assignRelationOffsets — 有副作用，把计算结果回写到 XML，供 autoLayout 后调用
 *
 * 排序策略：把关系的两端都视为某条边上的“线头”，按 (节点, 边) 汇总后，
 * 以对端节点中心坐标排序，再用 centeredPct 居中对称散开。
 * 同一节点的同一条边上，来自 source 和 target 的线头会一起分配，避免两端落在同一位置。
 */
import { tableEntryRefs } from './editor'
import { writeElementField } from './editor'
import type { DiagramModel, RelationModel, TableModel, ViewModel, NoteModel } from './types'

export type Side = 'top' | 'right' | 'bottom' | 'left'

/** 画布上可连线的节点几何（只关心位置和尺寸） */
export interface NodeGeom {
  id: string
  x: number
  y: number
  width: number
  height: number
}

/** 节点几何估算选项 */
export interface NodeGeomOptions {
  /** 用户手动 resize 过的节点 id，这些节点不 clamp 宽度 */
  resizedIds?: Set<string>
}

/** 有 columns 属性的节点类型（TableModel / ViewModel） */
type NodeWithColumns = { columns: { logicalName?: string; physicalName?: string; type?: string }[] }

/** 文本宽度估算：CJK 字符按全宽，ASCII 按给定字宽。与渲染端 tableMinWidth 保持一致。 */
function textWidth(text: string, ascii: number, cjk: number): number {
  let w = 0
  for (const ch of text) w += ch.charCodeAt(0) > 255 ? cjk : ascii
  return w
}

/**
 * 纯函数版本的节点尺寸估算（与 DiagramCanvas.dimensionsOf 公式一致）。
 *
 * 策略：
 *  - table / view：忽略模型 width/height，完全按内容自适应
 *    高度 = max(62, 33 + 字段数×22 + group 头×22)
 *    宽度 = 整行最长内容（逻辑名 + 物理名 + 类型都完整显示，不出现省略号）
 *  - note：保留模型 width/height（允许手动 resize）
 */
export function nodeGeomOf(
  id: string,
  kind: 'table' | 'view' | 'note',
  model: TableModel | ViewModel | NoteModel,
  _options: NodeGeomOptions = {},
): NodeGeom {
  if (kind === 'note') {
    const width = model.width > 0 ? model.width : 180
    const height = model.height > 0 ? model.height : 80
    return { id, x: model.x, y: model.y, width, height }
  }
  // table / view：纯内容驱动
  const columns = (model as NodeWithColumns).columns
  const groupHeaders = tableEntryRefs(model as TableModel).filter((e) => e.kind === 'group').length
  const height = Math.max(62, 33 + columns.length * 22 + groupHeaders * 22)
  let maxRow = 180
  for (const col of columns) {
    const logical = col.logicalName || col.physicalName || ''
    const physical = col.logicalName && col.physicalName ? ` / ${col.physicalName}` : ''
    const namesW = textWidth(logical, 6, 10) + textWidth(physical, 5.5, 5.5)
    const typeW = col.type ? 8 + textWidth(col.type, 5.5, 5.5) : 0
    const row = 3 + 12 + 48 + 4 + namesW + 4 + typeW
    if (row > maxRow) maxRow = row
  }
  return { id, x: model.x, y: model.y, width: Math.ceil(maxRow), height }
}

/** 从 DiagramModel 提取节点几何信息（使用与渲染一致的尺寸估算） */
export function collectNodeGeoms(model: DiagramModel, options: NodeGeomOptions = {}): Map<string, NodeGeom> {
  const map = new Map<string, NodeGeom>()
  for (const t of model.tables) {
    map.set(t.id, nodeGeomOf(t.id, 'table', t, options))
  }
  for (const v of model.views) {
    map.set(v.id, nodeGeomOf(v.id, 'view', v, options))
  }
  for (const n of model.notes) {
    map.set(n.id, nodeGeomOf(n.id, 'note', n, options))
  }
  return map
}

/** 单条关系的计算结果：source 和 target 端的 side + 散开百分比 */
export interface RelationOffset {
  sourceId: string
  targetId: string
  sourceSide: Side
  targetSide: Side
  sourceOffsetPct: number
  targetOffsetPct: number
}

/**
 * 根据两节点的边界框选择正确的四向连接点。
 *
 * 算法：计算两个节点边界框之间的最短水平距离 dx 和垂直距离 dy。
 * 如果节点已经在某个方向上重叠（比如 target 在 source 的正上方但稍微偏右），
 * 只看这个方向的重叠量，保证方向判断准确。
 *
 * 用边界框而不是中心坐标——中心坐标在其中一个节点特别大时会误判方向
 * （比如大宽表和小表：dx 比 dy 大，但实际小表在大表正上方）。
 */
export function sideBetween(source: NodeGeom, target: NodeGeom): { source: Side; target: Side } {
  // source 和 target 的边界框
  const sLeft = source.x
  const sRight = source.x + source.width
  const sTop = source.y
  const sBottom = source.y + source.height

  const tLeft = target.x
  const tRight = target.x + target.width
  const tTop = target.y
  const tBottom = target.y + target.height

  // 计算边界框距离：负数表示方向重叠
  let dx = 0
  let dy = 0

  if (sRight < tLeft) {
    // source 在 target 左边
    dx = tLeft - sRight
  } else if (tRight < sLeft) {
    // target 在 source 左边
    dx = sLeft - tRight
  }
  // dx 保持 0 表示水平方向重叠

  if (sBottom < tTop) {
    // source 在 target 上方
    dy = tTop - sBottom
  } else if (tBottom < sTop) {
    // target 在 source 上方
    dy = sTop - tBottom
  }
  // dy 保持 0 表示垂直方向重叠

  // 如果有一个方向重叠，优先选那个方向（更自然）
  if (dx === 0 && dy > 0) {
    // 水平重叠，垂直方向分开 → top/bottom 连接
    return dy >= 0 && tTop > sBottom ? { source: 'bottom', target: 'top' } : { source: 'top', target: 'bottom' }
  }
  if (dy === 0 && dx > 0) {
    // 垂直重叠，水平方向分开 → left/right 连接
    return dx >= 0 && tLeft > sRight ? { source: 'right', target: 'left' } : { source: 'left', target: 'right' }
  }

  // 两个方向都有分离，选 gap 更大的方向（沿分开更远的方向连最自然）
  if (dx >= dy) {
    // 水平 gap >= 垂直 gap → 水平方向分开更远，选 left/right
    return tLeft > sRight ? { source: 'right', target: 'left' } : { source: 'left', target: 'right' }
  }
  // 垂直 gap > 水平 gap → top/bottom
  return tTop > sBottom ? { source: 'bottom', target: 'top' } : { source: 'top', target: 'bottom' }
}

/**
 * 中心对称扩散：N 条线第 k 条（0-indexed）的百分比位置。
 * N=1 → 50%, N=2 → 33/67%, N=3 → 25/50/75%, N=4 → 20/40/60/80%
 */
function centeredPct(k: number, N: number): number {
  if (N <= 1) return 50
  const step = 100 / (N + 1)
  return 50 + (k - (N - 1) / 2) * step
}

/**
 * 纯函数：根据节点几何和关系列表，计算每条关系的连接点百分比。
 *
 * 核心算法：
 * 1. 把每条关系的两端都当作一条“线头”：source 端落在 source 节点某条边，
 *    target 端落在 target 节点某条边
 * 2. 按 (节点, 边) 汇总所有线头——同一节点的同一条边既可能是别人的 source，
 *    也可能是别人的 target，必须一起参与分配，否则两端会落在相同百分比上而重叠
 * 3. 组内按对端节点在连接边方向上的中心坐标排序（line->left/right 用 Y，top/bottom 用 X），
 *    再用 centeredPct 居中对称散开，保证多条线不重叠且不交叉
 *
 * 返回值是 Map<relationId, RelationOffset>，供 edges computed 直接使用。
 */
export function computeRelationOffsets(
  relations: RelationModel[],
  nodes: Map<string, NodeGeom>,
): Map<string, RelationOffset> {
  const result = new Map<string, RelationOffset>()
  if (relations.length === 0 || nodes.size === 0) return result

  /**
   * 一条关系在某个节点某条边上的落点。
   * order/order2 取对端节点中心坐标，用于同侧线头的稳定排序。
   */
  type Endpoint = {
    relationId: string
    role: 'source' | 'target'
    nodeId: string
    side: Side
    order: number
    order2: number
  }

  /** 生成某个节点某条边上的线头，排序键取对端节点中心 */
  function endpointOf(
    relationId: string,
    role: 'source' | 'target',
    node: NodeGeom,
    side: Side,
    other: NodeGeom,
  ): Endpoint {
    const otherCenterX = other.x + other.width / 2
    const otherCenterY = other.y + other.height / 2
    // 左右边按对端 Y 排序，上下边按对端 X 排序
    const verticalSide = side === 'left' || side === 'right'
    return {
      relationId,
      role,
      nodeId: node.id,
      side,
      order: verticalSide ? otherCenterY : otherCenterX,
      order2: verticalSide ? otherCenterX : otherCenterY,
    }
  }

  // 1. 计算每条关系两端的边，并收集到 (节点, 边) 分组
  const groups = new Map<string, Endpoint[]>()
  const sidesOf = new Map<string, { sourceSide: Side; targetSide: Side; sourceId: string; targetId: string }>()
  for (const relation of relations) {
    const source = nodes.get(relation.sourceTableId)
    const target = nodes.get(relation.targetTableId)
    if (!source || !target) continue
    const sides =
      source.id === target.id ? { source: 'right' as Side, target: 'bottom' as Side } : sideBetween(source, target)
    sidesOf.set(relation.id, {
      sourceSide: sides.source,
      targetSide: sides.target,
      sourceId: source.id,
      targetId: target.id,
    })
    for (const endpoint of [
      endpointOf(relation.id, 'source', source, sides.source, target),
      endpointOf(relation.id, 'target', target, sides.target, source),
    ]) {
      const key = `${endpoint.nodeId}|${endpoint.side}`
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push(endpoint)
    }
  }

  // 2. 每条 (节点, 边) 组内居中对称散开，source 和 target 共用同一套百分比
  const offsetByEnd = new Map<string, number>()
  for (const list of groups.values()) {
    list.sort((a, b) => a.order - b.order || a.order2 - b.order2 || a.relationId.localeCompare(b.relationId))
    const N = list.length
    list.forEach((endpoint, k) => {
      offsetByEnd.set(`${endpoint.relationId}|${endpoint.role}`, centeredPct(k, N))
    })
  }

  // 3. 组装结果
  for (const relation of relations) {
    const sides = sidesOf.get(relation.id)
    if (!sides) continue
    result.set(relation.id, {
      sourceId: sides.sourceId,
      targetId: sides.targetId,
      sourceSide: sides.sourceSide,
      targetSide: sides.targetSide,
      sourceOffsetPct: offsetByEnd.get(`${relation.id}|source`)!,
      targetOffsetPct: offsetByEnd.get(`${relation.id}|target`)!,
    })
  }

  return result
}

/** 从 DiagramModel 提取节点几何信息 — 见文件顶部已导出的 collectNodeGeoms */

/**
 * 有副作用：把 computeRelationOffsets 的结果回写到 RelationModel 和 XML。
 * 只有当 store 主动调用（autoLayout 后、用户手动触发）时才应该调用此函数。
 *
 * 返回是否有任何字段被实际修改（供 commit 判断）。
 */
export function assignRelationOffsets(model: DiagramModel): boolean {
  const nodes = collectNodeGeoms(model)
  const computed = computeRelationOffsets(model.relations, nodes)

  let changed = false
  for (const relation of model.relations) {
    const off = computed.get(relation.id)
    if (!off) continue

    const sp = off.sourceOffsetPct
    const tp = off.targetOffsetPct

    // 同步更新内存模型
    relation.sourceXp = sp
    relation.sourceYp = sp
    relation.targetXp = tp
    relation.targetYp = tp

    // 回写 XML（只在值实际变化时）
    for (const [name, value] of [
      ['source_xp', sp],
      ['source_yp', sp],
      ['target_xp', tp],
      ['target_yp', tp],
    ] as const) {
      const ok = writeElementField(relation.source, name, Math.round(value))
      changed = changed || ok
    }
  }

  return changed
}
