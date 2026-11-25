/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

import type { SequenceModel } from '../../model/types'
import { CommentOnDdlCreator } from './comment-on-creator'
import { lf, replaceLf } from './helpers'

/** H2 方言 DDL 覆盖 */
export class H2DdlCreator extends CommentOnDdlCreator {
  protected override getSequenceDdl(sequence: SequenceModel): string {
    let ddl = ''
    if (sequence.description && this.ddlTarget.inlineTableComment) {
      ddl += `-- ${replaceLf(sequence.description, `${lf()}-- `)}${lf()}`
    }
    ddl += `CREATE SEQUENCE IF NOT EXISTS ${this.filterName(this.getNameWithSchema(sequence.schema, sequence.name))}`
    if (sequence.start) ddl += ` START WITH ${sequence.start}`
    if (sequence.increment) ddl += ` INCREMENT BY ${sequence.increment}`
    if (sequence.cache) ddl += ` CACHE ${sequence.cache}`
    return `${ddl};`
  }
}
