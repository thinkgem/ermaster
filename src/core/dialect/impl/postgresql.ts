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

import type { TableModel } from '../../model/types'
import { CommentOnDdlCreator } from './comment-on-creator'
import { lf } from './helpers'

/** PostgreSQL 方言 DDL 覆盖 */
export class PostgresDdlCreator extends CommentOnDdlCreator {
  protected override getPostDdl(table: TableModel): string {
    // 非 PostgreSQL 文档切换方言时会新建 PostgresTableProperties，其 withoutOIDs 默认为 true；
    // PostgreSQL 原文档则保留 XMLLoader 读取的显式值（缺失时为 false）。
    const convertedDefault = this.diagram.database !== 'PostgreSQL'
    const withoutOids = convertedDefault || table.tableProperties.withoutOids || this.commonTableProperties.withoutOids
    return `${withoutOids ? ' WITHOUT OIDS' : ''}${super.getPostDdl(table)}`
  }

  /** serial/bigserial 列的序列参数紧跟在对应 CREATE TABLE 后输出。 */
  protected override getTableSettingDdl(table: TableModel): string {
    let ddl = ''
    for (const column of table.columns) {
      if (column.typeId !== 'serial' && column.typeId !== 'bigserial') continue
      const sequence = column.autoIncrementSetting
      if (
        !sequence.increment &&
        !sequence.minValue &&
        !sequence.maxValue &&
        !sequence.start &&
        !sequence.cache &&
        !sequence.cycle
      )
        continue
      ddl += `ALTER SEQUENCE ${this.filterName(`${this.getTableName(table)}_${column.physicalName}_SEQ`)}`
      if (sequence.increment) ddl += ` INCREMENT ${sequence.increment}`
      if (sequence.minValue) ddl += ` MINVALUE ${sequence.minValue}`
      if (sequence.maxValue) ddl += ` MAXVALUE ${sequence.maxValue}`
      if (sequence.start) ddl += ` RESTART ${sequence.start}`
      if (sequence.cache) ddl += ` CACHE ${sequence.cache}`
      if (sequence.cycle) ddl += ' CYCLE'
      ddl += `;${lf()}`
    }
    return ddl ? ddl + lf(2) : ''
  }

  protected override getIfExistsOption(): string {
    return 'IF EXISTS '
  }
}
