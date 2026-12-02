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

import type { IndexModel, TableModel } from '../../model/types'
import { DdlCreator } from './base-creator'

/** MSAccess 方言 DDL 覆盖：DROP INDEX 需要带 ON 表名 */
export class AccessDdlCreator extends DdlCreator {
  protected override getDropIndexDdl(index: IndexModel, table: TableModel): string {
    return `DROP INDEX ${this.getIfExistsOption()}${this.filterName(index.name)} ON ${this.filterName(this.getTableName(table))};`
  }
}
