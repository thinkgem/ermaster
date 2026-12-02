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

<!--
  ERM 画布：默认使用 .erm 原始坐标，节点拖动结束时批量回写 XML。
  自动布局是显式操作，在独立 Worker 中运行 ELK，不会在打开文件时重排原图。
-->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue'
import { MarkerType, Panel, VueFlow, useVueFlow, type Edge, type Node } from '@vue-flow/core'
import { Background, BackgroundVariant } from '@vue-flow/background'
import type { ElkNode } from 'elkjs'
import { useDiagramStore } from '../../stores/diagram'
import { tableEntryRefs } from '../../core/model/editor'
import { collectNodeGeoms, computeRelationOffsets, nodeGeomOf } from '../../core/model/relation-layout'
import type { DiagramModel } from '../../core/model/types'
import DiagramNode from './DiagramNode.vue'
import RelationEdge from './RelationEdge.vue'
import NoteRefEdge from './NoteRefEdge.vue'
import type { CanvasItem, CanvasNodeData, RelationEdgeData } from './canvas-types.ts'
import '@vue-flow/core/dist/style.css'
import '@vue-flow/core/dist/theme-default.css'
import '@vue-flow/controls/dist/style.css'

/** 可新建的节点类型 */
export type PlacementKind = 'table' | 'note'

/** autoFit：文件加载后自动适应整图（静态部署 + ?file= 查阅模式使用） */
const props = withDefaults(defineProps<{ autoFit?: boolean }>(), { autoFit: false })

const emit = defineEmits<{
  editTable: [tableId: string]
  editNote: [noteId: string]
  editColumn: [target: { ownerId: string; columnId: string; columnGroupId?: string }]
  editGroup: [groupId: string]
  editRelation: [relationId: string]
  openSettings: []
  placementEnd: []
}>()

/** 放置模式状态；null 表示未激活 */
const placementKind = shallowRef<PlacementKind | null>(null)
/** 虚线框跟随的屏幕坐标（相对 canvas 容器） */
const placementPointer = shallowRef({ x: 0, y: 0 })
/** 放置模式的默认尺寸 */
const placementSize = computed(() => {
  if (placementKind.value === 'note') return { width: 140, height: 56 }
  return { width: 200, height: 48 }
})

const store = useDiagramStore()
const nodes = shallowRef<Node<CanvasNodeData>[]>([])
const layoutBusy = shallowRef(false)
const layoutError = shallowRef('')
/** 本次会话中用户主动调整过尺寸的节点，优先使用 XML 中保存的尺寸 */
const resizedIds = shallowRef(new Set<string>())

/** 按 contents 中的表、视图、备注顺序生成画布条目 */
function canvasItems(model: DiagramModel): { item: CanvasItem; kind: 'table' | 'view' | 'note' }[] {
  return [
    ...model.tables.map((item) => ({ item, kind: 'table' as const })),
    ...model.views.map((item) => ({ item, kind: 'view' as const })),
    ...model.notes.map((item) => ({ item, kind: 'note' as const })),
  ]
}

/** 文本宽度估算：CJK 字符按全宽，ASCII 按给定字宽。 */
function textWidth(text: string, ascii: number, cjk: number): number {
  let w = 0
  for (const ch of text) w += ch.charCodeAt(0) > 255 ? cjk : ascii
  return w
}

/**
 * 估算表节点的最小宽度：按"整行最长内容"计算，
 * 保证逻辑名、物理名、字段类型都完整显示、不出现省略号，同时尽量紧凑不留白。
 * 行结构：border(3) + padding(12) + flags(48) + gap(4) + names + gap(4) + type(含 paddingLeft 8)。
 * 字号依据：.diagram-node 正文 10px（逻辑名中文 10px、ASCII 6px），物理名/类型为 9px mono（5.5px/字符）。
 */
