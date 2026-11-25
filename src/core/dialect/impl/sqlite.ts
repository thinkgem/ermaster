/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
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
