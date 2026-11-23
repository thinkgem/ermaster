<!--
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
-->

<!-- 关系连线：连接点从中心对称扩散，自己算坐标不依赖 VueFlow Handle -->
<script setup lang="ts">
import { computed } from 'vue'
import { BaseEdge, type EdgeProps } from '@vue-flow/core'
import type { RelationEdgeData } from './canvas-types'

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
    case 'top':    return { x: x + w * offsetPct / 100, y }
    case 'bottom': return { x: x + w * offsetPct / 100, y: y + h }
    case 'left':   return { x,                           y: y + h * offsetPct / 100 }
    case 'right':  return { x: x + w,                    y: y + h * offsetPct / 100 }
  }
}

/** 自己算 source 和 target 连接点，覆盖 VueFlow 给的默认值 */
const sourcePoint = computed<Point>(() => edgePoint(props.sourceNode, props.data.sourceSide, props.data.sourceOffsetPct))
const targetPoint = computed<Point>(() => edgePoint(props.targetNode, props.data.targetSide, props.data.targetOffsetPct))

/** 生成连线经过的全部点，自引用关系的相对折点会展开成三个直角点 */
const points = computed<Point[]>(() => {
  const sp = sourcePoint.value
  const tp = targetPoint.value
  const result: Point[] = [{ x: sp.x, y: sp.y }]
  for (const bendpoint of props.data.relation.bendpoints) {
    if (!bendpoint.relative) {
      result.push({ x: bendpoint.x, y: bendpoint.y })
      continue
    }
    const source = props.sourceNode
    const x = source.computedPosition.x + source.dimensions.width * (1 + bendpoint.x / 100)
    const y = source.computedPosition.y + source.dimensions.height * (1 + bendpoint.y / 100)
    result.push({ x, y: sp.y }, { x, y }, { x: tp.x, y })
  }
  result.push({ x: tp.x, y: tp.y })
  return result
})

const path = computed(() => points.value.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' '))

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
  const cand1X = x + nx * 8, cand1Y = y + ny * 8
  const cand2X = x - nx * 8, cand2Y = y - ny * 8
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
  <text v-if="data.relation.parentCardinality" class="relation-edge__cardinality"
    :x="sourceCardinalityPoint.x" :y="sourceCardinalityPoint.y">
    {{ data.relation.parentCardinality }}
  </text>
  <text v-if="data.relation.childCardinality" class="relation-edge__cardinality"
    :x="targetCardinalityPoint.x" :y="targetCardinalityPoint.y">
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
