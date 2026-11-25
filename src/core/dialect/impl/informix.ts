/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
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
