<!--
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
-->

<!--
  插件主界面：顶部工具栏 + 纯画布；对象树、详情及专用编辑器均使用弹窗。
  沙箱内没有父页面 DOM 与文件系统，所有文件操作通过 src/bridge 的宿主桥接完成。
-->
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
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
import { DBX_IN_APP_FILE_EXTENSIONS } from './bridge/project'
import ObjectTree from './views/ObjectTree.vue'
import DetailPanel from './views/DetailPanel.vue'
import DiagramCanvas from './views/DiagramCanvas.vue'
import type { PlacementKind } from './views/DiagramCanvas.vue'
import ExportPanel from './views/ExportPanel.vue'
import AppDialog from './views/AppDialog.vue'
import TableDialog from './views/TableDialog.vue'
import ColumnDialog from './views/ColumnDialog.vue'
import RelationDialog from './views/RelationDialog.vue'
import GroupDialog from './views/GroupDialog.vue'
import ColumnGroupManagerDialog from './views/ColumnGroupManagerDialog.vue'
import NoteDialog from './views/NoteDialog.vue'
import SettingsDialog from './views/SettingsDialog.vue'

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
/** 预览对话框内 HTML 的展示方式：渲染 / 源码 */
const previewMode = ref<'render' | 'source'>('render')
/** 当前预览文件是否可渲染（是 HTML 且内容为文本） */
const previewIsHtml = computed(() => {
  const preview = store.projectFilePreview
  if (!preview || preview.kind !== 'text') return false
  return /\.(html?|xhtml)$/i.test(preview.relativePath)
})
// 切换到另一个文件时回到渲染模式
watch(
  () => store.projectFilePreview?.relativePath,
  () => {
    previewMode.value = 'render'
  },
)
/** 预览文件扩展名（小写） */
const previewExtension = computed(() => {
  const path = store.projectFilePreview?.relativePath ?? ''
  const name = path.split('/').pop() ?? ''
  return name.includes('.') ? (name.split('.').pop()?.toLowerCase() ?? '') : ''
})
/** SQL/脚本可在 DBX 页签打开（与工程树共用宿主白名单） */
const previewCanOpenInApp = computed(() => DBX_IN_APP_FILE_EXTENSIONS.has(previewExtension.value))
/** 系统文件管理器名称（按运行平台显示不同文案） */
const fileManagerLabel = computed(() => {
  const ua = navigator.userAgent
  if (/Mac/i.test(ua)) return store.zh ? '在访达中显示' : 'Show in Finder'
  if (/Windows/i.test(ua)) return store.zh ? '在资源管理器中显示' : 'Show in Explorer'
  return store.zh ? '在文件管理器中显示' : 'Show in file manager'
})
/** 文件大小格式化；宿主未返回大小时显示占位符 */
function formatFileSize(size: number | null): string {
  if (size === null) return '—'
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}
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
/** 工程历史下拉是否展开 */
const projectHistoryOpen = ref(false)
/** 待确认删除的历史条目标号；null 表示没有待删除项 */
const pendingDeleteRecentIndex = shallowRef<number | null>(null)
/** 从历史目录打开工程：本次会话内可直接秒开，否则回退到目录选择框 */
function handleOpenRecentProject(index: number): void {
  projectHistoryOpen.value = false
  void store.openRecentProject(index)
}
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
/** 是否 macOS，用于显示 ⌘/⇧ 替代 Ctrl */
const isMac = /mac/i.test(globalThis.navigator?.platform ?? '')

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
    <header class="toolbar">
      <span class="toolbar__brand">ERMaster</span>
      <span class="toolbar__sep"></span>
      <!-- 工程模式入口：放在工具栏第一位；仅宿主支持目录句柄时显示，带最近工程历史下拉 -->
      <div v-if="store.projectModeAvailable" class="toolbar__split">
        <button
          class="toolbar__icon"
          type="button"
          :title="
            store.zh
              ? '打开工程文件夹（支持自动保存与同目录导出）'
              : 'Open project folder (auto-save and in-place export)'
          "
          @click="handleOpenProjectClick"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linejoin="round"
            />
            <path d="M7 12h10M7 16h6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          </svg>
        </button>
        <button
          v-if="store.recentProjects.length"
          class="toolbar__icon toolbar__icon--mini"
          type="button"
          :title="store.zh ? '最近打开的工程' : 'Recent projects'"
          @click="projectHistoryOpen = !projectHistoryOpen"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M8 10l4 4 4-4"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <!-- 点击空白处关闭历史下拉 -->
        <div v-if="projectHistoryOpen" class="toolbar__history-backdrop" @click="projectHistoryOpen = false" />
        <ul v-if="projectHistoryOpen" class="toolbar__history">
          <li v-for="(item, index) in store.recentProjects" :key="`${item.name}-${index}`">
            <button
              class="toolbar__history-open"
              type="button"
              :title="
                item.id
                  ? store.zh
                    ? '直接打开（授权仍在时免对话框）'
                    : 'Opens directly while the grant is still valid'
                  : store.zh
                    ? '按默认目录打开'
                    : 'Open at the default folder'
              "
              @click="handleOpenRecentProject(index)"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M1.75 3.5h4.2l1.2 1.6h7.1a.75.75 0 0 1 .75.75v7.4a.75.75 0 0 1-.75.75H1.75a.75.75 0 0 1-.75-.75V4.25a.75.75 0 0 1 .75-.75Z"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.1"
                />
              </svg>
              <span class="toolbar__history-name">{{ item.name }}</span>
              <span v-if="item.label" class="toolbar__history-label">{{ item.label }}</span>
            </button>
            <button
              class="toolbar__history-delete"
              type="button"
              :title="store.zh ? '从历史中删除' : 'Remove from history'"
              :aria-label="store.zh ? '从历史中删除' : 'Remove from history'"
              @click="handleDeleteRecentProject(index)"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M3.5 4.5h9M6 4.5V3h4v1.5M4.5 4.5l.5 8h6l.5-8M6.5 7v3.5M9.5 7v3.5"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </button>
          </li>
        </ul>
      </div>
      <!-- 文件操作组：工程模式下新建工程文件（基于 template.erm），单文件模式下基于模板新建模型 -->
      <button
        class="toolbar__icon"
        type="button"
        :title="
          store.isProjectMode
            ? store.zh
              ? '在工程内新建 .erm（基于 template.erm）'
              : 'New .erm in project (from template.erm)'
            : store.zh
              ? '基于模板新建模型'
              : 'New model from template'
        "
        @click="handleNewFileClick"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="1.8" />
          <path d="M12 8v8M8 12h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        </svg>
      </button>
      <button
        class="toolbar__icon"
        type="button"
        :title="store.zh ? '打开 .erm 文件' : 'Open .erm file'"
        @click="openFile"
      >
        <!-- 打开文件夹图标：单一闭合轮廓 + 顶部 tab 折角，线条粗细/圆角与左右新建、保存图标一致，视觉重量协调 -->
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      <button
        class="toolbar__icon"
        type="button"
        :disabled="!store.model"
        :title="store.zh ? '另存为' : 'Save as'"
        @click="saveFile"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linejoin="round"
          />
          <path
            d="M17 21v-8H7v8M7 3v5h8"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      <!-- 工程内另存为新路径：只有已在工程模式且打开了文件时可用 -->
      <button
        v-if="store.canSaveProjectAs"
        class="toolbar__icon"
        type="button"
        :title="store.zh ? '工程内另存为新路径' : 'Save as in project'"
        @click="openSaveProjectAsDialog"
      >
        <!-- 保存到工程内另一个位置（带箭头指向一个小文件夹轮廓） -->
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linejoin="round"
          />
          <path
            d="M12 12v5M9 14l3 3 3-3"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      <!-- 新建组 -->
      <span class="toolbar__sep"></span>
      <button
        class="toolbar__icon"
        type="button"
        :disabled="!store.model"
        :title="store.zh ? '新建表（在画布点击放置）' : 'New table (click canvas to place)'"
        @click="startPlacement('table')"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8" />
          <path d="M3 9h18" stroke="currentColor" stroke-width="1.8" />
          <path d="M8 9v11M14 9v11" stroke="currentColor" stroke-width="1.2" opacity="0.6" />
        </svg>
      </button>
      <button
        class="toolbar__icon"
        type="button"
        :disabled="!store.model"
        :title="store.zh ? '新建关系' : 'New relation'"
        @click="openRelation()"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 7h6M4 17h6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
          <circle cx="16" cy="7" r="3" fill="none" stroke="currentColor" stroke-width="1.8" />
          <circle cx="16" cy="17" r="3" fill="none" stroke="currentColor" stroke-width="1.8" />
          <path d="M19 7l3 10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        </svg>
      </button>
      <button
        class="toolbar__icon"
        type="button"
        :disabled="!store.model"
        :title="store.zh ? '插入备注（在画布点击放置）' : 'Insert note (click canvas to place)'"
        @click="startPlacement('note')"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M4 3h12l4 4v13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linejoin="round"
          />
          <path d="M16 3v5h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
          <path d="M7 13h10M7 17h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
        </svg>
      </button>
      <button
        class="toolbar__icon"
        type="button"
        :disabled="!store.model"
        :title="store.zh ? '字段组管理' : 'Column group manager'"
        @click="activeDialog = { kind: 'columnGroups' }"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="3" width="16" height="5" rx="1" fill="none" stroke="currentColor" stroke-width="1.8" />
          <rect x="4" y="10" width="16" height="5" rx="1" fill="none" stroke="currentColor" stroke-width="1.8" />
          <rect x="4" y="17" width="16" height="4" rx="1" fill="none" stroke="currentColor" stroke-width="1.8" />
        </svg>
      </button>
      <!-- 视图/导出组 -->
      <span class="toolbar__sep"></span>
      <button
        class="toolbar__icon"
        type="button"
        :disabled="!store.model"
        :title="store.zh ? '导出' : 'Export'"
        @click="showExport = true"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
          />
          <path
            d="M7 10l5 5 5-5M12 15V3"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      <!-- 历史组 -->
      <span class="toolbar__sep"></span>
      <button class="toolbar__icon" type="button" :disabled="!store.canUndo" title="Cmd/Ctrl+Z" @click="store.undo">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M3 7v6h6"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <path
            d="M21 17a9 9 0 0 0-15-6.7L3 13"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      <button
        class="toolbar__icon"
        type="button"
        :disabled="!store.canRedo"
        title="Shift+Cmd/Ctrl+Z, Ctrl+Y"
        @click="store.redo"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M21 7v6h-6"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <path
            d="M3 17a9 9 0 0 1 15-6.7L21 13"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      <!-- 设置 -->
      <span class="toolbar__sep"></span>
      <button
        class="toolbar__icon"
        type="button"
        :disabled="!store.model"
        :title="store.zh ? 'ERM 设置' : 'ERM settings'"
        @click="activeDialog = { kind: 'settings' }"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8" />
          <path
            d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.4"
          />
        </svg>
      </button>
      <!-- 放置模式激活时显示取消按钮 -->
      <button
        v-if="placementActive"
        class="toolbar__icon toolbar__icon--warn"
        type="button"
        :title="store.zh ? '取消放置（ESC）' : 'Cancel placement (ESC)'"
        @click="cancelPlacement"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8" />
          <path d="M15 9l-6 6M9 9l6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        </svg>
      </button>
      <!-- 右侧信息区 -->
      <span class="toolbar__spacer"></span>
      <span v-if="store.model" class="toolbar__file" :title="store.fileName">
        {{ store.fileName }}
        <span v-if="store.dirty" class="toolbar__dirty">*</span>
      </span>
      <span v-if="store.status" class="muted">{{ store.status }}</span>
      <!-- 自动保存开关：仅工程模式可用，放在右上角帮助按钮之前 -->
      <label
        v-if="store.isProjectMode"
        class="toolbar__autosave"
        :title="store.zh ? '编辑后自动写回工程文件' : 'Write changes back automatically'"
      >
        <input
          type="checkbox"
          :checked="store.autoSave"
          @change="void store.setAutoSave(($event.target as HTMLInputElement).checked)"
        />
        <span>{{ store.zh ? '自动保存' : 'Auto-save' }}</span>
      </label>
      <span class="toolbar__sep"></span>
      <!-- 语言切换：显示当前语言，点击切到另一种 -->
      <button
        class="toolbar__icon toolbar__icon--lang"
        type="button"
        :title="store.zh ? 'Switch to English' : '切换到中文'"
        :aria-label="store.zh ? 'Switch to English' : '切换到中文'"
        @click="store.toggleLocale()"
      >
        <span>{{ store.zh ? '中' : 'EN' }}</span>
      </button>
      <button
        class="toolbar__icon"
        type="button"
        :title="store.zh ? '帮助与快捷键（?）' : 'Help & shortcuts (?'"
        @click="activeDialog = { kind: 'help' }"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8" />
          <path
            d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-1 .5-1.5 1-1.5 2.2"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
          />
          <circle cx="12" cy="17.5" r="0.8" fill="currentColor" />
        </svg>
      </button>
      <button
        class="toolbar__icon"
        type="button"
        :title="
          theme === 'dark'
            ? store.zh
              ? '切换到浅色主题'
              : 'Switch to light theme'
            : store.zh
              ? '切换到深色主题'
              : 'Switch to dark theme'
        "
        :aria-label="theme === 'dark' ? '浅色主题' : '深色主题'"
        @click="toggleTheme"
      >
        <svg v-if="theme === 'dark'" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="4.2" fill="currentColor" />
          <g stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
            <path
              d="M12 2.4v2.4M12 19.2v2.4M2.4 12h2.4M19.2 12h2.4M5.2 5.2l1.7 1.7M17.1 17.1l1.7 1.7M18.8 5.2l-1.7 1.7M6.9 17.1l-1.7 1.7"
            />
          </g>
        </svg>
        <svg v-else viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20 14.4A8.4 8.4 0 0 1 9.6 4a8.4 8.4 0 1 0 10.4 10.4Z" fill="currentColor" />
        </svg>
      </button>
    </header>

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
        <div v-if="store.isProjectMode" class="project-panel">
          <div class="project-panel__head">
            <span class="project-panel__name" :title="store.projectFolder?.name">
              {{ store.projectFolder?.name }}
            </span>
            <!-- 新建工程文件统一走工具栏加号，这里只保留刷新与关闭 -->
            <!-- 刷新侧栏列表（同步外部改动） -->
            <button
              class="project-panel__mini"
              type="button"
              :title="store.zh ? '刷新工程文件列表' : 'Refresh project list'"
              @click="void store.refreshProjectFiles()"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" width="14" height="14">
                <path
                  d="M4 12a8 8 0 0 1 13.6-5.7L20 8M20 4v4h-4M20 12a8 8 0 0 1-13.6 5.7L4 16M4 20v-4h4"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </button>
            <button
              class="project-panel__close"
              type="button"
              :title="store.zh ? '关闭工程' : 'Close project'"
              @click="handleCloseProjectClick"
            >
              ×
            </button>
          </div>
          <ul class="project-panel__list">
            <li v-for="row in store.projectTreeRows" :key="row.path">
              <!-- 目录行：SVG 折叠箭头（展开时旋转 90°）+ 文件夹图标 -->
              <button
                v-if="row.isDir"
                class="project-panel__file project-panel__file--dir"
                type="button"
                :style="{ paddingLeft: `${6 + row.depth * 14}px` }"
                :title="row.path"
                @click="store.toggleProjectDir(row.path)"
              >
                <svg
                  class="project-panel__chevron"
                  :class="{ 'project-panel__chevron--open': row.expanded }"
                  viewBox="0 0 16 16"
                  aria-hidden="true"
                >
                  <path
                    d="M6 3.5 10.5 8 6 12.5"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.6"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
                <svg class="project-panel__icon" viewBox="0 0 16 16" aria-hidden="true">
                  <path
                    d="M1.75 3.5h4.2l1.2 1.6h7.1a.75.75 0 0 1 .75.75v7.4a.75.75 0 0 1-.75.75H1.75a.75.75 0 0 1-.75-.75V4.25a.75.75 0 0 1 .75-.75Z"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.1"
                  />
                </svg>
                <span class="project-panel__label">{{ row.name }}</span>
              </button>
              <!-- 文件行：文件图标 + 名称，当前文件高亮；
                   左侧 17px 占位对齐目录行的折叠箭头（12px）+ 间距（5px），
                   使同一层级的文件与目录图标严格对齐 -->
              <button
                v-else
                class="project-panel__file"
                :class="{ 'project-panel__file--active': row.path === store.projectPath }"
                type="button"
                :style="{ paddingLeft: `${6 + row.depth * 14 + 17}px` }"
                :title="row.path"
                @click="handleProjectFileClick(row.path)"
              >
                <svg class="project-panel__icon" viewBox="0 0 16 16" aria-hidden="true">
                  <path
                    d="M4 1.75h5.5L13 5.25v9a.75.75 0 0 1-.75.75h-8.5a.75.75 0 0 1-.75-.75v-11.5a.75.75 0 0 1 .75-.75Z"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.1"
                  />
                  <path d="M9.25 1.9V5.4h3.5" fill="none" stroke="currentColor" stroke-width="1.1" />
                </svg>
                <span class="project-panel__label">{{ row.name }}</span>
              </button>
            </li>
            <li v-if="!store.projectTreeRows.length" class="project-panel__empty">
              {{ store.zh ? '工程内没有可显示的文件' : 'No supported files in this project' }}
            </li>
          </ul>
        </div>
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
      <!-- 工程内没有 .erm 时也保持工程界面，只把画布换成引导文案 -->
      <div v-if="!store.model" class="workspace__placeholder">
        <strong>{{ store.zh ? '工程内还没有 .erm 模型' : 'No .erm model in this project' }}</strong>
        <span>
          {{
            store.zh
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

    <main v-else class="empty">
      <div class="empty__card">
        <h1>{{ store.zh ? '查看和编辑 ERMaster 模型' : 'View and edit ERMaster models' }}</h1>
        <p>
          {{ store.zh ? '点击“打开 .erm”，或把 .erm 文件拖入此窗口。' : 'Open or drop an .erm file.' }}
          <br />
          {{
            store.zh
              ? '所有文件解析和处理，均在本地内完成，不会上传任何数据。'
              : 'All file parsing and processing are completed locally, and no data will be uploaded.'
          }}
        </p>
        <div class="empty__actions">
          <button class="button button--primary" type="button" @click="openFile">
            {{ store.zh ? '选择 .erm 文件' : 'Choose .erm file' }}
          </button>
        </div>
        <p class="muted empty__hint">
          {{
            store.zh
              ? '支持画布、弹窗编辑、撤销重做、另存为，以及 DDL、HTML、Excel、SVG、PNG 导出。'
              : 'Canvas, dialog editing, undo/redo, save-as, and DDL/HTML/Excel/SVG/PNG export are available.'
          }}
        </p>
      </div>
    </main>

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

    <AppDialog
      v-else-if="activeDialog?.kind === 'help'"
      :title="store.zh ? '帮助与快捷键' : 'Help & shortcuts'"
      width="560px"
      @close="activeDialog = null"
    >
      <div class="help">
        <h3 class="help__section">{{ store.zh ? '画布操作' : 'Canvas' }}</h3>
        <ul class="help__list">
          <li>
            <kbd>{{ store.zh ? '双击画布' : 'Double-click canvas' }}</kbd>
            <span>{{ store.zh ? '打开 ERM 设置（画布详情）' : 'Open ERM settings' }}</span>
          </li>
          <li>
            <kbd>{{ store.zh ? '双击节点' : 'Double-click node' }}</kbd>
            <span>{{ store.zh ? '编辑表/字段/备注/组/关系' : 'Edit table / column / note / group / relation' }}</span>
          </li>
          <li>
            <kbd>{{ store.zh ? '鼠标滚轮' : 'Mouse wheel' }}</kbd>
            <span>{{ store.zh ? '缩放画布' : 'Zoom canvas' }}</span>
          </li>
          <li>
            <kbd>{{ store.zh ? '拖动节点' : 'Drag node' }}</kbd>
            <span>{{ store.zh ? '移动位置' : 'Move position' }}</span>
          </li>
          <li>
            <kbd>{{ store.zh ? '悬停右下角 + 拖拽' : 'Hover bottom-right corner + drag' }}</kbd>
            <span>{{ store.zh ? '调整节点大小' : 'Resize node' }}</span>
          </li>
        </ul>
        <h3 class="help__section">{{ store.zh ? '快捷键' : 'Keyboard shortcuts' }}</h3>
        <ul class="help__list">
          <li>
            <kbd>{{ isMac ? '⌘Z' : 'Ctrl+Z' }}</kbd>
            <span>{{ store.zh ? '撤销' : 'Undo' }}</span>
          </li>
          <li>
            <kbd>{{ isMac ? '⇧⌘Z' : 'Ctrl+Y' }}</kbd>
            <span>{{ store.zh ? '重做' : 'Redo' }}</span>
          </li>
          <li>
            <kbd>{{ isMac ? '⌘A' : 'Ctrl+A' }}</kbd>
            <span>{{ store.zh ? '画布上选中第一个可编辑节点' : 'Select first node on canvas' }}</span>
          </li>
          <li>
            <kbd>{{ isMac ? '⌘C' : 'Ctrl+C' }}</kbd>
            <span>{{ store.zh ? '复制选中节点到内存剪贴板' : 'Copy selected node to clipboard' }}</span>
          </li>
          <li>
            <kbd>{{ isMac ? '⌘V' : 'Ctrl+V' }}</kbd>
            <span>{{ store.zh ? '粘贴节点（偏移位置 + 名称加 _copy）' : 'Paste node (offset + rename _copy)' }}</span>
          </li>
          <li>
            <kbd>{{ isMac ? '⌘D' : 'Ctrl+D' }}</kbd>
            <span>{{ store.zh ? '快速复制（原地偏移）' : 'Quick duplicate' }}</span>
          </li>
          <li>
            <kbd>Delete / Backspace</kbd>
            <span>
              {{ store.zh ? '删除选中的表、视图、备注或关系' : 'Delete selected table, view, note, or relation' }}
            </span>
          </li>
          <li>
            <kbd>Esc</kbd>
            <span>{{ store.zh ? '取消放置模式 / 关闭下拉' : 'Cancel placement / close dropdown' }}</span>
          </li>
        </ul>
        <h3 class="help__section">{{ store.zh ? '关于' : 'About' }}</h3>
        <div class="help__about">
          <p>
            <template v-if="store.zh">
              本软件是
              <strong>ERMaster</strong>
              的 Web 版，核心功能参考 ERMaster for Eclipse 插件实现。该版本能够正常导入和编辑 *.erm
              文件，并保持相同的数据存储格式。
            </template>
            <template v-else>
              This is the Web version of
              <strong>ERMaster</strong>
              ; core features follow the ERMaster for Eclipse plugin. It can import and edit *.erm files and keeps the
              same data storage format.
            </template>
          </p>
          <p>
            {{ store.zh ? '作者' : 'Author' }}：
            <strong>ThinkGem</strong>
            &nbsp;·&nbsp; {{ store.zh ? '网址' : 'Website' }}：
            <a href="https://jeesite.com" target="_blank" rel="noopener">jeesite.com</a>
          </p>
        </div>
      </div>
      <template #footer>
        <button class="button button--primary" type="button" @click="activeDialog = null">
          {{ store.zh ? '关闭' : 'Close' }}
        </button>
      </template>
    </AppDialog>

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
    <AppDialog
      v-if="store.projectFilePreview"
      :title="store.projectFilePreview.name"
      width="720px"
      @close="store.closeProjectFilePreview()"
    >
      <p class="muted file-preview__path">{{ store.projectFilePreview.relativePath }}</p>
      <p class="muted file-preview__meta">
        {{ store.zh ? '大小' : 'Size' }}：{{ formatFileSize(store.projectFilePreview.size) }}
      </p>
      <!-- HTML 提供渲染与源码两种方式；渲染使用无脚本沙箱，避免执行页面脚本 -->
      <div v-if="previewIsHtml" class="file-preview__tabs">
        <button
          class="file-preview__tab"
          :class="{ 'file-preview__tab--active': previewMode === 'render' }"
          type="button"
          @click="previewMode = 'render'"
        >
          {{ store.zh ? '渲染' : 'Rendered' }}
        </button>
        <button
          class="file-preview__tab"
          :class="{ 'file-preview__tab--active': previewMode === 'source' }"
          type="button"
          @click="previewMode = 'source'"
        >
          {{ store.zh ? '源码' : 'Source' }}
        </button>
      </div>
      <iframe
        v-if="previewIsHtml && previewMode === 'render'"
        class="file-preview__frame"
        :srcdoc="store.projectFilePreview.content"
        sandbox=""
        referrerpolicy="no-referrer"
        :title="store.projectFilePreview.name"
      ></iframe>
      <pre v-else-if="store.projectFilePreview.kind === 'text'" class="file-preview__body">{{
        store.projectFilePreview.content
      }}</pre>
      <img
        v-if="store.projectFilePreview.kind === 'image' && store.projectFilePreview.dataUrl"
        class="file-preview__image"
        :src="store.projectFilePreview.dataUrl"
        :alt="store.projectFilePreview.name"
      />
      <p v-else-if="store.projectFilePreview.kind === 'image'" class="muted">
        {{ store.zh ? '正在加载图片…' : 'Loading image…' }}
      </p>
      <p v-else-if="store.projectFilePreview.kind === 'too-large'" class="banner">
        {{ store.zh ? '文件超过 10MB，已跳过内容预览。' : 'File is larger than 10 MB; content preview skipped.' }}
      </p>
      <p v-else-if="store.projectFilePreview.kind === 'binary'" class="banner">
        {{ store.zh ? '暂不支持该文件格式内容预览。' : 'Content preview is not supported for this file format.' }}
      </p>
      <p v-if="store.error" class="banner">{{ store.error }}</p>
      <template #footer>
        <button v-if="previewCanOpenInApp" class="button" type="button" @click="void store.openPreviewInApp()">
          {{ store.zh ? '在 DBX 中打开' : 'Open in DBX' }}
        </button>
        <button class="button" type="button" @click="void store.openPreviewExternally()">
          {{ store.zh ? '用系统应用打开' : 'Open with system app' }}
        </button>
        <button class="button" type="button" @click="void store.revealPreviewInFolder()">{{ fileManagerLabel }}</button>
        <button class="button" type="button" @click="store.closeProjectFilePreview()">
          {{ store.zh ? '关闭' : 'Close' }}
        </button>
      </template>
    </AppDialog>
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

.toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border);
  background: var(--panel);
  flex: 0 0 auto;
}

