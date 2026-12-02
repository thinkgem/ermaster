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

import type { DiagramModel, TablePropertiesModel } from '../../model/types'
import { getDialectProfile, type DialectProfile } from '../registry'
import { DdlCreator } from './base-creator'
import { MySqlDdlCreator } from './mysql'
import { OracleDdlCreator } from './oracle'
import { SqlServerDdlCreator, SqlServer2008DdlCreator } from './sqlserver'
import { PostgresDdlCreator } from './postgresql'
import { H2DdlCreator } from './h2'
import { SqliteDdlCreator } from './sqlite'
import { DB2DdlCreator } from './db2'
import { HSQLDBDdlCreator } from './hsqldb'
import { InformixDdlCreator } from './informix'
import { AccessDdlCreator } from './access'
import type { DdlTarget } from './types'

/** DDL 生成器构造签名，新增方言只需实现并注册该签名 */
export type DdlCreatorConstructor = new (
  diagram: DiagramModel,
  profile: DialectProfile,
  ddlTarget: DdlTarget,
  commonTableProperties?: TablePropertiesModel,
) => DdlCreator

/**
 * 方言名 → DDL 生成器映射表。
 * 键名与 .erm 文档中的 database 名称保持一致；未注册的方言回退到通用 DdlCreator。
 */
export const ddlCreatorRegistry: Record<string, DdlCreatorConstructor> = {
  MySQL: MySqlDdlCreator,
  Oracle: OracleDdlCreator,
  SQLServer: SqlServerDdlCreator,
  'SQLServer 2008': SqlServer2008DdlCreator,
  PostgreSQL: PostgresDdlCreator,
  H2: H2DdlCreator,
  SQLite: SqliteDdlCreator,
  DB2: DB2DdlCreator,
  HSQLDB: HSQLDBDdlCreator,
  Informix: InformixDdlCreator,
  MSAccess: AccessDdlCreator,
}

/** 创建指定方言的 DDLCreator */
export function createDdlCreator(
  diagram: DiagramModel,
  database: string,
  ddlTarget: DdlTarget,
  commonTableProperties?: TablePropertiesModel,
): DdlCreator {
  const profile = getDialectProfile(database)
  const Creator = ddlCreatorRegistry[database] ?? DdlCreator
  return new Creator(diagram, profile, ddlTarget, commonTableProperties)
}
