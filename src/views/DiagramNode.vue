<!-- ERM 节点：按原文件的颜色和尺寸显示表、视图或备注 -->
<script setup lang="ts">
import { computed, type CSSProperties } from 'vue'
import { Handle, Position } from '@vue-flow/core'
import type { CanvasNodeData } from './canvas-types'

const props = defineProps<{
  data: CanvasNodeData
  selected: boolean
}>()

const item = computed(() => props.data.item)
const columns = computed(() => (item.value.kind === 'note' ? [] : item.value.columns))
const title = computed(() => {
  if (item.value.kind === 'note') return ''
  return item.value.logicalName || item.value.physicalName || '(未命名)'
})
const subtitle = computed(() => {
  if (item.value.kind === 'note') return ''
  return item.value.logicalName && item.value.physicalName ? item.value.physicalName : ''
})

/** 表头使用 .erm 中保存的 RGB 颜色，并自动选择可读的文字颜色 */
const nodeStyle = computed<CSSProperties>(() => {
  const { r, g, b } = item.value.color
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return {
    '--erm-node-color': `rgb(${r}, ${g}, ${b})`,
    '--erm-node-text': luminance > 165 ? '#1f2329' : '#ffffff',
  } as CSSProperties
})

const handles = [
  { id: 'top', position: Position.Top },
  { id: 'right', position: Position.Right },
  { id: 'bottom', position: Position.Bottom },
  { id: 'left', position: Position.Left },
] as const

/** 列的主键/外键标记 */
function columnFlags(column: { primaryKey: boolean; foreignKey: boolean }): string {
  return [column.primaryKey ? 'PK' : '', column.foreignKey ? 'FK' : ''].filter(Boolean).join(',')
}
</script>

<template>
  <div
    class="diagram-node"
    :class="{ 'diagram-node--selected': selected, 'diagram-node--note': item.kind === 'note' }"
    :style="nodeStyle"
  >
    <template v-if="item.kind !== 'note'">
      <Handle
        v-for="handle in handles"
        :id="`source-${handle.id}`"
        :key="`source-${handle.id}`"
        class="diagram-node__handle"
        type="source"
        :position="handle.position"
      />
      <Handle
        v-for="handle in handles"
        :id="`target-${handle.id}`"
        :key="`target-${handle.id}`"
        class="diagram-node__handle"
        type="target"
        :position="handle.position"
      />
    </template>

    <div v-if="item.kind === 'note'" class="diagram-node__note">{{ item.text }}</div>
    <template v-else>
      <header class="diagram-node__header">
        <span class="diagram-node__kind">{{ item.kind === 'view' ? 'VIEW' : 'TABLE' }}</span>
        <span class="diagram-node__title" :title="subtitle">{{ title }}</span>
        <span v-if="subtitle" class="diagram-node__subtitle">{{ subtitle }}</span>
      </header>
      <div class="diagram-node__columns">
        <div
          v-for="(column, index) in columns"
          :key="`${column.id}-${index}`"
          class="diagram-node__column"
          :title="`${column.physicalName} ${column.type}`"
        >
          <span class="diagram-node__flags">{{ columnFlags(column) }}</span>
          <span class="diagram-node__column-name">{{ column.physicalName || column.logicalName }}</span>
          <span class="diagram-node__column-type">{{ column.type }}</span>
        </div>
        <div v-if="columns.length === 0" class="diagram-node__empty">无列</div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.diagram-node {
  width: 100%;
  height: 100%;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 3px;
  background: var(--bg);
  color: var(--text);
  box-shadow: 0 1px 3px rgb(0 0 0 / 12%);
  font-size: 11px;
}

.diagram-node--selected {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--active), 0 2px 6px rgb(0 0 0 / 18%);
}

.diagram-node--note {
  padding: 8px;
  border-color: #d7bd55;
  background: #fffbd9;
  color: #403b24;
}

.diagram-node__note {
  height: 100%;
  overflow: hidden;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.diagram-node__header {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 6px;
  min-height: 30px;
  padding: 5px 7px;
  background: var(--erm-node-color);
  color: var(--erm-node-text);
}

.diagram-node__kind {
  flex: 0 0 auto;
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 0.06em;
  opacity: 0.72;
}

.diagram-node__title {
  min-width: 0;
  overflow: hidden;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.diagram-node__subtitle {
  flex: 1 0 100%;
  overflow: hidden;
  font-family: var(--mono);
  font-size: 10px;
  opacity: 0.8;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.diagram-node__columns {
  padding: 2px 0;
}

.diagram-node__column {
  display: flex;
  align-items: center;
  gap: 5px;
  height: 17px;
  padding: 1px 7px;
  white-space: nowrap;
}

.diagram-node__flags {
  flex: 0 0 22px;
  color: var(--accent);
  font-size: 8px;
  font-weight: 700;
}

.diagram-node__column-name {
  min-width: 0;
  overflow: hidden;
  font-family: var(--mono);
  text-overflow: ellipsis;
}

.diagram-node__column-type {
  margin-left: auto;
  overflow: hidden;
  color: var(--muted);
  font-family: var(--mono);
  font-size: 9px;
  text-overflow: ellipsis;
}

.diagram-node__empty {
  padding: 8px;
  color: var(--muted);
  text-align: center;
}

.diagram-node__handle {
  width: 1px;
  height: 1px;
  min-height: 0;
  border: 0;
  opacity: 0;
  pointer-events: none;
}
</style>
