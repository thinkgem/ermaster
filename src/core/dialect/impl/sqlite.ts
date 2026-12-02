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

import type { ColumnModel, TableModel } from '../../model/types'
import { DdlCreator } from './base-creator'
import { lf } from './helpers'

/** SQLite 方言 DDL 覆盖 */
export class SqliteDdlCreator extends DdlCreator {
  protected override getColumnDdl(column: ColumnModel): string {
    return super.getColumnDdl(column) + (column.autoIncrement ? ' PRIMARY KEY AUTOINCREMENT' : '')
  }

  /** 自增表省略表级主键；所有外键直接写在 CREATE TABLE 内。 */
  protected override getPrimaryKeyDdl(table: TableModel): string {
    let ddl = table.columns.some((column) => column.autoIncrement) ? '' : super.getPrimaryKeyDdl(table)
    for (const relation of this.getIncomingRelations(table)) {
      const resolved = this.resolveRelation(relation)
      if (!resolved) continue
      const { source, foreignColumns, referencedColumns } = resolved
      ddl += `,${lf()}\tFOREIGN KEY (${foreignColumns.map((column) => this.filterName(column.physicalName)).join(', ')})${lf()}`
      ddl += `\tREFERENCES ${this.filterName(this.getTableName(source))} (${referencedColumns.map((name) => this.filterName(name)).join(', ')})`
    }
    return ddl
  }

  /** 按 incoming relations 递归先建父表，保持 LinkedHashSet 的插入顺序。 */
  protected override getTablesForCreateDdl(): TableModel[] {
    const results: TableModel[] = []
    const addReferencedTables = (table: TableModel): void => {
      for (const relation of this.getIncomingRelations(table)) {
        const referenced = this.tables.find((item) => item.id === relation.sourceTableId)
        if (referenced && referenced !== table && !results.includes(referenced)) {
          addReferencedTables(referenced)
          results.push(referenced)
        }
      }
    }
    for (const table of this.tables) {
      if (!results.includes(table)) {
        addReferencedTables(table)
        results.push(table)
      }
    }
    return results
  }

  protected override getCreateForeignKeys(): string {
    return ''
  }

  protected override filterName(value: string): string {
    return `[${super.filterName(value)}]`
  }
}
