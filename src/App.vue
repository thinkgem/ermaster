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
  插件主界面：顶部工具栏 + 纯画布；对象树、详情及专用编辑器均使用弹窗。
  沙箱内没有父页面 DOM 与文件系统，所有文件操作通过 src/bridge 的宿主桥接完成。
-->
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { useDiagramStore, type Selection } from './stores/diagram'
import {
  toColumnDraft,
  toColumnGroupDraft,
  type ColumnDraft,
  type ColumnGroupDraft,
  type NoteDraft,
  type TableDraft,
} from './core/model/editor'
import type { RelationDraft } from './core/model/relation-editor'
import type { ColumnModel } from './core/model/types'
import type { ErSettingsDraft } from './core/model/settings'
import { getHost } from './bridge/host'
import ObjectTree from './views/panels/ObjectTree.vue'
import DetailPanel from './views/panels/DetailPanel.vue'
import DiagramCanvas from './views/canvas/DiagramCanvas.vue'
import type { PlacementKind } from './views/canvas/DiagramCanvas.vue'
import ExportPanel from './views/panels/ExportPanel.vue'
import AppDialog from './views/dialog/AppDialog.vue'
import TableDialog from './views/dialog/TableDialog.vue'
import ColumnDialog from './views/dialog/ColumnDialog.vue'
import RelationDialog from './views/dialog/RelationDialog.vue'
import GroupDialog from './views/dialog/GroupDialog.vue'
import ColumnGroupManagerDialog from './views/dialog/ColumnGroupManagerDialog.vue'
import NoteDialog from './views/dialog/NoteDialog.vue'
import SettingsDialog from './views/dialog/SettingsDialog.vue'
import HelpDialog from './views/dialog/HelpDialog.vue'
import AppToolbar from './views/layout/AppToolbar.vue'
import ProjectPanel from './views/panels/ProjectPanel.vue'
import EmptyState from './views/layout/EmptyState.vue'
import ProjectFilePreviewDialog from './views/dialog/ProjectFilePreviewDialog.vue'

/** 画布组件引用，用于调用 startPlacement / cancelPlacement */
const diagramCanvasRef = ref<InstanceType<typeof DiagramCanvas> | null>(null)

/** 当前放置模式激活的节点类型 */
const placementActive = shallowRef<PlacementKind | null>(null)

/**
 * 静态部署模式：无宿主且通过 ?file= 参数直接打开服务器上的 .erm 文件。
 * 该模式定位为只读查阅，默认折叠对象树并在文件加载后适应整图。
 */
const staticFileMode =
  !getHost() && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('file')

/** 左侧对象树侧边栏状态；静态文件模式默认折叠，把画布留给整图 */
const sidebarVisible = shallowRef(!staticFileMode)
const sidebarWidth = shallowRef(240)

/** 开始拖拽调整侧边栏宽度 */
function startResizeSidebar(event: MouseEvent): void {
  event.preventDefault()
  const startX = event.clientX
  const startWidth = sidebarWidth.value
  function onMove(moveEvent: MouseEvent): void {
    const delta = moveEvent.clientX - startX
    sidebarWidth.value = Math.max(160, Math.min(480, startWidth + delta))
  }
  function onUp(): void {
    document.removeEventListener('mousemove', onMove)
    document.removeEventListener('mouseup', onUp)
  }
  document.addEventListener('mousemove', onMove)
  document.addEventListener('mouseup', onUp)
}

/** 启动放置模式（新建表/视图/备注） */
function startPlacement(kind: PlacementKind): void {
  placementActive.value = kind
  diagramCanvasRef.value?.startPlacement(kind)
}

/** 取消放置模式 */
function cancelPlacement(): void {
  placementActive.value = null
  diagramCanvasRef.value?.cancelPlacement()
}

/** 根组件只协调弹窗种类和稳定 id，具体草稿由对应弹窗持有 */
type ActiveDialog =
  | { kind: 'help' | 'tree' | 'details' | 'columnGroups' }
  | { kind: 'settings'; tab?: 'canvas' | 'database' | 'advanced' | 'export' }
  | { kind: 'table'; tableId: string }
  | { kind: 'column'; ownerId: string; columnId: string; columnGroupId?: string }
  | { kind: 'relation'; relationId: string; sourceTableId?: string }
  | { kind: 'columnGroup'; groupId: string }
  | { kind: 'note'; noteId: string }
  | { kind: 'saveProjectAs' | 'createProjectFile' }

const store = useDiagramStore()
const activeDialog = shallowRef<ActiveDialog | null>(null)
const showExport = shallowRef(false)

// ── 工程模式对话框状态 ────────────────────────────────────────────────────
const saveProjectAsPath = ref('')
const createProjectFileName = ref('')
/** 另存为对话框：默认把文件名填进输入 */
function openSaveProjectAsDialog(): void {
  saveProjectAsPath.value = store.projectPath || store.fileName
  activeDialog.value = { kind: 'saveProjectAs' }
}
async function submitSaveProjectAs(): Promise<void> {
  const path = saveProjectAsPath.value.trim()
  if (!path || !path.endsWith('.erm')) {
    store.error = store.zh ? '请输入有效工程内路径（以 .erm 结尾）' : 'Enter a valid project path ending with .erm'
    return
  }
  const ok = await store.saveProjectAs(path)
  if (ok) activeDialog.value = null
}
/** 新建文件对话框：校验 .erm 后缀 */
function openCreateProjectFileDialog(): void {
  createProjectFileName.value = 'untitled.erm'
  store.cancelCreateOverwrite()
  activeDialog.value = { kind: 'createProjectFile' }
}
/**
 * 工具栏加号：工程模式下新建工程文件（内容基于 template.erm），
 * 否则按原行为基于内置模板新建一个未命名模型。
 */
