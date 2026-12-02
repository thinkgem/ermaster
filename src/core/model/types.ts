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
 * 领域模型（只读投影）。
 *
 * 这些类型是从 XML 树派生出来的视图，不直接持有可变状态；
 * 每个模型都保留 source 指向原始 XmlElement，编辑时回写源节点，
 * 从而保证未建模的字段在保存时不会丢失。
 */
import type { XmlElement } from '../xml/types'

/** 词典词条：列的命名与类型模板 */
export interface WordModel {
  id: string
  physicalName: string
  logicalName: string
  type: string
  length: string
  decimal: string
  description: string
  unsigned: boolean
  zerofill: boolean
  binary: boolean
  args: string
  array: boolean
  arrayDimension: string
  charSemantics: boolean
  source: XmlElement
}

/** 列：名称与类型优先取自身，其次取词典，外键列取被引用列 */
export interface ColumnModel {
  id: string
  wordId: string
  /** 来源列分组 id；普通列为空。分组列在表内只是引用，加载时展开 */
  columnGroupId: string
  physicalName: string
  logicalName: string
  /** 已渲染的完整类型，如 varchar(255) */
  type: string
  /** ERMaster 标准类型 id，DDL 导出时按目标方言重新映射 */
  typeId: string
  /** 原始长度与小数位，供编辑时回写 */
  length: string
  decimal: string
  unsigned: boolean
  zerofill: boolean
  binary: boolean
  args: string
  array: boolean
  arrayDimension: string
  charSemantics: boolean
  description: string
  defaultValue: string
  constraint: string
  uniqueKeyName: string
  notNull: boolean
  primaryKey: boolean
  uniqueKey: boolean
  autoIncrement: boolean
  foreignKey: boolean
  characterSet: string
  collation: string
  /** 被引用列 id 列表，外键列非空 */
  referencedColumnIds: string[]
  /** 产生该外键列的关系 id 列表 */
  relationIds: string[]
  /** 引用此列的关系 id 列表，用于画布突出显示被引用键 */
  referencedByRelationIds: string[]
  /** 自动增量的序列参数；普通列通常为空元素 */
  autoIncrementSetting: SequenceModel
  source: XmlElement
}

/** 索引包含的列及排序方向 */
export interface IndexColumnModel {
  columnId: string
  columnName: string
  desc: boolean
}

/** 索引；注意 .erm 中标签名是历史拼写 inidex */
export interface IndexModel {
  name: string
  type: string
  nonUnique: boolean
  fullText: boolean
  description: string
  columns: IndexColumnModel[]
  source: XmlElement
}

/** 表或视图共有的画布几何信息 */
export interface NodeGeometry {
  x: number
  y: number
  width: number
  height: number
  color: { r: number; g: number; b: number }
  fontName: string
  fontSize: number
}

/** 组合唯一键 */
export interface ComplexUniqueKeyModel {
  id: string
  uniqueKeyName: string
  columnIds: string[]
  source: XmlElement
}

/** 方言相关的表属性；空字符串表示未设置 */
export interface TablePropertiesModel {
  schema: string
  tablespaceId: string
  storageEngine: string
  characterSet: string
  collation: string
  primaryKeyLengthOfText: string
  withoutOids: boolean
}

/** 表 */
export interface TableModel extends NodeGeometry {
  kind: 'table'
  id: string
  physicalName: string
  logicalName: string
  description: string
  schema: string
  constraint: string
  primaryKeyName: string
  option: string
  columns: ColumnModel[]
  indexes: IndexModel[]
  complexUniqueKeys: ComplexUniqueKeyModel[]
  tableProperties: TablePropertiesModel
  source: XmlElement
}

/** 视图 */
export interface ViewModel extends NodeGeometry {
  kind: 'view'
  id: string
  physicalName: string
  logicalName: string
  description: string
  sql: string
  schema: string
  columns: ColumnModel[]
  source: XmlElement
}

/** 备注 */
export interface NoteModel extends NodeGeometry {
  kind: 'note'
  id: string
  text: string
  /** 对表：备注可以关联一个表/视图，画布上显示从备注到该表的辅助线（虚线） */
  referencedTableId?: string
  source: XmlElement
}

/** 关系连线的折点；relative 为 true 时坐标表示相对源节点尺寸的比例 */
export interface BendpointModel {
  x: number
  y: number
  relative: boolean
}

/** 表间关系（外键） */
export interface RelationModel {
  id: string
  name: string
  sourceTableId: string
  targetTableId: string
  /** 被引用的普通列 id；主键或组合唯一键引用时为空 */
  referencedColumnId: string
  /** 被引用的组合唯一键 id；其他引用方式时为空 */
  referencedComplexUniqueKeyId: string
  parentCardinality: string
  childCardinality: string
  referenceForPk: boolean
  onDeleteAction: string
  onUpdateAction: string
  /**
   * 连接点在节点边缘上的百分比位置（0-100），与 ERMaster Java 的 xp/yp 语义一致。
   * -1 或 undefined 表示自动居中；
   * 自动布局/加载时会为每条关系分配固定值并回写到 XML。
   */
  sourceXp?: number
  sourceYp?: number
  targetXp?: number
  targetYp?: number
  /** 原始连线折点，加载后用于还原手工调整过的连线 */
  bendpoints: BendpointModel[]
  /** 父表（被引用侧）物理名，投影第二遍解析 */
  sourceTable: string
  /** 子表（外键侧）物理名 */
  targetTable: string
  /** 被引用列物理名 */
  referencedColumn: string
  source: XmlElement
}

/** 序列 */
export interface SequenceModel {
  /** 全局序列使用 XML id；列内自增设置没有独立 id 时为空 */
  id: string
  name: string
  schema: string
  increment: string
  minValue: string
  maxValue: string
  start: string
  cache: string
  /** 序列数据类型（如 bigint） */
  dataType: string
  decimalSize: string
  nocache: boolean
  cycle: boolean
  order: boolean
  description: string
  source: XmlElement
}

/** 列分组（可复用的列集合） */
export interface ColumnGroupModel {
  id: string
  groupName: string
  columns: ColumnModel[]
  source: XmlElement
}

/** 整个图的只读投影 */
export interface DiagramModel {
  /** 根 XML 节点，供创建词典及设置等全局对象时使用 */
  source: XmlElement
  database: string
  tables: TableModel[]
  views: ViewModel[]
  notes: NoteModel[]
  words: WordModel[]
  relations: RelationModel[]
  sequences: SequenceModel[]
  columnGroups: ColumnGroupModel[]
}
