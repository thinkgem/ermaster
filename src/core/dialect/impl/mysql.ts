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

import type { ColumnModel, IndexModel, TableModel } from '../../model/types'
import { getSqlType } from '../registry'
import { DdlCreator } from './base-creator'
import { lf, replaceLf } from './helpers'

/** MySQL 方言 DDL 覆盖 */
export class MySqlDdlCreator extends DdlCreator {
  override getDropDdl(): string {
    return `SET SESSION FOREIGN_KEY_CHECKS=0;${lf()}${super.getDropDdl()}`
  }

  protected override getIfExistsOption(): string {
    return 'IF EXISTS '
  }

  protected override filterComment(logicalName: string, description: string, column: boolean): string {
    return super.filterComment(logicalName, description, column).slice(0, column ? 255 : 60)
  }

  protected override getColumnDdl(column: ColumnModel): string {
    let ddl = ''
    if (column.description && this.ddlTarget.inlineColumnComment) {
      ddl += `\t-- ${replaceLf(column.description, `${lf()}\t-- `)}${lf()}`
    }
    ddl += `\t${this.filterName(column.physicalName)} ${this.filter(this.formatType(column))}`
    if (column.binary) ddl += ' BINARY'
    if (column.characterSet) {
      ddl += ` CHARACTER SET ${column.characterSet}`
      if (column.collation) ddl += ` COLLATE ${column.collation}`
    }
    if (column.defaultValue) ddl += ` DEFAULT ${this.formatDefaultValue(column)}`
    if (column.notNull) ddl += ' NOT NULL'
    if (column.constraint) ddl += ` ${column.constraint}`
    if (column.autoIncrement) ddl += ' AUTO_INCREMENT'
    if (this.ddlTarget.createComment) {
      const comment = replaceLf(this.filterComment(column.logicalName, column.description, true), lf())
      if (comment) ddl += ` COMMENT '${comment.replace(/'/g, "''")}'`
    }
    return ddl
  }

  protected override doesNeedQuoteDefaultValue(column: ColumnModel): boolean {
    return super.doesNeedQuoteDefaultValue(column) && column.defaultValue.trim().toUpperCase() !== 'CURRENT_TIMESTAMP'
  }

  /** MySQL 把单列 UNIQUE 移到表级，且不再输出列内 UNIQUE */
  protected override getUniqueKeyDdl(table: TableModel): string {
    let ddl = ''
    for (const column of table.columns.filter((item) => item.uniqueKey)) {
      ddl += `,${lf()}\t${column.uniqueKeyName ? `CONSTRAINT ${column.uniqueKeyName} ` : ''}UNIQUE (${this.filterName(column.physicalName)})`
    }
    return ddl + super.getUniqueKeyDdl(table)
  }

  protected override getPostDdl(table: TableModel): string {
    const properties = table.tableProperties
    const engine = properties.storageEngine || this.commonTableProperties.storageEngine
    let characterSet = properties.characterSet || this.commonTableProperties.characterSet
    const collation = properties.collation
    // 保留原版 MySQLDDLCreator 的空 collation 回退行为
    if (!collation) characterSet = this.commonTableProperties.characterSet
    let ddl = engine ? ` ENGINE = ${engine}` : ''
    if (this.ddlTarget.createComment) {
      const comment = replaceLf(this.filterComment(table.logicalName, table.description, false), lf())
      if (comment) ddl += ` COMMENT = '${comment.replace(/'/g, "''")}'`
    }
    if (characterSet) {
      ddl += ` DEFAULT CHARACTER SET ${characterSet}`
      if (collation) ddl += ` COLLATE ${collation}`
    }
    return ddl + super.getPostDdl(table)
  }

  protected override getIndexDdl(index: IndexModel, table: TableModel): string {
    let ddl = ''
    if (index.description && this.ddlTarget.inlineTableComment) {
      ddl += `-- ${replaceLf(index.description, `${lf()}-- `)}${lf()}`
    }
    ddl += `CREATE ${index.nonUnique ? '' : 'UNIQUE '}INDEX ${this.filterName(index.name)}`
    if (index.type.trim()) ddl += ` USING ${index.type.trim()}`
    ddl += ` ON ${this.filterName(this.getTableName(table))}`
    const columns = this.getIndexColumns(table, index)
      .map(
        (column) =>
          this.filterName(column.name) + (this.profile.supportItems.DESC_INDEX ? (column.desc ? ' DESC' : ' ASC') : ''),
      )
      .join(', ')
    return `${ddl} (${columns});`
  }

  protected override getDropIndexDdl(index: IndexModel, table: TableModel): string {
    return `DROP INDEX ${this.filterName(index.name)} ON ${this.filterName(this.getTableName(table))};`
  }

  protected override getPrimaryKeyLength(table: TableModel, column: ColumnModel): string {
    const type = getSqlType(this.profile, column.typeId)
    if (type?.fullTextIndexable && !type.needLength) {
      const length = table.tableProperties.primaryKeyLengthOfText || this.commonTableProperties.primaryKeyLengthOfText
      return `(${length})`
    }
    return ''
  }
}
