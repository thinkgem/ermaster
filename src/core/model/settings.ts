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

/**
 * ERM 全局设置的只读草稿与原子回写。
 * 已存在的 XML 节点保持原位置，缺失容器仅在保存时补齐。
 */
import type { ErmDocument } from '../parser/erm-document'
import { readDdlTarget, type DdlTarget } from '../dialect/ddl'
import { child, childText, createElement, setChildText, type XmlElement } from '../xml/types'
import type { DiagramModel, TablePropertiesModel } from './types'

/** Java PageSetting 支持的全部纸张，顺序与原组合框一致 */
export const PAPER_SIZES = [
  'A0 841 x 1189 mm',
  'A1 594 x 841 mm',
  'A2 420 x 594 mm',
  'A3 297 x 420 mm',
  'A4 210 x 297 mm',
  'B0 1000 x 1414 mm',
  'B1 707 x 1000 mm',
  'B2 500 x 707 mm',
  'B3 353 x 500 mm',
  'B4 250 x 353 mm',
  'B5 176 x 250 mm',
] as const

/** 页面打印设置，数值在弹窗中保持字符串以便校验用户输入 */
export interface PageSettingsDraft {
  directionHorizontal: boolean
  scale: string
  paperSize: string
  topMargin: string
  leftMargin: string
  bottomMargin: string
  rightMargin: string
}

/** 一次设置弹窗提交的全部内容 */
export interface ErSettingsDraft {
  page: PageSettingsDraft
  database: string
  ddlTarget: DdlTarget
  excelUseLogicalName: boolean
  /** 全局高级表属性，作为各表未填写时的默认值 */
  tableProperties: TablePropertiesModel
}

const DDL_FIELDS: { key: keyof DdlTarget; xml: string }[] = [
  { key: 'createComment', xml: 'create_comment' },
  { key: 'createForeignKey', xml: 'create_foreignKey' },
  { key: 'createIndex', xml: 'create_index' },
  { key: 'createSequence', xml: 'create_sequence' },
  { key: 'createTable', xml: 'create_table' },
  { key: 'createTablespace', xml: 'create_tablespace' },
  { key: 'createTrigger', xml: 'create_trigger' },
  { key: 'createView', xml: 'create_view' },
  { key: 'dropIndex', xml: 'drop_index' },
  { key: 'dropSequence', xml: 'drop_sequence' },
  { key: 'dropTable', xml: 'drop_table' },
  { key: 'dropTablespace', xml: 'drop_tablespace' },
  { key: 'dropTrigger', xml: 'drop_trigger' },
  { key: 'dropView', xml: 'drop_view' },
  { key: 'inlineColumnComment', xml: 'inline_column_comment' },
  { key: 'inlineTableComment', xml: 'inline_table_comment' },
  { key: 'commentValueDescription', xml: 'comment_value_description' },
  { key: 'commentValueLogicalName', xml: 'comment_value_logical_name' },
  { key: 'commentValueLogicalNameDescription', xml: 'comment_value_logical_name_description' },
  { key: 'commentReplaceLineFeed', xml: 'comment_replace_line_feed' },
  { key: 'commentReplaceString', xml: 'comment_replace_string' },
]
const DDL_ORDER = DDL_FIELDS.map((field) => field.xml)
const PAGE_ORDER = [
  'direction_horizontal',
  'scale',
  'paper_size',
  'top_margin',
  'left_margin',
  'bottom_margin',
  'right_margin',
]
const TABLE_PROPERTY_ORDER = [
  'tablespace_id',
  'schema',
  'character_set',
  'collation',
  'storage_engine',
  'primary_key_length_of_text',
  'without_oids',
]

/** 从保真文档生成独立设置草稿 */
export function toSettingsDraft(document: ErmDocument): ErSettingsDraft {
  const page = child(document.root, 'page_setting')
  const text = (name: string, fallback: string) => {
    const value = page ? childText(page, name) : ''
    return value && value !== 'null' ? value : fallback
  }
  const settings = document.settings
  const exportSetting = child(settings ?? document.root, 'export_setting')
  const excel = child(exportSetting ?? document.root, 'export_excel_setting')
  // 全局高级表属性与建表时读取的节点一致：<settings><table_properties>
  const tableProperties = child(settings ?? document.root, 'table_properties')
  const propertyText = (name: string) => {
    const value = tableProperties ? childText(tableProperties, name) : ''
    return value === 'null' ? '' : value
  }
  return {
    page: {
      directionHorizontal: text('direction_horizontal', 'true') === 'true',
      scale: text('scale', '100'),
      paperSize: text('paper_size', PAPER_SIZES[4]),
      topMargin: text('top_margin', '30'),
      leftMargin: text('left_margin', '30'),
      bottomMargin: text('bottom_margin', '30'),
      rightMargin: text('right_margin', '30'),
    },
    database: document.database,
    ddlTarget: readDdlTarget(document),
    excelUseLogicalName: excel ? childText(excel, 'is_use_logical_name', 'true') === 'true' : true,
    tableProperties: {
      schema: propertyText('schema'),
      tablespaceId: propertyText('tablespace_id'),
      storageEngine: propertyText('storage_engine'),
      characterSet: propertyText('character_set'),
      collation: propertyText('collation'),
      primaryKeyLengthOfText: propertyText('primary_key_length_of_text'),
      withoutOids: tableProperties ? childText(tableProperties, 'without_oids') === 'true' : false,
    },
  }
}