function handleNewFileClick(): void {
  if (store.isProjectMode) {
    openCreateProjectFileDialog()
    return
  }
  void store.newFromTemplate()
}
async function submitCreateProjectFile(): Promise<void> {
  const path = createProjectFileName.value.trim()
  if (!path || !path.endsWith('.erm')) {
    store.error = store.zh ? '请输入有效文件名（以 .erm 结尾）' : 'Enter a valid filename ending with .erm'
    return
  }
  const ok = await store.createProjectFile(path)
  if (ok) activeDialog.value = null
}

/** 确认覆盖已存在的工程文件 */
async function confirmCreateProjectFileOverwrite(): Promise<void> {
  const ok = await store.confirmCreateOverwrite()
  if (ok) activeDialog.value = null
}

/** 取消覆盖：留在新建对话框继续修改名称 */
function cancelCreateProjectFileOverwrite(): void {
  store.cancelCreateOverwrite()
}

// ── dirty 关闭确认框调用方：关闭工程 / 切换工程文件 / 切换工程 ────────────
function handleProjectFileClick(relativePath: string): void {
  // .erm 进入编辑器；其他文件在预览对话框中显示路径与内容
  void store.openProjectEntry(relativePath)
}
function handleCloseProjectClick(): void {
  void store.closeProject()
}
function handleOpenProjectClick(): void {
  void store.openProject()
}
/** 从历史目录打开工程：本次会话内可直接秒开，否则回退到目录选择框 */
function handleOpenRecentProject(index: number): void {
  void store.openRecentProject(index)
}
/** 待确认删除的历史条目标号；null 表示没有待删除项 */
const pendingDeleteRecentIndex = shallowRef<number | null>(null)
/** 请求删除历史条目：只叠加确认框，不直接改列表 */
function handleDeleteRecentProject(index: number): void {
  pendingDeleteRecentIndex.value = index
}
/** 确认删除历史条目（仅插件侧隐藏，不影响磁盘文件） */
async function confirmDeleteRecentProject(): Promise<void> {
  const index = pendingDeleteRecentIndex.value
  pendingDeleteRecentIndex.value = null
  if (index !== null) await store.forgetRecentProject(index)
}
/** 确认框中显示的历史条目名称 */
const pendingDeleteRecentName = computed(() => {
  const index = pendingDeleteRecentIndex.value
  return index === null ? '' : (store.recentProjects[index]?.name ?? '')
})
/** 工程内是否存在 .erm 模型：用于区分“尚未打开模型”和“工程内没有模型”两种引导文案 */
const projectHasErmModel = computed(() => store.projectFiles.some((file) => /\.erm$/i.test(file.relativePath)))
/** dirty 确认后执行自动保存再重放被阻塞的行动 */
async function handleDirtyConfirm(saveFirst: boolean): Promise<void> {
  await store.confirmDirtyClose(saveFirst)
}
/** dirty 确认框取消 */
function handleDirtyCancel(): void {
  store.cancelDirtyClose()
}

/** 界面主题；默认跟随宿主或系统，切换后写入宿主 storage */
type Theme = 'light' | 'dark'
/** 主题存储：宿主 storage 不可用时回退到 localStorage，保证浏览器预览也能跨会话记忆 */
const THEME_STORAGE_KEY = 'erm.ui.theme'

/** 安全读写 localStorage，某些浏览器隐私模式可能抛错 */
function readLocalTheme(): Theme | null {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // localStorage 不可用时忽略
  }
  return null
}

function writeLocalTheme(value: Theme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, value)
  } catch {
    /* 忽略 */
  }
}

const theme = shallowRef<Theme>('light')

/** 读取宿主主题或系统偏好，作为首次渲染的初始值 */
function preferredTheme(): Theme {
  const hostTheme = getHost()?.theme?.appearance
  if (hostTheme === 'light' || hostTheme === 'dark') return hostTheme
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark'
  return 'light'
}

/** 把主题写到根元素，style.css 中的变量随 data-theme 切换 */
function applyTheme(value: Theme): void {
  theme.value = value
  document.documentElement.dataset.theme = value
}

/** 手动切换太阳/月亮，并尽量跨会话记住选择（宿主 + localStorage 双写） */
function toggleTheme(): void {
  applyTheme(theme.value === 'dark' ? 'light' : 'dark')
  writeLocalTheme(theme.value)
  const storage = getHost()?.storage
  if (storage && getHost()?.capabilities.storage !== false) {
    void Promise.resolve(storage.set(THEME_STORAGE_KEY, theme.value)).catch(() => {})
  }
}

