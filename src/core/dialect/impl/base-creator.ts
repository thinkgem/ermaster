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

import type {
  ColumnModel,
  DiagramModel,
  IndexModel,
  RelationModel,
  SequenceModel,
  TableModel,
  TablePropertiesModel,
  ViewModel,
} from '../../model/types'
import { getDialectProfile, getSqlType, type DialectProfile } from '../registry'
import { child, childText } from '../../xml/types'
import type { DdlTarget } from './types'
import { compareTables, escapeSql, formatFileSize, lf, replaceLf } from './helpers'

/** 通用 DDLCreator；方言通过继承覆盖少量方法 */
export class DdlCreator {
  protected readonly tables: TableModel[]
  protected readonly commonTableProperties: TablePropertiesModel
  /** <settings><capital>，对应 Java Settings.isCapital()，开启后名称与类型统一大写 */
  protected readonly capital: boolean

  constructor(
    protected readonly diagram: DiagramModel,
    protected readonly profile: DialectProfile,
    protected readonly ddlTarget: DdlTarget,
    commonTableProperties?: TablePropertiesModel,
  ) {
    this.tables = [...diagram.tables].toSorted(compareTables)
    this.commonTableProperties = commonTableProperties ?? {
      schema: '',
      tablespaceId: '',
      storageEngine: '',
      characterSet: '',
      collation: '',
      primaryKeyLengthOfText: '',
      withoutOids: false,
    }
    const settings = child(diagram.source, 'settings')
    this.capital = settings ? childText(settings, 'capital') === 'true' : false
  }

  /** 生成 Drop 部分；即使全部关闭也保留基类最后追加的换行 */
  getDropDdl(): string {
    let ddl = ''
    if (this.ddlTarget.dropIndex) ddl += this.getDropIndexes()
    if (this.ddlTarget.dropView) ddl += this.getDropViews()
    if (this.ddlTarget.dropTable) ddl += this.getDropTables()
    if (this.ddlTarget.dropSequence && this.profile.supportItems.SEQUENCE) ddl += this.getDropSequences()
    return ddl + lf()
  }

  /** 生成 Create 部分，段落顺序与 Java 基类一致 */
  getCreateDdl(): string {
    let ddl = ''
    if (this.ddlTarget.createSequence && this.profile.supportItems.SEQUENCE) ddl += this.getCreateSequences()
    if (this.ddlTarget.createTable) ddl += this.getCreateTables()
    if (this.ddlTarget.createForeignKey) ddl += this.getCreateForeignKeys()
    if (this.ddlTarget.createView) ddl += this.getCreateViews()
    if (this.ddlTarget.createIndex) ddl += this.getCreateIndexes()
    if (this.ddlTarget.createComment) ddl += this.getCreateComments()
    return ddl + lf()
  }

  /** 当前方言的表名（必要时带 schema） */
  protected getTableName(table: TableModel): string {
    if (!this.profile.supportItems.SCHEMA) return table.physicalName
    return this.getNameWithSchema(table.schema, table.physicalName)
  }

  protected getNameWithSchema(schema: string, name: string): string {
    const effectiveSchema = schema || this.commonTableProperties.schema
    return effectiveSchema ? `${effectiveSchema}.${name}` : name
  }

  protected filter(value: string): string {
    // Java DDLCreator.filter：capital 为 true 时统一转大写
    return this.capital ? value.toUpperCase() : value
  }

  protected filterName(value: string): string {
    return this.filter(value)
  }

  /** 从原始 TypeData 得到源数据库规范化后的长度与小数位 */
  protected getNormalizedTypeData(column: ColumnModel): { length: string; decimal: string } {
    const sourceProfile = getDialectProfile(this.diagram.database)
    const sourceType = getSqlType(sourceProfile, column.typeId)
    return {
      length: sourceType?.needLength ? column.length || '0' : '',
      decimal: sourceType?.needDecimal ? column.decimal || '0' : '',
    }
  }

