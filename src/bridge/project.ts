/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

/**
 * 工程模式桥接。
 *
 * 依赖 DBX 宿主的目录句柄能力（capabilities.fileTransfer.folder）：
 * 用户通过原生目录框一次性授权工程文件夹后，插件可在该目录内静默
 * 列举、读取、写回与导出，绝对路径始终留在宿主 Rust 侧，不进入渲染层。
 *
 * 宿主不支持该能力（Web 端、旧版 DBX、纯浏览器调试）时，
 * canUseProjectMode() 返回 false，业务层自动回退到原有单文件模式。
 */
import { getHost, type ProjectEntry, type ProjectFolderHandle } from './host'
import { bytesToBase64 } from './files'

/** 当前宿主是否支持工程模式（目录句柄） */
export function canUseProjectMode(): boolean {
  const host = getHost()
  const transfer = host?.fileTransfer
  if (!transfer?.pickFolder || !transfer.folderList || !transfer.folderReadText || !transfer.folderWriteText) {
    return false
  }
  // 宿主明确广播 folder=false 时视为不支持（Web 端）
  return host?.capabilities.fileTransfer?.folder !== false
}

/**
 * 打开原生目录选择框；用户取消时返回 null。
 * defaultPath 用于把对话框初始位置定位到历史工程目录。
 */
export async function pickProjectFolder(defaultPath?: string): Promise<ProjectFolderHandle | null> {
  const transfer = getHost()?.fileTransfer
  if (!transfer?.pickFolder) return null
  return transfer.pickFolder(defaultPath ? { defaultPath } : undefined)
}

/** 递归列出工程内全部文件（扁平列表，relativePath 可直接用于读写） */
export async function listProjectFiles(folderHandleId: string): Promise<ProjectEntry[]> {
  const transfer = getHost()?.fileTransfer
  if (!transfer?.folderList) return []
  const { entries } = await transfer.folderList(folderHandleId)
  return entries
    .filter((entry) => entry.kind === 'file')
    .sort((left, right) =>
      left.relativePath.localeCompare(right.relativePath, undefined, { numeric: true, sensitivity: 'base' }),
    )
}

/** 读取工程内指定 .erm 的文本内容 */
export async function readProjectText(folderHandleId: string, relativePath: string): Promise<string> {
  const transfer = getHost()?.fileTransfer
  if (!transfer?.folderReadText) throw new Error('当前宿主不支持读取工程文件')
  return transfer.folderReadText(folderHandleId, relativePath)
}

/** 写回工程内指定 .erm（静默覆盖，不弹对话框） */
export async function writeProjectText(folderHandleId: string, relativePath: string, text: string): Promise<void> {
  const transfer = getHost()?.fileTransfer
  if (!transfer?.folderWriteText) throw new Error('当前宿主不支持写入工程文件')
  await transfer.folderWriteText(folderHandleId, relativePath, text, { create: true })
}

/** 写入工程内二进制产物（PNG/XLSX） */
export async function writeProjectBinary(folderHandleId: string, relativePath: string, bytes: Uint8Array): Promise<void> {
  const transfer = getHost()?.fileTransfer
  if (!transfer?.folderWriteBinary) throw new Error('当前宿主不支持写入工程二进制文件')
  await transfer.folderWriteBinary(folderHandleId, relativePath, bytesToBase64(bytes), { create: true })
}

/** 读取工程内二进制文件为 base64（图片预览） */
export async function readProjectBinary(folderHandleId: string, relativePath: string): Promise<string> {
  const transfer = getHost()?.fileTransfer
  if (!transfer?.folderReadBinary) throw new Error('当前宿主不支持读取工程二进制文件')
  return transfer.folderReadBinary(folderHandleId, relativePath)
}

/** 在 DBX 页签打开工程内的 SQL/脚本文件 */
export async function openProjectFileInApp(folderHandleId: string, relativePath: string): Promise<void> {
  const transfer = getHost()?.fileTransfer
  if (!transfer?.openFolderFile) throw new Error('当前宿主不支持在 DBX 中打开文件')
  await transfer.openFolderFile(folderHandleId, relativePath, 'app')
}

/** 用系统默认程序打开工程内文件（XLSX 等） */
export async function openProjectFileExternally(folderHandleId: string, relativePath: string): Promise<void> {
  const transfer = getHost()?.fileTransfer
  if (!transfer?.openFolderFile) throw new Error('当前宿主不支持用系统应用打开文件')
  await transfer.openFolderFile(folderHandleId, relativePath, 'system')
}

/** 释放工程目录句柄 */
export async function closeProjectFolder(folderHandleId: string): Promise<void> {
  const transfer = getHost()?.fileTransfer
  if (!transfer?.closeFolderHandle) return
  await transfer.closeFolderHandle(folderHandleId)
}

/** 宿主是否支持持久化的最近授权目录（较新的 DBX，缺失时静默跳过） */
export function canUseHostRecentFolders(): boolean {
  return Boolean(getHost()?.fileTransfer?.recentFolders)
}

/** 宿主是否支持按历史路径免对话框重开 */
export function canOpenProjectByPath(): boolean {
  return Boolean(getHost()?.fileTransfer?.openFolderPath)
}

/** 读取宿主持久化的最近工程目录（名称 + 绝对路径，跨重启有效） */
export async function listRecentProjectFolders(): Promise<Array<{ name: string; path: string }>> {
  const transfer = getHost()?.fileTransfer
  if (!transfer?.recentFolders) return []
  return transfer.recentFolders()
}

/** 按历史绝对路径免对话框重开工程目录；失败时调用方回退到原生选择框 */
export async function openProjectFolderByPath(path: string): Promise<ProjectFolderHandle | null> {
  const transfer = getHost()?.fileTransfer
  if (!transfer?.openFolderPath) return null
  return transfer.openFolderPath(path)
}

/** 取相对路径的所在目录（以 / 分隔），根目录返回空串 */
function dirOf(relativePath: string): string {
  const index = relativePath.lastIndexOf('/')
  return index >= 0 ? relativePath.slice(0, index) : ''
}

/**
 * 计算导出产物的工程内相对路径：直接放在 .erm 所在目录。
 * 例如 erm/core.erm + core.sql → erm/core.sql；子目录下的 .erm 同理
 * （db/mysq/teset.erm + mysql/teset.sql → db/mysq/mysql/teset.sql）。
 */
export function projectExportPath(ermRelativePath: string, fileName: string): string {
  const dir = dirOf(ermRelativePath)
  return dir ? `${dir}/${fileName}` : fileName
}