/** 恢复上次主题；宿主 storage 不可用时回退 localStorage，再不行才用宿主或系统 */
async function restoreTheme(): Promise<void> {
  const storage = getHost()?.storage
  if (storage && getHost()?.capabilities.storage !== false) {
    try {
      const saved = await storage.get(THEME_STORAGE_KEY)
      if (saved === 'light' || saved === 'dark') {
        applyTheme(saved)
        writeLocalTheme(saved)
        return
      }
    } catch {
      // 宿主存储不可用时继续尝试 localStorage
    }
  }
  const localSaved = readLocalTheme()
  if (localSaved) {
    applyTheme(localSaved)
    return
  }
  applyTheme(preferredTheme())
}

/** 当前表弹窗对应的最新只读投影 */
const editingTable = computed(() => {
  const dialog = activeDialog.value
  if (dialog?.kind !== 'table') return null
  return store.model?.tables.find((table) => table.id === dialog.tableId) ?? null
})

/** 当前字段弹窗对应的普通字段或全局共享字段 */
const editingColumn = computed<ColumnModel | null>(() => {
  const dialog = activeDialog.value
  if (dialog?.kind !== 'column' || !store.model) return null
  if (dialog.columnGroupId) {
    return (
      store.model.columnGroups
        .find((group) => group.id === dialog.columnGroupId)
        ?.columns.find((column) => column.id === dialog.columnId) ?? null
    )
  }
  const owner = [...store.model.tables, ...store.model.views].find((item) => item.id === dialog.ownerId)
  return owner?.columns.find((column) => column.id === dialog.columnId) ?? null
})

/** 每次打开字段弹窗都生成独立草稿，取消不会污染 XML */
const editingColumnDraft = computed(() => (editingColumn.value ? toColumnDraft(editingColumn.value) : null))

/** 空关系 id 表示新增，否则从最新投影读取待编辑关系 */
const editingRelation = computed(() => {
  const dialog = activeDialog.value
  if (dialog?.kind !== 'relation' || !dialog.relationId) return null
  return store.model?.relations.find((relation) => relation.id === dialog.relationId) ?? null
})

/** 独立组管理使用全局组草稿，保存后会影响所有引用表 */
const editingGroupDraft = computed<ColumnGroupDraft | null>(() => {
  const dialog = activeDialog.value
  if (dialog?.kind !== 'columnGroup') return null
  const group = store.model?.columnGroups.find((item) => item.id === dialog.groupId)
  return group ? toColumnGroupDraft(group) : null
})

/** 当前备注详情弹窗对应的最新只读投影 */
const editingNote = computed(() => {
  const dialog = activeDialog.value
  if (dialog?.kind !== 'note') return null
  return store.model?.notes.find((note) => note.id === dialog.noteId) ?? null
})

onMounted(() => {
  window.addEventListener('keydown', handleHistoryShortcut)
  void restoreTheme()
  void store.restoreLocale()
  void store.initialize()
  // 立即同步一次宿主工程模式能力（window.dbxPlugin 可能在 Vue mount 后才注入完整）
  store.forceRefreshProjectMode()
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleHistoryShortcut)
})

/** Cmd/Ctrl+A 全选节点；C/V 复制粘贴；Z/Y/D 撤销重做复制；
 * 输入框内拦截 A/C/V/Z/Y 防止浏览器原生行为冲突 */
function handleHistoryShortcut(event: KeyboardEvent): void {
  if (!store.model) return
  // Delete/Backspace 删除选中的节点或关系线（无需 Cmd/Ctrl）
  if (event.key === 'Delete' || event.key === 'Backspace') {
    handleDeleteKey(event)
    return
  }
  if ((!event.metaKey && !event.ctrlKey) || event.altKey) return
  const key = event.key.toLowerCase()
  // 输入框/下拉里只拦截 Z/Y/D（防止浏览器打开书签/另存为），A/C/V 放行给原生
  const tag = (event.target as HTMLElement)?.tagName
  const isInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
  if (isInput) {
    if (key !== 'z' && key !== 'y' && key !== 'd') return
    event.preventDefault()
    if (key === 'y' || (key === 'z' && event.shiftKey)) store.redo()
    else if (key === 'z') store.undo()
    else if (key === 'd') store.duplicateNode()
    return
  }
  // 画布场景：拦截所有需要处理的键
  if (!['a', 'c', 'v', 'z', 'y', 'd'].includes(key)) return
  event.preventDefault()
  if (key === 'a') store.selectAllNodes()
  else if (key === 'c') store.copyNode()
  else if (key === 'v') store.pasteNode()
  else if (key === 'y' || (key === 'z' && event.shiftKey)) store.redo()
  else if (key === 'z') store.undo()
  else if (key === 'd') store.duplicateNode()
}

/** 待确认删除的关系 id；非空时显示"是否同时删除外键字段"确认框 */
const pendingDeleteRelationId = shallowRef<string | null>(null)

type DeletableNodeKind = 'table' | 'view' | 'note'
interface PendingDeleteNode {
  kind: DeletableNodeKind
  id: string
}

/** 待确认删除的画布节点；表删除确认会额外说明关系和外键级联 */
const pendingDeleteNode = shallowRef<PendingDeleteNode | null>(null)

/** 通用详情弹窗仅对表、视图和备注显示节点删除按钮 */
const deletableDetailSelection = computed<PendingDeleteNode | null>(() => {
  const selected = store.selection
  return selected.kind === 'table' || selected.kind === 'view' || selected.kind === 'note'
    ? { kind: selected.kind, id: selected.id }
    : null
})

