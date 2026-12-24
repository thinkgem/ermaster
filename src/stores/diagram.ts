/**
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
import type { SvgPalette } from '../core/export/svg'
import { ddlFileName, ddlRelativePath, ddlZipFileName } from '../core/export/paths'
import { createZip } from '../core/export/zip'
import { loadStaticFileFromQuery } from '../static-file'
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
import { createCanvasNode, type CanvasNodeKind } from '../core/model/node-factory'
import type { DiagramModel } from '../core/model/types'
import { toSettingsDraft, writeSettingsDraft, type ErSettingsDraft } from '../core/model/settings'
import type { XmlElement } from '../core/xml/types'
import { createElement, createLeaf, setChildText, childText } from '../core/xml/types'
import { uniqueName } from '../core/model/node-factory'
import { getHost, hostReady, isZhLocale, type ProjectEntry, type ProjectFolderHandle } from '../bridge/host'
import { onFilesDropped, pickTextFiles, saveBinaryFile, saveTextFile } from '../bridge/files'
import {
  DBX_IN_APP_FILE_EXTENSIONS,
  canOpenProjectByRef,
  canUseHostRecentFolders,
  canUseProjectMode,
  closeProjectFolder,
  listProjectFiles,
  listRecentProjectFolders,
  openProjectFolderByRef,
  pickProjectFolder,
  projectExportPath,
  readProjectBinary,
  readProjectText,
  openProjectFileExternally,
  openProjectFileInApp,
  canChunkProjectWrite,
  writeProjectBinary,
  writeProjectText,
} from '../bridge/project'
// 内置模板（fixtures/template.erm）直接内联进构建产物：
// 插件 UI 运行在 sandbox iframe 中，打包后无法 fetch 包内文件，运行时会报 "Load failed"。
import templateErmSource from '../../fixtures/template.erm?raw'

/** 支持的模型导出格式 */
export type ExportFormat = 'ddl' | 'html' | 'xlsx' | 'svg' | 'png'

/** 多数据库选择：优先宿主 storage，不可用时回退 localStorage；浏览器预览也能跨会话记忆 */
const DDL_DATABASES_STORAGE_KEY = 'erm.export.ddlDatabases'

/**
 * 宿主插件桥单次请求上限 2MiB（JSON 序列化后的字节数），留 64KiB 余量给路径等参数。
 * 超过上限时宿主会返回 “Plugin bridge request is too large”，需要退回分块另存通道。
 */
const BRIDGE_PAYLOAD_LIMIT = 2 * 1024 * 1024 - 64 * 1024

/** 估算写入工程目录时单次桥接请求的载荷大小 */
function silentWritePayloadBytes(content: string | Uint8Array): number {
  if (typeof content === 'string') {
    // 文本作为 JSON 字符串字段传输，换行、引号和中文字符都会被转义
    return new TextEncoder().encode(JSON.stringify(content)).byteLength
  }
  // 二进制以 base64 字符串传输，体积约为原始字节的 4/3
  return Math.ceil(content.byteLength / 3) * 4
}

