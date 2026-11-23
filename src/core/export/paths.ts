/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

/**
 * 导出路径命名。
 *
 * 与 ERMaster 的 ExportToDDLManager 保持一致：多数据库导出时按方言建立子目录，
 * 目录名使用方言 id 转小写并去掉空格，SQLServer 系列映射为 mssql 前缀。
 */

/** 把方言 id 转换为导出子目录名，例如 SQLServer 2008 → mssql2008 */
export function ddlFolderName(databaseId: string): string {
  return databaseId
    .replaceAll('SQLServer', 'mssql')
    .toLowerCase()
    .replaceAll(' ', '')
}

/** 生成多数据库导出的相对路径，例如 mysql/ai.sql */
export function ddlRelativePath(baseName: string, databaseId: string): string {
  return `${ddlFolderName(databaseId)}/${baseName}.sql`
}
