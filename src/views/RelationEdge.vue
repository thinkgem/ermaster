<!--
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
-->

<!-- 关系连线：绝对折点原样还原，相对折点按源节点尺寸展开 -->
<script setup lang="ts">
import { computed } from 'vue'
import { BaseEdge, type EdgeProps } from '@vue-flow/core'
import type { RelationEdgeData } from './canvas-types'

interface Point {
  x: number
  y: number
}

const props = defineProps<EdgeProps<RelationEdgeData>>()

/** 生成连线经过的全部点，自引用关系的相对折点会展开成三个直角点 */
const points = computed<Point[]>(() => {
  const result: Point[] = [{ x: props.sourceX, y: props.sourceY }]
  for (const bendpoint of props.data.relation.bendpoints) {
    if (!bendpoint.relative) {
      result.push({ x: bendpoint.x, y: bendpoint.y })
      continue
    }
    const source = props.sourceNode
    const x = source.computedPosition.x + source.dimensions.width * (1 + bendpoint.x / 100)
    const y = source.computedPosition.y + source.dimensions.height * (1 + bendpoint.y / 100)
    result.push({ x, y: props.sourceY }, { x, y }, { x: props.targetX, y })
  }
  result.push({ x: props.targetX, y: props.targetY })
  return result
})

const path = computed(() => points.value.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' '))

/** 连线方向向量（source → target），用于沿连线推文字远离节点边缘 */
const dir = computed(() => {
  const dx = props.targetX - props.sourceX
  const dy = props.targetY - props.sourceY
  const len = Math.hypot(dx, dy) || 1
  return { dx: dx / len, dy: dy / len }
})

/** 关系名显示在 target 端圆圈旁，沿连线退 48px + 法线偏移，避免被圆圈/基数/节点遮挡 */
const labelPoint = computed<Point>(() => {
  // 沿连线方向从 target 往 source 退 48px
  const x = props.targetX - dir.value.dx * 48
  const y = props.targetY - dir.value.dy * 48
  // 再沿法线方向偏移 8px，避开节点边框（避免 label 被圆角圆圈部分覆盖）
  // 法线：(-dy, dx)，判断哪个方向离节点远
  const sourceNode = props.sourceNode
  const targetNode = props.targetNode
  const nodeCenterX = (sourceNode.computedPosition.x + targetNode.computedPosition.x) / 2
  const nodeCenterY = (sourceNode.computedPosition.y + targetNode.computedPosition.y) / 2
  const nx = -dir.value.dy
  const ny = dir.value.dx
  // 两个候选法线方向，选远离两节点中心的那个
  const cand1X = x + nx * 8
  const cand1Y = y + ny * 8
  const cand2X = x - nx * 8
  const cand2Y = y - ny * 8
  const d1 = Math.hypot(cand1X - nodeCenterX, cand1Y - nodeCenterY)
  const d2 = Math.hypot(cand2X - nodeCenterX, cand2Y - nodeCenterY)
  return d1 >= d2 ? { x: cand1X, y: cand1Y } : { x: cand2X, y: cand2Y }
})

/** source 端基数：沿连线方向推 14px 远离节点，再沿法线推 6px 避开表头 */
const sourceCardinalityPoint = computed<Point>(() => {
  const x = props.sourceX + dir.value.dx * 14
  const y = props.sourceY + dir.value.dy * 14
  // 法线方向：优先上偏（y 负），避开表头
  const nx = -dir.value.dy
  const ny = dir.value.dx
  // 检查 (nx, ny) 和 (-nx, -ny) 哪个让 y 更小（更靠上，避开表头）
  return ny <= 0
    ? { x: x + nx * 6, y: y + ny * 6 }
    : { x: x - nx * 6, y: y - ny * 6 }
})

/** target 端基数：沿连线反方向推 14px 远离节点，再沿法线推 6px 避开表头 */
const targetCardinalityPoint = computed<Point>(() => {
  const x = props.targetX - dir.value.dx * 14
  const y = props.targetY - dir.value.dy * 14
  const nx = -dir.value.dy
  const ny = dir.value.dx
  return ny <= 0
    ? { x: x + nx * 6, y: y + ny * 6 }
    : { x: x - nx * 6, y: y - ny * 6 }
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
