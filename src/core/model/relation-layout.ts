/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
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
 * 排序策略：对所有关系按 target 节点中心 Y → X → id 升序排一个全局 rank，
 * 每个 (nodeId, side) 组内按 rank 排序，两端用同一 rank 保证不会交叉。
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
    return dy >= 0 && tTop > sBottom
      ? { source: 'bottom', target: 'top' }
      : { source: 'top', target: 'bottom' }
  }
  if (dy === 0 && dx > 0) {
    // 垂直重叠，水平方向分开 → left/right 连接
    return dx >= 0 && tLeft > sRight
      ? { source: 'right', target: 'left' }
      : { source: 'left', target: 'right' }
  }

  // 两个方向都有分离，选 gap 更大的方向（沿分开更远的方向连最自然）
  if (dx >= dy) {
    // 水平 gap >= 垂直 gap → 水平方向分开更远，选 left/right
    return tLeft > sRight
      ? { source: 'right', target: 'left' }
      : { source: 'left', target: 'right' }
  }
  // 垂直 gap > 水平 gap → top/bottom
  return tTop > sBottom
    ? { source: 'bottom', target: 'top' }
    : { source: 'top', target: 'bottom' }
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
 * 1. 对每条关系算出 sourceSide/targetSide + target 节点中心坐标作为全局排序键
 * 2. 按全局排序键给所有关系排一个 rank
 * 3. 对每个 (nodeId, side) 组内的关系，按 rank 排序后用 centeredPct 分配
 * 4. 两端用同一个全局 rank，保证多条线 source 端和 target 端的相对顺序一致 → 无交叉
 *
 * 返回值是 Map<relationId, RelationOffset>，供 edges computed 直接使用。
 */
export function computeRelationOffsets(
  relations: RelationModel[],
  nodes: Map<string, NodeGeom>,
): Map<string, RelationOffset> {
  const result = new Map<string, RelationOffset>()
  if (relations.length === 0 || nodes.size === 0) return result

  // 1. 收集所有有效关系 + 计算 sourceSide/targetSide + 全局排序键
  type RankedRel = {
    relation: RelationModel
    sourceId: string
    targetId: string
    sourceSide: Side
    targetSide: Side
    globalKey: number
    rank: number
  }

  const ranked: RankedRel[] = []
  for (const relation of relations) {
    const source = nodes.get(relation.sourceTableId)
    const target = nodes.get(relation.targetTableId)
    if (!source || !target) continue
    const sides = source.id === target.id
      ? { source: 'right' as Side, target: 'bottom' as Side }
      : sideBetween(source, target)
    // 全局排序键：target 中心 Y 为主，X 为辅，保证 Y 优先
    const targetCenterY = target.y + target.height / 2
    const targetCenterX = target.x + target.width / 2
    const globalKey = targetCenterY * 100000 + targetCenterX
    ranked.push({ relation, sourceId: source.id, targetId: target.id, sourceSide: sides.source, targetSide: sides.target, globalKey, rank: 0 })
  }

  // 2. 排序并分配全局 rank
  ranked.sort((a, b) => {
    if (a.globalKey !== b.globalKey) return a.globalKey - b.globalKey
    return a.relation.id.localeCompare(b.relation.id)
  })
  for (let i = 0; i < ranked.length; i++) ranked[i].rank = i

  // 3. 构建 (nodeId, side) → 关系列表的分组
  const sourceGroups = new Map<string, RankedRel[]>()
  const targetGroups = new Map<string, RankedRel[]>()
  for (const r of ranked) {
    const sk = `${r.sourceId}|${r.sourceSide}`
    const tk = `${r.targetId}|${r.targetSide}`
    if (!sourceGroups.has(sk)) sourceGroups.set(sk, [])
    sourceGroups.get(sk)!.push(r)
    if (!targetGroups.has(tk)) targetGroups.set(tk, [])
    targetGroups.get(tk)!.push(r)
  }

  // 4. 对每个组按 rank 排序，分配 centeredPct
  const sourceOffsetMap = new Map<string, number>()
  const targetOffsetMap = new Map<string, number>()
  for (const list of sourceGroups.values()) {
    list.sort((a, b) => a.rank - b.rank)
    const N = list.length
    list.forEach((r, k) => sourceOffsetMap.set(r.relation.id, centeredPct(k, N)))
  }
  for (const list of targetGroups.values()) {
    list.sort((a, b) => a.rank - b.rank)
    const N = list.length
    list.forEach((r, k) => targetOffsetMap.set(r.relation.id, centeredPct(k, N)))
  }

  // 5. 组装结果
  for (const r of ranked) {
    result.set(r.relation.id, {
      sourceId: r.sourceId,
      targetId: r.targetId,
      sourceSide: r.sourceSide,
      targetSide: r.targetSide,
      sourceOffsetPct: sourceOffsetMap.get(r.relation.id)!,
      targetOffsetPct: targetOffsetMap.get(r.relation.id)!,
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
