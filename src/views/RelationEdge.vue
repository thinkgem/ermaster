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

/** 关系名显示在 target 端圆圈旁（FK 子表侧），偏移避免盖住基数 */
const labelPoint = computed<Point>(() => {
  // target 端：从 targetX/targetY 往 source 方向退 30px，避开圆圈和基数
  const dx = props.sourceX - props.targetX
  const dy = props.sourceY - props.targetY
  const len = Math.hypot(dx, dy) || 1
  // 沿连线反方向退 32px（一个圆圈 + 基数 + 标签）
  return {
    x: props.targetX + (dx / len) * 32,
    y: props.targetY + (dy / len) * 32 - 4,  // 稍微往上偏一点，更贴近基数 1..n
  }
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
