/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

/**
 * 导出路径命名。
 *
 * 与 ERMaster 的 ExportToDDLManager 保持一致：多数据库导出时用方言区分文件，
 * 目录名使用方言 id 转小写并去掉空格，SQLServer 系列映射为 mssql 前缀。
 *
 * 注意：宿主保存接口只接受纯文件名，传入子目录会被裁掉，导致各方言同名互相覆盖，
 * 因此这里把方言作为文件名前缀（如 mysql-ai.sql），保证每次另存都是独立文件。
 */

/** 把方言 id 转换为导出文件名前缀，例如 SQLServer 2008 → mssql2008 */
export function ddlFolderName(databaseId: string): string {
  return databaseId
    .replaceAll('SQLServer', 'mssql')
    .toLowerCase()
    .replaceAll(' ', '')
}

/** 生成多数据库导出的文件名，例如 mysql-ai.sql */
export function ddlExportFileName(baseName: string, databaseId: string): string {
  return `${ddlFolderName(databaseId)}-${baseName}.sql`
}
