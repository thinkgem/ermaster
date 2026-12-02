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
  <BaseEdge :id="id" :path="path" :interaction-width="0" :style="edgeStyle" />
</template>
