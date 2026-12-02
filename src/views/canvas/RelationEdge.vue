<!--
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
-->

<!-- 关系连线：连接点从中心对称扩散，自己算坐标不依赖 VueFlow Handle -->
<script setup lang="ts">
import { computed } from 'vue'
import { BaseEdge, type EdgeProps } from '@vue-flow/core'
import type { RelationEdgeData } from './canvas-types.ts'

interface Point {
  x: number
  y: number
}

const props = defineProps<EdgeProps<RelationEdgeData>>()

/** 根据节点 + side + 百分比 offset 计算边缘上的连接点坐标 */
function edgePoint(
  node: { computedPosition: { x: number; y: number }; dimensions: { width: number; height: number } },
  side: 'top' | 'right' | 'bottom' | 'left',
  offsetPct: number,
): Point {
  const x = node.computedPosition.x
  const y = node.computedPosition.y
  const w = node.dimensions.width
  const h = node.dimensions.height
  switch (side) {
    case 'top':
      return { x: x + (w * offsetPct) / 100, y }
    case 'bottom':
      return { x: x + (w * offsetPct) / 100, y: y + h }
    case 'left':
      return { x, y: y + (h * offsetPct) / 100 }
    case 'right':
      return { x: x + w, y: y + (h * offsetPct) / 100 }
  }
}

/** 自己算 source 和 target 连接点，覆盖 VueFlow 给的默认值 */
const sourcePoint = computed<Point>(() =>
  edgePoint(props.sourceNode, props.data.sourceSide, props.data.sourceOffsetPct),
)
const targetPoint = computed<Point>(() =>
  edgePoint(props.targetNode, props.data.targetSide, props.data.targetOffsetPct),
)

/** 自引用关系：展开为围绕节点的 L 形折线 */
function selfLoopPoints(sp: Point, tp: Point, w: number, h: number): Point[] {
  // source 在 right, target 在 bottom：向右 → 向下 → 向左 到 target
  const offset = Math.max(40, Math.min(w, h) * 0.3)
  const corner1X = sp.x + offset
  const corner1Y = sp.y
  const corner2X = corner1X
  const corner2Y = tp.y + offset
  const corner3X = tp.x
  const corner3Y = corner2Y
  return [sp, { x: corner1X, y: corner1Y }, { x: corner2X, y: corner2Y }, { x: corner3X, y: corner3Y }, tp]
}

/** 生成连线经过的全部点。
 *  - 有 bendpoints（用户手工调整过）：按 bendpoints 展开
 *  - 自引用：绕节点的折线路径（直线无意义）
 *  - 普通关系：直线（source → target 连接点） */
const points = computed<Point[]>(() => {
  const sp = sourcePoint.value
  const tp = targetPoint.value
  const relation = props.data.relation

  // 有 bendpoints 时沿用原有逻辑（支持自引用的相对折点展开）
  if (relation.bendpoints.length > 0) {
    const result: Point[] = [sp]
    for (const bendpoint of relation.bendpoints) {
      if (!bendpoint.relative) {
        result.push({ x: bendpoint.x, y: bendpoint.y })
      } else {
        const source = props.sourceNode
        const x = source.computedPosition.x + source.dimensions.width * (1 + bendpoint.x / 100)
        const y = source.computedPosition.y + source.dimensions.height * (1 + bendpoint.y / 100)
        result.push({ x, y: sp.y }, { x, y: sp.y }, { x, y })
      }
    }
    result.push(tp)
    return result
  }

  // 自引用关系：围绕节点的绕圈折线
  if (props.sourceNode.id === props.targetNode.id) {
    return selfLoopPoints(sp, tp, props.sourceNode.dimensions.width, props.sourceNode.dimensions.height)
  }

  // 普通关系：直线（散开百分比由 computeRelationOffsets 保证多条线不重叠）
  return [sp, tp]
})

const path = computed(() =>
  points.value.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' '),
)

/** 连线方向向量（source → target），用于沿连线推文字远离节点边缘 */
const dir = computed(() => {
  const dx = targetPoint.value.x - sourcePoint.value.x
  const dy = targetPoint.value.y - sourcePoint.value.y
  const len = Math.hypot(dx, dy) || 1
  return { dx: dx / len, dy: dy / len }
})

/** 关系名显示在 target 端圆圈旁，沿连线退 48px + 法线偏移 */
const labelPoint = computed<Point>(() => {
  const tp = targetPoint.value
  const sp = sourcePoint.value
  const x = tp.x - dir.value.dx * 48
  const y = tp.y - dir.value.dy * 48
  const nodeCenterX = (props.sourceNode.computedPosition.x + props.targetNode.computedPosition.x) / 2
  const nodeCenterY = (props.sourceNode.computedPosition.y + props.targetNode.computedPosition.y) / 2
  const nx = -dir.value.dy
  const ny = dir.value.dx
  const cand1X = x + nx * 8,
    cand1Y = y + ny * 8
  const cand2X = x - nx * 8,
    cand2Y = y - ny * 8
  const d1 = Math.hypot(cand1X - nodeCenterX, cand1Y - nodeCenterY)
  const d2 = Math.hypot(cand2X - nodeCenterX, cand2Y - nodeCenterY)
  return d1 >= d2 ? { x: cand1X, y: cand1Y } : { x: cand2X, y: cand2Y }
})

/** source 端基数：沿连线方向推 14px，法线方向偏移避开节点边框 */
const sourceCardinalityPoint = computed<Point>(() => {
  const sp = sourcePoint.value
  const x = sp.x + dir.value.dx * 14
  const y = sp.y + dir.value.dy * 14
  const nx = -dir.value.dy
  const ny = dir.value.dx
  return ny <= 0 ? { x: x + nx * 6, y: y + ny * 6 } : { x: x - nx * 6, y: y - ny * 6 }
})

/** target 端基数：沿连线反方向推 14px */
const targetCardinalityPoint = computed<Point>(() => {
  const tp = targetPoint.value
  const x = tp.x - dir.value.dx * 14
  const y = tp.y - dir.value.dy * 14
  const nx = -dir.value.dy
  const ny = dir.value.dx
  return ny <= 0 ? { x: x + nx * 6, y: y + ny * 6 } : { x: x - nx * 6, y: y - ny * 6 }
})

const edgeStyle = computed(() => ({
  stroke: props.selected ? 'var(--accent)' : 'var(--muted)',
  strokeWidth: props.selected ? 2 : 1.2,
}))
</script>

<template>
  <BaseEdge
    :id="id"
    :path="path"
    :marker-start="markerStart"
    :marker-end="markerEnd"
    :interaction-width="20"
    :style="edgeStyle"
    :label="data.relation.name"
    :label-x="labelPoint.x"
    :label-y="labelPoint.y"
    :label-show-bg="Boolean(data.relation.name)"
    :label-bg-style="{ fill: 'var(--bg)' }"
  />
  <text
    v-if="data.relation.parentCardinality"
    class="relation-edge__cardinality"
    :x="sourceCardinalityPoint.x"
    :y="sourceCardinalityPoint.y"
  >
    {{ data.relation.parentCardinality }}
  </text>
  <text
    v-if="data.relation.childCardinality"
    class="relation-edge__cardinality"
    :x="targetCardinalityPoint.x"
    :y="targetCardinalityPoint.y"
  >
    {{ data.relation.childCardinality }}
  </text>
</template>

<style scoped>
.relation-edge__cardinality {
  fill: var(--muted);
  font-size: 10px;
  text-anchor: middle;
  user-select: none;
  dominant-baseline: middle;
}
</style>
