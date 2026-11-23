<!--
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
-->

<!--
  ERM 画布：默认使用 .erm 原始坐标，节点拖动结束时批量回写 XML。
  自动布局是显式操作，在独立 Worker 中运行 ELK，不会在打开文件时重排原图。
-->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue'
import {
  MarkerType,
  Panel,
  VueFlow,
  useVueFlow,
  type Edge,
  type Node,
} from '@vue-flow/core'
import { Background, BackgroundVariant } from '@vue-flow/background'
import type { ElkNode } from 'elkjs'
import { useDiagramStore } from '../stores/diagram'
import { tableEntryRefs } from '../core/model/editor'
import type { DiagramModel } from '../core/model/types'
import DiagramNode from './DiagramNode.vue'
import RelationEdge from './RelationEdge.vue'
import type { CanvasItem, CanvasNodeData, RelationEdgeData } from './canvas-types'
import '@vue-flow/core/dist/style.css'
import '@vue-flow/core/dist/theme-default.css'
import '@vue-flow/controls/dist/style.css'

/** 可新建的节点类型 */
export type PlacementKind = 'table' | 'note'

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
  if (placementKind.value === 'note') return { width: 180, height: 80 }
  return { width: 320, height: 62 }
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

/** 保留原图位置；表宽适度收紧，高度按单行字段和完整组块计算 */
function dimensionsOf(item: CanvasItem): { width: number; height: number } {
  const groupHeaders = item.kind === 'table'
    ? tableEntryRefs(item).filter((entry) => entry.kind === 'group').length
    : 0
  // 表节点高度 = 表头(29) + columns 容器 padding(4) + 所有字段行 × 22 + 每个 group 块 22px（header 20 + 上下边框 2）
  // 之前只算了 groupHeaders * 20，漏了 group 的 border-top/bottom 共 2px，导致有 group 时最后一行被裁 2px/每个 group
  const contentHeight = item.kind === 'note'
    ? 80
    : Math.max(62, 33 + item.columns.length * 22 + groupHeaders * 22)
  const originalWidth = item.width > 0 ? item.width : item.kind === 'note' ? 180 : 240
  const width = item.kind === 'table' && !resizedIds.value.has(item.id)
    ? Math.min(originalWidth, 320)
    : originalWidth
  return {
    width,
    height: item.kind === 'note'
      ? (item.height > 0 ? item.height : contentHeight)
      : Math.max(item.height, contentHeight),
  }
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
      style: { zIndex: 10 + index },
      data: { item, kind },
      connectable: false,
      deletable: false,
      ariaLabel: item.kind === 'note' ? item.text : `${item.physicalName} ${item.logicalName}`,
    }
  })
}

type Side = 'top' | 'right' | 'bottom' | 'left'

/** 根据两节点相对位置选择最近的四向连接点 */
function sideBetween(source: CanvasItem, target: CanvasItem): { source: Side; target: Side } {
  const sourceDimensions = dimensionsOf(source)
  const targetDimensions = dimensionsOf(target)
  const dx = target.x + targetDimensions.width / 2 - source.x - sourceDimensions.width / 2
  const dy = target.y + targetDimensions.height / 2 - source.y - sourceDimensions.height / 2
  if (Math.abs(dx) > Math.abs(dy)) {
    return dx >= 0 ? { source: 'right', target: 'left' } : { source: 'left', target: 'right' }
  }
  return dy >= 0 ? { source: 'bottom', target: 'top' } : { source: 'top', target: 'bottom' }
}

/** 关系从父表指向子表。连接点从中心向两边对称扩散（N 条线 → 50 + (k-(N-1)/2)*step），
 *  source 端按 target 节点位置排序，target 端按 source 节点位置排序，保证线条不交叉。 */