function tableMinWidth(item: CanvasItem): number {
  const cols = (item as { columns?: { logicalName?: string; physicalName?: string; type?: string }[] }).columns ?? []
  let maxRow = 180 // 空表保底宽度
  for (const col of cols) {
    const logical = col.logicalName || col.physicalName || ''
    const physical = col.logicalName && col.physicalName ? ` / ${col.physicalName}` : ''
    const namesW = textWidth(logical, 6, 10) + textWidth(physical, 5.5, 5.5)
    const typeW = col.type ? 8 + textWidth(col.type, 5.5, 5.5) : 0
    const row = 3 + 12 + 48 + 4 + namesW + 4 + typeW
    if (row > maxRow) maxRow = row
  }
  return Math.ceil(maxRow)
}

/**
 * 节点尺寸估算：
 *  - table：忽略模型里的 width/height，完全由内容决定（字段数 + group + 最长物理名）
 *  - note：保留模型 width/height，允许手动 resize
 */
function dimensionsOf(item: CanvasItem): { width: number; height: number } {
  if (item.kind === 'note') {
    const w = item.width > 0 ? item.width : 180
    const h = item.height > 0 ? item.height : 80
    return { width: w, height: h }
  }
  // table / view：宽高完全由内容自适应，不读取/不设置模型里的 width/height
  const groupHeaders = item.kind === 'table' ? tableEntryRefs(item).filter((entry) => entry.kind === 'group').length : 0
  const contentHeight = Math.max(62, 33 + item.columns.length * 22 + groupHeaders * 22)
  const width = tableMinWidth(item)
  return { width, height: contentHeight }
}

/** 将领域模型转换为 Vue Flow 节点，position 直接对应 .erm 的 x/y；
 * 显式递增 style.zIndex 让数组末尾的节点（后创建/粘贴的）在上层渲染。
 * 用 style 而非 position.z，因为 VueFlow 会把 style 直接应用到节点 DOM，
 * 不受内部 computedPosition 缓存/同步时机影响。 */
function createNodes(model: DiagramModel): Node<CanvasNodeData>[] {
  return canvasItems(model).map(({ item, kind }, index) => {
    const dimensions = dimensionsOf(item)
    return {
      id: item.id,
      type: 'diagram',
      position: { x: item.x, y: item.y },
      width: dimensions.width,
      height: dimensions.height,
      // 尺寸写进 style：VueFlow 直接把 style 应用到节点 DOM，
      // 拖拽备注时更新 style.width/height 即可实时调整，无需等松开鼠标
      style: { zIndex: 10 + index, width: `${dimensions.width}px`, height: `${dimensions.height}px` },
      data: { item, kind },
      connectable: false,
      deletable: false,
      ariaLabel: item.kind === 'note' ? item.text : `${item.physicalName} ${item.logicalName}`,
    }
  })
}

/** 根据两节点相对位置选择最近的四向连接点（已弃用，改用 core/model/relation-layout.ts 的边界框版本） */

/**
 * 关系从父表指向子表。
 * 用 computeRelationOffsets 纯函数根据当前节点位置自动散开多条线，
 * 全局单一排序保证两端顺序一致 → 无交叉。
 * 另外：如果备注设置了 referencedTableId，追加一条从备注到该表的辅助虚线。
 */
const edges = computed<Edge<RelationEdgeData>[] | Edge[]>(() => {
  const model = store.model
  if (!model) return []

  // 计算每条关系的散开位置（纯函数，不修改任何状态）
  const geomNodes = collectNodeGeoms(model, { resizedIds: resizedIds.value })
  const offsets = computeRelationOffsets(model.relations, geomNodes)

  const result: Edge<RelationEdgeData>[] = []
  for (const relation of model.relations) {
    const off = offsets.get(relation.id)
    if (!off) continue
    result.push({
      id: relation.id,
      type: 'relation',
      source: relation.sourceTableId,
      target: relation.targetTableId,
      // Handle id 对应 DiagramNode 的 4 个固定方向占位（RelationEdge 自己算坐标）
      sourceHandle: `source-${off.sourceSide}`,
      targetHandle: `target-${off.targetSide}`,
      data: {
        relation,
        sourceSide: off.sourceSide,
        targetSide: off.targetSide,
        sourceOffsetPct: off.sourceOffsetPct,
        targetOffsetPct: off.targetOffsetPct,
      },
      markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
      updatable: false,
      deletable: false,
    })
  }

  // 备注对表辅助虚线
  for (const note of model.notes) {
    if (!note.referencedTableId) continue
    // 表/视图不存在时跳过
    if (!findNode(note.referencedTableId)) continue
    result.push({
      id: `note-ref-${note.id}`,
      type: 'note-ref',
      source: note.id,
      target: note.referencedTableId,
      // 让 VueFlow 自动找最近侧的 Handle，我们不画箭头
      sourceHandle: 'source-right',
      targetHandle: 'target-left',
      markerEnd: undefined,
      updatable: false,
      deletable: false,
      focusable: false,
      selectable: false,
    })
  }

  return result
})