.toolbar__brand {
  font-weight: 700;
  margin-left: 4px;
  margin-right: 4px;
}

.toolbar__file {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 32%;
}

.toolbar__spacer {
  flex: 1;
}

.toolbar__dirty {
  color: var(--accent);
  font-weight: 700;
}

/** 工具栏分割线 */
.toolbar__sep {
  flex: 0 0 auto;
  width: 1px;
  height: 20px;
  margin: 0 4px;
  background: var(--border);
}

/** 工具栏自动保存开关（工程模式，帮助按钮之前） */
.toolbar__autosave {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 4px;
  font-size: 12px;
  color: var(--muted);
  white-space: nowrap;
  cursor: pointer;
}

.toolbar__autosave input {
  margin: 0;
  cursor: pointer;
}

/** 非 .erm 文件预览对话框 */
.file-preview__path {
  margin: 0 0 4px;
  font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 12px;
  word-break: break-all;
}

.file-preview__meta {
  margin: 0 0 8px;
  font-size: 12px;
}

/** HTML 渲染 / 源码切换 */
.file-preview__tabs {
  display: flex;
  gap: 6px;
  margin: 0 0 8px;
}

.file-preview__tab {
  padding: 3px 10px;
  border: 1px solid var(--border);
  border-radius: 5px;
  background: transparent;
  color: var(--muted);
  font-size: 12px;
  cursor: pointer;
}