const edges = computed<Edge<RelationEdgeData>[]>(() => {
  const model = store.model
  if (!model) return []
  const items = new Map(canvasItems(model).map(({ item }) => [item.id, item]))
  // 1. 收集所有边，计算每条边的 source/target side
  type RawEdge = {
    sourceId: string; targetId: string;
    sideSource: Side; sideTarget: Side;
    relation: typeof model.relations[number];
    sourceX: number; sourceY: number; targetX: number; targetY: number
  }
  const raw: RawEdge[] = []
  for (const relation of model.relations) {
    const source = items.get(relation.sourceTableId)
    const target = items.get(relation.targetTableId)
    if (!source || !target) continue
    const sides = source.id === target.id ? { source: 'right' as Side, target: 'bottom' as Side } : sideBetween(source, target)
    raw.push({
      sourceId: source.id, targetId: target.id,
      sideSource: sides.source, sideTarget: sides.target,
      relation,
      sourceX: source.x + (dimensionsOf(source).width / 2),
      sourceY: source.y + (dimensionsOf(source).height / 2),
      targetX: target.x + (dimensionsOf(target).width / 2),
      targetY: target.y + (dimensionsOf(target).height / 2),
    })
  }

  // 2. 按 (nodeId, side) 分组，每组按节点在该方向上的坐标排序
  function groupAndSort(
    edges: RawEdge[],
    kind: 'source' | 'target',
  ): Map<string, { edge: RawEdge; key: string }[]> {
    const groups = new Map<string, { edge: RawEdge; key: string }[]>()
    for (const edge of edges) {
      const nodeId = kind === 'source' ? edge.sourceId : edge.targetId
      const side = kind === 'source' ? edge.sideSource : edge.sideTarget
      const oppNodeId = kind === 'source' ? edge.targetId : edge.sourceId
      const key = `${nodeId}|${side}`
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push({ edge, key: oppNodeId })
    }
    // 排序：水平方向（top/bottom）按对方 Y 坐标，垂直方向（left/right）按对方 X 坐标
    for (const list of groups.values()) {
      list.sort((a, b) => {
        const side = kind === 'source' ? a.edge.sideSource : a.edge.sideTarget
        const aPos = kind === 'source'
          ? (side === 'top' || side === 'bottom' ? a.edge.targetY : a.edge.targetX)
          : (side === 'top' || side === 'bottom' ? a.edge.sourceY : a.edge.sourceX)
        const bPos = kind === 'source'
          ? (side === 'top' || side === 'bottom' ? b.edge.targetY : b.edge.targetX)
          : (side === 'top' || side === 'bottom' ? b.edge.sourceY : b.edge.sourceX)
        return aPos - bPos
      })
    }
    return groups
  }

  const sourceGroups = groupAndSort(raw, 'source')
  const targetGroups = groupAndSort(raw, 'target')

  // 3. 为每条边计算 sourceOffsetPct 和 targetOffsetPct（中心对称扩散）
  function centeredPct(k: number, N: number): number {
    if (N <= 1) return 50
    const step = 100 / (N + 1)
    return 50 + (k - (N - 1) / 2) * step
  }

  // 先建索引 Map：edgeKey → { sIdx, sN, tIdx, tN }
  const sIndex = new Map<string, { idx: number; N: number }>()
  for (const [key, list] of sourceGroups) {
    const N = list.length
    list.forEach((item, i) => {
      sIndex.set(`${item.edge.relation.id}|source`, { idx: i, N })
    })
  }
  const tIndex = new Map<string, { idx: number; N: number }>()
  for (const [key, list] of targetGroups) {
    const N = list.length
    list.forEach((item, i) => {
      tIndex.set(`${item.edge.relation.id}|target`, { idx: i, N })
    })
  }

  const result: Edge<RelationEdgeData>[] = []
  for (const edge of raw) {
    const sInfo = sIndex.get(`${edge.relation.id}|source`)!
    const tInfo = tIndex.get(`${edge.relation.id}|target`)!
    const sourceOffsetPct = centeredPct(sInfo.idx, sInfo.N)
    const targetOffsetPct = centeredPct(tInfo.idx, tInfo.N)
    result.push({
      id: edge.relation.id,
      type: 'relation',
      source: edge.sourceId,
      target: edge.targetId,
      // Handle id 对应 DiagramNode 的 4 个固定方向占位（RelationEdge 自己算坐标）
      sourceHandle: `source-${edge.sideSource}`,
      targetHandle: `target-${edge.sideTarget}`,
      data: {
        relation: edge.relation,
        sourceSide: edge.sideSource,
        targetSide: edge.sideTarget,
        sourceOffsetPct,
        targetOffsetPct,
      },
      markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
      updatable: false,
      deletable: false,
    })
  }
  return result
})

