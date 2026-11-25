/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

import type { RelationModel, SequenceModel, TableModel } from '../../model/types'
import { CommentOnDdlCreator } from './comment-on-creator'
import { lf, replaceLf } from './helpers'

/** Oracle 方言 DDL 覆盖 */
export class OracleDdlCreator extends CommentOnDdlCreator {
  protected override getPostDropDdl(_table: TableModel): string {
    return ' CASCADE CONSTRAINTS'
  }

  protected override getForeignKeyDdl(relation: RelationModel): string {
    const resolved = this.resolveRelation(relation)
    if (!resolved) return ''
    const { source, target, foreignColumns, referencedColumns } = resolved
    let ddl = `ALTER TABLE ${this.filterName(this.getTableName(target))}${lf()}\tADD `
    if (relation.name.trim()) ddl += `CONSTRAINT ${this.filterName(relation.name)} `
    ddl += `FOREIGN KEY (${foreignColumns.map((column) => this.filterName(column.physicalName)).join(', ')})${lf()}`
    ddl += `\tREFERENCES ${this.filterName(this.getTableName(source))} (${referencedColumns.map((name) => this.filterName(name)).join(', ')})${lf()}`
    if (relation.onDeleteAction.toUpperCase() !== 'RESTRICT') {
      ddl += `\tON DELETE ${this.filterName(relation.onDeleteAction)}${lf()}`
    }
    return `${ddl};`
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
    if (sequence.nocache) ddl += ' NOCACHE'
    if (sequence.order) ddl += ' ORDER'
    return `${ddl};`
  }

  protected override getCreateOrReplacePrefix(): string {
    return 'CREATE OR REPLACE'
  }
}
