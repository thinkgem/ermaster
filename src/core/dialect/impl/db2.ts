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

import type { ColumnModel, SequenceModel } from '../../model/types'
import { DdlCreator } from './base-creator'
import { lf, replaceLf } from './helpers'

/** DB2 方言 DDL 覆盖 */
export class DB2DdlCreator extends DdlCreator {
  protected override getColumnDdl(column: ColumnModel): string {
    let ddl = super.getColumnDdl(column)
    if (column.autoIncrement) {
      ddl += ' GENERATED ALWAYS AS IDENTITY '
      const sequence = column.autoIncrementSetting
      if (sequence.increment || sequence.start) {
        ddl += `(START WITH ${sequence.start || '1'}${sequence.increment ? `, INCREMENT BY ${sequence.increment}` : ''})`
      }
    }
    return ddl
  }

  protected override getSequenceDdl(sequence: SequenceModel): string {
    let ddl = ''
    if (sequence.description && this.ddlTarget.inlineTableComment) {
      ddl += `-- ${replaceLf(sequence.description, `${lf()}-- `)}${lf()}`
    }
    ddl += `CREATE SEQUENCE ${this.filterName(this.getNameWithSchema(sequence.schema, sequence.name))}`
    if (sequence.dataType) {
      // DB2 的序列类型占位符 (p) 取小数位长度
      const dataType = sequence.dataType.replace(/\(p\)/, `(${sequence.decimalSize || '0'})`)
      ddl += ` AS ${dataType}`
    }
    if (sequence.increment) ddl += ` INCREMENT BY ${sequence.increment}`
    if (sequence.minValue) ddl += ` MINVALUE ${sequence.minValue}`
    if (sequence.maxValue) ddl += ` MAXVALUE ${sequence.maxValue}`
    if (sequence.start) ddl += ` START WITH ${sequence.start}`
    if (!sequence.nocache && sequence.cache) ddl += ` CACHE ${sequence.cache}`
    if (sequence.cycle) ddl += ' CYCLE'
    if (sequence.nocache) ddl += ' NOCACHE'
    if (sequence.order) ddl += ' ORDER'
    return `${ddl};`
  }
}