const {
  fitBounds,
  setViewport,
  findNode,
  getNodes,
  viewport,
  onNodeDragStop,
  onNodeClick,
  onEdgeClick,
  onEdgeDoubleClick,
  onPaneClick,
} = useVueFlow()

/** 防抖标记：程序主动 setViewport 时，忽略后续 selection 变化触发的再次聚焦 */
let skipSelectionCenterUntil = 0

/** 选中变化时，若节点不在可视区域则平移画布让它居中。
 * 画布自己点选节点也会触发 selection，此时如果已经在可视区域就不动。
 * 程序主动 setViewport 后 400ms 内跳过，避免刚适配完又被拉走。 */
watch(
  () => store.selection,
  async (sel) => {
    if (Date.now() < skipSelectionCenterUntil) return
    if (!store.model) return
    if (!sel || !('id' in sel)) return
    if (sel.kind === 'columnGroup' || sel.kind === 'relation') return
    if (sel.kind === 'word' || sel.kind === 'sequence') return // 词典、序列不在画布上
    const node = findNode(sel.id)
    if (!node) return
    await nextTick()
    const vp = viewport.value
    if (!vp) return
    // 把节点中心换算到屏幕坐标
    const vx = (node.computedPosition.x + node.dimensions.width / 2) * vp.zoom + vp.x
    const vy = (node.computedPosition.y + node.dimensions.height / 2) * vp.zoom + vp.y
    const padding = 80
    const canvasEl = document.querySelector('.vue-flow') as HTMLElement | null
    if (!canvasEl) return
    const canvasW = canvasEl.clientWidth
    const canvasH = canvasEl.clientHeight
    const centerX = canvasW / 2
    const centerY = canvasH / 2
    // 如果节点中心已经在视口内且离中心不远（30% 视口），不动
    if (
      vx > padding &&
      vx < canvasW - padding &&
      vy > padding &&
      vy < canvasH - padding &&
      Math.abs(vx - centerX) < canvasW * 0.3 &&
      Math.abs(vy - centerY) < canvasH * 0.3
    ) {
      return
    }
    // 目标：把节点中心移到视口中心
    const newVpX = centerX - (node.computedPosition.x + node.dimensions.width / 2) * vp.zoom
    const newVpY = centerY - (node.computedPosition.y + node.dimensions.height / 2) * vp.zoom
    skipSelectionCenterUntil = Date.now() + 400
    setViewport({ x: newVpX, y: newVpY, zoom: vp.zoom }, { duration: 220 })
  },
)

watch(
  () => store.model,
  (model) => {
    nodes.value = model ? createNodes(model) : []
  },
  { immediate: true },
)

// 每份文件默认从 100% 开始；静态文件查阅模式改为适应整图，打开即可看全
watch(
  () => store.fileName,
  async () => {
    resizedIds.value = new Set()
    await nextTick()
    if (props.autoFit) {
      await fitEntireDiagram(0)
      return
    }
    await setViewport({ x: 0, y: 0, zoom: 1 })
  },
)

/** 拖动缩放时即时更新节点尺寸，保证边框和连线随指针变化 */
function previewResize(id: string, size: { width: number; height: number }): void {
  nodes.value = nodes.value.map((node) =>
    node.id === id
      ? Object.assign({}, node, {
          width: size.width,
          height: size.height,
          style: { ...node.style, width: `${size.width}px`, height: `${size.height}px` },
        })
      : node,
  )
}

