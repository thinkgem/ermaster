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