.file-preview__tab--active {
  border-color: var(--accent);
  color: var(--accent);
}

/** HTML 渲染容器；无脚本沙箱 */
.file-preview__frame {
  width: 100%;
  height: 52vh;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: #fff;
}

/** 图片预览 */
.file-preview__image {
  display: block;
  max-width: 100%;
  max-height: 52vh;
  margin: 0 auto;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: #fff;
  object-fit: contain;
}

.file-preview__body {
  max-height: 52vh;
  margin: 0;
  padding: 10px 12px;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface-2, rgba(127, 127, 127, 0.06));
  font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}

/** 图标按钮统一风格 */
.toolbar__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  color: var(--text);
  cursor: pointer;
  transition:
    background 0.15s,
    border-color 0.15s,
    color 0.15s;
}

/* 语言切换按钮：图标位显示 中 / EN 文字 */
.toolbar__icon--lang span {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

/* 打开工程 + 历史箭头组合 */
.toolbar__split {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.toolbar__icon--mini {
  width: 16px;
  height: 30px;
}

.toolbar__icon--mini svg {
  width: 14px;
  height: 14px;
}

/* 历史下拉：点击遮罩关闭 */
.toolbar__history-backdrop {
  position: fixed;
  inset: 0;
  z-index: 40;
}

.toolbar__history {
  position: absolute;
  top: calc(100% + 4px);
  /* 组合按钮位于工具栏最左侧，向左对齐会溢出屏幕，改为向右展开 */
  left: 0;
  z-index: 50;
  min-width: min(440px, calc(100vw - 120px));
  max-width: min(840px, calc(100vw - 120px));
  max-height: 320px;
  overflow-y: auto;
  margin: 0;
  padding: 4px;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface, #fff);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.16);
}

/* 每行：打开按钮占满剩余宽度，右侧固定放删除按钮 */
.toolbar__history li {
  display: flex;
  align-items: center;
}

.toolbar__history button {
  display: grid;
  grid-template-columns: 14px minmax(0, 1fr);
  column-gap: 6px;
  align-items: center;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--text);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}

.toolbar__history-open {
  flex: 1;
  min-width: 0;
}

.toolbar__history-delete {
  display: inline-flex;
  flex: 0 0 26px;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  margin-right: 2px;
  padding: 0;
  color: var(--muted);
}

.toolbar__history button:hover {
  background: var(--hover);
}

.toolbar__history-delete:hover {
  background: rgb(211 47 47 / 10%);
  color: var(--danger, #d32f2f);
}

.toolbar__history svg {
  grid-row: 1 / span 2;
  width: 14px;
  height: 14px;
  color: var(--muted);
}

/* 工程名与脱敏路径分两行显示，过长时省略 */
.toolbar__history-name,
.toolbar__history-label {
  grid-column: 2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.toolbar__history-label {
  color: var(--muted);
  font-size: 10px;
}

.toolbar__icon:hover:not(:disabled) {
  background: var(--hover, rgb(128 128 128 / 10%));
  color: var(--accent);
}

.toolbar__icon:active:not(:disabled) {
  background: var(--hover, rgb(128 128 128 / 18%));
}

.toolbar__icon:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.toolbar__icon svg {
  width: 18px;
  height: 18px;
  pointer-events: none;
}

/** 警告色：取消放置按钮 */
.toolbar__icon--warn {
  color: var(--danger, #d32f2f);
  border-color: var(--danger, #d32f2f);
}

.toolbar__icon--warn:hover:not(:disabled) {
  background: rgb(211 47 47 / 10%);
}

/** 宿主标识 */
.toolbar__host {
  font-size: 11px;
  padding: 0 4px;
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

/* 工程模式文件列表：工程句柄已授权，点击切换文件，编辑按开关自动保存 */
.project-panel {
  display: flex;
  flex-direction: column;
  max-height: 45%;
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}

.project-panel__head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px 4px;
}

.project-panel__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
  font-size: 12px;
}

.project-panel__close {
  border: 0;
  background: transparent;
  color: var(--muted);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  padding: 0 2px;
}

.project-panel__close:hover {
  color: var(--text);
}

.project-panel__mini {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--muted);
  border-radius: 4px;
  cursor: pointer;
  opacity: 0.6;
  transition:
    background-color 0.12s ease,
    opacity 0.12s ease,
    color 0.12s ease;
}
.project-panel__mini:hover {
  opacity: 1;
  color: var(--text);
  background-color: rgba(128, 128, 128, 0.12);
}

.project-panel__list {
  list-style: none;
  margin: 0;
  padding: 0 6px 8px;
  overflow: auto;
}

.project-panel__file {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  text-align: left;
  border: 0;
  background: transparent;
  color: var(--text);
  font-size: 12px;
  padding: 4px 6px;
  border-radius: 4px;
  cursor: pointer;
  overflow: hidden;
  white-space: nowrap;
}

.project-panel__file:hover {
  background: var(--hover);
}

/* 目录行：chevron 与名称对齐 */
.project-panel__file--dir {
  color: var(--text);
}

/* 折叠箭头：默认指向右侧，展开时旋转 90 度 */
.project-panel__chevron {
  flex: 0 0 12px;
  width: 12px;
  height: 12px;
  color: var(--muted);
  transition: transform 0.12s ease;
}

.project-panel__chevron--open {
  transform: rotate(90deg);
}

/* 目录 / 文件图标 */
.project-panel__icon {
  flex: 0 0 14px;
  width: 14px;
  height: 14px;
  color: var(--muted);
}

.project-panel__file--active .project-panel__icon {
  color: var(--accent, #4080ff);
}

.project-panel__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.project-panel__file--active {
  background: var(--accent-soft, rgba(64, 128, 255, 0.16));
  color: var(--accent, #4080ff);
  font-weight: 600;
}

.project-panel__empty {
  padding: 4px 6px;
  font-size: 12px;
  color: var(--muted);
}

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

/* 帮助对话框 */
.help {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 4px 0 8px;
}
.help__section {
  margin: 14px 0 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.help__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.help__list li {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
.help__list kbd {
  display: inline-block;
  padding: 2px 8px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--panel);
  font-family: var(--mono);
  font-size: 12px;
  min-width: 80px;
  text-align: center;
  color: var(--text);
}
.help__list span {
  color: var(--text);
}
.help__about {
  margin-top: 4px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--panel);
}
.help__about p {
  margin: 4px 0;
  font-size: 13px;
}
.help__about a {
  color: var(--accent);
  text-decoration: none;
}
.help__about a:hover {
  text-decoration: underline;
}

.app__tree {
  height: min(65vh, 640px);
  border: 1px solid var(--border);
  border-radius: 5px;
}

.empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.empty__card {
  max-width: 460px;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 12px;
  align-items: center;
}

.empty__card h1 {
  font-size: 20px;
  margin: 0;
}

.empty__card p {
  margin: 0;
  line-height: 1.6;
}

/** 首屏底部说明：与上方按钮之间额外留白，视觉上更透气 */
.empty__hint {
  margin-top: 8px;
}

@media (max-width: 1100px) {
  .toolbar {
    flex-wrap: wrap;
  }

  .toolbar__spacer {
    display: none;
  }
}
</style>
