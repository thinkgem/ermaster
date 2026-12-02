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

<!-- ERM 节点：标题和字段以“逻辑名 / 物理名”单行显示，普通字段与整组均可拖拽排序 -->
<script setup lang="ts">
import { computed, ref, shallowRef, onBeforeUnmount, type CSSProperties } from 'vue'
import { Handle, Position, useVueFlow } from '@vue-flow/core'
import { tableEntryRefs, type TableEntryRef } from '../../core/model/editor'
import type { ColumnModel } from '../../core/model/types'
import { useDiagramStore } from '../../stores/diagram'
import type { CanvasNodeData } from './canvas-types.ts'

const props = defineProps<{
  data: CanvasNodeData
  selected: boolean
}>()

const emit = defineEmits<{
  editTable: [tableId: string]
  editNote: [noteId: string]
  editColumn: [target: { ownerId: string; columnId: string; columnGroupId?: string }]
  editGroup: [groupId: string]
  resize: [size: { width: number; height: number }]
  resizeEnd: [size: { width: number; height: number }]
}>()

/** 画布字段块：普通字段占一个块，共享组及其全部字段占一个不可拆分的块 */
interface CanvasEntryBlock {
  key: string
  entry: TableEntryRef
  groupName: string
  columns: ColumnModel[]
}

const store = useDiagramStore()
const { findNode, viewport } = useVueFlow()
const item = computed(() => props.data.item)
const draggingIndex = shallowRef(-1)
const dragOverIndex = shallowRef(-1)
const columnsRef = ref<HTMLElement | null>(null)
const dragStartPos = ref<{ x: number; y: number } | null>(null)
const dragActive = shallowRef(false) // 是否已经真的进入拖拽（移动超过阈值）
const title = computed(() => (item.value.kind === 'note' ? '' : displayNames(item.value)))
const nodeSelected = computed(
  () => props.selected || (store.selection.kind === item.value.kind && store.selection.id === item.value.id),
)

/** pointerdown 在 block 上按下：记录起始位置，等 pointermove 超过阈值才真的进入拖拽 */
function onBlockPointerDown(index: number, event: PointerEvent): void {
  if (item.value.kind !== 'table') return
  event.preventDefault() // 防止选中文字和触发 VueFlow 节点拖拽
  draggingIndex.value = index
  dragOverIndex.value = index
  dragStartPos.value = { x: event.clientX, y: event.clientY }
  dragActive.value = false
  document.addEventListener('pointermove', onGlobalPointerMove)
  document.addEventListener('pointerup', onGlobalPointerUp)
}

/** 全局 pointermove：计算移动距离，超过 5px 才激活拖拽，然后持续更新 dragOverIndex */
function onGlobalPointerMove(event: PointerEvent): void {
  if (draggingIndex.value < 0) return
  // 判断是否真的进入拖拽（移动超过 5px 阈值）
  if (!dragActive.value && dragStartPos.value) {
    const dx = event.clientX - dragStartPos.value.x
    const dy = event.clientY - dragStartPos.value.y
    if (Math.hypot(dx, dy) < 5) return // 还在阈值内，不算拖拽
    dragActive.value = true
  }
  // 激活后才更新高亮位置
  const columns = columnsRef.value
  if (!columns) return
  const rect = columns.getBoundingClientRect()
  const y = event.clientY - rect.top
  if (y < 0) {
    dragOverIndex.value = draggingIndex.value // header/node 外 → 取消
    return
  }
  if (y >= rect.height - 4) {
    dragOverIndex.value = blocks.value.length // 末尾
    return
  }
  const blockEls = columns.children as unknown as HTMLElement[]
  let accumulated = 0
  for (let i = 0; i < blockEls.length; i += 1) {
    const h = blockEls[i].getBoundingClientRect().height
    if (y < accumulated + h / 2) {
      dragOverIndex.value = i
      return
    }
    accumulated += h
  }
  dragOverIndex.value = blocks.value.length
}

/** 全局 pointerup：无论在哪里松手都清理；激活拖拽 + 在 columns 内才执行 drop */
function onGlobalPointerUp(event: PointerEvent): void {
  const sourceIndex = draggingIndex.value
  const targetIndex = dragOverIndex.value
  const wasActive = dragActive.value
  // 无论如何都清理
  cleanupDragListeners()
  draggingIndex.value = -1
  dragOverIndex.value = -1
  dragStartPos.value = null
  dragActive.value = false
  // 只有真的拖了 + 在 columns 内且有效才 drop
  if (!wasActive || sourceIndex < 0 || sourceIndex === targetIndex) return
  const columns = columnsRef.value
  if (columns) {
    const rect = columns.getBoundingClientRect()
    const y = event.clientY - rect.top
    if (y < 0 || y > rect.height) return
  }
  dropEntryWithSource(sourceIndex, targetIndex, event)
}

