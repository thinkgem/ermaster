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
 * DDL 生成入口。
 *
 * 具体实现按数据库方言拆分到 impl/ 目录：
 * base-creator（通用逻辑）、mysql、oracle、sqlserver、postgresql、h2、sqlite，
 * creator-registry 负责方言名到生成器的映射，新增方言只需补充实现并注册。
 * 本文件保留对外 API，避免调用方路径变更。
 *
 * 与 Java 版对齐说明：
 * - 已覆盖各方言的类型映射、注释、索引、视图、序列、外键、自增与 capital 大写开关；
 * - 表空间与触发器在 ERM 投影模型中尚未建模，暂不输出对应段落；
 * - 换行固定为 LF，Java 的 line_feed 设置待导出 UI 支持后再接入。
 */
import type { ErmDocument } from '../parser/erm-document'
import { projectDiagram } from '../model/projector'
import { createDdlCreator } from './impl/creator-registry'
import { readCommonTableProperties, readDdlTarget } from './impl/types'

export type { DdlTarget } from './impl/types'
export { defaultDdlTarget, readDdlTarget, readCommonTableProperties } from './impl/types'
export { DdlCreator } from './impl/base-creator'
export { CommentOnDdlCreator } from './impl/comment-on-creator'
export { MySqlDdlCreator } from './impl/mysql'
export { OracleDdlCreator } from './impl/oracle'
export { SqlServerDdlCreator, SqlServer2008DdlCreator } from './impl/sqlserver'
export { PostgresDdlCreator } from './impl/postgresql'
export { H2DdlCreator } from './impl/h2'
export { SqliteDdlCreator } from './impl/sqlite'
export { DB2DdlCreator } from './impl/db2'
export { HSQLDBDdlCreator } from './impl/hsqldb'
export { InformixDdlCreator } from './impl/informix'
export { AccessDdlCreator } from './impl/access'
export { createDdlCreator, ddlCreatorRegistry } from './impl/creator-registry'

/** 从 .erm 文档生成完整 SQL（Drop + Create），输出编码由调用方决定 */
export function generateDdl(document: ErmDocument, database: string, target = readDdlTarget(document)): string {
  const diagram = projectDiagram(document)
  const creator = createDdlCreator(diagram, database, target, readCommonTableProperties(document))
  return creator.getDropDdl() + creator.getCreateDdl()
}