  /** Format.formatType 的 TypeScript 等价实现 */
  protected formatType(column: ColumnModel): string {
    const type = getSqlType(this.profile, column.typeId)
    if (!type?.alias) return ''
    let formatted = type.alias
    const { length, decimal } = this.getNormalizedTypeData(column)

    if (length && decimal) {
      formatted = formatted.replace(/\(.,.\)/g, `(${length},${decimal})`)
      formatted = formatted.replace(/\([a-z]\)/, `(${length})`).replace(/\([a-z]\)/, `(${decimal})`)
    } else if (length) {
      const size = /^blob$/i.test(formatted) ? formatFileSize(Number(length)) : length
      formatted = formatted.replace(/\(.\)/g, `(${size})`)
    }

    if (type.needCharSemantics && column.charSemantics) formatted = formatted.replace(/\)/g, ' char)')
    if (column.array && this.profile.id === 'PostgreSQL') {
      formatted += '[]'.repeat(Number(column.arrayDimension) || 0)
    }
    if (type.number && column.unsigned && this.profile.id === 'MySQL') formatted += ' unsigned'
    if (type.number && column.zerofill && this.profile.id === 'MySQL') formatted += ' zerofill'
    if (type.needArgs) formatted += `(${column.args})`
    return formatted
  }

  /** 注释内容由 ddl_target 的三种模式决定 */
  protected filterComment(logicalName: string, description: string, _column: boolean): string {
    let comment = ''
    if (this.ddlTarget.commentValueLogicalNameDescription) {
      comment = logicalName + (description ? ` : ${description}` : '')
    } else if (this.ddlTarget.commentValueLogicalName) {
      comment = logicalName
    } else {
      comment = description
    }
    if (this.ddlTarget.commentReplaceLineFeed) {
      comment = replaceLf(comment, this.ddlTarget.commentReplaceString)
    }
    return comment
  }

  /** 普通列 DDL；MySQL 等方言覆盖此方法 */
  protected getColumnDdl(column: ColumnModel): string {
    let ddl = ''
    const comment = this.filterComment(column.logicalName, column.description, true)
    if (comment && this.ddlTarget.inlineColumnComment) {
      ddl += `\t-- ${replaceLf(comment, `${lf()}\t-- `)}${lf()}`
    }
    ddl += `\t${this.filterName(column.physicalName)} ${this.filter(this.formatType(column))}`
    if (column.defaultValue) {
      ddl += ` DEFAULT ${this.formatDefaultValue(column)}`
    }
    if (column.notNull) ddl += ' NOT NULL'
    if (column.uniqueKey) {
      if (column.uniqueKeyName) ddl += ` CONSTRAINT ${column.uniqueKeyName}`
      ddl += ' UNIQUE'
    }
    if (column.constraint) ddl += ` ${column.constraint}`
    return ddl
  }

  /** 默认值按标准类型元数据决定是否加引号 */
  protected doesNeedQuoteDefaultValue(column: ColumnModel): boolean {
    const type = getSqlType(this.profile, column.typeId)
    if (!type || type.number) return false
    if (type.timestamp) {
      const first = column.defaultValue.charAt(0)
      if (first < '0' || first > '9' || /^\d*$/.test(column.defaultValue)) return false
    }
    return true
  }

  protected formatDefaultValue(column: ColumnModel): string {
    let value = column.defaultValue
    if (value === '当前日期时间' || value === 'Current Date Time') value = this.profile.currentTimeValues[0] ?? value
    if (value === '空字符串' || value === 'Empty String') value = ''
    return this.doesNeedQuoteDefaultValue(column) ? `'${escapeSql(value)}'` : value
  }

  protected getPrimaryKeyDdl(table: TableModel): string {
    const primaryKeys = table.columns.filter((column) => column.primaryKey)
    if (!primaryKeys.length) return ''
    const constraint = table.primaryKeyName ? `CONSTRAINT ${table.primaryKeyName} ` : ''
    const columns = primaryKeys
      .map((column) => `${this.filterName(column.physicalName)}${this.getPrimaryKeyLength(table, column)}`)
      .join(', ')
    return `,${lf()}\t${constraint}PRIMARY KEY (${columns})`
  }

  protected getPrimaryKeyLength(_table: TableModel, _column: ColumnModel): string {
    return ''
  }

  protected getUniqueKeyDdl(table: TableModel): string {
    let ddl = ''
    for (const uniqueKey of table.complexUniqueKeys) {
      const constraint = uniqueKey.uniqueKeyName ? `CONSTRAINT ${uniqueKey.uniqueKeyName} ` : ''
      const columns = uniqueKey.columnIds
        .map((id) => this.filterName(table.columns.find((column) => column.id === id)?.physicalName ?? ''))
        .join(', ')
      ddl += `,${lf()}\t${constraint}UNIQUE (${columns})`
    }
    return ddl
  }

  protected getPostDdl(_table: TableModel): string {
    return ''
  }

  protected getTableSettingDdl(_table: TableModel): string {
    return ''
  }

  /** 单表 CREATE TABLE，保留列、约束和表选项的原始顺序 */
  protected getTableDdl(table: TableModel): string {
    let ddl = ''
    const tableComment = this.filterComment(table.logicalName, table.description, false)
    if (tableComment && this.ddlTarget.inlineTableComment) {
      ddl += `-- ${replaceLf(tableComment, `${lf()}-- `)}${lf()}`
    }
    ddl += `CREATE TABLE ${this.filterName(this.getTableName(table))}${lf()}(${lf()}`
    ddl += table.columns.map((column) => this.getColumnDdl(column)).join(`,${lf()}`)
    ddl += this.getPrimaryKeyDdl(table)
    ddl += this.getUniqueKeyDdl(table)
    const constraint = table.constraint.trim()
    if (constraint) ddl += `,${lf()}\t${replaceLf(constraint, `${lf()}\t`)}`
    ddl += `${lf()})${this.getPostDdl(table)}`
    if (table.option.trim()) ddl += `${lf()}${table.option.trim()}`
    return `${ddl};`
  }

  /** CREATE TABLE 的遍历顺序；SQLite 会按引用依赖重新排列。 */
  protected getTablesForCreateDdl(): TableModel[] {
    return this.tables
  }

  protected getCreateTables(): string {
    const tables = this.getTablesForCreateDdl()
    if (!tables.length) return ''
    let ddl = `${lf()}/* Create Tables */${lf(2)}`
    for (const table of tables) {
      ddl += this.getTableDdl(table) + lf(3) + this.getTableSettingDdl(table)
    }
    return ddl
  }

  /** 索引列只保留当前表实际包含的列，与 Index.getColumns/getDescs 一致 */
  protected getIndexColumns(table: TableModel, index: IndexModel): { name: string; desc: boolean }[] {
    const tableColumnIds = new Set(table.columns.map((column) => column.id))
    return index.columns
      .filter((column) => tableColumnIds.has(column.columnId))
      .map((column) => ({
        name: column.columnName,
        desc: column.desc,
      }))
  }

  protected getIndexDdl(index: IndexModel, table: TableModel): string {
    let ddl = ''
    if (index.description && this.ddlTarget.inlineTableComment) {
      ddl += `-- ${replaceLf(index.description, `${lf()}-- `)}${lf()}`
    }
    ddl += `CREATE ${index.nonUnique ? '' : 'UNIQUE '}INDEX ${this.filterName(index.name)} ON ${this.filterName(this.getTableName(table))}`
    if (index.type.trim()) ddl += ` USING ${index.type.trim()}`
    const columns = this.getIndexColumns(table, index)
      .map(
        (column) =>
          this.filterName(column.name) + (this.profile.supportItems.DESC_INDEX ? (column.desc ? ' DESC' : ' ASC') : ''),
      )
      .join(', ')
    return `${ddl} (${columns});`
  }

  protected getDropIndexDdl(index: IndexModel, _table: TableModel): string {
    return `DROP INDEX ${this.getIfExistsOption()}${this.filterName(index.name)};`
  }

  protected getCreateIndexes(): string {
    let ddl = ''
    let first = true
    for (const table of this.tables) {
      for (const index of table.indexes) {
        if (first) {
          ddl += `${lf()}/* Create Indexes */${lf(2)}`
          first = false
        }
        ddl += this.getIndexDdl(index, table) + lf()
      }
    }
    return first ? ddl : ddl + lf(2)
  }

  protected getDropIndexes(): string {
    let ddl = ''
    let first = true
    for (const table of this.tables) {
      for (const index of table.indexes) {
        if (first) {
          ddl += `${lf()}/* Drop Indexes */${lf(2)}`
          first = false
        }
        ddl += this.getDropIndexDdl(index, table) + lf()
      }
    }
    return first ? ddl : ddl + lf(2)
  }

  /** DiagramContents.sort 会按目标表排序 outgoing relations，而不是采用 XML 存储顺序。 */
  protected getOutgoingRelations(table: TableModel): RelationModel[] {
    const tableById = new Map(this.tables.map((item) => [item.id, item]))
    return this.diagram.relations
      .filter((relation) => relation.sourceTableId === table.id)
      .toSorted((left, right) => {
        const leftTarget = tableById.get(left.targetTableId)
        const rightTarget = tableById.get(right.targetTableId)
        return leftTarget && rightTarget ? compareTables(leftTarget, rightTarget) : 0
      })
  }

  /** outgoing relation 的 target 是子表，递归先删子表再删父表 */
  protected getDropTableDdl(table: TableModel, doneTables: Set<string>): string {
    doneTables.add(table.id)
    let ddl = ''
    for (const relation of this.getOutgoingRelations(table)) {
      const target = this.tables.find((item) => item.id === relation.targetTableId)
      if (target && !doneTables.has(target.id)) {
        doneTables.add(target.id)
        ddl += this.getDropTableDdl(target, doneTables)
      }
    }
    return `${ddl}${this.getDropTableStatement(this.filterName(this.getTableName(table)))}${this.getPostDropDdl(table)};${lf()}`
  }

  protected getDropTableStatement(name: string): string {
    return `DROP TABLE ${this.getIfExistsOption()}${name}`
  }

  protected getPostDropDdl(_table: TableModel): string {
    return ''
  }

  protected getDropTables(): string {
    if (!this.tables.length) return ''
    let ddl = `${lf()}/* Drop Tables */${lf(2)}`
    const doneTables = new Set<string>()
    for (const table of this.tables) {
      if (!doneTables.has(table.id)) ddl += this.getDropTableDdl(table, doneTables)
    }
    return ddl + lf(2)
  }

  protected getIfExistsOption(): string {
    return ''
  }

  /** incoming relations 同样由 TableSet.sort 按源表排序。 */
  protected getIncomingRelations(table: TableModel): RelationModel[] {
    const tableById = new Map(this.tables.map((item) => [item.id, item]))
    return this.diagram.relations
      .filter((relation) => relation.targetTableId === table.id)
      .toSorted((left, right) => {
        const leftSource = tableById.get(left.sourceTableId)
        const rightSource = tableById.get(right.sourceTableId)
        return leftSource && rightSource ? compareTables(leftSource, rightSource) : 0
      })
  }

  /** 解析外键两侧表、子表列及对应的父表被引用列。 */
  protected resolveRelation(relation: RelationModel) {
    const source = this.tables.find((table) => table.id === relation.sourceTableId)
    const target = this.tables.find((table) => table.id === relation.targetTableId)
    if (!source || !target) return undefined
    const foreignColumns = target.columns.filter((column) => column.relationIds.includes(relation.id))
    const referencedColumns = foreignColumns.map((column) => {
      const referencedId = column.referencedColumnIds.find((id) => source.columns.some((item) => item.id === id))
      return source.columns.find((item) => item.id === referencedId)?.physicalName ?? relation.referencedColumn
    })
    return { source, target, foreignColumns, referencedColumns }
  }

  protected getForeignKeyDdl(relation: RelationModel): string {
    const resolved = this.resolveRelation(relation)
    if (!resolved) return ''
    const { source, target, foreignColumns, referencedColumns } = resolved
    let ddl = `ALTER TABLE ${this.filterName(this.getTableName(target))}${lf()}\tADD `
    if (relation.name.trim()) ddl += `CONSTRAINT ${this.filterName(relation.name)} `
    ddl += `FOREIGN KEY (${foreignColumns.map((column) => this.filterName(column.physicalName)).join(', ')})${lf()}`
    ddl += `\tREFERENCES ${this.filterName(this.getTableName(source))} (${referencedColumns.map((name) => this.filterName(name)).join(', ')})${lf()}`
    ddl += `\tON UPDATE ${relation.onUpdateAction}${lf()}\tON DELETE ${relation.onDeleteAction}${lf()};`
    return ddl
  }

  protected getCreateForeignKeys(): string {
    let ddl = ''
    let first = true
    for (const table of this.tables) {
      for (const relation of this.getOutgoingRelations(table)) {
        if (first) {
          ddl += `${lf()}/* Create Foreign Keys */${lf(2)}`
          first = false
        }
        ddl += this.getForeignKeyDdl(relation) + lf(3)
      }
    }
    return ddl
  }

  protected getViewDdl(view: ViewModel): string {
    let ddl = ''
    if (view.description && this.ddlTarget.inlineTableComment) {
      ddl += `-- ${replaceLf(view.description, `${lf()}-- `)}${lf()}`
    }
    const sql = this.filterName(view.sql).replace(/;$/, '')
    return `${ddl}${this.getCreateOrReplacePrefix()} VIEW ${this.filterName(this.getNameWithSchema(view.schema, view.physicalName))} AS ${sql};`
  }

  protected getCreateOrReplacePrefix(): string {
    return 'CREATE'
  }

  protected getCreateViews(): string {
    if (!this.diagram.views.length) return ''
    let ddl = `${lf()}/* Create Views */${lf(2)}`
    ddl += this.diagram.views.map((view) => this.getViewDdl(view)).join(lf())
    return ddl + lf(3)
  }

  protected getDropViews(): string {
    if (!this.diagram.views.length) return ''
    let ddl = `${lf()}/* Drop Views */${lf(2)}`
    ddl += this.diagram.views
      .map(
        (view) =>
          `DROP VIEW ${this.getIfExistsOption()}${this.filterName(this.getNameWithSchema(view.schema, view.physicalName))};`,
      )
      .join(lf())
    return ddl + lf(3)
  }

  protected getSequenceDdl(sequence: SequenceModel): string {
    let ddl = ''
    // Java 基类同样输出序列描述注释
    if (sequence.description && this.ddlTarget.inlineTableComment) {
      ddl += `-- ${replaceLf(sequence.description, `${lf()}-- `)}${lf()}`
    }
    ddl += `CREATE SEQUENCE ${this.filterName(this.getNameWithSchema(sequence.schema, sequence.name))}`
    if (sequence.increment) ddl += ` INCREMENT ${sequence.increment}`
    if (sequence.minValue) ddl += ` MINVALUE ${sequence.minValue}`
    if (sequence.maxValue) ddl += ` MAXVALUE ${sequence.maxValue}`
    if (sequence.start) ddl += ` START ${sequence.start}`
    if (sequence.cache) ddl += ` CACHE ${sequence.cache}`
    if (sequence.cycle) ddl += ' CYCLE'
    return ddl + ';'
  }

  /** Java TableSet.getAutoSequenceNames：serial/bigserial 列会隐式创建 <表>_<列>_seq 序列 */
  protected getAutoSequenceNames(): Set<string> {
    const names = new Set<string>()
    for (const table of this.tables) {
      const prefix = `${this.getTableName(table)}_`
      for (const column of table.columns) {
        if (column.columnGroupId) continue
        if (column.typeId === 'serial' || column.typeId === 'bigserial') {
          names.add(`${prefix}${column.physicalName}_seq`.toUpperCase())
        }
      }
    }
    return names
  }

  protected getCreateSequences(): string {
    if (!this.diagram.sequences.length) return ''
    const autoSequenceNames = this.getAutoSequenceNames()
    let ddl = ''
    for (const sequence of this.diagram.sequences) {
      const sequenceName = this.getNameWithSchema(sequence.schema, sequence.name).toUpperCase()
      // 隐式序列由自增列自动创建，不能重复输出
      if (autoSequenceNames.has(sequenceName)) continue
      ddl += this.getSequenceDdl(sequence) + lf()
    }
    return ddl ? `${lf()}/* Create Sequences */${lf(2)}${ddl}${lf(2)}` : ''
  }

  protected getDropSequences(): string {
    if (!this.diagram.sequences.length) return ''
    let ddl = `${lf()}/* Drop Sequences */${lf(2)}`
    ddl += this.diagram.sequences
      .map(
        (sequence) =>
          `DROP SEQUENCE ${this.getIfExistsOption()}${this.filterName(this.getNameWithSchema(sequence.schema, sequence.name))};`,
      )
      .join(lf())
    return ddl + lf(3)
  }

  /** 通用数据库不生成独立 COMMENT 语句 */
  protected getCommentDdl(_table: TableModel): string[] {
    return []
  }

  protected getCreateComments(): string {
    let ddl = ''
    let first = true
    for (const table of this.tables) {
      const comments = this.getCommentDdl(table)
      if (comments.length && first) {
        ddl += `${lf()}/* Comments */${lf(2)}`
        first = false
      }
      if (comments.length) ddl += comments.join(lf()) + lf()
    }
    return first ? ddl : ddl + lf(2)
  }
}