/** 删除确认中的对象类型名称 */
const pendingDeleteNodeLabel = computed(() => {
  const labels = store.zh ? { table: '表', view: '视图', note: '备注' } : { table: 'table', view: 'view', note: 'note' }
  return pendingDeleteNode.value ? labels[pendingDeleteNode.value.kind] : ''
})

/** 删除确认中的对象名称，空名称回退到稳定 id */
const pendingDeleteNodeName = computed(() => {
  const pending = pendingDeleteNode.value
  if (!pending || !store.model) return ''
  const node = [...store.model.tables, ...store.model.views, ...store.model.notes].find(
    (item) => item.kind === pending.kind && item.id === pending.id,
  )
  if (!node) return pending.id
  return ('text' in node ? node.text : node.logicalName || node.physicalName) || pending.id
})

/** Delete/Backspace 删除选中的节点或关系线；输入框或有弹窗时不拦截 */
function handleDeleteKey(event: KeyboardEvent): void {
  const tag = (event.target as HTMLElement)?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
  if (activeDialog.value || pendingDeleteRelationId.value || pendingDeleteNode.value) return
  const selected = store.selection
  if (selected.kind === 'relation') {
    event.preventDefault()
    requestDeleteRelation(selected.id)
  } else if (selected.kind === 'table' || selected.kind === 'view' || selected.kind === 'note') {
    event.preventDefault()
    requestDeleteNode(selected.kind, selected.id)
  }
}

/** 从画布快捷键或关系编辑弹窗发起删除，统一复用外键处理确认框 */
/** 关系编辑中的删除：同样只叠加确认框，取消后继续编辑原草稿 */
function requestDeleteRelation(relationId: string): void {
  pendingDeleteNode.value = null
  pendingDeleteRelationId.value = relationId
}

/** 确认删除关系：removeColumns 决定是否同时删除外键字段；成功后关闭关系编辑器 */
function confirmDeleteRelation(removeColumns: boolean): void {
  const id = pendingDeleteRelationId.value
  pendingDeleteRelationId.value = null
  if (id && store.deleteRelation(id, removeColumns)) activeDialog.value = null
}

/** 从编辑器或画布快捷键发起删除，只叠加确认框，不关闭正在编辑的对话框 */
function requestDeleteNode(kind: DeletableNodeKind, id: string): void {
  pendingDeleteRelationId.value = null
  pendingDeleteNode.value = { kind, id }
}

/** 确认删除节点；成功后才关闭底层编辑对话框，取消则保留编辑内容 */
function confirmDeleteNode(): void {
  const pending = pendingDeleteNode.value
  pendingDeleteNode.value = null
  if (pending && store.deleteNode(pending.kind, pending.id)) activeDialog.value = null
}

/** 打开文件：宿主 fileTransfer 或浏览器降级，由 store 统一处理 */
function openFile(): void {
  activeDialog.value = null
  void store.openFiles()
}

/** 保存文件 */
function saveFile(): void {
  void store.save()
}

/** 双击表节点打开六页签表编辑器 */
function openTable(tableId: string): void {
  store.select({ kind: 'table', id: tableId })
  activeDialog.value = { kind: 'table', tableId }
}

/** 双击字段节点打开 Basic / Detail 字段编辑器 */
function openColumn(target: { ownerId: string; columnId: string; columnGroupId?: string }): void {
  store.select({ kind: 'column', ...target })
  activeDialog.value = { kind: 'column', ...target }
}

/** 当前选中对象所属的表 id，用于新增关系时默认父表 */
function selectedTableId(): string {
  const current = store.selection
  if (current.kind === 'table') return current.id
  if (current.kind === 'column') {
    return store.model?.tables.some((table) => table.id === current.ownerId) ? current.ownerId : ''
  }
  return ''
}

/** 双击关系线或工具栏新增关系；空 id 表示创建新关系，并把当前选中的表作为父表 */
function openRelation(relationId = ''): void {
  if (relationId) {
    store.select({ kind: 'relation', id: relationId })
    activeDialog.value = { kind: 'relation', relationId }
    return
  }
  activeDialog.value = { kind: 'relation', relationId: '', sourceTableId: selectedTableId() }
}

/** 双击组字段或对象树组节点进入完整组管理 */
function openGroup(groupId: string): void {
  store.select({ kind: 'columnGroup', id: groupId })
  activeDialog.value = { kind: 'columnGroup', groupId }
}

/** 双击备注进入备注详情 */
function openNote(noteId: string): void {
  store.select({ kind: 'note', id: noteId })
  activeDialog.value = { kind: 'note', noteId }
}

/** 对象树或工具栏根据选中类型路由到专用弹窗或通用详情弹窗 */
function openSelection(selection: Selection): void {
  store.select(selection)
  if (selection.kind === 'table') {
    activeDialog.value = { kind: 'table', tableId: selection.id }
  } else if (selection.kind === 'column') {
    activeDialog.value = { ...selection }
  } else if (selection.kind === 'relation') {
    activeDialog.value = { kind: 'relation', relationId: selection.id }
  } else if (selection.kind === 'columnGroup') {
    activeDialog.value = { kind: 'columnGroup', groupId: selection.id }
  } else {
    activeDialog.value = { kind: 'details' }
  }
}

