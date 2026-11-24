<!--
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
-->

<!-- 备注对表辅助线：从备注（source）到表/视图（target）的直线虚线，不带箭头，视觉为淡灰色细线 -->
<script setup lang="ts">
import { computed } from 'vue'
import { BaseEdge, type EdgeProps } from '@vue-flow/core'

const props = defineProps<EdgeProps>()

/** 从 VueFlow 传入的连接点坐标直接画直线：source → target */
const path = computed(() => `M ${props.sourceX} ${props.sourceY} L ${props.targetX} ${props.targetY}`)

/** 虚线 + 淡灰 + 细 stroke，pointer-events 禁用不拦截交互 */
const edgeStyle = computed(() => ({
  stroke: '#9ca3af',
  strokeWidth: 1.2,
  strokeDasharray: '4 3',
  pointerEvents: 'none',
}))
</script>

<template>
  <BaseEdge
    :id="id"
    :path="path"
    :interaction-width="0"
    :style="edgeStyle"
  />
</template>
