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

import type { RelationModel } from '../../model/types'
import { DdlCreator } from './base-creator'
import { lf } from './helpers'

/**
 * Informix 方言 DDL 覆盖。
 * 外键写法为 ADD CONSTRAINT FOREIGN KEY，约束名放在 REFERENCES 之后，且不输出 ON UPDATE。
 */
export class InformixDdlCreator extends DdlCreator {
  protected override getForeignKeyDdl(relation: RelationModel): string {
    const resolved = this.resolveRelation(relation)
    if (!resolved) return ''
    const { source, target, foreignColumns, referencedColumns } = resolved
    let ddl = `ALTER TABLE ${this.filterName(this.getTableName(target))}${lf()}\tADD CONSTRAINT `
    ddl += `FOREIGN KEY (${foreignColumns.map((column) => this.filterName(column.physicalName)).join(', ')})${lf()}`
    ddl += `\tREFERENCES ${this.filterName(this.getTableName(source))} (${referencedColumns.map((name) => this.filterName(name)).join(', ')})${lf()}`
    if (relation.name.trim()) ddl += `\tCONSTRAINT ${this.filterName(relation.name)}${lf()}`
    if (relation.onDeleteAction.toUpperCase() !== 'RESTRICT') {
      ddl += `\tON DELETE ${this.filterName(relation.onDeleteAction)}${lf()}`
    }
    return `${ddl};`
  }
}