/**
 * 对话框提交：保存成功或内容没有实际变化都关闭对话框，只有真实错误时才保留输入。
 * 未修改时 store 的 commit 会返回 false 且不产生历史，这里不能因此卡住弹窗。
 */
function submitDialog(save: () => boolean): void {
  store.error = ''
  save()
  if (!store.error) activeDialog.value = null
}

/** 保存表草稿成功或没有实际修改时关闭，核心校验失败时保留用户输入 */
function saveTable(draft: TableDraft): void {
  const dialog = activeDialog.value
  if (dialog?.kind === 'table') submitDialog(() => store.saveTable(dialog.tableId, draft))
}

/** 新增或编辑关系成功或没有实际修改时关闭，结构性校验失败时保留输入 */
function saveRelation(draft: RelationDraft): void {
  const dialog = activeDialog.value
  if (dialog?.kind === 'relation') submitDialog(() => store.saveRelation(draft))
}

/** 独立组管理一次提交组名、字段增删改和字段顺序 */
function saveColumnGroup(draft: ColumnGroupDraft): void {
  const dialog = activeDialog.value
  if (dialog?.kind === 'columnGroup') submitDialog(() => store.saveColumnGroup(draft))
}

/** 设置一次提交；无实际变化时直接关闭，不产生空历史 */
function saveSettings(draft: ErSettingsDraft): void {
  store.error = ''
  const saved = store.saveSettings(draft)
  if (saved || !store.error) activeDialog.value = null
}

/** 保存字段及词典修改成功后才关闭 */
function saveColumn(draft: ColumnDraft): void {
  const dialog = activeDialog.value
  if (dialog?.kind === 'column') submitDialog(() => store.saveColumn(dialog.ownerId, draft))
}

/** 备注详情一次提交文本、颜色和尺寸 */
function saveNote(draft: NoteDraft): void {
  const dialog = activeDialog.value
  if (dialog?.kind === 'note') submitDialog(() => store.saveNote(dialog.noteId, draft))
}
</script>

