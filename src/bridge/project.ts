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

/**
 * DBX 宿主可在应用内页签打开的 SQL/脚本扩展名，与宿主侧
 * dbx/apps/desktop/src/lib/sql/sqlFileOpen.ts 的 isSqlOrScriptFilePath 保持一致。
 * 不在名单内的文件即使以 'app' 传入也会回退到系统默认程序。
 */
export const DBX_IN_APP_FILE_EXTENSIONS = new Set([
  'sql',
  'ddl',
  'psql',
  'plpgsql',
  'sqlpg',
  'prc',
  'fnc',
  'pkb',
  'pks',
  'pck',
  'pls',
  'plsql',
  'tps',
  'tpb',
  'trg',
  'tsql',
  'spc',
  'rout',
  'js',
  'mjs',
])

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
 * defaultRef 用于把对话框初始位置定位到历史工程目录（不透明 id，不含路径）。
 */
export async function pickProjectFolder(defaultRef?: string): Promise<ProjectFolderHandle | null> {
  const transfer = getHost()?.fileTransfer
  if (!transfer?.pickFolder) return null
  return transfer.pickFolder(defaultRef ? { defaultRef } : undefined)
}

/** 递归列出工程内全部文件（扁平列表，relativePath 可直接用于读写） */
export async function listProjectFiles(folderHandleId: string): Promise<ProjectEntry[]> {
  const transfer = getHost()?.fileTransfer
  if (!transfer?.folderList) return []
  const { entries } = await transfer.folderList(folderHandleId)
  return entries
    .filter((entry) => entry.kind === 'file')
    .toSorted((left, right) =>
      left.relativePath.localeCompare(right.relativePath, undefined, { numeric: true, sensitivity: 'base' }),
    )
}

/** 读取工程内指定 .erm 的文本内容 */
export async function readProjectText(folderHandleId: string, relativePath: string): Promise<string> {
  const transfer = getHost()?.fileTransfer
  if (!transfer?.folderReadText) throw new Error('当前宿主不支持读取工程文件')
  return transfer.folderReadText(folderHandleId, relativePath)
}

/** 宿主桥接单请求上限：JSON 序列化后 2MiB，留 64KiB 给路径等参数 */
const BRIDGE_PAYLOAD_LIMIT = 2 * 1024 * 1024 - 64 * 1024

/** 分块原始字节数：base64 后约 1.33MiB，远低于单请求上限 */
const BRIDGE_CHUNK_BYTES = 1024 * 1024

/** 宿主是否支持目录内二进制分块写入（带 offset） */
export function canChunkProjectWrite(): boolean {
  return !!getHost()?.capabilities.fileTransfer?.folderBinaryChunkedWrite
}

/** 写回工程内指定 .erm（静默覆盖，不弹对话框）；chunked 用于超出单请求上限的大文本导出 */
export async function writeProjectText(
  folderHandleId: string,
  relativePath: string,
  text: string,
  options?: { chunked?: boolean },
): Promise<void> {
  const transfer = getHost()?.fileTransfer
  if (!transfer?.folderWriteText) throw new Error('当前宿主不支持写入工程文件')
  // 大文本（HTML/SVG/合并 DDL）按 UTF-8 字节分块写入，仍保持静默保存
  if (options?.chunked && canChunkProjectWrite()) {
    await writeProjectBinary(folderHandleId, relativePath, new TextEncoder().encode(text))
    return
  }
  await transfer.folderWriteText(folderHandleId, relativePath, text, { create: true })
}

/** 写入工程内二进制产物（PNG/XLSX）；超出单请求上限时自动分块追加 */
export async function writeProjectBinary(
  folderHandleId: string,
  relativePath: string,
  bytes: Uint8Array,
): Promise<void> {
  const transfer = getHost()?.fileTransfer
  if (!transfer?.folderWriteBinary) throw new Error('当前宿主不支持写入工程二进制文件')
  const base64 = bytesToBase64(bytes)
  // 单请求放得下时保持整文件原子写入
  if (base64.length <= BRIDGE_PAYLOAD_LIMIT || !canChunkProjectWrite()) {
    await transfer.folderWriteBinary(folderHandleId, relativePath, base64, { create: true })
    return
  }
  for (let offset = 0; offset < bytes.byteLength; offset += BRIDGE_CHUNK_BYTES) {
    const end = Math.min(offset + BRIDGE_CHUNK_BYTES, bytes.byteLength)
    // 分块按 offset 顺序暂存到临时文件，不能并行写入
    // oxlint-disable-next-line eslint/no-await-in-loop
    await transfer.folderWriteBinary(folderHandleId, relativePath, bytesToBase64(bytes.subarray(offset, end)), {
      // 首块开始新的上传，后续块追加
      create: offset === 0,
      offset,
      // 只有最后一块声明 finish，宿主才会用暂存文件替换目标；中途失败或工作台关闭时原文件保持完好
      finish: end >= bytes.byteLength,
    })
  }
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

/** 宿主是否支持按历史授权 id 免对话框重开 */
export function canOpenProjectByRef(): boolean {
  return Boolean(getHost()?.fileTransfer?.openFolderRef)
}

/** 读取宿主持久化的最近工程目录（不透明 id + 名称 + 脱敏路径，跨重启有效） */
export async function listRecentProjectFolders(): Promise<Array<{ id: string; name: string; label: string }>> {
  const transfer = getHost()?.fileTransfer
  if (!transfer?.recentFolders) return []
  return transfer.recentFolders()
}

/** 按历史授权 id 免对话框重开工程目录；失败时调用方回退到原生选择框 */
export async function openProjectFolderByRef(reference: string): Promise<ProjectFolderHandle | null> {
  const transfer = getHost()?.fileTransfer
  if (!transfer?.openFolderRef) return null
  return transfer.openFolderRef(reference)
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
