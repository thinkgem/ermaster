/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

/**
 * 模型工作台状态：文档、选中对象、搜索与宿主交互。
 *
 * 文档以保真 XML 树为唯一数据源，投影模型由它派生；
 * 后续编辑操作只修改 XML 树，再重新投影，未建模字段因此不会丢失。
 */
import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import { ErmDocument } from '../core/parser/erm-document'
import { generateDdl } from '../core/dialect/ddl'
import { generateExcel } from '../core/export/excel'
import { generateHtml } from '../core/export/html'
import { generatePng } from '../core/export/png'
import { generateSvg } from '../core/export/svg'
import { ddlFileName, ddlRelativePath, ddlZipFileName } from '../core/export/paths'
import { createZip } from '../core/export/zip'
import { projectDiagram } from '../core/model/projector'
import {
  createColumnGroupElement,
  defaultIndexName,
  ensureChild,
  nextObjectId,
  removeColumnGroup,
  writeColumnDraft,
  writeColumnGroupDraft,
  writeElementField,
  writeNodePositions,
  writeNodeSize,
  writeNoteDraft,
  writeTableDraft,
  writeTableEntryOrder,
  type ColumnDraft,
  type ColumnGroupDraft,
  type ElementFieldOptions,
  type NodePosition,
  type NoteDraft,
  type TableDraft,
  type TableEntryRef,
} from '../core/model/editor'
import {
  writeRelationDraft,
  deleteRelation as applyDeleteRelation,
  type RelationDraft,
} from '../core/model/relation-editor'
import { assignRelationOffsets } from '../core/model/relation-layout'
import {
  createCanvasNode,
  type CanvasNodeKind,
} from '../core/model/node-factory'
import type { DiagramModel } from '../core/model/types'
import {
  toSettingsDraft,
  writeSettingsDraft,
  type ErSettingsDraft,
} from '../core/model/settings'
import type { XmlElement } from '../core/xml/types'
import { createElement, createLeaf, setChildText, childText } from '../core/xml/types'
import { uniqueName } from '../core/model/node-factory'
import { getHost, hostReady, isZhLocale } from '../bridge/host'
import { onFilesDropped, pickTextFiles, saveBinaryFile, saveTextFile } from '../bridge/files'

/** 支持的模型导出格式 */
export type ExportFormat = 'ddl' | 'html' | 'xlsx' | 'svg' | 'png'

/** 多数据库选择：优先宿主 storage，不可用时回退 localStorage；浏览器预览也能跨会话记忆 */
const DDL_DATABASES_STORAGE_KEY = 'erm.export.ddlDatabases'