<template>
  <div class="app">
    <AppToolbar
      :placement-active="placementActive"
      :theme="theme"
      @open-project="handleOpenProjectClick"
      @open-recent="handleOpenRecentProject"
      @delete-recent="handleDeleteRecentProject"
      @new-file="handleNewFileClick"
      @open-file="openFile"
      @save-file="saveFile"
      @open-save-as="openSaveProjectAsDialog"
      @start-placement="startPlacement"
      @cancel-placement="cancelPlacement"
      @new-relation="openRelation()"
      @open-column-groups="activeDialog = { kind: 'columnGroups' }"
      @open-settings="activeDialog = { kind: 'settings' }"
      @open-help="activeDialog = { kind: 'help' }"
      @export="showExport = true"
      @toggle-theme="toggleTheme"
    />

    <div v-if="store.error && !activeDialog" class="banner">{{ store.error }}</div>
    <ExportPanel
      v-if="showExport && store.model"
      @close="showExport = false"
      @open-options="activeDialog = { kind: 'settings', tab: 'export' }"
    />

    <main v-if="store.model || store.isProjectMode" class="workspace">
      <aside v-if="sidebarVisible" class="app__sidebar" :style="{ width: sidebarWidth + 'px' }">
        <!-- 侧边栏头部：右上角折叠按钮，替代工具栏上的对象树开关 -->
        <div class="app__sidebar-head">
          <span class="app__sidebar-title">{{ store.zh ? '对象树' : 'Object tree' }}</span>
          <button
            class="app__sidebar-action"
            type="button"
            :title="store.zh ? '折叠对象树' : 'Hide object tree'"
            :aria-label="store.zh ? '折叠对象树' : 'Hide object tree'"
            @click="sidebarVisible = false"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.8" />
              <path d="M9 4v16" stroke="currentColor" stroke-width="1.8" />
              <path
                d="M14.5 9.5 12 12l2.5 2.5"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </button>
        </div>
        <ProjectPanel @open-file="handleProjectFileClick" @close-project="handleCloseProjectClick" />
        <ObjectTree @open="openSelection" />
      </aside>
      <div v-if="sidebarVisible" class="app__sidebar-resizer" @mousedown="startResizeSidebar"></div>
      <!-- 侧边栏折叠后，画布左上角保留展开按钮，提示这里可以展开 -->
      <button
        v-if="!sidebarVisible"
        class="app__sidebar-expand"
        type="button"
        :title="store.zh ? '展开对象树' : 'Show object tree'"
        :aria-label="store.zh ? '展开对象树' : 'Show object tree'"
        @click="sidebarVisible = true"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.8" />
          <path d="M9 4v16" stroke="currentColor" stroke-width="1.8" />
          <path
            d="M12.5 9.5 15 12l-2.5 2.5"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      <!-- 工程内没有打开模型时保持工程界面，只把画布换成引导文案 -->
      <div v-if="!store.model" class="workspace__placeholder">
        <strong>
          {{
            projectHasErmModel
              ? store.zh
                ? '尚未打开模型'
                : 'No model opened'
              : store.zh
                ? '工程内还没有 .erm 模型'
                : 'No .erm model in this project'
          }}
        </strong>
        <span>
          {{
            projectHasErmModel
              ? store.zh
                ? '在左侧工程树中点击一个 .erm 文件即可开始编辑。'
                : 'Click an .erm file in the project tree to start editing.'
              : store.zh
                ? '可用工具栏加号新建 .erm，或在左侧工程树中点击其它文件预览。'
                : 'Use the toolbar + button to create an .erm, or preview other files in the project tree.'
          }}
        </span>
      </div>
      <DiagramCanvas
        v-else
        ref="diagramCanvasRef"
        :auto-fit="staticFileMode"
        @edit-table="openTable"
        @edit-note="openNote"
        @edit-column="openColumn"
        @edit-group="openGroup"
        @edit-relation="openRelation"
        @open-settings="activeDialog = { kind: 'settings' }"
        @placement-end="placementActive = null"
      />
    </main>

    <EmptyState v-else @open-file="openFile" @open-project="handleOpenProjectClick" />

    <AppDialog
      v-if="activeDialog?.kind === 'details'"
      :title="store.zh ? '对象详情' : 'Object details'"
      width="1080px"
      :deletable="Boolean(deletableDetailSelection)"
      :delete-title="store.zh ? '删除对象' : 'Delete object'"
      @close="activeDialog = null"
      @delete="
        deletableDetailSelection && requestDeleteNode(deletableDetailSelection.kind, deletableDetailSelection.id)
      "
    >
      <DetailPanel />
      <template #footer>
        <button class="button" type="button" @click="activeDialog = null">{{ store.zh ? '关闭' : 'Close' }}</button>
      </template>
    </AppDialog>

    <ColumnGroupManagerDialog v-else-if="activeDialog?.kind === 'columnGroups'" @close="activeDialog = null" />

    <SettingsDialog
      v-else-if="activeDialog?.kind === 'settings'"
      :initial-tab="activeDialog.tab"
      @close="activeDialog = null"
      @save="saveSettings"
    />

    <HelpDialog v-else-if="activeDialog?.kind === 'help'" @close="activeDialog = null" />

    <TableDialog
      v-else-if="activeDialog?.kind === 'table' && editingTable"
      :key="editingTable.id"
      :table="editingTable"
      :database="store.database"
      @close="activeDialog = null"
      @save="saveTable"
      @delete="requestDeleteNode('table', activeDialog.tableId)"
    />

    <RelationDialog
      v-else-if="activeDialog?.kind === 'relation' && (activeDialog.relationId === '' || editingRelation)"
      :key="`${activeDialog.relationId || 'new'}:${activeDialog.sourceTableId || ''}`"
      :relation="editingRelation"
      :source-table-id="activeDialog.sourceTableId"
      @close="activeDialog = null"
      @save="saveRelation"
      @delete="requestDeleteRelation(activeDialog.relationId)"
    />

    <ColumnDialog
      v-else-if="activeDialog?.kind === 'column' && editingColumnDraft"
      :key="`${activeDialog.ownerId}:${activeDialog.columnGroupId || 'table'}:${activeDialog.columnId}`"
      :draft="editingColumnDraft"
      :database="store.database"
      :shared="Boolean(activeDialog.columnGroupId)"
      @close="activeDialog = null"
      @save="saveColumn"
    />

    <GroupDialog
      v-else-if="activeDialog?.kind === 'columnGroup' && editingGroupDraft"
      :key="activeDialog.groupId"
      :draft="editingGroupDraft"
      :database="store.database"
      @close="activeDialog = null"
      @save="saveColumnGroup"
    />

    <NoteDialog
      v-else-if="activeDialog?.kind === 'note' && editingNote"
      :key="editingNote.id"
      :note="editingNote"
      @close="activeDialog = null"
      @save="saveNote"
      @delete="requestDeleteNode('note', activeDialog.noteId)"
    />

    <!-- 删除工程历史确认：只从插件下拉隐藏，不删除文件，也不修改宿主授权记录 -->
    <AppDialog
      v-if="pendingDeleteRecentIndex !== null"
      :title="store.zh ? '删除历史记录' : 'Remove from history'"
      width="440px"
      @close="pendingDeleteRecentIndex = null"
    >
      <p>
        {{
          store.zh
            ? `确定从历史记录中删除“${pendingDeleteRecentName}”吗？`
            : `Remove "${pendingDeleteRecentName}" from history?`
        }}
      </p>
      <p class="muted">
        {{
          store.zh
            ? '只会从本插件的历史下拉中移除，不会删除磁盘上的工程文件。之后可用工具栏“打开工程”重新选择目录，生成新的授权。'
            : 'Only hides it from this plugin’s history. Files on disk are untouched; use the toolbar open-folder button to grant access again.'
        }}
      </p>
      <template #footer>
        <button class="button" type="button" @click="pendingDeleteRecentIndex = null">
          {{ store.zh ? '取消' : 'Cancel' }}
        </button>
        <button class="button button--primary" type="button" @click="void confirmDeleteRecentProject()">
          {{ store.zh ? '删除' : 'Remove' }}
        </button>
      </template>
    </AppDialog>

    <!-- 删除关系确认：两个选项都删除关系，区别在是否同时删除外键字段；关闭则中止 -->
    <AppDialog
      v-if="pendingDeleteRelationId"
      :title="store.zh ? '删除关系' : 'Delete relation'"
      width="440px"
      @close="pendingDeleteRelationId = null"
    >
      <p>
        {{
          store.zh
            ? '确定删除这条关系线条吗？是否同时删除其外键字段？'
            : 'Delete this relation? Also delete its foreign key columns?'
        }}
      </p>
      <p class="muted">
        {{
          store.zh
            ? '「删除外键字段」会一并移除该关系独占的外键字段（被其他关系共享的字段仅解除关联）；「保留外键字段」仅删除关系，字段保留并转为普通字段。'
            : '"Delete FK columns" removes foreign key columns owned solely by this relation (shared columns are only unlinked); "Keep FK columns" deletes only the relation and keeps columns as normal fields.'
        }}
      </p>
      <template #footer>
        <button class="button" type="button" @click="confirmDeleteRelation(false)">
          {{ store.zh ? '保留外键字段' : 'Keep FK columns' }}
        </button>
        <button class="button button--primary" type="button" @click="confirmDeleteRelation(true)">
          {{ store.zh ? '删除外键字段' : 'Delete FK columns' }}
        </button>
      </template>
    </AppDialog>

    <!-- 删除节点确认：表会同时级联删除相关关系和独占外键字段 -->
    <AppDialog
      v-if="pendingDeleteNode"
      :title="`${store.zh ? '删除' : 'Delete '}${pendingDeleteNodeLabel}`"
      width="440px"
      @close="pendingDeleteNode = null"
    >
      <p>
        {{
          store.zh
            ? `确定删除${pendingDeleteNodeLabel}“${pendingDeleteNodeName}”吗？`
            : `Delete ${pendingDeleteNodeLabel} "${pendingDeleteNodeName}"?`
        }}
      </p>
      <p v-if="pendingDeleteNode.kind === 'table'" class="muted">
        {{
          store.zh
            ? '将同时删除与该表相关的所有关系及其独占外键字段；共享外键仅解除相关引用，仍被其他关系使用的字段会保留。'
            : 'All related relations and their exclusive foreign key columns will also be deleted. Shared columns remain when other relations still use them.'
        }}
      </p>
      <template #footer>
        <button class="button" type="button" @click="pendingDeleteNode = null">
          {{ store.zh ? '取消' : 'Cancel' }}
        </button>
        <button class="button button--primary" type="button" @click="confirmDeleteNode">
          {{ store.zh ? '删除' : 'Delete' }}
        </button>
      </template>
    </AppDialog>

    <!-- dirty 关闭确认：关闭工程 / 切换文件 / 切换工程都走这里 -->
    <AppDialog
      v-if="store.dirtyConfirmationPending"
      :title="store.zh ? '保存未保存的修改？' : 'Save unsaved changes?'"
      width="440px"
      @close="handleDirtyCancel"
    >
      <p>
        {{ store.zh ? '当前文件有未保存的修改。' : 'The current file has unsaved changes.' }}
      </p>
      <p class="muted" v-if="store.dirtyConfirmationAction === 'close'">
        {{ store.zh ? '关闭工程将放弃所有未保存的修改。' : 'Closing the project discards all unsaved changes.' }}
      </p>
      <p class="muted" v-else-if="store.dirtyConfirmationAction === 'switch-file'">
        {{ store.zh ? '切换到其他文件前可以先保存。' : 'You may save before switching to another file.' }}
      </p>
      <p class="muted" v-else-if="store.dirtyConfirmationAction === 'switch-project'">
        {{ store.zh ? '切换到其他工程目录前可以先保存。' : 'You may save before switching project folder.' }}
      </p>
      <template #footer>
        <button class="button" type="button" @click="handleDirtyCancel">{{ store.zh ? '取消' : 'Cancel' }}</button>
        <button class="button" type="button" @click="void handleDirtyConfirm(false)">
          {{ store.zh ? '放弃修改' : 'Discard' }}
        </button>
        <button class="button button--primary" type="button" @click="void handleDirtyConfirm(true)">
          {{ store.zh ? '保存后继续' : 'Save & continue' }}
        </button>
      </template>
    </AppDialog>

    <!-- 工程内另存为新路径 -->
    <AppDialog
      v-if="activeDialog?.kind === 'saveProjectAs'"
      :title="store.zh ? '工程内另存为' : 'Save as in project'"
      width="480px"
      @close="activeDialog = null"
    >
      <p class="muted">
        {{
          store.zh
            ? '输入工程内新的 .erm 相对路径，例如 src/module/core.erm 或 core.erm。'
            : 'Enter a new .erm relative path within the project, e.g. src/module/core.erm or core.erm.'
        }}
      </p>
      <input
        v-model="saveProjectAsPath"
        class="input"
        type="text"
        autofocus
        :placeholder="store.zh ? '相对路径 (以 .erm 结尾)' : 'Relative path (must end with .erm)'"
        @keydown.enter="void submitSaveProjectAs()"
      />
      <p v-if="store.error" class="banner">{{ store.error }}</p>
      <template #footer>
        <button class="button" type="button" @click="activeDialog = null">{{ store.zh ? '取消' : 'Cancel' }}</button>
        <button class="button button--primary" type="button" @click="void submitSaveProjectAs()">
          {{ store.zh ? '保存' : 'Save' }}
        </button>
      </template>
    </AppDialog>

    <!-- 工程内新建空 .erm 文件 -->
    <AppDialog
      v-if="activeDialog?.kind === 'createProjectFile'"
      :title="store.zh ? '新建工程文件（基于 template.erm）' : 'New project file (from template.erm)'"
      width="480px"
      @close="activeDialog = null"
    >
      <p class="muted">
        {{
          store.zh
            ? '输入新文件名（相对工程根），例如 new_module.erm 或 db/my.erm；新文件内容以 template.erm 为模板。宿主会自动创建父目录。'
            : 'Enter a filename relative to the project root, e.g. new_module.erm or db/my.erm. The new file is created from template.erm. Parent folders are auto-created.'
        }}
      </p>
      <p v-if="store.pendingCreateOverwrite" class="banner">
        {{
          store.zh
            ? `文件 ${store.pendingCreateOverwrite} 已存在，是否覆盖磁盘上的文件？`
            : `${store.pendingCreateOverwrite} already exists. Overwrite the file on disk?`
        }}
      </p>
      <input
        v-model="createProjectFileName"
        class="input"
        type="text"
        autofocus
        :disabled="Boolean(store.pendingCreateOverwrite)"
        :placeholder="store.zh ? '相对路径 (以 .erm 结尾)' : 'Relative path (must end with .erm)'"
        @keydown.enter="void submitCreateProjectFile()"
      />
      <p v-if="store.error" class="banner">{{ store.error }}</p>
      <template #footer>
        <button
          class="button"
          type="button"
          @click="store.pendingCreateOverwrite ? cancelCreateProjectFileOverwrite() : (activeDialog = null)"
        >
          {{ store.zh ? '取消' : 'Cancel' }}
        </button>
        <button
          v-if="!store.pendingCreateOverwrite"
          class="button button--primary"
          type="button"
          @click="void submitCreateProjectFile()"
        >
          {{ store.zh ? '创建' : 'Create' }}
        </button>
        <button v-else class="button button--primary" type="button" @click="void confirmCreateProjectFileOverwrite()">
          {{ store.zh ? '覆盖' : 'Overwrite' }}
        </button>
      </template>
    </AppDialog>

    <!-- 工程内非 .erm 文件预览：显示路径、大小与文本内容 -->
    <ProjectFilePreviewDialog />
    <!-- 保存 / 导出成功提示（工程模式） -->
    <Transition name="toast">
      <div v-if="store.toast" class="app__toast" role="status">{{ store.toast }}</div>
    </Transition>
  </div>
