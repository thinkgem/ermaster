/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

import type { TableModel } from '../../model/types'
import { DdlCreator } from './base-creator'
import { lf, replaceLf } from './helpers'

/** Oracle、PostgreSQL、H2 共用的 COMMENT ON 语句生成。 */
export class CommentOnDdlCreator extends DdlCreator {
  protected override getCommentDdl(table: TableModel): string[] {
    const result: string[] = []
    const tableComment = replaceLf(this.filterComment(table.logicalName, table.description, false), lf())
    if (tableComment) {
      result.push(
        `COMMENT ON TABLE ${this.filterName(this.getTableName(table))} IS '${tableComment.replace(/'/g, "''")}';`,
      )
    }
    for (const column of table.columns) {
      const rawComment = this.filterComment(column.logicalName, column.description, true)
      // Java 对普通列规范换行，对分组列保留原始注释。
      const comment = column.columnGroupId ? rawComment : replaceLf(rawComment, lf())
      if (comment) {
        const tableName = this.filterName(this.getTableName(table))
        result.push(
          `COMMENT ON COLUMN ${tableName}.${this.filterName(column.physicalName)} IS '${comment.replace(/'/g, "''")}';`,
        )
      }
    }
    return result
  }
}