/** 缩放结束时记录节点并一次写回 XML，整次拖拽只占一条历史 */
function commitResize(id: string, size: { width: number; height: number }): void {
  resizedIds.value = new Set([...resizedIds.value, id])
  store.resizeNode(id, size.width, size.height)
}

/** 直接按模型几何信息适配整图，不依赖节点 ResizeObserver 的完成时机 */
async function fitEntireDiagram(duration = 0): Promise<void> {
  await nextTick()
  const model = store.model
  if (!model) return
  const items = canvasItems(model)
  if (items.length === 0) return
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const { item } of items) {
    const dimensions = dimensionsOf(item)
    minX = Math.min(minX, item.x)
    minY = Math.min(minY, item.y)
    maxX = Math.max(maxX, item.x + dimensions.width)
    maxY = Math.max(maxY, item.y + dimensions.height)
  }
  await fitBounds({ x: minX, y: minY, width: maxX - minX, height: maxY - minY }, { padding: 0.06, duration })
}

onNodeDragStop(({ nodes: draggedNodes }) => {
  store.moveNodes(draggedNodes.map((node) => ({ id: node.id, x: node.position.x, y: node.position.y })))
})

onNodeClick(({ node }) => {
  const data = node.data as CanvasNodeData
  store.select({ kind: data.kind, id: data.item.id })
})

onEdgeClick(({ edge }) => {
  if (store.model?.relations.some((relation) => relation.id === edge.id)) {
    store.select({ kind: 'relation', id: edge.id })
  }
})

/** 双击关系线进入关系编辑，不再落入空白画布设置 */
onEdgeDoubleClick(({ edge }) => {
  if (store.model?.relations.some((relation) => relation.id === edge.id)) {
    store.select({ kind: 'relation', id: edge.id })
    emit('editRelation', edge.id)
  }
})

onPaneClick(() => store.select({ kind: 'diagram' }))

/** 只响应空白画布双击，节点、关系、工具面板的双击不进入设置 */
function handleCanvasDoubleClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  if (!target?.closest('.vue-flow')) return
  if (target.closest('.vue-flow__node, .vue-flow__edge, .vue-flow__panel, .vue-flow__controls')) return
  emit('openSettings')
}

/** 自动布局前的确认对话框；用户取消则不执行 */
function confirmAutoLayout(): boolean {
  return window.confirm(
    store.zh
      ? '确定要重新自动布局吗？\n所有表和视图的位置会被重新排列，备注保持原位。'
      : 'Auto layout will reposition all tables and views. Notes stay in place. Continue?',
  )
}

/** 简单的 N 列网格布局，用于没有关系时的整齐排列 */
function gridLayout(
  gridNodes: { id: string; width: number; height: number }[],
  cols: number,
  startX = 40,
  startY = 40,
  gapX = 80,
  gapY = 80,
) {
  const result: { id: string; x: number; y: number }[] = []
  let rowHeight = 0
  gridNodes.forEach((node, idx) => {
    const col = idx % cols
    const row = Math.floor(idx / cols)
    if (col === 0) rowHeight = 0
    result.push({
      id: node.id,
      x: startX + col * (Math.max(...gridNodes.map((n) => n.width)) + gapX),
      y: startY + row * (Math.max(...gridNodes.map((n) => n.height)) + gapY),
    })
    rowHeight = Math.max(rowHeight, node.height)
  })
  return result
}

