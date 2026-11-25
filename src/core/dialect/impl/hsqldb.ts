/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

import type { SequenceModel } from '../../model/types'
import { DdlCreator } from './base-creator'
import { lf, replaceLf } from './helpers'

/** HSQLDB 方言 DDL 覆盖：序列支持 AS 数据类型，且不支持 CACHE */
export class HSQLDBDdlCreator extends DdlCreator {
  protected override getSequenceDdl(sequence: SequenceModel): string {
    let ddl = ''
    if (sequence.description && this.ddlTarget.inlineTableComment) {
      ddl += `-- ${replaceLf(sequence.description, `${lf()}-- `)}${lf()}`
    }
    ddl += `CREATE SEQUENCE ${this.filterName(this.getNameWithSchema(sequence.schema, sequence.name))}`
    if (sequence.dataType) ddl += ` AS ${sequence.dataType}`
    if (sequence.increment) ddl += ` INCREMENT BY ${sequence.increment}`
    if (sequence.minValue) ddl += ` MINVALUE ${sequence.minValue}`
    if (sequence.maxValue) ddl += ` MAXVALUE ${sequence.maxValue}`
    if (sequence.start) ddl += ` START WITH ${sequence.start}`
    if (sequence.cycle) ddl += ' CYCLE'
    return `${ddl};`
  }
}
