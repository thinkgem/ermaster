<!--
  ERM 画布：默认使用 .erm 原始坐标，节点拖动结束时批量回写 XML。
  自动布局是显式操作，在独立 Worker 中运行 ELK，不会在打开文件时重排原图。
-->
<script setup lang="ts">
import { computed, nextTick, shallowRef, watch } from 'vue'
import {
  MarkerType,
  Panel,
  VueFlow,
  useVueFlow,
  type Edge,
  type Node,
} from '@vue-flow/core'
import { Background, BackgroundVariant } from '@vue-flow/background'
import { Controls } from '@vue-flow/controls'
import type { ElkNode } from 'elkjs'
import { useDiagramStore } from '../stores/diagram'
import type { DiagramModel } from '../core/model/types'
import DiagramNode from './DiagramNode.vue'
import RelationEdge from './RelationEdge.vue'
import type { CanvasItem, CanvasNodeData, RelationEdgeData } from './canvas-types'
import '@vue-flow/core/dist/style.css'
import '@vue-flow/core/dist/theme-default.css'
import '@vue-flow/controls/dist/style.css'

const store = useDiagramStore()
const nodes = shallowRef<Node<CanvasNodeData>[]>([])
const layoutBusy = shallowRef(false)
const layoutError = shallowRef('')

/** 按 contents 中的表、视图、备注顺序生成画布条目 */
function canvasItems(model: DiagramModel): { item: CanvasItem; kind: 'table' | 'view' | 'note'; index: number }[] {
  return [
    ...model.tables.map((item, index) => ({ item, kind: 'table' as const, index })),
    ...model.views.map((item, index) => ({ item, kind: 'view' as const, index })),
    ...model.notes.map((item, index) => ({ item, kind: 'note' as const, index })),
  ]
}

/** 原文件尺寸有效时原样使用；缺失尺寸仅作为异常文件的显示兜底 */
function dimensionsOf(item: CanvasItem): { width: number; height: number } {
  const defaultHeight = item.kind === 'note' ? 80 : Math.max(52, 36 + item.columns.length * 17)
  return {
    width: item.width > 0 ? item.width : item.kind === 'note' ? 180 : 240,
    height: item.height > 0 ? item.height : defaultHeight,
  }
}