/** 在 Worker 中执行 ELK 分层布局；备注不参与布局，保持原位 */
async function autoLayout(): Promise<void> {
  const model = store.model
  if (!model || layoutBusy.value) return
  if (!confirmAutoLayout()) return
  // 只布局表和视图，备注保持原位
  const layoutItems = canvasItems(model).filter(({ kind }) => kind !== 'note')
  if (layoutItems.length === 0) return
  layoutBusy.value = true
  layoutError.value = ''
  const worker = new Worker(new URL('./elk.worker.ts', import.meta.url), { type: 'module' })
  try {
    const hasRelations = model.relations.some((r) =>
      layoutItems.some(({ item }) => item.id === r.sourceTableId || item.id === r.targetTableId),
    )
    const layoutChildren = layoutItems.map(({ item }) => ({
      id: item.id,
      width: dimensionsOf(item).width,
      height: dimensionsOf(item).height,
    }))
    let positions: { id: string; x: number; y: number }[] = []
    if (!hasRelations || layoutChildren.length <= 1) {
      // 没有关系或只有一个节点时，用 4 列网格
      positions = gridLayout(layoutChildren, 4)
    } else {
      // 按关系依赖分层布局
      const graph: ElkNode = {
        id: 'erm-root',
        layoutOptions: {
          'elk.algorithm': 'layered',
          'elk.direction': 'DOWN',
          'elk.spacing.nodeNode': '50',
          'elk.layered.spacing.nodeNodeBetweenLayers': '90',
          'elk.padding': '[top=40,left=40,bottom=40,right=40]',
        },
        children: layoutChildren,
        edges: model.relations
          .filter(
            (r) =>
              layoutItems.some(({ item }) => item.id === r.sourceTableId) &&
              layoutItems.some(({ item }) => item.id === r.targetTableId),
          )
          .map((relation) => ({
            id: relation.id,
            sources: [relation.sourceTableId],
            targets: [relation.targetTableId],
          })),
      }
      const result = await new Promise<ElkNode>((resolve, reject) => {
        worker.addEventListener(
          'message',
          (event: MessageEvent<{ result?: ElkNode; error?: string }>) => {
            if (event.data.result) resolve(event.data.result)
            else reject(new Error(event.data.error || 'ELK 未返回布局结果'))
          },
          { once: true },
        )
        worker.addEventListener('error', (event) => reject(new Error(event.message || 'ELK Worker 启动失败')), {
          once: true,
        })
        // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Worker.postMessage 不接受 targetOrigin
        worker.postMessage(graph)
      })
      positions = (result.children ?? []).map((node) => ({ id: node.id, x: node.x ?? 0, y: node.y ?? 0 }))
    }
    store.moveNodes(positions)
    // 布局后重新分配关系线连接点，避免多条线交叉
    store.assignRelationOffsetsAction()
    await fitEntireDiagram(200)
  } catch (cause) {
    layoutError.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    worker.terminate()
    layoutBusy.value = false
  }
}

/** 画布 DOM 引用，用于计算相对坐标 */
const canvasEl = shallowRef<HTMLDivElement | null>(null)

/**
 * 把屏幕相对 overlay 的坐标转换为 ERMaster 画布坐标。
 * VueFlow viewport 包含 transform x/y 和 zoom，公式：canvas = (screen - vp.x) / vp.zoom
 */
function screenToCanvas(screenX: number, screenY: number): { x: number; y: number } {
  const vp = viewport.value
  return {
    x: (screenX - vp.x) / vp.zoom,
    y: (screenY - vp.y) / vp.zoom,
  }
}

/** 启动放置模式，调用方传入要新建的节点类型 */
function startPlacement(kind: PlacementKind): void {
  placementKind.value = kind
}

/** 取消放置模式 */
function cancelPlacement(): void {
  if (!placementKind.value) return
  placementKind.value = null
  emit('placementEnd')
}

/** ESC 键取消放置 */
function handlePlacementKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && placementKind.value) {
    cancelPlacement()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handlePlacementKeydown)
  // 静态查阅模式：画布可能在文件名赋值之后才挂载，fileName 的 watch 不会触发，
  // 这里等一帧画布尺寸就绪后补一次适应整图
  if (props.autoFit && store.model) {
    requestAnimationFrame(() => {
      void fitEntireDiagram(0)
    })
  }
  // 把 VueFlow 根容器传给 store，用于 SVG/PNG 导出统一矢量路径
  const vueFlowEl = canvasEl.value?.querySelector('.vue-flow') as HTMLElement | null
  store.setVueFlowRoot(vueFlowEl)
  // 把 VueFlow 当前节点实际几何挂给 store，导出时用它覆盖 model 计算值（不改变画布缩放）
  store.canvasNodeOverridesAction = () => {
    const result: Record<string, { x: number; y: number; width: number; height: number }> = {}
    for (const node of getNodes.value) {
      result[node.id] = {
        x: node.computedPosition.x,
        y: node.computedPosition.y,
        width: node.dimensions.width,
        height: node.dimensions.height,
      }
    }
    return result
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handlePlacementKeydown)
  store.setVueFlowRoot(null)
  store.canvasNodeOverridesAction = null
})

