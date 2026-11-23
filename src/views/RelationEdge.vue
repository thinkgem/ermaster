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

/** 沿折线法线方向把 label 推离折线约一个网格（16px），避免被节点/基数遮挡 */
const labelPoint = computed<Point>(() => {
  const values = points.value
  const lengths = values.slice(1).map((point, index) => Math.hypot(point.x - values[index].x, point.y - values[index].y))
  const half = lengths.reduce((sum, length) => sum + length, 0) / 2
  let traversed = 0
  for (let index = 0; index < lengths.length; index += 1) {
    const next = traversed + lengths[index]
    if (next >= half && lengths[index] > 0) {
      const rate = (half - traversed) / lengths[index]
      const midX = values[index].x + (values[index + 1].x - values[index].x) * rate
      const midY = values[index].y + (values[index + 1].y - values[index].y) * rate
      // 取相邻两点连线的法线方向，推出去 14px 让文字远离折线
      const dx = values[index + 1].x - values[index].x
      const dy = values[index + 1].y - values[index].y
      const len = Math.hypot(dx, dy) || 1
      const nx = -dy / len
      const ny = dx / len
      return { x: midX + nx * 14, y: midY + ny * 14 }
    }
    traversed = next
  }
  return { x: (props.sourceX + props.targetX) / 2, y: (props.sourceY + props.targetY) / 2 }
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
  <text v-if="data.relation.parentCardinality" class="relation-edge__cardinality" :x="sourceX" :y="sourceY - 8">
    {{ data.relation.parentCardinality }}
  </text>
  <text v-if="data.relation.childCardinality" class="relation-edge__cardinality" :x="targetX" :y="targetY - 8">
    {{ data.relation.childCardinality }}
  </text>
</template>

<style scoped>
.relation-edge__cardinality {
  fill: var(--muted);
  font-size: 10px;
  text-anchor: middle;
  user-select: none;
}
</style>
