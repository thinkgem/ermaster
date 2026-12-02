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
 * 导出路径命名。
 *
 * 与 ERMaster 的 ExportToDDLManager 保持一致：多数据库导出时按方言分目录，
 * 目录名使用方言 id 转小写并去掉空格，SQLServer 系列映射为 mssql 前缀。
 * 浏览器或单文件模式下宿主一次只能保存一个文件，因此多方言会打包成一个 zip；
 * 工程模式（DBX 目录句柄）下则直接按该目录结构逐个写入文件。
 */

/** 把方言 id 转换为导出目录名，例如 SQLServer 2008 → mssql2008 */
export function ddlFolderName(databaseId: string): string {
  return databaseId.replaceAll('SQLServer', 'mssql').toLowerCase().replaceAll(' ', '')
}

/** 单数据库导出的文件名，例如 ai.sql */
export function ddlFileName(baseName: string): string {
  return `${baseName}.sql`
}

/** 多数据库导出压缩包名，例如 ai-sql.zip */
export function ddlZipFileName(baseName: string): string {
  return `${baseName}-sql.zip`
}

/** 压缩包内的方言相对路径，例如 mysql/ai.sql */
export function ddlRelativePath(baseName: string, databaseId: string): string {
  return `${ddlFolderName(databaseId)}/${ddlFileName(baseName)}`
}