/** 放置 overlay 的 pointerdown：在画布上确认放置位置 */
function handlePlacementPointerdown(event: PointerEvent): void {
  if (!placementKind.value) return
  event.stopPropagation()
  const rect = canvasEl.value?.getBoundingClientRect()
  if (!rect) return
  const screenX = event.clientX - rect.left
  const screenY = event.clientY - rect.top
  const { x, y } = screenToCanvas(screenX, screenY)
  store.createNode(placementKind.value, x, y)
  cancelPlacement()
}

/** 放置 overlay 的 pointermove：更新虚线框位置 */
function handlePlacementPointermove(event: PointerEvent): void {
  if (!placementKind.value) return
  const rect = canvasEl.value?.getBoundingClientRect()
  if (!rect) return
  placementPointer.value = {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  }
}

defineExpose({ startPlacement, cancelPlacement })
</script>

<template>
  <div ref="canvasEl" class="diagram-canvas" @dblclick.capture="handleCanvasDoubleClick">
    <VueFlow
      v-model:nodes="nodes"
      :edges="edges"
      :min-zoom="0.05"
      :max-zoom="2.5"
      :default-viewport="{ x: 0, y: 0, zoom: 1 }"
      :zoom-on-double-click="false"
      :only-render-visible-elements="true"
      :nodes-connectable="false"
      :edges-updatable="false"
      :delete-key-code="null"
      :multi-selection-key-code="['Meta', 'Control']"
    >
      <Background :variant="BackgroundVariant.Dots" :gap="20" :size="1" />
      <!-- 左下角画布操作：自动布局、适应整图、100%，显示当前缩放比例 -->
      <Panel position="bottom-left" class="diagram-canvas__panel">
        <button
          class="diagram-canvas__btn"
          type="button"
          :disabled="layoutBusy"
          :title="layoutBusy ? (store.zh ? '自动布局中…' : 'Laying out…') : store.zh ? '自动布局' : 'Auto layout'"
          @click="autoLayout"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.6" />
            <rect x="14" y="3" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.6" />
            <rect x="3" y="14" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.6" />
            <rect x="14" y="14" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.6" />
          </svg>
        </button>
        <button
          class="diagram-canvas__btn"
          type="button"
          :title="store.zh ? '适应整图' : 'Fit diagram'"
          @click="fitEntireDiagram(200)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M4 9V5a1 1 0 0 1 1-1h4M20 9V5a1 1 0 0 0-1-1h-4M4 15v4a1 1 0 0 0 1 1h4M20 15v4a1 1 0 0 1-1 1h-4"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <button class="diagram-canvas__btn" type="button" title="100%" @click="setViewport({ x: 0, y: 0, zoom: 1 })">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <span class="diagram-canvas__zoom" :title="store.zh ? '当前缩放比例' : 'Current zoom'">
          {{ Math.round((viewport?.zoom ?? 1) * 100) }}%
        </span>
      </Panel>
      <Panel position="bottom-right" class="diagram-canvas__hint muted">
        {{
          store.zh
            ? '拖动节点移动 · 双击节点编辑 · 双击画布打开设置 · jeesite.com'
            : 'Drag nodes to move · double-click node to edit · double-click canvas for settings · jeesite.com'
        }}
      </Panel>
      <template #node-diagram="nodeProps">
        <DiagramNode
          v-bind="nodeProps"
          @edit-table="emit('editTable', $event)"
          @edit-note="emit('editNote', $event)"
          @edit-column="emit('editColumn', $event)"
          @edit-group="emit('editGroup', $event)"
          @resize="previewResize(nodeProps.id, $event)"
          @resize-end="commitResize(nodeProps.id, $event)"
        />
      </template>
      <template #edge-relation="edgeProps">
        <RelationEdge v-bind="edgeProps" />
      </template>
      <!-- 备注对表辅助虚线：NoteRefEdge 组件，淡灰色细线无箭头 -->
      <template #edge-note-ref="edgeProps">
        <NoteRefEdge v-bind="edgeProps" />
      </template>
    </VueFlow>
    <!-- 放置模式覆盖层：虚线框跟随指针，点击确认位置，ESC 取消 -->
    <div
      v-if="placementKind"
      class="diagram-canvas__placement"
      @pointerdown="handlePlacementPointerdown"
      @pointermove="handlePlacementPointermove"
    >
      <div
        class="diagram-canvas__placement-box"
        :style="{
          left: `${placementPointer.x}px`,
          top: `${placementPointer.y}px`,
          width: `${placementSize.width}px`,
          height: `${placementSize.height}px`,
        }"
      >
        <span class="diagram-canvas__placement-label">
          {{ placementKind === 'table' ? (store.zh ? '新建表' : 'New table') : store.zh ? '插入备注' : 'Insert note' }}
        </span>
      </div>
      <div class="diagram-canvas__placement-hint muted">
        {{ store.zh ? '点击放置，ESC 取消' : 'Click to place, ESC to cancel' }}
      </div>
    </div>
    <div v-if="layoutError" class="diagram-canvas__error">{{ layoutError }}</div>
  </div>
