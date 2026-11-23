<!--
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
-->

<!-- ERM 节点：逻辑名主导，完整显示字段及主键、被引用键和外键 -->
<script setup lang="ts">
import { computed, type CSSProperties } from 'vue'
import { Handle, Position } from '@vue-flow/core'
import type { ColumnModel } from '../core/model/types'
import { useDiagramStore } from '../stores/diagram'
import type { CanvasNodeData } from './canvas-types'

const props = defineProps<{
  data: CanvasNodeData
  selected: boolean
}>()

const emit = defineEmits<{
  editTable: [tableId: string]
  editColumn: [target: { ownerId: string; columnId: string; columnGroupId?: string }]
}>()

const store = useDiagramStore()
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
const nodeSelected = computed(() => props.selected || (
  store.selection.kind === item.value.kind && store.selection.id === item.value.id
))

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

/** 字段行是否被稳定 id 选中 */
function isColumnSelected(column: ColumnModel): boolean {
  return store.selection.kind === 'column'
    && store.selection.columnId === column.id
    && store.selection.ownerId === item.value.id
    && (store.selection.columnGroupId ?? '') === column.columnGroupId
}

/** 单击字段只改变选择，不触发表节点拖动或打开表对话框 */
function selectColumn(column: ColumnModel): void {
  if (item.value.kind === 'note') return
  store.select({
    kind: 'column',
    ownerId: item.value.id,
    columnId: column.id,
    columnGroupId: column.columnGroupId || undefined,
  })
}

/** 双击表头或节点空白编辑表；视图和备注仍使用详情弹窗 */
function editNode(): void {
  if (item.value.kind === 'table') emit('editTable', item.value.id)
}

/** 双击字段进入独立字段编辑弹窗 */
function editColumn(column: ColumnModel): void {
  if (item.value.kind === 'note') return
  emit('editColumn', {
    ownerId: item.value.id,
    columnId: column.id,
    columnGroupId: column.columnGroupId || undefined,
  })
}
</script>

<template>
  <div
    class="diagram-node"
    :class="{ 'diagram-node--selected': nodeSelected, 'diagram-node--note': item.kind === 'note' }"
    :style="nodeStyle"
    @dblclick.stop="editNode"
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
      <div class="diagram-node__columns nodrag">
        <div
          v-for="column in columns"
          :key="`${column.columnGroupId || 'table'}:${column.id}`"
          class="diagram-node__column"
          :class="{
            'diagram-node__column--selected': isColumnSelected(column),
            'diagram-node__column--pk': column.primaryKey,
            'diagram-node__column--fk': column.foreignKey,
            'diagram-node__column--referenced': column.referencedByRelationIds.length > 0,
          }"
          :title="`${column.logicalName} / ${column.physicalName} ${column.type}`"
          @click.stop="selectColumn(column)"
          @dblclick.stop="editColumn(column)"
        >
          <span class="diagram-node__flags">
            <span v-if="column.primaryKey" class="diagram-node__flag diagram-node__flag--pk">PK</span>
            <span v-else-if="column.referencedByRelationIds.length" class="diagram-node__flag diagram-node__flag--referenced">RK</span>
            <span v-if="column.foreignKey" class="diagram-node__flag diagram-node__flag--fk">FK</span>
            <span v-if="column.notNull" class="diagram-node__flag">NN</span>
            <span v-if="column.uniqueKey" class="diagram-node__flag">U</span>
          </span>
          <span class="diagram-node__names">
            <span class="diagram-node__column-name">{{ column.logicalName || column.physicalName }}</span>
            <span v-if="column.logicalName && column.physicalName" class="diagram-node__column-physical">{{ column.physicalName }}</span>
          </span>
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
  min-height: 40px;
  box-sizing: border-box;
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
  height: 27px;
  box-sizing: border-box;
  padding: 2px 7px;
  border-left: 3px solid transparent;
  cursor: default;
  white-space: nowrap;
}

.diagram-node__column:hover {
  background: var(--hover);
}

.diagram-node__column--selected {
  background: var(--active) !important;
  border-left-color: var(--accent);
}

.diagram-node__column--pk {
  background: rgb(242 183 5 / 8%);
}

.diagram-node__column--fk {
  border-left-color: #3b82f6;
}

.diagram-node__column--referenced:not(.diagram-node__column--pk) {
  background: rgb(16 185 129 / 8%);
}

.diagram-node__flags {
  display: flex;
  flex: 0 0 68px;
  gap: 3px;
  font-size: 8px;
  font-weight: 700;
}

.diagram-node__flag {
  color: var(--muted);
}

.diagram-node__flag--pk {
  color: #b45309;
}

.diagram-node__flag--fk {
  color: #2563eb;
}

.diagram-node__flag--referenced {
  color: #059669;
}

.diagram-node__names {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.15;
}

.diagram-node__column-name,
.diagram-node__column-physical {
  overflow: hidden;
  text-overflow: ellipsis;
}

.diagram-node__column-name {
  font-weight: 500;
}

.diagram-node__column-physical {
  color: var(--muted);
  font-family: var(--mono);
  font-size: 9px;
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
