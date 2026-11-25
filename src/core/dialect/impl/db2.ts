/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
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