</template>

<style scoped>
.diagram-canvas {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
  background: var(--bg);
}

.diagram-canvas__panel {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 8px;
  padding: 4px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--panel);
  box-shadow: 0 1px 4px rgb(0 0 0 / 8%);
  font-size: 11px;
}

/** 画布操作图标按钮 */
.diagram-canvas__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--text);
  cursor: pointer;
  transition:
    background 0.12s,
    color 0.12s;
}

.diagram-canvas__btn svg {
  width: 16px;
  height: 16px;
  pointer-events: none;
}

.diagram-canvas__btn:hover:not(:disabled) {
  background: var(--hover, rgb(128 128 128 / 10%));
  color: var(--accent);
}

.diagram-canvas__btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

/** 当前缩放比例 */
.diagram-canvas__zoom {
  min-width: 40px;
  padding: 0 6px;
  border-left: 1px solid var(--border);
  border-right: 1px solid var(--border);
  color: var(--muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

/** 表/关系统计 */
.diagram-canvas__stats {
  padding: 0 6px;
  font-size: 10px;
}

.diagram-canvas__hint {
  margin: 8px;
  padding: 3px 6px;
  border-radius: 3px;
  background: var(--panel);
  font-size: 10px;
  pointer-events: none;
}

.diagram-canvas__error {
  position: absolute;
  right: 12px;
  top: 12px;
  max-width: 45%;
  padding: 8px 10px;
  border-radius: 4px;
  background: var(--danger-bg);
  color: var(--danger);
  font-size: 12px;
}

:deep(.vue-flow__node) {
  font-family: inherit;
}

:deep(.vue-flow__edge-text) {
  fill: var(--text);
  font-size: 10px;
}

/** 放置模式覆盖层：拦截所有鼠标事件，显示虚线框预览 */
.diagram-canvas__placement {
  position: absolute;
  inset: 0;
  z-index: 10;
  cursor: crosshair;
  background: rgb(var(--bg-rgb, 255 255 255) / 20%);
}

.diagram-canvas__placement-box {
  position: absolute;
  border: 2px dashed var(--accent);
  border-radius: 4px;
  background: rgb(var(--accent-rgb, 64 128 255) / 10%);
  pointer-events: none;
  display: flex;
  align-items: center;
  justify-content: center;
}

.diagram-canvas__placement-label {
  font-size: 12px;
  color: var(--accent);
  user-select: none;
}

.diagram-canvas__placement-hint {
  position: absolute;
  bottom: 8px;
  left: 50%;
  transform: translateX(-50%);
  padding: 3px 8px;
  border-radius: 3px;
  background: var(--panel);
  font-size: 10px;
  pointer-events: none;
}
</style>