/** localStorage 安全读写，宿主不可用时兜底 */
function readLocalDdlDatabases(): string[] | null {
  try {
    const raw = localStorage.getItem(DDL_DATABASES_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed.filter((item) => typeof item === 'string')
  } catch {
    /* localStorage 不可用时忽略 */
  }
  return null
}

function writeLocalDdlDatabases(databases: string[]): void {
  try {
    localStorage.setItem(DDL_DATABASES_STORAGE_KEY, JSON.stringify(databases))
  } catch {
    /* 忽略 */
  }
}
let sessionDdlDatabases: string[] | null = null

/** 清理持久化值并保持用户选择顺序 */
function normalizeDdlDatabases(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null
  return [...new Set(value.filter((item): item is string => typeof item === 'string' && item.length > 0))]
}

/** 导出格式选择：与多数据库选择一致，优先宿主 storage，不可用时回退 localStorage */
const EXPORT_FORMATS_STORAGE_KEY = 'erm.export.formats'

/** 全部合法导出格式，用于过滤历史残留值 */
const EXPORT_FORMAT_IDS: ReadonlySet<ExportFormat> = new Set(['ddl', 'html', 'xlsx', 'svg', 'png'])

/** localStorage 安全读写，宿主不可用时兜底 */
function readLocalExportFormats(): ExportFormat[] | null {
  try {
    const raw = localStorage.getItem(EXPORT_FORMATS_STORAGE_KEY)
    if (!raw) return null
    return normalizeExportFormats(JSON.parse(raw))
  } catch {
    /* localStorage 不可用时忽略 */
  }
  return null
}

function writeLocalExportFormats(formats: ExportFormat[]): void {
  try {
    localStorage.setItem(EXPORT_FORMATS_STORAGE_KEY, JSON.stringify(formats))
  } catch {
    /* 忽略 */
  }
}
let sessionExportFormats: ExportFormat[] | null = null

/** 清理持久化值并保持用户勾选顺序；返回 null 表示无有效历史 */
function normalizeExportFormats(value: unknown): ExportFormat[] | null {
  if (!Array.isArray(value)) return null
  return [...new Set(value.filter((item): item is ExportFormat => EXPORT_FORMAT_IDS.has(item as ExportFormat)))]
}

/** 深拷贝 XML 子树，用于复制节点 */
function cloneElement(source: XmlElement, newId?: string): XmlElement {
  const cloned: XmlElement = {
    name: source.name,
    attributes: { ...source.attributes },
    text: source.text,
    children: source.children.map((child) => cloneElement(child)),
  }
  if (newId) cloned.children = cloned.children.map((child) => (child.name === 'id' ? { ...child, text: newId } : child))
  for (const child of cloned.children) child.parent = cloned
  return cloned
}

/** 读取插件自己的持久化记录；宿主存储不可用时返回 null */
async function readRecentProjectStorage(): Promise<unknown> {
  const host = getHost()
  if (!host?.storage || host.capabilities.storage === false) return null
  try {
    return await host.storage.get<unknown>(RECENT_PROJECTS_KEY)
  } catch {
    return null
  }
}

/** 释放目录句柄（失败不影响本地状态） */
async function closeProjectFolderHandle(folderHandleId: string): Promise<void> {
  try {
    await closeProjectFolder(folderHandleId)
  } catch {
    // 句柄可能已被宿主清理，忽略
  }
}

/** 读取当前主题的 CSS 变量，作为 SVG/PNG 导出的配色 */
function exportPalette(): Partial<SvgPalette> {
  if (typeof window === 'undefined') return {}
  const styles = getComputedStyle(window.document.documentElement)
  const read = (name: string, fallback: string): string => styles.getPropertyValue(name).trim() || fallback
  return {
    background: read('--bg', '#ffffff'),
    border: read('--border', '#e3e6eb'),
    text: read('--text', '#1f2329'),
    muted: read('--muted', '#7a828e'),
    accent: read('--accent', '#2f6fed'),
    panel: read('--panel', '#f7f8fa'),
  }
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

/** 读取上次的导出格式选择；优先宿主 storage，再 localStorage，最后会话内存 */
async function loadExportFormats(): Promise<ExportFormat[] | null> {
  const host = getHost()
  if (host?.storage && host.capabilities.storage !== false) {
    try {
      const saved = normalizeExportFormats(await host.storage.get(EXPORT_FORMATS_STORAGE_KEY))
      if (saved !== null) {
        sessionExportFormats = [...saved]
        writeLocalExportFormats(saved)
        return [...saved]
      }
    } catch {
      // 宿主存储不可用时继续尝试 localStorage
    }
  }
  const localSaved = readLocalExportFormats()
  if (localSaved !== null) {
    sessionExportFormats = [...localSaved]
    return [...localSaved]
  }
  return sessionExportFormats === null ? null : [...sessionExportFormats]
}

/** 记住导出格式顺序；宿主和 localStorage 双写，失败只影响跨会话记忆 */
async function rememberExportFormats(formats: ExportFormat[]): Promise<void> {
  const normalized = normalizeExportFormats(formats) ?? []
  sessionExportFormats = [...normalized]
  writeLocalExportFormats(normalized)
  const host = getHost()
  if (host?.storage && host.capabilities.storage !== false) {
    try {
      await host.storage.set(EXPORT_FORMATS_STORAGE_KEY, normalized)
    } catch {
      // 已保留 localStorage 和会话记忆
    }
  }
}

/** 当前选中的对象类型 */
export type SelectionKind =
  | 'diagram'
  | 'table'
  | 'view'
  | 'note'
  | 'relation'
  | 'sequence'
  | 'word'
  | 'columnGroup'
  | 'column'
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
      return model.columnGroups.some(
        (group) =>
          group.id === selection.columnGroupId && group.columns.some((column) => column.id === selection.columnId),
      )
    }
    return [...model.tables, ...model.views].some(
      (owner) => owner.id === selection.ownerId && owner.columns.some((column) => column.id === selection.columnId),
    )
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

/** 最近工程的本地存储键（保存名称 + 不透明授权 id + 脱敏路径标签） */
const RECENT_PROJECTS_KEY = 'erm.project.recent'
/** 用户从下拉中删除的历史条目键；宿主历史没有删除接口，只能在插件侧隐藏 */
const HIDDEN_RECENT_PROJECTS_KEY = 'erm.project.recent.hidden'

/** 读取隐藏名单：宿主存储优先，回退 localStorage */
async function readHiddenRecentProjects(): Promise<Set<string>> {
  let values: unknown = null
  const host = getHost()
  if (host?.storage && host.capabilities.storage !== false) {
    try {
      values = await host.storage.get<unknown>(HIDDEN_RECENT_PROJECTS_KEY)
    } catch {
      // 宿主存储不可用时继续尝试 localStorage
    }
  }
  if (!Array.isArray(values)) {
    try {
      const raw = localStorage.getItem(HIDDEN_RECENT_PROJECTS_KEY)
      values = raw ? JSON.parse(raw) : null
    } catch {
      // localStorage 不可用时按空名单处理
    }
  }
  return new Set(Array.isArray(values) ? values.filter((item): item is string => typeof item === 'string') : [])
}

/** 持久化隐藏名单 */
async function writeHiddenRecentProjects(keys: Set<string>): Promise<void> {
  const values = [...keys]
  const host = getHost()
  if (host?.storage && host.capabilities.storage !== false) {
    void Promise.resolve(host.storage.set(HIDDEN_RECENT_PROJECTS_KEY, values)).catch(() => {})
  }
  try {
    localStorage.setItem(HIDDEN_RECENT_PROJECTS_KEY, JSON.stringify(values))
  } catch {
    // localStorage 不可用时忽略
  }
}

/** 判断相对路径是否为 .erm 模型文件（不区分大小写） */
function isErmPath(relativePath: string): boolean {
  return relativePath.toLowerCase().endsWith('.erm')
}

/**
 * 工程目录树显示的文件类型：ERMaster 自身格式与导出产物（.erm、HTML 报告、
 * SVG、PNG、Excel 工作簿），以及 DBX 可在页签打开的 SQL/脚本格式。
 * 与预览对话框共用 DBX_IN_APP_FILE_EXTENSIONS，避免两处白名单不一致。
 * projectFiles 仍保留完整列表，供文件存在性判断等其它逻辑使用。
 */
const PROJECT_TREE_FILE_EXTENSIONS = new Set([
  'erm',
  'html',
  'htm',
  'xlsx',
  'xls',
  'png',
  'svg',
  ...DBX_IN_APP_FILE_EXTENSIONS,
])

/**
 * 可解析为文本并在预览对话框展示的扩展名白名单。
 * 只列明确能按文本读取的格式（含 DBX 支持的 SQL/脚本与 HTML 报告），
 * 白名单外的扩展名一律按不可解析处理，不再尝试当文本读取。
 */
const TEXT_PREVIEW_FILE_EXTENSIONS = new Set([
  ...DBX_IN_APP_FILE_EXTENSIONS,
  'html',
  'htm',
  'xhtml',
  'json',
  'jsonc',
  'xml',
  'yaml',
  'yml',
  'md',
  'markdown',
  'txt',
  'csv',
  'tsv',
  'log',
  'ini',
  'conf',
  'properties',
  'env',
  'sh',
  'bash',
  'ps1',
  'bat',
  'cmd',
  'css',
  'ts',
  'tsx',
])

/** 单个文本预览的大小上限，超过则只展示路径与大小，避免卡顿 */
const MAX_TEXT_PREVIEW_BYTES = 10 * 1024 * 1024

/** 可在预览对话框内查看的图片扩展名与 MIME；svg 同样按图片渲染，避免只显示源码 */
const IMAGE_PREVIEW_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
}

/** 文件预览内容 */
interface ProjectFilePreview {
  /** 工程内相对路径 */
  relativePath: string
  /** 文件名 */
  name: string
  /** 文件大小（宿主未提供时为 null） */
  size: number | null
  /** text = 展示内容；image = 图片；binary = 二进制；too-large = 超过预览上限 */
  kind: 'text' | 'image' | 'binary' | 'too-large'
  /** 文本内容（kind=text 时有效） */
  content: string
  /** 图片 data URL（kind=image 时按需加载） */
  dataUrl: string
}

/** 取小写扩展名，无扩展名返回空串 */
function extensionOf(relativePath: string): string {
  const name = relativePath.split('/').pop() ?? relativePath
  return name.includes('.') ? (name.split('.').pop()?.toLowerCase() ?? '') : ''
}