/** dropEntry 的带 sourceIndex 参数版本 */
function dropEntryWithSource(sourceIndex: number, targetIndex: number, _event: PointerEvent): void {
  if (item.value.kind !== 'table' || sourceIndex < 0 || sourceIndex === targetIndex) return
  const entries = blocks.value.map((block) => block.entry)
  const [entry] = entries.splice(sourceIndex, 1)
  const insertAt =
    targetIndex === blocks.value.length ? entries.length : sourceIndex < targetIndex ? targetIndex - 1 : targetIndex
  entries.splice(insertAt, 0, entry)
  store.reorderTableEntries(item.value.id, entries)
}

function cleanupDragListeners(): void {
  document.removeEventListener('pointermove', onGlobalPointerMove)
  document.removeEventListener('pointerup', onGlobalPointerUp)
}

/** 按原始 columns 顺序构造块，避免展开组后丢失组边界 */
const blocks = computed<CanvasEntryBlock[]>(() => {
  if (item.value.kind === 'note') return []
  if (item.value.kind === 'view') {
    return item.value.columns.map((column, index) => ({
      key: `column:${column.id}:${index}`,
      entry: { kind: 'column', id: column.id },
      groupName: '',
      columns: [column],
    }))
  }

  const table = item.value
  const normalColumns = new Map(
    table.columns.filter((column) => !column.columnGroupId).map((column) => [column.id, column]),
  )
  const groupNames = new Map((store.model?.columnGroups ?? []).map((group) => [group.id, group.groupName]))
  return tableEntryRefs(table).map((entry, index) => {
    if (entry.kind === 'column') {
      const column = normalColumns.get(entry.id)
      return {
        key: `column:${entry.id}:${index}`,
        entry,
        groupName: '',
        columns: column ? [column] : [],
      }
    }
    return {
      key: `group:${entry.id}:${index}`,
      entry,
      groupName: groupNames.get(entry.id) ?? entry.id,
      columns: table.columns.filter((column) => column.columnGroupId === entry.id),
    }
  })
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

/** 四个方向各一个中心 Handle（占位用，RelationEdge 自己算连接点坐标不依赖位置） */
const handles = [
  { id: 'top', position: Position.Top },
  { id: 'right', position: Position.Right },
  { id: 'bottom', position: Position.Bottom },
  { id: 'left', position: Position.Left },
]

/** 名称统一在同一行显示为“逻辑名 / 物理名” */
function displayNames(value: { logicalName: string; physicalName: string }): string {
  if (value.logicalName && value.physicalName) return `${value.logicalName} / ${value.physicalName}`
  return value.logicalName || value.physicalName || '(未命名)'
}

/** 字段行是否被稳定 id 选中 */
function isColumnSelected(column: ColumnModel): boolean {
  return (
    store.selection.kind === 'column' &&
    store.selection.columnId === column.id &&
    store.selection.ownerId === item.value.id &&
    (store.selection.columnGroupId ?? '') === column.columnGroupId
  )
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

/** 双击表头编辑表，双击备注进入备注详情 */
function editNode(): void {
  if (item.value.kind === 'table') emit('editTable', item.value.id)
  else if (item.value.kind === 'note') emit('editNote', item.value.id)
}

/**
 * 右下角拖拽调整节点大小。
 * 目前仅允许 note 手动 resize（table 宽高由内容自适应，resize 手柄已隐藏）。
 */
function startResize(event: PointerEvent): void {
  if (item.value.kind !== 'note') return
  const node = findNode(item.value.id)
  const startWidth = Number(node?.dimensions?.width) || 240
  const startHeight = Number(node?.dimensions?.height) || 80
  const startX = event.clientX
  const startY = event.clientY
  const zoom = viewport.value?.zoom || 1
  const minimumWidth = item.value.kind === 'note' ? 80 : 120
  const minimumHeight = item.value.kind === 'note' ? 40 : 60
  let latest: { width: number; height: number } = { width: startWidth, height: startHeight }

  /** 根据指针位置计算并预览新尺寸 */
  const move = (moveEvent: PointerEvent) => {
    latest = {
      width: Math.max(minimumWidth, Math.round(startWidth + (moveEvent.clientX - startX) / zoom)),
      height: Math.max(minimumHeight, Math.round(startHeight + (moveEvent.clientY - startY) / zoom)),
    }
    emit('resize', latest)
  }

  /** 结束拖拽并提交最终尺寸 */
  const finish = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', finish)
    window.removeEventListener('pointercancel', finish)
    emit('resizeEnd', latest)
  }

  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', finish)
  window.addEventListener('pointercancel', finish)
}

/** 双击普通字段进入字段编辑；双击组字段进入整个共享组管理 */
function editColumn(column: ColumnModel): void {
  if (item.value.kind === 'note') return
  if (column.columnGroupId) {
    emit('editGroup', column.columnGroupId)
    return
  }
  emit('editColumn', {
    ownerId: item.value.id,
    columnId: column.id,
  })
}

/** unmount 时兜底清理监听器 */
onBeforeUnmount(cleanupDragListeners)
</script>

<template>
  <div
    class="diagram-node"
    :class="{ 'diagram-node--selected': nodeSelected, 'diagram-node--note': item.kind === 'note' }"
    :style="nodeStyle"
    @dblclick.stop="editNode"
  >
    <template>
      <!-- 所有节点（含备注）都有四个方向的 source/target Handle，方便关系线与备注对表辅助线找到端点；备注节点的 Handle 用 CSS 隐藏视觉（只有连线逻辑） -->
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

    <div
      v-if="item.kind === 'note'"
      class="diagram-node__note"
      :style="{ fontFamily: item.fontName, fontSize: `${item.fontSize}px` }"
    >
      {{ item.text }}
    </div>
    <template v-else>
      <header class="diagram-node__header" :title="title">
        <span class="diagram-node__title">{{ title }}</span>
      </header>
      <div
        ref="columnsRef"
        class="diagram-node__columns nodrag"
        :class="{
          'diagram-node__columns--over-end':
            dragActive && dragOverIndex === blocks.length && draggingIndex >= 0 && draggingIndex !== blocks.length,
        }"
      >
        <div
          v-for="(block, blockIndex) in blocks"
          :key="block.key"
          class="diagram-node__block"
          :class="{
            'diagram-node__block--group': block.entry.kind === 'group',
            'diagram-node__block--over':
              dragOverIndex === blockIndex && dragActive && draggingIndex >= 0 && draggingIndex !== blockIndex,
          }"
          @pointerdown.stop.prevent="onBlockPointerDown(blockIndex, $event)"
        >
          <div
            v-if="block.entry.kind === 'group'"
            class="diagram-node__group-header"
            :title="store.zh ? '双击管理整个共享组' : 'Double-click to manage the shared group'"
            @click.stop="store.select({ kind: 'columnGroup', id: block.entry.id })"
            @dblclick.stop="emit('editGroup', block.entry.id)"
          >
            <span class="diagram-node__group-icon">GROUP</span>
            <span class="diagram-node__group-name">{{ block.groupName }}</span>
            <span class="diagram-node__group-hint">⋮⋮</span>
          </div>
          <div
            v-for="column in block.columns"
            :key="`${column.columnGroupId || 'table'}:${column.id}`"
            class="diagram-node__column"
            :class="{
              'diagram-node__column--selected': isColumnSelected(column),
              'diagram-node__column--pk': column.primaryKey,
              'diagram-node__column--fk': column.foreignKey,
              'diagram-node__column--referenced': column.referencedByRelationIds.length > 0,
            }"
            :title="`${displayNames(column)} ${column.type}`"
            @click.stop="selectColumn(column)"
            @dblclick.stop="editColumn(column)"
          >
            <span class="diagram-node__flags">
              <span v-if="column.primaryKey" class="diagram-node__flag diagram-node__flag--pk">PK</span>
              <span
                v-else-if="column.referencedByRelationIds.length"
                class="diagram-node__flag diagram-node__flag--referenced"
              >
                RK
              </span>
              <span v-if="column.foreignKey" class="diagram-node__flag diagram-node__flag--fk">FK</span>
              <span v-if="column.notNull" class="diagram-node__flag">NN</span>
              <span v-if="column.uniqueKey" class="diagram-node__flag">U</span>
            </span>
            <span class="diagram-node__names">
              <span class="diagram-node__column-name">{{ column.logicalName || column.physicalName }}</span>
              <span v-if="column.logicalName && column.physicalName" class="diagram-node__column-physical">
                / {{ column.physicalName }}
              </span>
            </span>
            <span class="diagram-node__column-type">{{ column.type }}</span>
          </div>
        </div>
        <div v-if="blocks.length === 0" class="diagram-node__empty">无列</div>
      </div>
    </template>
    <!-- 右下角缩放柄：目前仅允许 note 手动调整，table 宽高由内容自适应 -->
    <div
      v-if="item.kind === 'note'"
      class="diagram-node__resize nodrag"
      :title="store.zh ? '拖动调整备注大小' : 'Drag to resize note'"
      @pointerdown.stop.prevent="startResize"
      @dblclick.stop
    ></div>
  </div>