</template>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  height: 100%;
  position: relative;
}

/* 右上角成功提示 */
.app__toast {
  position: fixed;
  top: 56px;
  right: 20px;
  z-index: 60;
  padding: 8px 14px;
  border-radius: 6px;
  background: rgba(32, 40, 52, 0.94);
  color: #fff;
  font-size: 12px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
  pointer-events: none;
}

.toast-enter-active,
.toast-leave-active {
  transition:
    opacity 0.18s ease,
    transform 0.18s ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

.banner {
  padding: 8px 12px;
  background: var(--danger-bg);
  color: var(--danger);
  font-size: 12px;
}

.workspace {
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: hidden;
  position: relative;
}

/* 工程已打开但没有 .erm 模型时的画布占位 */
.workspace__placeholder {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 24px;
  text-align: center;
  color: var(--muted);
  font-size: 13px;
}

.workspace__placeholder strong {
  color: var(--text);
  font-size: 15px;
}

.app__sidebar {
  flex-shrink: 0;
  height: 100%;
  border-right: 1px solid var(--border);
  background: var(--panel);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

/* 侧边栏头部：标题 + 折叠按钮 */
.app__sidebar-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px 6px 10px;
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}

.app__sidebar-title {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--muted);
}

/* 侧边栏头部的折叠按钮 */
.app__sidebar-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  transition:
    background-color 0.12s ease,
    color 0.12s ease;
}