/** 最近工程条目：名称 + 历史授权的不透明 id + 脱敏路径标签 */
interface RecentProject {
  /** 工程目录名 */
  name: string
  /** 宿主最近授权 id（旧记录或宿主不支持时为 null） */
  id: string | null
  /** 宿主脱敏后的路径标签（旧记录为空串），仅用于展示 */
  label: string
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
  /** 轻量成功提示文本（右上角 toast），空串表示不显示 */
  const toast = ref('')
  /** toast 自动消失计时器 */
  let toastTimer: ReturnType<typeof setTimeout> | null = null
  /** 显示一条短暂的成功提示；连续触发会重置计时 */
  function notify(text: string): void {
    toast.value = text
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
      toast.value = ''
    }, 2400)
  }
  /** VueFlow 根容器引用，SVG/PNG 导出统一从它的 DOM 快照生成 */
  const vueFlowRoot = shallowRef<HTMLElement | null>(null)

  /** 设置 VueFlow DOM 引用，由 DiagramCanvas 在 mounted 时调用 */
  function setVueFlowRoot(el: HTMLElement | null): void {
    vueFlowRoot.value = el
  }

  /** 从 VueFlow 当前节点读出几何覆盖（computedPosition + dimensions），由 DiagramCanvas 挂上实现 */
  const canvasNodeOverridesAction = shallowRef<
    (() => Record<string, { x: number; y: number; width: number; height: number }>) | null
  >(null)

  /** 界面语言：null 表示跟随宿主 locale，手动切换后持久化 */
  const LOCALE_STORAGE_KEY = 'erm.ui.locale'
  const localeOverride = ref<'zh' | 'en' | null>(null)
  const zh = computed(() => (localeOverride.value ? localeOverride.value === 'zh' : isZhLocale()))

  /** 读取浏览器兜底的界面语言（宿主 storage 不可用时） */
  function readLocalLocale(): 'zh' | 'en' | null {
    try {
      const saved = localStorage.getItem(LOCALE_STORAGE_KEY)
      if (saved === 'zh' || saved === 'en') return saved
    } catch {
      /* localStorage 不可用时忽略 */
    }
    return null
  }

  /** 恢复上次手动选择的界面语言；没有记录时继续跟随宿主 */
  async function restoreLocale(): Promise<void> {
    const host = getHost()
    if (host?.storage && host.capabilities.storage !== false) {
      try {
        const saved = await host.storage.get<'zh' | 'en'>(LOCALE_STORAGE_KEY)
        if (saved === 'zh' || saved === 'en') {
          localeOverride.value = saved
          return
        }
      } catch {
        // 宿主存储不可用时继续尝试 localStorage
      }
    }
    localeOverride.value = readLocalLocale()
  }

  /** 手动切换界面语言并尽量跨会话记住选择（宿主 + localStorage 双写） */
  function setLocale(next: 'zh' | 'en'): void {
    localeOverride.value = next
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next)
    } catch {
      /* 忽略 */
    }
    const host = getHost()
    if (host?.storage && host.capabilities.storage !== false) {
      void Promise.resolve(host.storage.set(LOCALE_STORAGE_KEY, next)).catch(() => {})
    }
  }

  /** 在中英文之间切换 */
  function toggleLocale(): void {
    setLocale(zh.value ? 'en' : 'zh')
  }

  const database = computed(() => model.value?.database ?? '')
  /** 当前与已保存文本分开记录，撤销回保存点时 dirty 会自动归零 */
  const currentText = shallowRef('')
  const savedText = shallowRef('')
  const dirty = computed(() => currentText.value !== savedText.value)
  const history = shallowRef<HistoryEntry[]>([])
  const historyIndex = shallowRef(-1)
  const canUndo = computed(() => historyIndex.value >= 0)
  const canRedo = computed(() => historyIndex.value < history.value.length - 1)

  // ── 工程模式（DBX 目录句柄）──────────────────────────────────────────────
  /** 当前工程目录句柄；非 null 即处于工程模式 */
  const projectFolder = shallowRef<ProjectFolderHandle | null>(null)
  /** 工程内全部文件（relativePath 可直接用于读写；.erm 之外的文件只读预览） */
  const projectFiles = ref<ProjectEntry[]>([])
  /** 当前在预览对话框中展示的非 .erm 文件；null 表示关闭 */
  const projectFilePreview = ref<ProjectFilePreview | null>(null)
  /** 新建时目标文件已存在，等待用户确认覆盖的相对路径 */
  const pendingCreateOverwrite = ref<string | null>(null)
  /** 工程树中被显式折叠的目录相对路径集合 */
  const projectCollapsedDirs = ref<Set<string>>(new Set())
  /** 工程树中被显式展开的目录（目录默认全部折叠，需用户手动展开） */
  const projectExpandedDirs = ref<Set<string>>(new Set())
  /** 工程文件树的单行（按目录层级深度优先扁平化，便于模板直接渲染） */
  interface ProjectTreeRow {
    /** 节点显示名（目录名或文件名） */
    name: string
    /** 相对工程根的路径 */
    path: string
    /** 是否为目录 */
    isDir: boolean
    /** 缩进层级，0 为顶层 */
    depth: number
    /** 目录当前是否展开（文件恒为 false） */
    expanded: boolean
  }
  /** 把扁平的工程文件列表按 '/' 重建为树，并展平为带缩进的行 */
  const projectTreeRows = computed<ProjectTreeRow[]>(() => {
    interface Node {
      name: string
      path: string
      isDir: boolean
      children: Node[]
    }
    const rootNode: Node = { name: '', path: '', isDir: true, children: [] }
    for (const file of projectFiles.value) {
      if (!PROJECT_TREE_FILE_EXTENSIONS.has(extensionOf(file.relativePath))) continue
      const segments = file.relativePath.split('/')
      let cursor = rootNode
      for (let index = 0; index < segments.length; index += 1) {
        const name = segments[index]
        const isFile = index === segments.length - 1
        const path = segments.slice(0, index + 1).join('/')
        let child = cursor.children.find((node) => node.name === name && node.isDir === !isFile)
        if (!child) {
          child = { name, path, isDir: !isFile, children: [] }
          cursor.children.push(child)
        }
        cursor = child
      }
    }
    const rows: ProjectTreeRow[] = []
    /** 深度优先遍历：目录在前、同类型按名称自然排序（8,9,10,11 而非 10,11,8,9） */
    const walk = (node: Node, depth: number): void => {
      node.children.sort((left, right) =>
        left.isDir === right.isDir
          ? left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: 'base' })
          : left.isDir
            ? -1
            : 1,
      )
      for (const child of node.children) {
        // 目录默认全部折叠，只有用户手动展开过的目录才显示子节点
        const expanded =
          child.isDir && projectExpandedDirs.value.has(child.path) && !projectCollapsedDirs.value.has(child.path)
        rows.push({ name: child.name, path: child.path, isDir: child.isDir, depth, expanded })
        if (child.isDir && expanded) walk(child, depth + 1)
      }
    }
    walk(rootNode, 0)
    return rows
  })
  /** 折叠或展开工程树中的某个目录（记录显式状态，覆盖默认展开规则） */
  function toggleProjectDir(path: string): void {
    const collapsed = new Set(projectCollapsedDirs.value)
    const expanded = new Set(projectExpandedDirs.value)
    const row = projectTreeRows.value.find((item) => item.path === path)
    if (row?.expanded) {
      collapsed.add(path)
      expanded.delete(path)
    } else {
      collapsed.delete(path)
      expanded.add(path)
    }
    projectCollapsedDirs.value = collapsed
    projectExpandedDirs.value = expanded
  }
  /** 当前打开文件在工程内的相对路径；空串表示文件不属于工程 */
  const projectPath = ref('')
  /** 自动保存开关，工程模式下生效；默认关闭，由用户显式开启 */
  const autoSave = ref(false)
  /** 是否处于工程模式 */
  const isProjectMode = computed(() => Boolean(projectFolder.value))
  /** 宿主是否支持工程模式（决定是否展示“打开工程”入口） */
  const projectModeAvailable = ref(false)
  function forceRefreshProjectMode(): void {
    projectModeAvailable.value = canUseProjectMode()
  }
  /** 是否可以在工程内另存新路径（已有文档 + 工程句柄） */
  const canSaveProjectAs = computed(() => isProjectMode.value && Boolean(document.value))
  /** 自动保存 debounce 句柄 */
  let autoSaveTimer: ReturnType<typeof setTimeout> | null = null
  const AUTO_SAVE_DELAY = 800
  const AUTO_SAVE_STORAGE_KEY = 'erm.project.autoSave'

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
      scheduleAutoSave()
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

  /** 复制当前选中的节点（表/视图/备注），偏移位置并追加到画布 */
  function duplicateNode(): { id: string; kind: 'table' | 'view' | 'note' } | null {
    const sel = selection.value
    const m = model.value
    if (!m) return null
    // 找到当前选中的可复制节点
    let target: {
      kind: 'table' | 'view' | 'note'
      source: XmlElement
      x: number
      y: number
      physicalName?: string
      logicalName?: string
      text?: string
    } | null = null
    if (sel.kind === 'table') {
      const t = m.tables.find((item) => item.id === sel.id)
      if (t)
        target = {
          kind: 'table',
          source: t.source,
          x: t.x,
          y: t.y,
          physicalName: t.physicalName,
          logicalName: t.logicalName,
        }
    } else if (sel.kind === 'view') {
      const v = m.views.find((item) => item.id === sel.id)
      if (v)
        target = {
          kind: 'view',
          source: v.source,
          x: v.x,
          y: v.y,
          physicalName: v.physicalName,
          logicalName: v.logicalName,
        }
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

  /** 每次粘贴相对上一次位置的偏移量，保证连续粘贴不会重叠 */
  const PASTE_OFFSET = 40

  /**
   * 把当前选中项解析成可复制的画布节点。
   * 画布上点击表体时实际选中的是字段或列分组，而不是表本身，
   * 这里统一回退到所属表/视图，避免复制静默失败后粘贴出无关的旧节点。
   */
  function resolveCopyTarget(
    current: DiagramModel,
    sel: Selection,
  ): { kind: 'table' | 'view' | 'note'; source: XmlElement } | null {
    if (sel.kind === 'table' || sel.kind === 'view' || sel.kind === 'note') {
      const collection = sel.kind === 'table' ? current.tables : sel.kind === 'view' ? current.views : current.notes
      const found = collection.find((item) => item.id === sel.id)
      return found ? { kind: sel.kind, source: found.source } : null
    }
    // 字段：复制所属表/视图
    if (sel.kind === 'column') {
      const owner = [...current.tables, ...current.views].find((item) => item.id === sel.ownerId)
      return owner ? { kind: owner.kind, source: owner.source } : null
    }
    // 列分组：复制首个引用该分组的表/视图
    if (sel.kind === 'columnGroup') {
      const owner = [...current.tables, ...current.views].find((item) =>
        item.columns.some((column) => column.columnGroupId === sel.id),
      )
      return owner ? { kind: owner.kind, source: owner.source } : null
    }
    // 空白画布、关系线、词典、序列等不可复制
    return null
  }

  /** 把当前选中的节点（字段/列分组回退到所属表）深拷贝进内存剪贴板 */
  function copyNode(): boolean {
    const m = model.value
    if (!m) return false
    const target = resolveCopyTarget(m, selection.value)
    if (!target) {
      // 没有可复制的节点时清空剪贴板，防止随后粘贴出上一次复制的其他节点
      clipboard = []
      return false
    }
    clipboard = [{ kind: target.kind, source: cloneElement(target.source) }]
    return true
  }

  /** 粘贴剪贴板里的节点，逐次偏移 40px 追加到画布并选中 */
  function pasteNode(): { id: string; kind: 'table' | 'view' | 'note' } | null {
    const m = model.value
    if (!m || clipboard.length === 0) return null
    let result: { id: string; kind: 'table' | 'view' | 'note' } | null = null
    const ok = commit(zh.value ? '粘贴节点' : 'Paste node', () => {
      const physicalNames = [...m.tables, ...m.views].map((t) => t.physicalName)
      const target = clipboard[0]!
      const newId = nextObjectId(m)
      const cloned = cloneElement(target.source, newId)
      // 偏移位置：以剪贴板记录的上一次位置为基准，第二次及以后的粘贴依次错开
      const oldX = Number(childText(target.source, 'x')) || 0
      const oldY = Number(childText(target.source, 'y')) || 0
      setChildText(cloned, 'x', String(Math.round(oldX + PASTE_OFFSET)))
      setChildText(cloned, 'y', String(Math.round(oldY + PASTE_OFFSET)))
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
    if (!ok || !result) return null
    // 把本次粘贴位置写回剪贴板副本，作为下一次粘贴的基准，避免多次粘贴完全重叠
    const source = clipboard[0]!.source
    setChildText(source, 'x', String(Math.round((Number(childText(source, 'x')) || 0) + PASTE_OFFSET)))
    setChildText(source, 'y', String(Math.round((Number(childText(source, 'y')) || 0) + PASTE_OFFSET)))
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
    return commit(zh.value ? '删除列分组' : 'Delete column group', () => removeColumnGroup(model.value!, groupId))
  }

  /** 画布字段拖拽只重排普通字段块和完整组引用块 */
  function reorderTableEntries(tableId: string, entries: TableEntryRef[]): boolean {
    return commit(zh.value ? '调整字段顺序' : 'Reorder columns', () =>
      writeTableEntryOrder(model.value!, tableId, entries),
    )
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
    const relationIds = [
      ...new Set(
        current.relations
          .filter((relation) => relation.sourceTableId === id || relation.targetTableId === id)
          .map((relation) => relation.id),
      ),
    ]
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
    return commit(zh.value ? '调整节点大小' : 'Resize node', () => writeNodeSize(model.value!, { id, width, height }))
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
      if (target) {
        loadText(target.name, target.text)
        // 单文件模式下打开的文件不属于任何工程，清除工程内路径
        projectPath.value = ''
      }
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
    }
  }

  /**
   * 基于内置模板新建模型。
   * 模板来自 fixtures/template.erm（构建时内联），包含完整的词典、表、关系等，
   * 用户可在此基础上修改并另存为自己的模型。
   */
  async function newFromTemplate(): Promise<void> {
    try {
      loadText('untitled.erm', templateErmSource)
      // 模板新建不属于工程文件，直到用户手动保存
      projectPath.value = ''
      status.value = zh.value ? '已基于模板新建模型' : 'Created model from template'
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
    }
  }

  /**
   * 绑定一个已授权的工程目录：刷新文件列表并记录历史。
   * “打开工程”与“最近工程”共用，避免两处逻辑漂移。
   * 打开工程后不自动打开任何 .erm，由用户在左侧工程树中自行选择。
   */
  async function bindProjectFolder(folder: ProjectFolderHandle): Promise<boolean> {
    // 宿主按工作台实例回收句柄，不会因为我们切换到另一个工程就自动释放；
    // 这里主动释放上一个工程的句柄，避免反复切换时在同一工作台里累积。
    if (projectFolder.value && projectFolder.value.folderHandleId !== folder.folderHandleId) {
      await closeProjectFolderHandle(projectFolder.value.folderHandleId)
    }
    projectFolder.value = folder
    // 切换工程时重置目录展开状态（目录默认全部折叠）
    projectCollapsedDirs.value = new Set()
    projectExpandedDirs.value = new Set()
    projectFiles.value = await listProjectFiles(folder.folderHandleId)
    rememberRecentProject(folder.name, folder.id ?? null, folder.label ?? '')
    // 不自动打开工程内的 .erm：仅当当前文档本来就在该工程内时保持不动，否则清空画布
    const currentErmPath = projectPath.value
    const keepCurrent =
      Boolean(currentErmPath) &&
      projectFiles.value.some((file) => file.relativePath === currentErmPath && isErmPath(file.relativePath))
    if (!keepCurrent) {
      projectPath.value = ''
      document.value = null
      model.value = null
      currentText.value = ''
      savedText.value = ''
      history.value = []
      historyIndex.value = -1
      fileName.value = ''
      selection.value = { kind: 'diagram' }
    }
    getHost()?.setTitle?.(folder.name)
    if (!keepCurrent) {
      const hasErm = projectFiles.value.some((file) => isErmPath(file.relativePath))
      status.value = hasErm
        ? zh.value
          ? `已打开工程 ${folder.name}，请从左侧工程树选择 .erm`
          : `Project ${folder.name} opened; choose an .erm from the project tree`
        : zh.value
          ? '工程内没有 .erm 文件，可预览其它文件或新建 .erm'
          : 'No .erm file in this project; preview other files or create one'
    }
    return true
  }

  /**
   * 打开工程目录：原生目录框授权后递归列出工程内 .erm，
   * 并自动打开同名或第一个文件。
   *
   * defaultPath 让对话框直接定位到历史工程目录，用户只需确认。
   * 当前文档 dirty 且 force=false 时不真正打开，而是设置 pending 状态让 UI 弹框。
   */
  async function openProject(force = false, defaultRef?: string): Promise<boolean> {
    if (!force && dirty.value) {
      dirtyConfirmationAction.value = 'switch-project'
      dirtyConfirmationPending.value = true
      pendingDirtyAction = () => {
        void openProject(true, defaultRef)
      }
      return false
    }
    error.value = ''
    try {
      const folder = await pickProjectFolder(defaultRef)
      if (!folder) return false
      // 旧句柄由 bindProjectFolder 在绑定新工程时释放；工作台关闭时宿主的
      // 会话级回收会释放该实例剩余的句柄。
      return await bindProjectFolder(folder)
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
      return false
    }
  }

  /**
   * 从最近工程列表打开：
   * 1. 有持久化路径且宿主支持 → 免对话框秒开（路径必须是此前授权过的）；
   * 2. 秒开失败（目录移动/授权失效/旧宿主） → 弹出对话框并定位到该路径，用户确认即可；
   * 3. 没有路径的旧记录 → 按默认目录弹出对话框。
   */
  async function openRecentProject(index: number, force = false): Promise<boolean> {
    const entry = recentProjects.value[index]
    if (!entry) return false
    if (!force && dirty.value) {
      dirtyConfirmationAction.value = 'switch-project'
      dirtyConfirmationPending.value = true
      pendingDirtyAction = () => {
        void openRecentProject(index, true)
      }
      return false
    }
    error.value = ''
    if (entry.id && canOpenProjectByRef()) {
      try {
        const folder = await openProjectFolderByRef(entry.id)
        if (folder) return await bindProjectFolder(folder)
      } catch {
        // 目录已移动或被撤销授权，降级到对话框定位
      }
    }
    return openProject(true, entry.id ?? undefined)
  }

  /** 打开工程内指定 .erm 文件；force=true 时跳过 dirty 检查（如自动保存后重放） */
  async function openProjectFile(relativePath: string, force = false): Promise<boolean> {
    const folder = projectFolder.value
    if (!folder) return false
    if (!force && dirty.value) {
      dirtyConfirmationAction.value = 'switch-file'
      dirtyConfirmationPending.value = true
      pendingDirtyAction = () => {
        void openProjectFile(relativePath, true)
      }
      return false
    }
    try {
      const text = await readProjectText(folder.folderHandleId, relativePath)
      const name = relativePath.split('/').pop() || relativePath
      loadText(name, text)
      projectPath.value = relativePath
      status.value = zh.value ? `已打开 ${relativePath}` : `Opened ${relativePath}`
      return true
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
      return false
    }
  }

  /** 最近打开过的工程（名称 + 绝对路径，由插件自己持久化） */
  const recentProjects = ref<RecentProject[]>([])
  /** 被用户从下拉中移除的历史键（host storage 与 localStorage 双写） */
  const hiddenRecentProjects = shallowRef<Set<string>>(new Set())

  /** 历史条目的稳定键：优先用不透明授权 id，旧记录退回名称 */
  function recentProjectKey(item: RecentProject): string {
    return item.id ? `id:${item.id}` : `name:${item.name}`
  }

  /**
   * 读取最近工程：优先用宿主的历史（每条都带稳定授权 id 与脱敏路径，
   * 可直接免对话框重开），宿主不可用时回退到插件存储 / localStorage。
   * 已由用户从下拉中删除的条目会被过滤掉。
   */
  async function loadRecentProjects(): Promise<void> {
    hiddenRecentProjects.value = await readHiddenRecentProjects()
    let entries: RecentProject[] = []
    if (canUseHostRecentFolders()) {
      try {
        entries = (await listRecentProjectFolders()).map((item) => ({
          name: item.name,
          id: item.id,
          label: item.label ?? '',
        }))
      } catch {
        // 宿主历史不可用时回退到插件本地记录
      }
    }
    if (entries.length === 0) {
      entries = readRecentProjectRecords(await readRecentProjectStorage())
    }
    if (entries.length === 0) {
      try {
        const raw = localStorage.getItem(RECENT_PROJECTS_KEY)
        entries = readRecentProjectRecords(raw ? JSON.parse(raw) : null)
      } catch {
        // 沙箱 iframe 中 localStorage 可能不可用，忽略
      }
    }
    recentProjects.value = entries
      .filter((item) => !hiddenRecentProjects.value.has(recentProjectKey(item)))
      .slice(0, 10)
  }

  /**
   * 把持久化值归一化为最近工程列表。
   * 兼容旧格式：纯字符串数组（只有名称）与带 `path` 的旧记录
   * （绝对路径已不再回传，旧路径无法映射为授权 id，降级为 null）。
   */
  function readRecentProjectRecords(value: unknown): RecentProject[] {
    if (!Array.isArray(value)) return []
    const records: RecentProject[] = []
    for (const item of value) {
      if (typeof item === 'string' && item) {
        records.push({ name: item, id: null, label: '' })
      } else if (item && typeof item === 'object') {
        const name = (item as { name?: unknown }).name
        const id = (item as { id?: unknown }).id
        const label = (item as { label?: unknown }).label
        if (typeof name === 'string' && name) {
          records.push({
            name,
            id: typeof id === 'string' && id ? id : null,
            label: typeof label === 'string' ? label : '',
          })
        }
      }
    }
    return records
  }

  /**
   * 记录 / 更新一条最近工程并持久化（最多 10 条，按授权 id 去重）。
   * 宿主侧持有真实路径，这里只保存不透明 id 与脱敏标签。
   */
  function rememberRecentProject(name: string, id: string | null, label = ''): void {
    const matches = (item: RecentProject) => (id ? item.id === id : item.name === name)
    const next = recentProjects.value.filter((item) => !matches(item))
    next.unshift({ name, id, label })
    recentProjects.value = next.slice(0, 10)
    const records = recentProjects.value.map((item) => ({ name: item.name, id: item.id, label: item.label }))
    const host = getHost()
    if (host?.storage && host.capabilities.storage !== false) {
      void Promise.resolve(host.storage.set(RECENT_PROJECTS_KEY, records)).catch(() => {
        // 写入失败时保留内存记录
      })
    }
    try {
      localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(records))
    } catch {
      // 沙箱 iframe 中 localStorage 可能不可用，忽略
    }
    // 用户重新选择该目录后，历史条目应重新出现
    if (hiddenRecentProjects.value.delete(recentProjectKey({ name, id, label }))) {
      void writeHiddenRecentProjects(hiddenRecentProjects.value)
    }
  }

  /**
   * 从下拉历史中移除一条：只改插件侧的列表与隐藏名单，不删除磁盘文件，
   * 也无法删除宿主持久化的授权记录（宿主没有提供该接口）。
   */
  async function forgetRecentProject(index: number): Promise<void> {
    const target = recentProjects.value[index]
    if (!target) return
    const next = recentProjects.value.filter((_, itemIndex) => itemIndex !== index)
    recentProjects.value = next
    const hidden = new Set(hiddenRecentProjects.value)
    hidden.add(recentProjectKey(target))
    hiddenRecentProjects.value = hidden
    await writeHiddenRecentProjects(hidden)
    const records = next.map((item) => ({ name: item.name, id: item.id, label: item.label }))
    const host = getHost()
    if (host?.storage && host.capabilities.storage !== false) {
      void Promise.resolve(host.storage.set(RECENT_PROJECTS_KEY, records)).catch(() => {})
    }
    try {
      localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(records))
    } catch {
      // localStorage 不可用时忽略
    }
  }

  /** 关闭工程模式，回到单文件模式；force=true 跳过 dirty 检查 */
  async function closeProject(force = false): Promise<boolean> {
    if (!force && dirty.value) {
      dirtyConfirmationAction.value = 'close'
      dirtyConfirmationPending.value = true
      pendingDirtyAction = () => {
        void closeProject(true)
      }
      return false
    }
    if (projectFolder.value) {
      // 只释放句柄；历史记录中的路径保留，下次点历史仍能定位到该目录
      await closeProjectFolderHandle(projectFolder.value.folderHandleId)
    }
    projectFolder.value = null
    projectFiles.value = []
    projectPath.value = ''
    return true
  }

  /** 把当前文档静默写回工程内的原文件（不弹对话框） */
  async function saveProject(): Promise<boolean> {
    const folder = projectFolder.value
    const path = projectPath.value
    if (!folder || !path || !document.value) return false
    const text = document.value.serialize()
    try {
      await writeProjectText(folder.folderHandleId, path, text)
      currentText.value = text
      savedText.value = text
      status.value = zh.value ? `已保存 ${path}` : `Saved ${path}`
      notify(zh.value ? '已保存' : 'Saved')
      return true
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
      return false
    }
  }

  /** 工程模式下的导出：写入 .erm 所在目录 */
  async function saveProjectExport(
    name: string,
    content: string | Uint8Array,
    contentType = 'application/octet-stream',
  ): Promise<boolean> {
    const folder = projectFolder.value
    if (!folder || !projectPath.value) return false
    const target = projectExportPath(projectPath.value, name)
    // 宿主桥接单请求上限 2MiB：新宿支持分块写入时仍静默保存，
    // 仅旧宿主且文件超限时退回分块另存对话框
    if (silentWritePayloadBytes(content) > BRIDGE_PAYLOAD_LIMIT && !canChunkProjectWrite()) {
      const saved =
        typeof content === 'string'
          ? await saveTextFile(name, content, contentType)
          : await saveBinaryFile(name, content, contentType)
      if (saved) {
        status.value = zh.value
          ? `${target} 超出工程写入上限，已改用另存为对话框导出`
          : `${target} exceeds the project write limit; exported via Save As`
        notify(status.value)
      }
      return saved
    }
    try {
      if (typeof content === 'string') {
        await writeProjectText(folder.folderHandleId, target, content, { chunked: true })
      } else {
        await writeProjectBinary(folder.folderHandleId, target, content)
      }
      status.value = zh.value ? `已导出 ${target}` : `Exported ${target}`
      return true
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
      return false
    }
  }

  /**
   * 工程内另存为新路径：把当前文档写到 projectPath 指定的 relativePath，
   * 同时更新 projectPath / fileName / savedText 基线并刷新侧栏列表。
   * 目标已存在时宿主目录句柄会静默覆盖。
   */
  async function saveProjectAs(newRelativePath: string): Promise<boolean> {
    const folder = projectFolder.value
    if (!folder || !document.value) return false
    const text = document.value.serialize()
    try {
      await writeProjectText(folder.folderHandleId, newRelativePath, text)
      currentText.value = text
      savedText.value = text
      projectPath.value = newRelativePath
      fileName.value = newRelativePath.split('/').pop() || newRelativePath
      void getHost()?.setTitle?.(fileName.value)
      // 刷新侧栏，新文件会显示出来
      projectFiles.value = await listProjectFiles(folder.folderHandleId)
      status.value = zh.value ? `已保存为 ${newRelativePath}` : `Saved as ${newRelativePath}`
      notify(zh.value ? '已另存为新文件' : 'Saved as new file')
      return true
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
      return false
    }
  }

  /**
   * 在工程内新建 .erm 文件并打开。
   * 内容取内置模板 fixtures/template.erm（与工具栏“基于模板新建”一致）。
   * path 不带目录时直接放根目录；带目录时宿主会自动创建父级。
   * 目标已存在且未确认覆盖时，只记录待确认路径并返回 false，由 UI 弹出覆盖提示。
   */
  async function createProjectFile(newRelativePath: string, overwrite = false): Promise<boolean> {
    const folder = projectFolder.value
    if (!folder) return false
    if (!overwrite && projectFileExists(newRelativePath)) {
      pendingCreateOverwrite.value = newRelativePath
      return false
    }
    pendingCreateOverwrite.value = null
    try {
      await writeProjectText(folder.folderHandleId, newRelativePath, templateErmSource)
      projectFiles.value = await listProjectFiles(folder.folderHandleId)
      await openProjectFile(newRelativePath, true)
      notify(zh.value ? `已新建 ${newRelativePath}` : `Created ${newRelativePath}`)
      return true
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
      return false
    }
  }

  /** 目标相对路径是否已存在于工程文件列表（忽略开头的 ./ 与 /） */
  function projectFileExists(relativePath: string): boolean {
    const target = relativePath.replace(/^\.?\/*/, '')
    return projectFiles.value.some((file) => file.relativePath === target)
  }

  /** 用户确认覆盖后，带着 overwrite 标记重新执行新建 */
  async function confirmCreateOverwrite(): Promise<boolean> {
    const target = pendingCreateOverwrite.value
    if (!target) return false
    return createProjectFile(target, true)
  }

  /** 放弃覆盖：清空待确认状态 */
  function cancelCreateOverwrite(): void {
    pendingCreateOverwrite.value = null
  }

  /**
   * 打开工程树中的条目：.erm 进入编辑器，其他文件在预览对话框内展示路径与内容。
   * 图片与文本白名单内的文件可预览，白名单外一律提示不支持；
   * SQL/脚本可在 DBX 页签打开，其它文件交给系统默认程序。
   */
  async function openProjectEntry(relativePath: string): Promise<void> {
    // 切换条目时先收起上一个预览
    projectFilePreview.value = null
    if (isErmPath(relativePath)) {
      await openProjectFile(relativePath)
      return
    }
    const folder = projectFolder.value
    if (!folder) return
    error.value = ''
    const entry = projectFiles.value.find((file) => file.relativePath === relativePath)
    const name = relativePath.split('/').pop() || relativePath
    const extension = extensionOf(relativePath)
    const size = typeof entry?.size === 'number' ? entry.size : null
    if (IMAGE_PREVIEW_MIME[extension]) {
      // 图片直接加载展示，不再需要额外点击
      projectFilePreview.value = { relativePath, name, size, kind: 'image', content: '', dataUrl: '' }
      await loadPreviewImage()
      return
    }
    // 白名单外视为不可解析，直接提示不支持，不再尝试读取内容
    if (!TEXT_PREVIEW_FILE_EXTENSIONS.has(extension)) {
      projectFilePreview.value = { relativePath, name, size, kind: 'binary', content: '', dataUrl: '' }
      return
    }
    if (size !== null && size > MAX_TEXT_PREVIEW_BYTES) {
      projectFilePreview.value = { relativePath, name, size, kind: 'too-large', content: '', dataUrl: '' }
      return
    }
    try {
      const content = await readProjectText(folder.folderHandleId, relativePath)
      projectFilePreview.value = { relativePath, name, size, kind: 'text', content, dataUrl: '' }
    } catch {
      // 白名单内但读取或编码失败，同样降级为不可解析
      projectFilePreview.value = { relativePath, name, size, kind: 'binary', content: '', dataUrl: '' }
    }
  }

  /** 关闭文件预览对话框 */
  function closeProjectFilePreview(): void {
    projectFilePreview.value = null
  }

  /** 加载当前预览图片的 base64 内容（按钮触发，避免大图自动读取） */
  async function loadPreviewImage(): Promise<void> {
    const folder = projectFolder.value
    const preview = projectFilePreview.value
    if (!folder || !preview || preview.kind !== 'image') return
    const mime = IMAGE_PREVIEW_MIME[extensionOf(preview.relativePath)]
    if (!mime) return
    try {
      const base64 = await readProjectBinary(folder.folderHandleId, preview.relativePath)
      projectFilePreview.value = { ...preview, dataUrl: `data:${mime};base64,${base64}` }
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
    }
  }

  /** 在 DBX 页签打开当前预览文件（SQL/脚本） */
  async function openPreviewInApp(): Promise<void> {
    const folder = projectFolder.value
    const preview = projectFilePreview.value
    if (!folder || !preview) return
    try {
      await openProjectFileInApp(folder.folderHandleId, preview.relativePath)
      notify(zh.value ? `已在 DBX 中打开 ${preview.name}` : `Opened ${preview.name} in DBX`)
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
    }
  }

  /** 用系统默认程序打开当前预览文件（XLSX 等） */
  async function openPreviewExternally(): Promise<void> {
    const folder = projectFolder.value
    const preview = projectFilePreview.value
    if (!folder || !preview) return
    try {
      await openProjectFileExternally(folder.folderHandleId, preview.relativePath)
      notify(zh.value ? `已用系统应用打开 ${preview.name}` : `Opened ${preview.name} with the system app`)
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
    }
  }

  /**
   * 在系统文件管理器中显示当前预览文件。
   * 宿主只支持“用系统默认程序打开路径”，这里传入文件所在目录，
   * 效果是打开访达/资源管理器并进入该目录（无法自动选中文件）。
   */
  async function revealPreviewInFolder(): Promise<void> {
    const folder = projectFolder.value
    const preview = projectFilePreview.value
    if (!folder || !preview) return
    const separator = preview.relativePath.lastIndexOf('/')
    const directory = separator > 0 ? preview.relativePath.slice(0, separator) : '.'
    try {
      await openProjectFileExternally(folder.folderHandleId, directory)
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
    }
  }

  /** 让宿主重新列举工程目录，外部改动（IDE 新增文件）同步到侧栏 */
  async function refreshProjectFiles(): Promise<void> {
    const folder = projectFolder.value
    if (!folder) return
    try {
      projectFiles.value = await listProjectFiles(folder.folderHandleId)
      status.value = zh.value ? '已刷新工程列表' : 'Refreshed project list'
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
    }
  }

  // ── dirty 关闭确认 ────────────────────────────────────────────────────────
  /**
   * 关闭/切换前的脏检查。关闭工程、打开另一个工程文件、切换到另一个工程前都应调用。
   * - 不 dirty：直接返回 true，调用方继续执行
   * - dirty 且 confirm=false：返回 false，调用方停止，UI 应弹确认框
   * - dirty 且 confirm=true：先尝试静默自动保存，再返回 true
   *
   * UI 的弹框交互在组件层：pendingDirtyAction + User 确认 → confirmDirtyClose(true)
   */
  const dirtyConfirmationPending = ref(false)
  /** 触发脏关闭的"行动标签"，用于确认框文案 */
  const dirtyConfirmationAction = ref<'close' | 'switch-file' | 'switch-project' | null>(null)
  /** 缓存要执行的 close/open 请求，待用户确认后重放 */
  let pendingDirtyAction: (() => void) | null = null

  /** 用户确认后重放被阻塞的行动；saveFirst=true 时先静默写回 */
  async function confirmDirtyClose(saveFirst: boolean): Promise<void> {
    const release = () => {
      dirtyConfirmationPending.value = false
      dirtyConfirmationAction.value = null
      pendingDirtyAction = null
    }
    if (saveFirst) {
      if (isProjectMode.value && projectPath.value) {
        await saveProject()
      } else {
        // 非工程模式 dirty 时让用户手动决定，这里直接放行
      }
    }
    // 重放行动
    const run = pendingDirtyAction
    release()
    run?.()
  }

  /** 用户取消脏关闭 */
  function cancelDirtyClose(): void {
    dirtyConfirmationPending.value = false
    dirtyConfirmationAction.value = null
    pendingDirtyAction = null
  }

  /** 编辑后按 debounce 自动保存；非工程模式或关闭自动保存时不动作 */
  function scheduleAutoSave(): void {
    if (!projectFolder.value || !projectPath.value || !autoSave.value) return
    if (autoSaveTimer) clearTimeout(autoSaveTimer)
    autoSaveTimer = setTimeout(() => {
      autoSaveTimer = null
      void saveProject()
    }, AUTO_SAVE_DELAY)
  }

  /** 切换自动保存开关并持久化 */
  async function setAutoSave(enabled: boolean): Promise<void> {
    autoSave.value = enabled
    if (!enabled && autoSaveTimer) {
      clearTimeout(autoSaveTimer)
      autoSaveTimer = null
    }
    const host = getHost()
    if (host?.storage && host.capabilities.storage !== false) {
      try {
        await host.storage.set(AUTO_SAVE_STORAGE_KEY, enabled)
      } catch {
        // 宿主存储不可用时只在会话内生效
      }
    }
  }

  /** 读取自动保存设置 */
  async function loadAutoSaveSetting(): Promise<void> {
    const host = getHost()
    if (!host?.storage || host.capabilities.storage === false) return
    try {
      const saved = await host.storage.get<boolean>(AUTO_SAVE_STORAGE_KEY)
      if (typeof saved === 'boolean') autoSave.value = saved
    } catch {
      // 忽略，保持默认开启
    }
  }

  /** 保存当前文档 */
  async function save(): Promise<void> {
    if (!document.value) return
    // 工程模式优先静默写回原文件
    if (projectFolder.value && projectPath.value) {
      await saveProject()
      return
    }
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
    const locale = zh.value ? ('zh-CN' as const) : ('en' as const)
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
        // 读取画布节点的实际几何（flow 坐标系，不受视口缩放/平移影响），不改变画布缩放
        const nodeOverrides = canvasNodeOverridesAction.value?.()
        content = generateSvg(diagram, { palette: exportPalette(), nodeOverrides })
      } else {
        name = `${baseName}.png`
        contentType = 'image/png'
        const nodeOverrides = canvasNodeOverridesAction.value?.()
        const palette = exportPalette()
        content = await generatePng(diagram, { palette, background: palette.background, nodeOverrides })
      }
      const saved =
        projectFolder.value && projectPath.value
          ? await saveProjectExport(name, content, contentType)
          : typeof content === 'string'
            ? await saveTextFile(name, content, contentType)
            : await saveBinaryFile(name, content, contentType)
      if (saved) {
        if (!(projectFolder.value && projectPath.value)) {
          status.value = zh.value ? `已导出 ${name}` : `Exported ${name}`
        }
        notify(zh.value ? `已导出 ${name}` : `Exported ${name}`)
      }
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

  /**
   * 按用户选择顺序逐个另存 DDL。
   * 所有文件共用同一份 XML 快照，取消或失败立即停止，且不改变文档保存基线和历史。
   *
   * 工程模式下静默写入 .erm 所在目录：
   *   单库 → core.sql
   *   多库 → mysql/core.sql、oracle/core.sql…（按方言分目录，不打包）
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
    const inProject = projectFolder.value && projectPath.value
    try {
      // 单个数据库直接输出 SQL
      if (targets.length === 1) {
        const name = ddlFileName(baseName)
        const sql = generateDdl(snapshot, targets[0])
        const saved = inProject
          ? await saveProjectExport(name, sql)
          : await saveTextFile(name, sql, 'application/sql;charset=utf-8')
        // saveProjectExport 已更新 status；弹框模式下再覆盖
        if (!inProject) {
          status.value = saved
            ? zh.value
              ? `已导出 ${name}`
              : `Exported ${name}`
            : zh.value
              ? `已取消 ${name}`
              : `Cancelled ${name}`
        }
        if (saved) notify(zh.value ? `已导出 ${name}` : `Exported ${name}`)
        return saved
      }
      // 多数据库：工程模式下按方言逐个写入 .erm 同目录（mysql/名称.sql、oracle/名称.sql…），
      // 便于直接纳入版本管理；非工程模式（浏览器/单文件）仍打包为 zip 下载
      if (inProject) {
        let written = 0
        for (const target of targets) {
          const relativeName = ddlRelativePath(baseName, target)
          // 每个方言的写入与失败中止必须按顺序进行
          // oxlint-disable-next-line eslint/no-await-in-loop
          const ok = await saveProjectExport(
            relativeName,
            generateDdl(snapshot, target),
            'application/sql;charset=utf-8',
          )
          if (!ok) return false
          written += 1
        }
        status.value = zh.value ? `已导出 ${written} 个方言到工程目录` : `Exported ${written} dialects into the project`
        notify(zh.value ? `已导出 ${written} 个方言` : `Exported ${written} dialects`)
        return true
      }
      // 多数据库打包成一个 zip（仅在无工程目录句柄时使用）
      const entries = targets.map((target) => ({
        name: ddlRelativePath(baseName, target),
        data: new TextEncoder().encode(generateDdl(snapshot, target)),
      }))
      const name = ddlZipFileName(baseName)
      const zipBytes = createZip(entries)
      const saved = await saveBinaryFile(name, zipBytes, 'application/zip')
      status.value = saved
        ? zh.value
          ? `已导出 ${name}（${targets.length} 个方言）`
          : `Exported ${name} (${targets.length} dialects)`
        : zh.value
          ? `已取消 ${name}`
          : `Cancelled ${name}`
      if (saved) notify(zh.value ? `已导出 ${name}` : `Exported ${name}`)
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
    if (host) {
      await hostReady()
      forceRefreshProjectMode()
      await loadAutoSaveSetting()
      // 恢复最近打开的工程名（handleId 仅在当前会话内有效）
      await loadRecentProjects()
    }
    onFilesDropped((files) => {
      for (const file of files) loadText(file.name, file.text)
    })
    if (!host && typeof window !== 'undefined') {
      // 静态部署：index.html?file=test.erm 直接打开服务器上 files/test.erm
      void loadStaticFileFromQuery(window.location.search, window.document.baseURI)
        .then((loaded) => {
          if (loaded) loadText(loaded.name, loaded.text)
        })
        .catch((cause) => {
          error.value = cause instanceof Error ? cause.message : String(cause)
        })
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
        void file
          .text()
          .then((text) => loadText(file.name, text))
          .catch((cause) => {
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
    toast,
    notify,
    vueFlowRoot,
    setVueFlowRoot,
    canvasNodeOverridesAction,
    dirty,
    canUndo,
    canRedo,
    zh,
    restoreLocale,
    setLocale,
    toggleLocale,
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
    // 工程模式
    projectFolder,
    projectFiles,
    projectTreeRows,
    toggleProjectDir,
    recentProjects,
    openRecentProject,
    forgetRecentProject,
    loadRecentProjects,
    projectPath,
    autoSave,
    isProjectMode,
    projectModeAvailable,
    forceRefreshProjectMode,
    canSaveProjectAs,
    openProject,
    openProjectFile,
    closeProject,
    saveProject,
    saveProjectAs,
    createProjectFile,
    confirmCreateOverwrite,
    cancelCreateOverwrite,
    pendingCreateOverwrite,
    openProjectEntry,
    projectFilePreview,
    closeProjectFilePreview,
    openPreviewInApp,
    openPreviewExternally,
    revealPreviewInFolder,
    refreshProjectFiles,
    dirtyConfirmationPending,
    dirtyConfirmationAction,
    confirmDirtyClose,
    cancelDirtyClose,
    setAutoSave,
    exportDdl,
    loadDdlDatabases,
    rememberDdlDatabases,
    loadExportFormats,
    rememberExportFormats,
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
      item.physicalName.toLowerCase().includes(normalized) || item.logicalName.toLowerCase().includes(normalized),
  )
}