const {
  fitBounds,
  setViewport,
  findNode,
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
    if (sel.kind === 'word' || sel.kind === 'sequence') return  // 词典、序列不在画布上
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
    if (vx > padding && vx < canvasW - padding && vy > padding && vy < canvasH - padding
      && Math.abs(vx - centerX) < canvasW * 0.3 && Math.abs(vy - centerY) < canvasH * 0.3) {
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

// 每份文件都从 100% 开始；适配整图只由用户显式触发
watch(
  () => store.fileName,
  async () => {
    resizedIds.value = new Set()
    await nextTick()
    await setViewport({ x: 0, y: 0, zoom: 1 })
  },
)

/** 拖动缩放时即时更新节点尺寸，保证边框和连线随指针变化 */
function previewResize(id: string, size: { width: number; height: number }): void {
  nodes.value = nodes.value.map((node) => node.id === id
    ? { ...node, width: size.width, height: size.height }
    : node)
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
  await fitBounds(
    { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
    { padding: 0.06, duration },
  )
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
  return window.confirm(store.zh
    ? '确定要重新自动布局吗？\n所有表和视图的位置会被重新排列，备注保持原位。'
    : 'Auto layout will reposition all tables and views. Notes stay in place. Continue?')
}

/** 简单的 N 列网格布局，用于没有关系时的整齐排列 */
function gridLayout(nodes: { id: string; width: number; height: number }[], cols: number, startX = 40, startY = 40, gapX = 80, gapY = 80) {
  const result: { id: string; x: number; y: number }[] = []
  let rowHeight = 0
  nodes.forEach((node, idx) => {
    const col = idx % cols
    const row = Math.floor(idx / cols)
    if (col === 0) rowHeight = 0
    result.push({
      id: node.id,
      x: startX + col * (Math.max(...nodes.map((n) => n.width)) + gapX),
      y: startY + row * (Math.max(...nodes.map((n) => n.height)) + gapY),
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
          .filter((r) => layoutItems.some(({ item }) => item.id === r.sourceTableId)
            && layoutItems.some(({ item }) => item.id === r.targetTableId))
          .map((relation) => ({
            id: relation.id,
            sources: [relation.sourceTableId],
            targets: [relation.targetTableId],
          })),
      }
      const result = await new Promise<ElkNode>((resolve, reject) => {
        worker.onmessage = (event: MessageEvent<{ result?: ElkNode; error?: string }>) => {
          if (event.data.result) resolve(event.data.result)
          else reject(new Error(event.data.error || 'ELK 未返回布局结果'))
        }
        worker.onerror = (event) => reject(new Error(event.message || 'ELK Worker 启动失败'))
        worker.postMessage(graph)
      })
      positions = (result.children ?? []).map((node) => ({ id: node.id, x: node.x ?? 0, y: node.y ?? 0 }))
    }
    store.moveNodes(positions)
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
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handlePlacementKeydown)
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
          :title="layoutBusy ? (store.zh ? '自动布局中…' : 'Laying out…') : (store.zh ? '自动布局' : 'Auto layout')"
          @click="autoLayout"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="14" y="3" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="3" y="14" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="14" y="14" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>
        </button>
        <button
          class="diagram-canvas__btn"
          type="button"
          :title="store.zh ? '适应整图' : 'Fit diagram'"
          @click="fitEntireDiagram(200)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V5a1 1 0 0 1 1-1h4M20 9V5a1 1 0 0 0-1-1h-4M4 15v4a1 1 0 0 0 1 1h4M20 15v4a1 1 0 0 1-1 1h-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <button
          class="diagram-canvas__btn"
          type="button"
          title="100%"
          @click="setViewport({ x: 0, y: 0, zoom: 1 })"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <span class="diagram-canvas__zoom" :title="store.zh ? '当前缩放比例' : 'Current zoom'">
          {{ Math.round((viewport?.zoom ?? 1) * 100) }}%
        </span>
      </Panel>
      <Panel position="bottom-right" class="diagram-canvas__hint muted">
        {{ store.zh ? '拖动节点移动 · 鼠标悬停右下角可拖拽调整大小 · 双击节点编辑 · 双击画布打开设置' : 'Drag nodes to move · hover bottom-right to resize · double-click node to edit · double-click canvas for settings' }}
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
          left: `${placementPointer.x - placementSize.width / 2}px`,
          top: `${placementPointer.y - placementSize.height / 2}px`,
          width: `${placementSize.width}px`,
          height: `${placementSize.height}px`,
        }"
      >
        <span class="diagram-canvas__placement-label">
          {{ placementKind === 'table' ? (store.zh ? '新建表' : 'New table') : (store.zh ? '插入备注' : 'Insert note') }}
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
  transition: background 0.12s, color 0.12s;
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