/** 将领域模型转换为 Vue Flow 节点，position 直接对应 .erm 的 x/y */
function createNodes(model: DiagramModel): Node<CanvasNodeData>[] {
  return canvasItems(model).map(({ item, kind, index }) => {
    const dimensions = dimensionsOf(item)
    return {
      id: item.id,
      type: 'diagram',
      position: { x: item.x, y: item.y },
      width: dimensions.width,
      height: dimensions.height,
      data: { item, kind, index },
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

/** 关系从子表（外键侧）指向父表；折点数据由自定义边读取 */
const edges = computed<Edge<RelationEdgeData>[]>(() => {
  const model = store.model
  if (!model) return []
  const items = new Map(canvasItems(model).map(({ item }) => [item.id, item]))
  const result: Edge<RelationEdgeData>[] = []
  for (const relation of model.relations) {
    const source = items.get(relation.sourceTableId)
    const target = items.get(relation.targetTableId)
    if (!source || !target) continue
    const sides = source.id === target.id ? { source: 'right' as Side, target: 'bottom' as Side } : sideBetween(source, target)
    result.push({
      id: relation.id,
      type: 'relation',
      source: source.id,
      target: target.id,
      sourceHandle: `source-${sides.source}`,
      targetHandle: `target-${sides.target}`,
      data: { relation },
      markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
      updatable: false,
      deletable: false,
    })
  }
  return result
})

watch(
  () => store.model,
  (model) => {
    nodes.value = model ? createNodes(model) : []
  },
  { immediate: true },
)

// 打开另一份文件时重新适配整张图；节点拖动不会触发该操作
watch(
  () => store.fileName,
  async () => {
    await fitEntireDiagram()
  },
)

const { fitBounds, onNodeDragStop, onNodeClick, onEdgeClick, onPaneClick } = useVueFlow()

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
  store.select(data.kind, data.index)
})

onEdgeClick(({ edge }) => {
  const index = store.model?.relations.findIndex((relation) => relation.id === edge.id) ?? -1
  if (index >= 0) store.select('relation', index)
})

onPaneClick(() => store.select('diagram', 0))

/** 在 Worker 中执行 ELK，并一次性回写全部节点坐标 */
async function autoLayout(): Promise<void> {
  const model = store.model
  if (!model || layoutBusy.value) return
  layoutBusy.value = true
  layoutError.value = ''
  const worker = new Worker(new URL('./elk.worker.ts', import.meta.url), { type: 'module' })
  try {
    const graph: ElkNode = {
      id: 'erm-root',
      layoutOptions: {
        'elk.algorithm': 'layered',
        'elk.direction': 'RIGHT',
        'elk.spacing.nodeNode': '60',
        'elk.layered.spacing.nodeNodeBetweenLayers': '100',
        'elk.padding': '[top=40,left=40,bottom=40,right=40]',
      },
      children: canvasItems(model).map(({ item }) => ({
        id: item.id,
        width: dimensionsOf(item).width,
        height: dimensionsOf(item).height,
      })),
      edges: model.relations.map((relation) => ({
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
    store.moveNodes((result.children ?? []).map((node) => ({ id: node.id, x: node.x ?? 0, y: node.y ?? 0 })))
    await fitEntireDiagram(200)
  } catch (cause) {
    layoutError.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    worker.terminate()
    layoutBusy.value = false
  }
}
</script>

<template>
  <div class="diagram-canvas">
    <VueFlow
      v-model:nodes="nodes"
      :edges="edges"
      :min-zoom="0.05"
      :max-zoom="2.5"
      :fit-view-on-init="true"
      :fit-view-on-init-options="{ padding: 0.06, maxZoom: 1 }"
      :only-render-visible-elements="true"
      :nodes-connectable="false"
      :edges-updatable="false"
      :delete-key-code="null"
      :multi-selection-key-code="['Meta', 'Control']"
    >
      <Background :variant="BackgroundVariant.Dots" :gap="20" :size="1" />
      <Controls :show-interactive="false" />
      <Panel position="top-left" class="diagram-canvas__panel">
        <button class="button" type="button" :disabled="layoutBusy" @click="autoLayout">
          {{ layoutBusy ? (store.zh ? '布局中…' : 'Laying out…') : (store.zh ? '自动布局' : 'Auto layout') }}
        </button>
        <span class="muted">
          {{ store.model?.tables.length ?? 0 }} {{ store.zh ? '表' : 'tables' }} ·
          {{ store.model?.relations.length ?? 0 }} {{ store.zh ? '关系' : 'relations' }}
        </span>
      </Panel>
      <Panel position="bottom-right" class="diagram-canvas__hint muted">
        {{ store.zh ? '拖动节点调整坐标 · 滚轮缩放 · 另存为写回 .erm' : 'Drag nodes · Scroll to zoom · Save as .erm' }}
      </Panel>
      <template #node-diagram="nodeProps">
        <DiagramNode v-bind="nodeProps" />
      </template>
      <template #edge-relation="edgeProps">
        <RelationEdge v-bind="edgeProps" />
      </template>
    </VueFlow>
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
  gap: 10px;
  padding: 6px;
  border: 1px solid var(--border);
  border-radius: 5px;
  background: var(--panel);
  box-shadow: 0 1px 4px rgb(0 0 0 / 8%);
  font-size: 11px;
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

:deep(.vue-flow__controls) {
  box-shadow: 0 1px 4px rgb(0 0 0 / 10%);
}

:deep(.vue-flow__controls-button) {
  border-bottom-color: var(--border);
  background: var(--panel);
  color: var(--text);
  fill: currentcolor;
}
</style>
