/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

import type { ColumnModel, IndexModel, SequenceModel, TableModel } from '../../model/types'
import { DdlCreator } from './base-creator'
import { lf, replaceLf } from './helpers'

/** SQLServer 方言 DDL 覆盖 */
export class SqlServerDdlCreator extends DdlCreator {
  protected override getColumnDdl(column: ColumnModel): string {
    let ddl = super.getColumnDdl(column)
    if (column.autoIncrement) {
      ddl += ' IDENTITY '
      const sequence = column.autoIncrementSetting
      if (sequence.increment || sequence.start) {
        ddl += `(${sequence.start || '1'}${sequence.increment ? `, ${sequence.increment}` : ''})`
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
    if (sequence.increment) ddl += ` INCREMENT BY ${sequence.increment}`
    if (sequence.minValue) ddl += ` MINVALUE ${sequence.minValue}`
    if (sequence.maxValue) ddl += ` MAXVALUE ${sequence.maxValue}`
    if (sequence.start) ddl += ` START WITH ${sequence.start}`
    if (!sequence.nocache && sequence.cache) ddl += ` CACHE ${sequence.cache}`
    if (sequence.cycle) ddl += ' CYCLE'
    if (sequence.nocache) ddl += ' NO CACHE'
    return `${ddl};`
  }

  protected override getDropTableStatement(name: string): string {
    return `IF OBJECT_ID('${name}') IS NOT NULL DROP TABLE ${name}`
  }

  protected override filterName(value: string): string {
    return `[${super.filterName(value)}]`
  }
}

/** SQLServer 2008 方言 DDL 覆盖 */
export class SqlServer2008DdlCreator extends SqlServerDdlCreator {
  protected override getDropIndexDdl(index: IndexModel, table: TableModel): string {
    return `DROP INDEX ${this.getIfExistsOption()}${this.filterName(index.name)} ON ${this.filterName(this.getTableName(table))};`
  }
}