/** 一次性回写设置；返回是否有实际变化，供 store 建立单条撤销历史 */
export function writeSettingsDraft(model: DiagramModel, draft: ErSettingsDraft): boolean {
  let changed = false

  /** 查找或创建容器，已有节点和未知兄弟节点的顺序不变 */
  function ensureContainer(parent: XmlElement, name: string, first = false): XmlElement {
    const existing = child(parent, name)
    if (existing) return existing
    const element = createElement(name)
    element.parent = parent
    if (first) parent.children.unshift(element)
    else parent.children.push(element)
    parent.text = null
    changed = true
    return element
  }

  /** 写入叶子并记录真实变化 */
  function write(parent: XmlElement, name: string, value: string | boolean, order?: string[]): void {
    const next = String(value)
    if (child(parent, name) && childText(parent, name) === next) return
    setChildText(parent, name, next, order)
    changed = true
  }

  /** 可选属性：缺失且为空时保持缺失，已有节点原位更新，避免无意义的格式抖动 */
  function writeOptional(parent: XmlElement, name: string, value: string | boolean, order: string[]): void {
    if (!child(parent, name) && (value === '' || value === false)) return
    write(parent, name, value, order)
  }

  const page = ensureContainer(model.source, 'page_setting', true)
  write(page, 'direction_horizontal', draft.page.directionHorizontal, PAGE_ORDER)
  write(page, 'scale', draft.page.scale, PAGE_ORDER)
  write(page, 'paper_size', draft.page.paperSize, PAGE_ORDER)
  write(page, 'top_margin', draft.page.topMargin, PAGE_ORDER)
  write(page, 'left_margin', draft.page.leftMargin, PAGE_ORDER)
  write(page, 'bottom_margin', draft.page.bottomMargin, PAGE_ORDER)
  write(page, 'right_margin', draft.page.rightMargin, PAGE_ORDER)

  const settings = ensureContainer(model.source, 'settings')
  write(settings, 'database', draft.database, ['database'])
  const exportSetting = ensureContainer(settings, 'export_setting')
  const exportDdl = ensureContainer(exportSetting, 'export_ddl_setting')
  const target = ensureContainer(exportDdl, 'ddl_target')
  for (const field of DDL_FIELDS) {
    write(target, field.xml, draft.ddlTarget[field.key], DDL_ORDER)
  }
  const excel = ensureContainer(exportSetting, 'export_excel_setting')
  write(excel, 'is_use_logical_name', draft.excelUseLogicalName, ['is_use_logical_name'])

  // 全局高级表属性：缺失时按 Java 版顺序插到 environment_setting 之前
  let tableProperties = child(settings, 'table_properties')
  if (!tableProperties) {
    tableProperties = createElement('table_properties')
    tableProperties.parent = settings
    const anchor = child(settings, 'environment_setting')
    const position = anchor ? settings.children.indexOf(anchor) : settings.children.length
    settings.children.splice(position, 0, tableProperties)
    settings.text = null
    changed = true
  }
  writeOptional(tableProperties, 'tablespace_id', draft.tableProperties.tablespaceId, TABLE_PROPERTY_ORDER)
  writeOptional(tableProperties, 'schema', draft.tableProperties.schema, TABLE_PROPERTY_ORDER)
  writeOptional(tableProperties, 'character_set', draft.tableProperties.characterSet, TABLE_PROPERTY_ORDER)
  writeOptional(tableProperties, 'collation', draft.tableProperties.collation, TABLE_PROPERTY_ORDER)
  writeOptional(tableProperties, 'storage_engine', draft.tableProperties.storageEngine, TABLE_PROPERTY_ORDER)
  writeOptional(
    tableProperties,
    'primary_key_length_of_text',
    draft.tableProperties.primaryKeyLengthOfText,
    TABLE_PROPERTY_ORDER,
  )
  writeOptional(tableProperties, 'without_oids', draft.tableProperties.withoutOids, TABLE_PROPERTY_ORDER)
  return changed
}
