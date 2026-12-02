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

import type { ErmDocument } from '../../parser/erm-document'
import type { TablePropertiesModel } from '../../model/types'
import { child, childText } from '../../xml/types'

/** DDL 导出开关，字段名与 .erm 的 ddl_target 对应 */
export interface DdlTarget {
  createTablespace: boolean
  createSequence: boolean
  createTable: boolean
  createForeignKey: boolean
  createTrigger: boolean
  createView: boolean
  createIndex: boolean
  createComment: boolean
  dropIndex: boolean
  dropView: boolean
  dropTrigger: boolean
  dropTable: boolean
  dropSequence: boolean
  dropTablespace: boolean
  inlineColumnComment: boolean
  inlineTableComment: boolean
  commentValueDescription: boolean
  commentValueLogicalName: boolean
  commentValueLogicalNameDescription: boolean
  commentReplaceLineFeed: boolean
  commentReplaceString: string
}

export const defaultDdlTarget: DdlTarget = {
  createTablespace: false,
  createSequence: false,
  createTable: true,
  createForeignKey: true,
  createTrigger: false,
  createView: false,
  createIndex: true,
  createComment: true,
  dropIndex: false,
  dropView: false,
  dropTrigger: false,
  dropTable: false,
  dropSequence: false,
  dropTablespace: false,
  inlineColumnComment: false,
  inlineTableComment: true,
  commentValueDescription: false,
  commentValueLogicalName: true,
  commentValueLogicalNameDescription: false,
  commentReplaceLineFeed: false,
  commentReplaceString: '',
}

/** 从文档设置中读取 DDL 开关；缺失字段使用 ERMaster 默认导出行为 */
export function readDdlTarget(document: ErmDocument): DdlTarget {
  const settings = document.settings
  const exportSetting = child(settings ?? document.root, 'export_setting')
  const exportDdl = child(exportSetting ?? document.root, 'export_ddl_setting')
  const target = child(exportDdl ?? document.root, 'ddl_target')
  const result = { ...defaultDdlTarget }
  if (!target) return result

  for (const key of Object.keys(result) as (keyof DdlTarget)[]) {
    // ERMaster 历史字段 create_foreignKey 保留了大写 K，不能按普通驼峰转换。
    const xmlName =
      key === 'createForeignKey' ? 'create_foreignKey' : key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
    const value = childText(target, xmlName)
    if (key === 'commentReplaceString') {
      result.commentReplaceString = value === 'null' ? '' : value
    } else if (value) {
      ;(result[key] as boolean) = value === 'true'
    }
  }
  return result
}

/** 解析公共表属性，用于 schema 与 MySQL 默认表选项 */
export function readCommonTableProperties(document: ErmDocument): TablePropertiesModel {
  const element = child(document.settings ?? document.root, 'table_properties')
  const text = (name: string) => {
    const value = element ? childText(element, name) : ''
    return value === 'null' ? '' : value
  }
  return {
    schema: text('schema'),
    tablespaceId: text('tablespace_id'),
    storageEngine: text('storage_engine'),
    characterSet: text('character_set'),
    collation: text('collation'),
    primaryKeyLengthOfText: text('primary_key_length_of_text'),
    withoutOids: element ? childText(element, 'without_oids') === 'true' : false,
  }
}
