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
 * 方言注册表。
 *
 * profiles 由 ERMaster 原版 Java 类机器生成，DDL 生成器只读取这些稳定数据，
 * 不在浏览器端依赖 Java 或 DBX 主程序模块。
 */
import db2 from './profiles/db2.json'
import h2 from './profiles/h2.json'
import hsqldb from './profiles/hsqldb.json'
import informix from './profiles/informix.json'
import msaccess from './profiles/msaccess.json'
import mysql from './profiles/mysql.json'
import oracle from './profiles/oracle.json'
import postgresql from './profiles/postgresql.json'
import sqlite from './profiles/sqlite.json'
import sqlserver2008 from './profiles/sqlserver-2008.json'
import sqlserver from './profiles/sqlserver.json'
import standardsql from './profiles/standardsql.json'

/** 单个标准类型在目标方言中的映射与格式化元数据 */
export interface SqlTypeProfile {
  id: string
  alias: string | null
  needArgs: boolean
  fullTextIndexable: boolean
  number: boolean
  timestamp: boolean
  needLength: boolean
  needDecimal: boolean
  needCharSemantics: boolean
}

/** 方言支持项，键名与 DBManager.SUPPORT_* 保持一致 */
export type DialectSupportItem =
  | 'AUTO_INCREMENT'
  | 'AUTO_INCREMENT_SETTING'
  | 'DESC_INDEX'
  | 'FULLTEXT_INDEX'
  | 'SCHEMA'
  | 'SEQUENCE'
  | 'SEQUENCE_NOCACHE'

/** 方言完整 profile；这里只声明 DDL 导出需要的字段 */
export interface DialectProfile {
  id: string
  currentTimeValues: string[]
  supportItems: Record<DialectSupportItem, boolean>
  types: SqlTypeProfile[]
}

/** 按 ERMaster DBManagerFactory 注册顺序保存全部方言 */
export const dialectProfiles = [
  mysql,
  oracle,
  sqlserver,
  postgresql,
  db2,
  h2,
  msaccess,
  hsqldb,
  sqlite,
  informix,
  sqlserver2008,
  standardsql,
] as unknown as DialectProfile[]

const profileById = new Map(dialectProfiles.map((profile) => [profile.id, profile]))

/** 获取方言；未知 ID 立即失败，避免静默生成错误 SQL */
export function getDialectProfile(id: string): DialectProfile {
  const profile = profileById.get(id)
  if (!profile) throw new Error(`不支持的数据库方言：${id}`)
  return profile
}

/** 查询标准类型在指定方言中的定义 */
export function getSqlType(profile: DialectProfile, typeId: string): SqlTypeProfile | undefined {
  return profile.types.find((type) => type.id === typeId)
}