</template>

<style scoped>
.diagram-node {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--bg);
  color: var(--text);
  box-shadow: 0 1px 3px rgb(0 0 0 / 12%);
  font-size: 10px;
}

.diagram-node--selected {
  border-color: var(--accent);
  box-shadow:
    0 0 0 2px var(--active),
    0 2px 6px rgb(0 0 0 / 18%);
}

.diagram-node--note {
  padding: 8px;
  border-color: color-mix(in srgb, var(--erm-node-color) 70%, #000 30%);
  background: color-mix(in srgb, var(--erm-node-color) 90%, var(--bg));
  color: var(--erm-node-text);
}

.diagram-node--note.diagram-node--selected {
  border-color: var(--accent);
}

/* 右下角缩放柄：默认完全透明隐藏，选中节点时淡入 */
.diagram-node__resize {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 12px;
  height: 12px;
  background: linear-gradient(135deg, transparent 45%, currentcolor 45%, currentcolor 58%, transparent 58%);
  color: var(--muted);
  cursor: nwse-resize;
  opacity: 0;
  transition: opacity 0.15s;
  pointer-events: auto;
}

.diagram-node:hover .diagram-node__resize,
.diagram-node--selected .diagram-node__resize {
  opacity: 0.55;
}

.diagram-node__resize:hover {
  color: var(--accent);
  opacity: 1 !important;
}

.diagram-node__note {
  height: 100%;
  overflow: hidden;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.diagram-node__header {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 6px;
  min-height: 29px;
  box-sizing: border-box;
  padding: 4px 7px;
  overflow: hidden;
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

.diagram-node__columns {
  padding: 2px 0;
}

.diagram-node__block {
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
  touch-action: none;
}

.diagram-node__block--group {
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  background: color-mix(in srgb, var(--panel) 72%, var(--bg));
}

/* 两个 group 相邻时，后面那个的上边框去掉，避免 1px + 1px 叠加变粗 */
.diagram-node__block--group + .diagram-node__block--group {
  border-top-color: transparent;
}

/* group 是最后一个 block（后面没字段了），去掉下边框，视觉干净 */
.diagram-node__columns > .diagram-node__block--group:last-child {
  border-bottom-color: transparent;
}

/* 拖拽插入提示：只在上面显示蓝色横线 */
.diagram-node__block--over {
  border-top: 2px solid var(--accent) !important;
  border-bottom-color: transparent !important;
}

/* 拖到容器末尾（追加）时，在最后显示蓝色横线 */
.diagram-node__columns--over-end::after {
  content: '';
  display: block;
  height: 2px;
  background: var(--accent);
  margin: 2px 8px 0;
  border-radius: 1px;
}

.diagram-node__group-header {
  display: flex;
  align-items: center;
  gap: 5px;
  height: 20px;
  box-sizing: border-box;
  padding: 2px 7px;
  color: var(--accent);
  font-size: 9px;
  font-weight: 600;
}

.diagram-node__group-icon {
  flex: 0 0 auto;
  font-size: 7px;
  letter-spacing: 0.06em;
  opacity: 0.75;
}

.diagram-node__group-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.diagram-node__group-hint {
  margin-left: auto;
  color: var(--muted);
  cursor: grab;
  user-select: none;
}

.diagram-node__column {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  box-sizing: border-box;
  padding: 2px 6px;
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
  flex: 0 0 48px;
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
  flex: 0 0 auto;
  align-items: baseline;
  line-height: 1.15;
  white-space: nowrap;
}

.diagram-node__column-name {
  flex: 0 0 auto;
  font-weight: 500;
  white-space: nowrap;
}

.diagram-node__column-physical {
  flex: 0 0 auto;
  color: var(--muted);
  font-family: var(--mono);
  font-size: 9px;
  white-space: nowrap;
  padding-left: 5px;
}

.diagram-node__column-type {
  flex: 0 0 auto;
  margin-left: auto;
  padding-left: 12px;
  color: var(--muted);
  font-family: var(--mono);
  font-size: 9px;
  white-space: nowrap;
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