/** localStorage 安全读写，宿主不可用时兜底 */
function readLocalDdlDatabases(): string[] | null {
  try {
    const raw = localStorage.getItem(DDL_DATABASES_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed.filter((item) => typeof item === 'string')
  } catch { /* localStorage 不可用时忽略 */ }
  return null
}

function writeLocalDdlDatabases(databases: string[]): void {
  try { localStorage.setItem(DDL_DATABASES_STORAGE_KEY, JSON.stringify(databases)) } catch { /* 忽略 */ }
}
let sessionDdlDatabases: string[] | null = null

/** 清理持久化值并保持用户选择顺序 */
function normalizeDdlDatabases(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null
  return [...new Set(value.filter((item): item is string => typeof item === 'string' && item.length > 0))]
}

/** 当前选中的对象类型 */
export type SelectionKind = 'diagram' | 'table' | 'view' | 'note' | 'relation' | 'sequence' | 'word' | 'columnGroup' | 'column'
export type ObjectSelectionKind = Exclude<SelectionKind, 'diagram' | 'column'>

/** 统一的稳定 id 选中项描述；字段额外记录所属表和共享分组 */
export type Selection =
  | { kind: 'diagram' }
  | { kind: ObjectSelectionKind; id: string }
  | { kind: 'column'; ownerId: string; columnId: string; columnGroupId?: string }

/** 一次完整文档命令的前后快照，恢复时重新解析，避免遗漏未建模字段 */
interface HistoryEntry {
  label: string
  before: string
  after: string
  beforeSelection: Selection
  afterSelection: Selection
}

/** 检查选中 id 在最新投影中是否仍存在 */
function selectionExists(model: DiagramModel, selection: Selection): boolean {
  if (selection.kind === 'diagram') return true
  if (selection.kind === 'column') {
    if (selection.columnGroupId) {
      return model.columnGroups.some((group) => group.id === selection.columnGroupId
        && group.columns.some((column) => column.id === selection.columnId))
    }
    return [...model.tables, ...model.views].some((owner) => owner.id === selection.ownerId
      && owner.columns.some((column) => column.id === selection.columnId))
  }
  const collections: Record<ObjectSelectionKind, Array<{ id: string }>> = {
    table: model.tables,
    view: model.views,
    note: model.notes,
    relation: model.relations,
    sequence: model.sequences,
    word: model.words,
    columnGroup: model.columnGroups,
  }
  return collections[selection.kind].some((item) => item.id === selection.id)
}

/** 重投影后恢复有效选择；字段被删除时尽量回退到所属表 */
function normalizeSelection(model: DiagramModel | null, selection: Selection): Selection {
  if (!model || selectionExists(model, selection)) return model ? selection : { kind: 'diagram' }
  if (selection.kind === 'column' && model.tables.some((table) => table.id === selection.ownerId)) {
    return { kind: 'table', id: selection.ownerId }
  }
  return { kind: 'diagram' }
}

/** 删除分类等位置对指定画布节点的引用，避免保存后留下失效成员 */
function removeNodeReferences(root: XmlElement, nodeId: string): void {
  for (let index = root.children.length - 1; index >= 0; index -= 1) {
    const element = root.children[index]
    if (element.name === 'node_element' && element.text?.trim() === nodeId) {
      root.children.splice(index, 1)
      continue
    }
    removeNodeReferences(element, nodeId)
  }
}

/** 模型工作台 store */
export const useDiagramStore = defineStore('diagram', () => {
  const document = ref<ErmDocument | null>(null)
  const model = ref<DiagramModel | null>(null)
  const fileName = ref('')
  const loading = ref(false)
  const error = ref('')
  const keyword = ref('')
  const selection = ref<Selection>({ kind: 'diagram' })
  const hostAvailable = ref(false)
  const status = ref('')
  /** VueFlow 根容器引用，用于 PNG 即见即所得导出（可选，无 DOM 时回退到 model→SVG→PNG） */
  const vueFlowRoot = shallowRef<HTMLElement | null>(null)

  /** 设置 VueFlow DOM 引用，由 DiagramCanvas 在 mounted 时调用 */
  function setVueFlowRoot(el: HTMLElement | null): void {
    vueFlowRoot.value = el
  }

  const zh = computed(() => isZhLocale())
  const database = computed(() => model.value?.database ?? '')
  /** 当前与已保存文本分开记录，撤销回保存点时 dirty 会自动归零 */
  const currentText = shallowRef('')
  const savedText = shallowRef('')
  const dirty = computed(() => currentText.value !== savedText.value)
  const history = shallowRef<HistoryEntry[]>([])
  const historyIndex = shallowRef(-1)
  const canUndo = computed(() => historyIndex.value >= 0)
  const canRedo = computed(() => historyIndex.value < history.value.length - 1)

  /** 关键词过滤后的表 */
  const filteredTables = computed(() => filterByKeyword(model.value?.tables ?? [], keyword.value))
  /** 关键词过滤后的视图 */
  const filteredViews = computed(() => filterByKeyword(model.value?.views ?? [], keyword.value))
  /** 关键词过滤后的词典 */
  const filteredWords = computed(() => filterByKeyword(model.value?.words ?? [], keyword.value))

  /** 加载 .erm 文本 */
  function loadText(name: string, text: string): void {
    loading.value = true
    error.value = ''
    try {
      document.value = ErmDocument.parse(text)
      model.value = projectDiagram(document.value)
      currentText.value = document.value.serialize()
      savedText.value = currentText.value
      history.value = []
      historyIndex.value = -1
      fileName.value = name
      selection.value = { kind: 'diagram' }
      status.value = ''
      getHost()?.setTitle?.(name)
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
      document.value = null
      model.value = null
      currentText.value = ''
      savedText.value = ''
      history.value = []
      historyIndex.value = -1
    } finally {
      loading.value = false
    }
  }

  /** 按稳定 id 选择对象 */
  function select(target: Selection): void {
    selection.value = normalizeSelection(model.value, target)
  }

  /**
   * 执行一个文档命令并记录前后 XML 快照。
   * 若命令中途失败，立即恢复到命令前状态，不留下半次修改。
   */
  function commit(label: string, change: () => boolean): boolean {
    if (!document.value || !model.value) return false
    const before = currentText.value || document.value.serialize()
    const beforeSelection = selection.value
    try {
      if (!change()) return false
      const after = document.value.serialize()
      if (after === before) return false
      model.value = projectDiagram(document.value)
      selection.value = normalizeSelection(model.value, selection.value)
      const entries = history.value.slice(0, historyIndex.value + 1)
      entries.push({
        label,
        before,
        after,
        beforeSelection,
        afterSelection: selection.value,
      })
      // 限制大模型的快照内存占用；保存基线不受历史淘汰影响
      if (entries.length > 50) entries.shift()
      history.value = entries
      historyIndex.value = entries.length - 1
      currentText.value = after
      error.value = ''
      status.value = zh.value ? '有未保存的修改' : 'Unsaved changes'
      return true
    } catch (cause) {
      document.value = ErmDocument.parse(before)
      model.value = projectDiagram(document.value)
      currentText.value = before
      error.value = cause instanceof Error ? cause.message : String(cause)
      return false
    }
  }

  /** 编辑任意领域对象的 source 字段；共享列分组会直接修改全局定义 */
  function editElement(
    element: XmlElement,
    name: string,
    value: string | boolean | number,
    options?: ElementFieldOptions,
  ): boolean {
    return commit(name, () => writeElementField(element, name, value, options))
  }

  /** 给表追加一个新索引（名称 idx_表名_序号、非唯一、无列；标签沿用 ERMaster 的历史拼写 inidex） */
  function addIndex(tableId: string): boolean {
    const target = model.value?.tables.find((item) => item.id === tableId)
    if (!target) return false
    // 默认索引名 idx_表名_序号，表名去掉第一个下划线前的模块前缀，如 js_core_user → core_user
    const indexName = defaultIndexName(
      target.physicalName || target.logicalName,
      target.indexes.map((index) => index.name),
    )
    return commit(zh.value ? '添加索引' : 'Add index', () => {
      const indexesEl = ensureChild(target.source, 'indexes')
      const newIndex = createElement('inidex', [
        createLeaf('full_text', 'false'),
        createLeaf('non_unique', 'true'),
        createLeaf('name', indexName),
        createLeaf('type', ''),
        createLeaf('description', ''),
        createElement('columns', []),
      ])
      newIndex.parent = indexesEl
      indexesEl.children.push(newIndex)
      indexesEl.text = null
      return true
    })
  }

  /** 删除表中指定位置的索引 */
  function removeIndex(tableId: string, indexPosition: number): boolean {
    const target = model.value?.tables.find((item) => item.id === tableId)
    if (!target) return false
    return commit(zh.value ? '删除索引' : 'Delete index', () => {
      const indexesEl = target.source.children.find((child) => child.name === 'indexes')
      if (!indexesEl || indexPosition < 0 || indexPosition >= indexesEl.children.length) return false
      indexesEl.children.splice(indexPosition, 1)
      return true
    })
  }

  /** 深拷贝 XML 子树，用于复制节点 */
  function cloneElement(source: XmlElement, newId?: string): XmlElement {
    const cloned: XmlElement = {
      name: source.name,
      attributes: { ...source.attributes },
      text: source.text,
      children: source.children.map((child) => cloneElement(child)),
    }
    if (newId) cloned.children = cloned.children.map((child) => child.name === 'id' ? { ...child, text: newId } : child)
    for (const child of cloned.children) child.parent = cloned
    return cloned
  }

  /** 复制当前选中的节点（表/视图/备注），偏移位置并追加到画布 */
  function duplicateNode(): { id: string; kind: 'table' | 'view' | 'note' } | null {
    const sel = selection.value
    const m = model.value
    if (!m) return null
    // 找到当前选中的可复制节点
    let target: { kind: 'table' | 'view' | 'note'; source: XmlElement; x: number; y: number; physicalName?: string; logicalName?: string; text?: string } | null = null
    if (sel.kind === 'table') {
      const t = m.tables.find((item) => item.id === sel.id)
      if (t) target = { kind: 'table', source: t.source, x: t.x, y: t.y, physicalName: t.physicalName, logicalName: t.logicalName }
    } else if (sel.kind === 'view') {
      const v = m.views.find((item) => item.id === sel.id)
      if (v) target = { kind: 'view', source: v.source, x: v.x, y: v.y, physicalName: v.physicalName, logicalName: v.logicalName }
    } else if (sel.kind === 'note') {
      const n = m.notes.find((item) => item.id === sel.id)
      if (n) target = { kind: 'note', source: n.source, x: n.x, y: n.y, text: n.text }
    }
    if (!target) return null
    const newId = nextObjectId(m)
    const x = target.x + 40
    const y = target.y + 40
    const physicalNames = [...m.tables, ...m.views].map((t) => t.physicalName)
    const ok = commit(zh.value ? '复制节点' : 'Duplicate node', () => {
      const cloned = cloneElement(target!.source, newId)
      setChildText(cloned, 'x', String(Math.round(x)))
      setChildText(cloned, 'y', String(Math.round(y)))
      if (target!.kind !== 'note') {
        setChildText(cloned, 'physical_name', uniqueName(physicalNames, `${target!.physicalName ?? 'node'}_copy`))
        setChildText(cloned, 'logical_name', `${target!.logicalName ?? ''}${zh.value ? ' 副本' : ' copy'}`)
      } else {
        setChildText(cloned, 'text', `${target!.text ?? ''}${zh.value ? ' (副本)' : ' (copy)'}`)
      }
      const contents = ensureChild(m.source, 'contents')
      cloned.parent = contents
      contents.children.push(cloned)
      return true
    })
    if (!ok) return null
    // 刷新投影并选中新节点
    model.value = projectDiagram(document.value!)
    selection.value = { kind: target.kind, id: newId }
    return { id: newId, kind: target.kind }
  }

  /** 画布级全选：选中所有表、视图、备注（不选字段、关系、词典等） */
  function selectAllNodes(): void {
    const m = model.value
    if (!m) return
    const all = [...m.tables, ...m.views, ...m.notes]
    if (all.length === 0) return
    // 多选：如果已有选中且目标包含它则切换，否则只选第一个
    const firstId = all[0].id
    const firstKind = all[0].kind as 'table' | 'view' | 'note'
    // 用数组表示多选的能力有限（当前 selection 只支持单对象），先选最后一个视觉效果最明显
    selection.value = { kind: firstKind, id: firstId }
  }

  /** 内存剪贴板：保存一个或多个节点的 source 子树副本 */
  let clipboard: { kind: 'table' | 'view' | 'note'; source: XmlElement }[] = []

  /** 把当前选中的节点深拷贝进内存剪贴板 */
  function copyNode(): boolean {
    const sel = selection.value
    const m = model.value
    if (!m) return false
    let node: XmlElement | null = null
    let kind: 'table' | 'view' | 'note' | null = null
    if (sel.kind === 'table') {
      node = m.tables.find((t) => t.id === sel.id)?.source ?? null; kind = 'table'
    } else if (sel.kind === 'view') {
      node = m.views.find((v) => v.id === sel.id)?.source ?? null; kind = 'view'
    } else if (sel.kind === 'note') {
      node = m.notes.find((n) => n.id === sel.id)?.source ?? null; kind = 'note'
    }
    if (!node || !kind) return false
    clipboard = [{ kind, source: cloneElement(node) }]
    return true
  }

  /** 粘贴剪贴板里的节点，偏移 20px 追加到画布并选中 */
  function pasteNode(): { id: string; kind: 'table' | 'view' | 'note' } | null {
    const m = model.value
    if (!m || clipboard.length === 0) return null
    let result: { id: string; kind: 'table' | 'view' | 'note' } | null = null
    commit(zh.value ? '粘贴节点' : 'Paste node', () => {
      const physicalNames = [...m.tables, ...m.views].map((t) => t.physicalName)
      const target = clipboard[0]!
      const newId = nextObjectId(m)
      const cloned = cloneElement(target.source, newId)
      // 偏移位置
      const oldX = Number(childText(target.source, 'x'))
      const oldY = Number(childText(target.source, 'y'))
      setChildText(cloned, 'x', String(Math.round(oldX + 40)))
      setChildText(cloned, 'y', String(Math.round(oldY + 40)))
      // 名称加后缀
      if (target.kind !== 'note') {
        const oldName = childText(target.source, 'physical_name')
        setChildText(cloned, 'physical_name', uniqueName(physicalNames, `${oldName || 'node'}_copy`))
        const oldLogic = childText(target.source, 'logical_name')
        setChildText(cloned, 'logical_name', `${oldLogic || ''}${zh.value ? ' 副本' : ' copy'}`)
      } else {
        const oldText = childText(target.source, 'text')
        setChildText(cloned, 'text', `${oldText || ''}${zh.value ? ' (副本)' : ' (copy)'}`)
      }
      const contents = ensureChild(m.source, 'contents')
      cloned.parent = contents
      contents.children.push(cloned)
      model.value = projectDiagram(document.value!)
      selection.value = { kind: target.kind, id: newId }
      result = { id: newId, kind: target.kind }
      return true
    })
    return result
  }

  /** 检查剪贴板是否有可粘贴内容 */
  function hasClipboard(): boolean {
    return clipboard.length > 0
  }

  /** 最外层表对话框一次提交完整草稿 */
  function saveTable(tableId: string, draft: TableDraft): boolean {
    return commit(zh.value ? '编辑表' : 'Edit table', () => writeTableDraft(model.value!, tableId, draft))
  }

  /** 画布直接编辑已有字段时一次提交字段及词典修改 */
  function saveColumn(ownerId: string, draft: ColumnDraft): boolean {
    return commit(zh.value ? '编辑字段' : 'Edit column', () => writeColumnDraft(model.value!, ownerId, draft))
  }

  /** 独立组管理一次提交组名、字段与组内顺序 */
  function saveColumnGroup(draft: ColumnGroupDraft): boolean {
    return commit(zh.value ? '编辑列分组' : 'Edit column group', () => {
      const changed = writeColumnGroupDraft(model.value!, draft)
      if (changed) selection.value = { kind: 'columnGroup', id: draft.id }
      return changed
    })
  }

  /** 新建全局字段组，保存后选中新组便于继续维护 */
  function createColumnGroup(draft: ColumnGroupDraft): boolean {
    return commit(zh.value ? '新增列分组' : 'Add column group', () => {
      const id = createColumnGroupElement(model.value!, draft)
      selection.value = { kind: 'columnGroup', id }
      return true
    })
  }

  /** 删除全局字段组；被表或视图引用时由核心命令拒绝并提示 */
  function deleteColumnGroup(groupId: string): boolean {
    return commit(zh.value ? '删除列分组' : 'Delete column group', () =>
      removeColumnGroup(model.value!, groupId))
  }

  /** 画布字段拖拽只重排普通字段块和完整组引用块 */
  function reorderTableEntries(tableId: string, entries: TableEntryRef[]): boolean {
    return commit(zh.value ? '调整字段顺序' : 'Reorder columns', () =>
      writeTableEntryOrder(model.value!, tableId, entries))
  }

  /** 新增或编辑关系及其外键，一次保存只产生一条历史 */
  function saveRelation(draft: RelationDraft): boolean {
    return commit(zh.value ? '编辑关系' : 'Edit relation', () => {
      const changed = writeRelationDraft(model.value!, draft)
      if (changed) selection.value = { kind: 'relation', id: draft.id }
      return changed
    })
  }

  /** 删除关系；removeColumns 为 true 时同时删除独占外键字段，否则保留字段转为普通字段 */
  function deleteRelation(relationId: string, removeColumns: boolean): boolean {
    return commit(zh.value ? '删除关系' : 'Delete relation', () => {
      const changed = applyDeleteRelation(model.value!, relationId, removeColumns)
      const sel = selection.value
      if (changed && sel.kind === 'relation' && sel.id === relationId) {
        selection.value = { kind: 'diagram' }
      }
      return changed
    })
  }

  /**
   * 删除表、视图或备注；表按 ERMaster 顺序先删除传入、传出和自引用关系及独占外键。
   * 每条关系删除后重新投影，确保共享外键的剩余引用数量始终基于最新 XML。
   */
  function deleteNode(kind: 'table' | 'view' | 'note', id: string): boolean {
    const current = model.value
    if (!current) return false
    const nodes = kind === 'table' ? current.tables : kind === 'view' ? current.views : current.notes
    const target = nodes.find((item) => item.id === id)
    if (!target) return false
    const relationIds = [...new Set(current.relations
      .filter((relation) => relation.sourceTableId === id || relation.targetTableId === id)
      .map((relation) => relation.id))]
    const labels = zh.value
      ? { table: '删除表', view: '删除视图', note: '删除备注' }
      : { table: 'Delete table', view: 'Delete view', note: 'Delete note' }
    return commit(labels[kind], () => {
      for (const relationId of relationIds) {
        if (!applyDeleteRelation(model.value!, relationId, true)) {
          throw new Error(`关系不存在：${relationId}`)
        }
        model.value = projectDiagram(document.value!)
      }
      const parent = target.source.parent
      const index = parent?.children.indexOf(target.source) ?? -1
      if (!parent || index < 0) throw new Error(`画布节点不存在：${id}`)
      parent.children.splice(index, 1)
      removeNodeReferences(document.value!.root, id)
      return true
    })
  }

  /** 为画布上的关系线重新分配连接点百分比（散开多条线，避免交叉） */
  function assignRelationOffsetsAction(): boolean {
    if (!document.value || !model.value) return false
    return commit(zh.value ? '调整关系线' : 'Layout relations', () => assignRelationOffsets(model.value!))
  }

  /** 为设置弹窗创建独立草稿 */
  function createSettingsDraft(): ErSettingsDraft {
    if (!document.value) throw new Error('尚未打开 ERM 模型')
    return toSettingsDraft(document.value)
  }

  /** 设置弹窗最外层一次提交，撤销一次即可恢复全部设置 */
  function saveSettings(draft: ErSettingsDraft): boolean {
    return commit(zh.value ? 'ERM 设置' : 'ERM settings', () => writeSettingsDraft(model.value!, draft))
  }

  /** 批量移动画布节点；拖动结束只产生一条撤销记录 */
  function moveNodes(positions: NodePosition[]): void {
    if (!model.value) return
    commit(zh.value ? '移动节点' : 'Move nodes', () => writeNodePositions(model.value!, positions) > 0)
  }

  /** 拖拽调整节点大小，尺寸写回 XML 并占用一条历史 */
  function resizeNode(id: string, width: number, height: number): boolean {
    return commit(zh.value ? '调整节点大小' : 'Resize node', () =>
      writeNodeSize(model.value!, { id, width, height }))
  }

  /** 备注详情一次提交文本、颜色和尺寸 */
  function saveNote(noteId: string, draft: NoteDraft): boolean {
    return commit(zh.value ? '编辑备注' : 'Edit note', () => writeNoteDraft(model.value!, noteId, draft))
  }

  /** 在画布坐标处新建表、视图或备注，主题取自当前选中或同类最后一个对象 */
  function createNode(kind: CanvasNodeKind, x: number, y: number): boolean {
    if (!model.value) return false
    const labels = zh.value
      ? { table: ['新表', 'new_table'], view: ['新视图', 'new_view'], note: ['备注', ''] }
      : { table: ['New table', 'new_table'], view: ['New view', 'new_view'], note: ['Note', ''] }
    const [logicalName, physicalName] = labels[kind]
    const label = zh.value
      ? { table: '新建表', view: '新建视图', note: '插入备注' }[kind]
      : { table: 'New table', view: 'New view', note: 'Insert note' }[kind]
    const templateId = selection.value.kind === kind ? selection.value.id : ''
    return commit(label, () => {
      const created = createCanvasNode(model.value!, {
        kind,
        x,
        y,
        templateId,
        physicalName,
        logicalName,
        text: kind === 'note' ? logicalName : '',
      })
      selection.value = { kind: created.kind, id: created.id }
      return true
    })
  }

  /** 用历史快照替换整份文档，并重新建立领域投影 */
  function restoreSnapshot(text: string, target: Selection): void {
    document.value = ErmDocument.parse(text)
    model.value = projectDiagram(document.value)
    currentText.value = text
    selection.value = normalizeSelection(model.value, target)
  }

  /** 撤销上一命令 */
  function undo(): void {
    if (!canUndo.value) return
    const entry = history.value[historyIndex.value]
    restoreSnapshot(entry.before, entry.beforeSelection)
    historyIndex.value -= 1
    status.value = zh.value ? `已撤销：${entry.label}` : `Undid: ${entry.label}`
  }

  /** 重做下一命令 */
  function redo(): void {
    if (!canRedo.value) return
    const entry = history.value[historyIndex.value + 1]
    restoreSnapshot(entry.after, entry.afterSelection)
    historyIndex.value += 1
    status.value = zh.value ? `已重做：${entry.label}` : `Redid: ${entry.label}`
  }

  /** 通过宿主选择文件（无宿主时自动降级为浏览器文件选择框） */
  async function openFiles(): Promise<void> {
    try {
      const files = await pickTextFiles()
      const target = files.find((file) => file.name.toLowerCase().endsWith('.erm')) ?? files[0]
      if (target) loadText(target.name, target.text)
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
    }
  }

  /**
   * 基于内置模板新建模型。
   * 模板来自 fixtures/test.erm，包含完整的词典、表、关系等，
   * 用户可在此基础上修改并另存为自己的模型。
   */
  async function newFromTemplate(): Promise<void> {
    try {
      const response = await fetch(new URL('../../fixtures/test.erm', import.meta.url).href)
      if (!response.ok) throw new Error(`模板文件加载失败：${response.status}`)
      const text = await response.text()
      loadText('untitled.erm', text)
      status.value = zh.value ? '已基于模板新建模型' : 'Created model from template'
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
    }
  }

  /** 保存当前文档 */
  async function save(): Promise<void> {
    if (!document.value) return
    const text = document.value.serialize()
    const saved = await saveTextFile(fileName.value || 'diagram.erm', text, 'application/xml')
    if (saved) {
      currentText.value = text
      savedText.value = text
      status.value = zh.value ? '已保存' : 'Saved'
    }
  }

  /**
   * 导出指定格式；所有格式都另存为新文件，不改变 .erm 的保存基线。
   * HTML/SVG 使用 UTF-8 文本，XLSX/PNG 使用同一宿主二进制分块通道。
   */
  async function exportFile(format: ExportFormat, targetDatabase = ''): Promise<boolean> {
    const currentDocument = document.value
    const diagram = model.value
    if (!currentDocument || !diagram) return false
    const baseName = fileName.value.replace(/\.erm$/i, '') || 'diagram'
    const locale = zh.value ? 'zh-CN' as const : 'en' as const
    error.value = ''
    try {
      let name = ''
      let contentType = ''
      let content: string | Uint8Array = ''
      if (format === 'ddl') {
        name = `${baseName}.sql`
        contentType = 'application/sql;charset=utf-8'
        content = generateDdl(currentDocument, targetDatabase || diagram.database)
      } else if (format === 'html') {
        name = `${baseName}.html`
        contentType = 'text/html;charset=utf-8'
        content = generateHtml(diagram, { title: baseName, locale })
      } else if (format === 'xlsx') {
        name = `${baseName}.xlsx`
        contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        content = generateExcel(diagram, {
          title: baseName,
          locale,
          useLogicalName: toSettingsDraft(currentDocument).excelUseLogicalName,
        })
      } else if (format === 'svg') {
        name = `${baseName}.svg`
        contentType = 'image/svg+xml;charset=utf-8'
        content = generateSvg(diagram)
      } else {
        name = `${baseName}.png`
        contentType = 'image/png'
        content = await generatePng(diagram, { vueFlowRootEl: vueFlowRoot.value ?? undefined })
      }
      const saved = typeof content === 'string'
        ? await saveTextFile(name, content, contentType)
        : await saveBinaryFile(name, content, contentType)
      if (saved) status.value = zh.value ? `已导出 ${name}` : `Exported ${name}`
      return saved
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
      return false
    }
  }

  /** 保留 DDL 专用入口，供已有调用方和回归测试使用 */
  async function exportDdl(targetDatabase: string): Promise<boolean> {
    return exportFile('ddl', targetDatabase)
  }

  /** 读取上次的多数据库选择；优先宿主 storage，再 localStorage，最后会话内存 */
  async function loadDdlDatabases(): Promise<string[] | null> {
    const host = getHost()
    if (host?.storage && host.capabilities.storage !== false) {
      try {
        const saved = normalizeDdlDatabases(await host.storage.get(DDL_DATABASES_STORAGE_KEY))
        if (saved !== null) {
          sessionDdlDatabases = [...saved]
          writeLocalDdlDatabases(saved)
          return saved
        }
      } catch {
        // 宿主存储不可用时继续尝试 localStorage
      }
    }
    const localSaved = readLocalDdlDatabases()
    if (localSaved !== null) {
      sessionDdlDatabases = [...localSaved]
      return [...localSaved]
    }
    return sessionDdlDatabases === null ? null : [...sessionDdlDatabases]
  }

  /** 记住选择顺序；宿主和 localStorage 双写，失败只影响跨会话记忆 */
  async function rememberDdlDatabases(databases: string[]): Promise<void> {
    const normalized = normalizeDdlDatabases(databases) ?? []
    sessionDdlDatabases = [...normalized]
    writeLocalDdlDatabases(normalized)
    const host = getHost()
    if (host?.storage && host.capabilities.storage !== false) {
      try {
        await host.storage.set(DDL_DATABASES_STORAGE_KEY, normalized)
      } catch {
        // 已保留 localStorage 和会话记忆
      }
    }
  }

  /**
   * 按用户选择顺序逐个另存 DDL。
   * 所有文件共用同一份 XML 快照，取消或失败立即停止，且不改变文档保存基线和历史。
   */
  async function exportDdlBatch(targetDatabases: string[]): Promise<boolean> {
    const currentDocument = document.value
    if (!currentDocument) return false
    const targets = normalizeDdlDatabases(targetDatabases) ?? []
    if (targets.length === 0) {
      error.value = zh.value ? '请至少选择一个目标数据库' : 'Select at least one target database'
      return false
    }
    const snapshot = ErmDocument.parse(currentDocument.serialize())
    const baseName = fileName.value.replace(/\.erm$/i, '') || 'diagram'
    error.value = ''
    try {
      // 单个数据库直接输出 SQL，保持与原版单库导出一致
      if (targets.length === 1) {
        const name = ddlFileName(baseName)
        const sql = generateDdl(snapshot, targets[0])
        const saved = await saveTextFile(name, sql, 'application/sql;charset=utf-8')
        status.value = saved
          ? (zh.value ? `已导出 ${name}` : `Exported ${name}`)
          : (zh.value ? `已取消 ${name}` : `Cancelled ${name}`)
        return saved
      }
      // 多数据库打包成一个 zip：宿主连续多次保存会被浏览器拦截而只保留第一个文件，
      // 包内保留 mysql/ai.sql、oracle/ai.sql 等目录结构，解压后与原版 ERMaster 一致
      const entries = targets.map((target) => ({
        name: ddlRelativePath(baseName, target),
        data: new TextEncoder().encode(generateDdl(snapshot, target)),
      }))
      const name = ddlZipFileName(baseName)
      const saved = await saveBinaryFile(name, createZip(entries), 'application/zip')
      status.value = saved
        ? (zh.value
            ? `已导出 ${name}（${targets.length} 个方言）`
            : `Exported ${name} (${targets.length} dialects)`)
        : (zh.value ? `已取消 ${name}` : `Cancelled ${name}`)
      return saved
    } catch (cause) {
      status.value = ''
      error.value = cause instanceof Error ? cause.message : String(cause)
      return false
    }
  }

  /** 初始化宿主与拖放监听 */
  async function initialize(): Promise<void> {
    const host = getHost()
    hostAvailable.value = Boolean(host)
    if (host) await hostReady()
    onFilesDropped((files) => {
      for (const file of files) loadText(file.name, file.text)
    })
    if (!host && typeof window !== 'undefined') {
      // 开发辅助：?sample=core 直接加载 fixtures 下的样本，便于浏览器内调试
      // 仅在 vite dev 下生效，构建产物不包含该逻辑
      if (import.meta.env.DEV) {
        const sample = new URLSearchParams(window.location.search).get('sample')
        if (sample && /^[\w-]+$/.test(sample)) {
          void fetch(`/fixtures/${sample}.erm`)
            .then((response) => {
              if (!response.ok) throw new Error(`样本不存在：${sample}`)
              return response.text()
            })
            .then((text) => loadText(`${sample}.erm`, text))
            .catch((cause) => {
              error.value = cause instanceof Error ? cause.message : String(cause)
            })
        }
      }
      // 浏览器预览模式的 HTML5 拖放降级
      window.addEventListener('dragover', (event) => event.preventDefault())
      window.addEventListener('drop', (event) => {
        event.preventDefault()
        const file = event.dataTransfer?.files?.[0]
        if (!file) return
        void file.text().then((text) => loadText(file.name, text)).catch((cause) => {
          error.value = cause instanceof Error ? cause.message : String(cause)
        })
      })
    }
  }

  return {
    document,
    model,
    fileName,
    loading,
    error,
    keyword,
    selection,
    hostAvailable,
    status,
    vueFlowRoot,
    setVueFlowRoot,
    dirty,
    canUndo,
    canRedo,
    zh,
    database,
    filteredTables,
    filteredViews,
    filteredWords,
    loadText,
    select,
    editElement,
    addIndex,
    removeIndex,
    duplicateNode,
    selectAllNodes,
    copyNode,
    pasteNode,
    hasClipboard,
    saveTable,
    saveColumn,
    reorderTableEntries,
    saveRelation,
    deleteRelation,
    deleteNode,
    assignRelationOffsetsAction,
    createSettingsDraft,
    saveSettings,
    moveNodes,
    resizeNode,
    saveNote,
    saveColumnGroup,
    createColumnGroup,
    deleteColumnGroup,
    createNode,
    undo,
    redo,
    openFiles,
    newFromTemplate,
    save,
    exportFile,
    exportDdl,
    loadDdlDatabases,
    rememberDdlDatabases,
    exportDdlBatch,
    initialize,
  }
})

/** 按物理名/逻辑名过滤 */
function filterByKeyword<T extends { physicalName: string; logicalName: string }>(items: T[], keyword: string): T[] {
  const normalized = keyword.trim().toLowerCase()
  if (!normalized) return items
  return items.filter(
    (item) =>
      item.physicalName.toLowerCase().includes(normalized) ||
      item.logicalName.toLowerCase().includes(normalized),
  )
}
