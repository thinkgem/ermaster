/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

import type { IndexModel, TableModel } from '../../model/types'
import { DdlCreator } from './base-creator'

/** MSAccess 方言 DDL 覆盖：DROP INDEX 需要带 ON 表名 */
export class AccessDdlCreator extends DdlCreator {
  protected override getDropIndexDdl(index: IndexModel, table: TableModel): string {
    return `DROP INDEX ${this.getIfExistsOption()}${this.filterName(index.name)} ON ${this.filterName(this.getTableName(table))};`
  }
}
