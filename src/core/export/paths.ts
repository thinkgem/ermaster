/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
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
  return databaseId
    .replaceAll('SQLServer', 'mssql')
    .toLowerCase()
    .replaceAll(' ', '')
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