.app__sidebar-action:hover {
  background: var(--hover);
  color: var(--text);
}

.app__sidebar-action svg {
  width: 16px;
  height: 16px;
}

/* 对象树填满侧边栏剩余高度（子组件根节点继承父级 scoped 属性） */
.app__sidebar > .tree {
  flex: 1;
  height: auto;
  min-height: 0;
}

/* 侧边栏折叠后，画布左上角的展开按钮 */
.app__sidebar-expand {
  position: absolute;
  top: 10px;
  left: 10px;
  z-index: 6;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg);
  color: var(--text);
  cursor: pointer;
  opacity: 0.9;
  box-shadow: 0 2px 8px rgb(0 0 0 / 12%);
  transition:
    background-color 0.12s ease,
    opacity 0.12s ease;
}

.app__sidebar-expand:hover {
  opacity: 1;
  background: var(--hover);
}

.app__sidebar-expand svg {
  width: 18px;
  height: 18px;
}

/* 侧栏宽度拖拽手柄 */
.app__sidebar-resizer {
  width: 4px;
  flex-shrink: 0;
  height: 100%;
  cursor: col-resize;
  background: transparent;
  transition: background-color 0.15s;
}

.app__sidebar-resizer:hover {
  background: var(--accent);
}

.app__tree {
  height: min(65vh, 640px);
  border: 1px solid var(--border);
  border-radius: 5px;
}
</style>
