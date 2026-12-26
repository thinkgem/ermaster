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
 * DBX 宿主桥接层。
 *
 * 插件 UI 运行在 sandbox iframe 中，没有 Node、文件系统与父 DOM 访问能力，
 * 一切与宿主的交互都必须经过 window.dbxPlugin。这里集中封装类型与能力探测，
 * 业务代码不直接访问全局对象，便于在 Vitest 中替换为 mock。
 */

/** 宿主广播的能力集合，缺失或 false 表示该组 Host API 不可用 */
export interface HostCapabilities {
  downloadFile?: boolean
  storage?: boolean
  fileTransfer?: {
    pick?: boolean
    beginSave?: boolean
    read?: boolean
    drop?: boolean
    folderExpansion?: boolean
    /** 目录句柄（工程模式）：pickFolder / folderList / folderReadText / folderWriteText */
    folder?: boolean
    /** 目录内二进制写入（PNG/XLSX 导出直写） */
    folderBinary?: boolean
    /** 目录内二进制分块写入（大文件导出不弹另存对话框） */
    folderBinaryChunkedWrite?: boolean
    /** 目录内二进制读取（图片预览） */
    folderBinaryRead?: boolean
    /** 在 DBX 页签 / 系统程序中打开目录内文件 */
    folderOpen?: boolean
  }
  [key: string]: unknown
}

/** 目录句柄元信息；path 为宿主持久化历史与展示用的绝对路径 */
export interface ProjectFolderHandle {
  folderHandleId: string
  name: string
  /** 历史授权的不透明引用（宿主返回，用于「最近工程」展示与免对话框重开；不含绝对路径） */
  id?: string
  /** 宿主脱敏后的路径标签（如 ~/Projects/demo），仅用于展示 */
  label?: string
}

/** 工程目录内的一条目（relativePath 以 / 分隔，从工程根算起） */
export interface ProjectEntry {
  name: string
  relativePath: string
  kind: 'file' | 'directory'
  size?: number
  modifiedAt?: number
}

/** fileTransfer.pick 返回的读句柄 */
export interface PickedFile {
  handleId: string
  name: string
  size: number
  contentType?: string
  relativePath?: string
}

/** fileTransfer.read 返回的分块 */
export interface FileChunk {
  dataBase64: string
  length: number
  eof: boolean
}

/** fileTransfer.beginSave 返回的写句柄 */
export interface SaveTarget {
  handleId: string
  chunkBytes: number
}

interface FileTransferApi {
  pick(options?: { multiple?: boolean }): Promise<{ files: PickedFile[] }>
  read(handleId: string, offset: number, length?: number): Promise<FileChunk>
  beginSave(options: { name: string; contentType?: string; size?: number }): Promise<SaveTarget | null>
  write(handleId: string, offset: number, data: string | Uint8Array): Promise<{ written: number; nextOffset: number }>
  finish(handleId: string): Promise<void>
  cancel(handleId: string): Promise<void>
  onDrop(listener: (files: PickedFile[], meta: { dropId: string; truncated: boolean }) => void): () => void
  onDragState(listener: (active: boolean) => void): () => void
  /** 原生目录选择框；defaultRef 指定对话框初始目录（历史授权 id），用户取消时为 null */
  pickFolder?(options?: { readOnly?: boolean; defaultRef?: string }): Promise<ProjectFolderHandle | null>
  /** 递归列出目录内条目；extensions 大小写不敏感过滤 */
  folderList?(
    folderHandleId: string,
    options?: { subPath?: string; extensions?: string[] },
  ): Promise<{ entries: ProjectEntry[]; truncated: boolean }>
  /** 读取目录内文件为 UTF-8 文本 */
  folderReadText?(folderHandleId: string, relativePath: string): Promise<string>
  /** 读取目录内文件为 base64 原始字节（图片预览） */
  folderReadBinary?(folderHandleId: string, relativePath: string): Promise<string>
  /** 在插件外打开文件：app = DBX 页签（SQL），system = 系统默认程序 */
  openFolderFile?(folderHandleId: string, relativePath: string, target: 'app' | 'system'): Promise<void>
  /** 写入 UTF-8 文本，自动创建父目录；不返回值，绝对路径不会进入沙箱 */
  folderWriteText?(
    folderHandleId: string,
    relativePath: string,
    content: string,
    options?: { create?: boolean },
  ): Promise<void>
  /** 写入 base64 原始字节（PNG/XLSX）；offset 用于超限分块，finish 表示最后一块 */
  folderWriteBinary?(
    folderHandleId: string,
    relativePath: string,
    dataBase64: string,
    options?: { create?: boolean; offset?: number; finish?: boolean },
  ): Promise<void>
  /** 释放目录句柄 */
  closeFolderHandle?(folderHandleId: string): Promise<void>
  /** 最近授权过的工程目录（不透明 id + 名称 + 脱敏路径标签），宿主持久化，用于定位历史工程 */
  recentFolders?(): Promise<Array<{ id: string; name: string; label: string }>>
  /** 按历史授权 id 免对话框重开目录；宿主只接受本插件拿到过的 id */
  openFolderRef?(reference: string): Promise<ProjectFolderHandle | null>
}

interface StorageApi {
  get<T = unknown>(key: string): Promise<T | null>
  set(key: string, value: unknown): Promise<void>
  delete(key: string): Promise<void>
}

/** window.dbxPlugin 的最小类型声明（只声明本插件用到的部分） */
export interface DbxPluginHost {
  ready: Promise<Record<string, unknown>>
  contributionId?: string
  context?: Record<string, unknown>
  locale: string
  theme?: { appearance: 'light' | 'dark'; tokens?: Record<string, unknown> }
  capabilities: HostCapabilities
  fileTransfer?: FileTransferApi
  storage?: StorageApi
  setTitle?(title: string | null): Promise<void>
  onContext?(listener: (context: Record<string, unknown>) => void): () => void
}

declare global {
  interface Window {
    dbxPlugin?: DbxPluginHost
  }
}

/** 读取宿主对象；脱离宿主（如纯 Vite 开发、单元测试）时返回 undefined */
export function getHost(): DbxPluginHost | undefined {
  return typeof window !== 'undefined' ? window.dbxPlugin : undefined
}

/** 当前是否为中文界面，用于插件自身的文案翻译 */
export function isZhLocale(): boolean {
  return (getHost()?.locale ?? 'zh-CN').toLowerCase().startsWith('zh')
}

/** 等待宿主初始化完成；无宿主环境直接返回空上下文 */
export async function hostReady(): Promise<Record<string, unknown>> {
  const host = getHost()
  if (!host) return {}
  return host.ready
}

/** 当前宿主是否支持原生文件保存对话框 */
export function canSaveFile(): boolean {
  const host = getHost()
  return Boolean(host?.fileTransfer && host.capabilities.fileTransfer?.beginSave !== false)
}
