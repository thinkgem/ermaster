/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

/**
 * 纯 TypeScript DDL 生成器。
 *
 * 方法顺序和字符串拼接规则对齐 ERMaster 的 DDLCreator / MySQLDDLCreator，
 * 包括表排序、递归 Drop、索引列过滤、注释、空行和末尾换行。
 */
import type { ErmDocument } from '../parser/erm-document'
import type {
  ColumnModel,
  DiagramModel,
  IndexModel,
  RelationModel,
  SequenceModel,
  TableModel,
  TablePropertiesModel,
  ViewModel,
} from '../model/types'
import { projectDiagram } from '../model/projector'
import { child, childText } from '../xml/types'
import { getDialectProfile, getSqlType, type DialectProfile, type SqlTypeProfile } from './registry'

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

const defaultDdlTarget: DdlTarget = {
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
    const xmlName = key === 'createForeignKey'
      ? 'create_foreignKey'
      : key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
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
function readCommonTableProperties(document: ErmDocument): TablePropertiesModel {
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

/** 统一换行；基线固定 LF，未来 UI 可通过该函数扩展 CRLF */
function lf(count = 1): string {
  return '\n'.repeat(count)
}

/** Java String.compareTo 的常用场景等价比较：先大写，再按 UTF-16 代码单元排序 */
function compareText(left: string, right: string): number {
  const a = left.toUpperCase()
  const b = right.toUpperCase()
  return a < b ? -1 : a > b ? 1 : 0
}

/** 表及关系目标节点共用 TableView 的物理名比较器。 */
function compareTables(left: TableModel, right: TableModel): number {
  return compareText(left.schema, right.schema)
    || compareText(left.physicalName, right.physicalName)
    || compareText(left.logicalName, right.logicalName)
}

/** SQL 字符串字面量转义，顺序与 Format.escapeSQL 一致 */
function escapeSql(value: string): string {
  return value.replace(/'/g, "''").replace(/\\/g, '\\\\')
}

/** Format.getFileSizeStr：以 1024 为进制，且仅在严格大于时进位 */
function formatFileSize(value: number): string {
  let size = Math.trunc(value)
  let unit = ''
  if (size > 1024) {
    size = Math.trunc(size / 1024)
    unit = 'K'
    if (size > 1024) {
      size = Math.trunc(size / 1024)
      unit = 'M'
      if (size > 1024) {
        size = Math.trunc(size / 1024)
        unit = 'G'
      }
    }
  }
  return `${size}${unit}`
}

/** 规范换行并替换，对应 DDLCreator.replaceLF */
function replaceLf(value: string, replacement: string): string {
  return value.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n/g, replacement)
}

/** 通用 DDLCreator；方言通过继承覆盖少量方法 */
export class DdlCreator {
  protected readonly tables: TableModel[]
  protected readonly commonTableProperties: TablePropertiesModel

  constructor(
    protected readonly diagram: DiagramModel,
    protected readonly profile: DialectProfile,
    protected readonly ddlTarget: DdlTarget,
    commonTableProperties?: TablePropertiesModel,
  ) {
    this.tables = [...diagram.tables].sort(compareTables)
    this.commonTableProperties = commonTableProperties ?? {
      schema: '', tablespaceId: '', storageEngine: '', characterSet: '', collation: '',
      primaryKeyLengthOfText: '', withoutOids: false,
    }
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
    return value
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
    const columns = primaryKeys.map((column) =>
      `${this.filterName(column.physicalName)}${this.getPrimaryKeyLength(table, column)}`,
    ).join(', ')
    return `,${lf()}\t${constraint}PRIMARY KEY (${columns})`
  }

  protected getPrimaryKeyLength(_table: TableModel, _column: ColumnModel): string {
    return ''
  }

  protected getUniqueKeyDdl(table: TableModel): string {
    let ddl = ''
    for (const uniqueKey of table.complexUniqueKeys) {
      const constraint = uniqueKey.uniqueKeyName ? `CONSTRAINT ${uniqueKey.uniqueKeyName} ` : ''
      const columns = uniqueKey.columnIds.map((id) =>
        this.filterName(table.columns.find((column) => column.id === id)?.physicalName ?? ''),
      ).join(', ')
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
    return index.columns.filter((column) => tableColumnIds.has(column.columnId)).map((column) => ({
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
    const columns = this.getIndexColumns(table, index).map((column) =>
      this.filterName(column.name) + (this.profile.supportItems.DESC_INDEX ? column.desc ? ' DESC' : ' ASC' : ''),
    ).join(', ')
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
      .sort((left, right) => {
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
      .sort((left, right) => {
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
    ddl += this.diagram.views.map((view) =>
      `DROP VIEW ${this.getIfExistsOption()}${this.filterName(this.getNameWithSchema(view.schema, view.physicalName))};`,
    ).join(lf())
    return ddl + lf(3)
  }

  protected getSequenceDdl(sequence: SequenceModel): string {
    let ddl = `CREATE SEQUENCE ${this.filterName(this.getNameWithSchema(sequence.schema, sequence.name))}`
    if (sequence.increment) ddl += ` INCREMENT ${sequence.increment}`
    if (sequence.minValue) ddl += ` MINVALUE ${sequence.minValue}`
    if (sequence.maxValue) ddl += ` MAXVALUE ${sequence.maxValue}`
    if (sequence.start) ddl += ` START ${sequence.start}`
    if (sequence.cache) ddl += ` CACHE ${sequence.cache}`
    if (sequence.cycle) ddl += ' CYCLE'
    return ddl + ';'
  }

  protected getCreateSequences(): string {
    if (!this.diagram.sequences.length) return ''
    let ddl = `${lf()}/* Create Sequences */${lf(2)}`
    ddl += this.diagram.sequences.map((sequence) => this.getSequenceDdl(sequence)).join(lf())
    return ddl + lf(3)
  }

  protected getDropSequences(): string {
    if (!this.diagram.sequences.length) return ''
    let ddl = `${lf()}/* Drop Sequences */${lf(2)}`
    ddl += this.diagram.sequences.map((sequence) =>
      `DROP SEQUENCE ${this.getIfExistsOption()}${this.filterName(this.getNameWithSchema(sequence.schema, sequence.name))};`,
    ).join(lf())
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

/** MySQL 方言 DDL 覆盖 */
export class MySqlDdlCreator extends DdlCreator {
  override getDropDdl(): string {
    return `SET SESSION FOREIGN_KEY_CHECKS=0;${lf()}${super.getDropDdl()}`
  }

  protected override getIfExistsOption(): string {
    return 'IF EXISTS '
  }

  protected override filterComment(logicalName: string, description: string, column: boolean): string {
    return super.filterComment(logicalName, description, column).slice(0, column ? 255 : 60)
  }

  protected override getColumnDdl(column: ColumnModel): string {
    let ddl = ''
    if (column.description && this.ddlTarget.inlineColumnComment) {
      ddl += `\t-- ${replaceLf(column.description, `${lf()}\t-- `)}${lf()}`
    }
    ddl += `\t${this.filterName(column.physicalName)} ${this.filter(this.formatType(column))}`
    if (column.binary) ddl += ' BINARY'
    if (column.characterSet) {
      ddl += ` CHARACTER SET ${column.characterSet}`
      if (column.collation) ddl += ` COLLATE ${column.collation}`
    }
    if (column.defaultValue) ddl += ` DEFAULT ${this.formatDefaultValue(column)}`
    if (column.notNull) ddl += ' NOT NULL'
    if (column.constraint) ddl += ` ${column.constraint}`
    if (column.autoIncrement) ddl += ' AUTO_INCREMENT'
    if (this.ddlTarget.createComment) {
      const comment = replaceLf(this.filterComment(column.logicalName, column.description, true), lf())
      if (comment) ddl += ` COMMENT '${comment.replace(/'/g, "''")}'`
    }
    return ddl
  }

  protected override doesNeedQuoteDefaultValue(column: ColumnModel): boolean {
    return super.doesNeedQuoteDefaultValue(column) && column.defaultValue.trim().toUpperCase() !== 'CURRENT_TIMESTAMP'
  }

  /** MySQL 把单列 UNIQUE 移到表级，且不再输出列内 UNIQUE */
  protected override getUniqueKeyDdl(table: TableModel): string {
    let ddl = ''
    for (const column of table.columns.filter((item) => item.uniqueKey)) {
      ddl += `,${lf()}\t${column.uniqueKeyName ? `CONSTRAINT ${column.uniqueKeyName} ` : ''}UNIQUE (${this.filterName(column.physicalName)})`
    }
    return ddl + super.getUniqueKeyDdl(table)
  }

  protected override getPostDdl(table: TableModel): string {
    const properties = table.tableProperties
    const engine = properties.storageEngine || this.commonTableProperties.storageEngine
    let characterSet = properties.characterSet || this.commonTableProperties.characterSet
    const collation = properties.collation
    // 保留原版 MySQLDDLCreator 的空 collation 回退行为
    if (!collation) characterSet = this.commonTableProperties.characterSet
    let ddl = engine ? ` ENGINE = ${engine}` : ''
    if (this.ddlTarget.createComment) {
      const comment = replaceLf(this.filterComment(table.logicalName, table.description, false), lf())
      if (comment) ddl += ` COMMENT = '${comment.replace(/'/g, "''")}'`
    }
    if (characterSet) {
      ddl += ` DEFAULT CHARACTER SET ${characterSet}`
      if (collation) ddl += ` COLLATE ${collation}`
    }
    return ddl + super.getPostDdl(table)
  }

  protected override getIndexDdl(index: IndexModel, table: TableModel): string {
    let ddl = ''
    if (index.description && this.ddlTarget.inlineTableComment) {
      ddl += `-- ${replaceLf(index.description, `${lf()}-- `)}${lf()}`
    }
    ddl += `CREATE ${index.nonUnique ? '' : 'UNIQUE '}INDEX ${this.filterName(index.name)}`
    if (index.type.trim()) ddl += ` USING ${index.type.trim()}`
    ddl += ` ON ${this.filterName(this.getTableName(table))}`
    const columns = this.getIndexColumns(table, index).map((column) =>
      this.filterName(column.name) + (this.profile.supportItems.DESC_INDEX ? column.desc ? ' DESC' : ' ASC' : ''),
    ).join(', ')
    return `${ddl} (${columns});`
  }

  protected override getDropIndexDdl(index: IndexModel, table: TableModel): string {
    return `DROP INDEX ${this.filterName(index.name)} ON ${this.filterName(this.getTableName(table))};`
  }

  protected override getPrimaryKeyLength(table: TableModel, column: ColumnModel): string {
    const type = getSqlType(this.profile, column.typeId)
    if (type?.fullTextIndexable && !type.needLength) {
      const length = table.tableProperties.primaryKeyLengthOfText || this.commonTableProperties.primaryKeyLengthOfText
      return `(${length})`
    }
    return ''
  }
}

/** Oracle、PostgreSQL、H2 共用的 COMMENT ON 语句生成。 */
class CommentOnDdlCreator extends DdlCreator {
  protected override getCommentDdl(table: TableModel): string[] {
    const result: string[] = []
    const tableComment = replaceLf(this.filterComment(table.logicalName, table.description, false), lf())
    if (tableComment) {
      result.push(`COMMENT ON TABLE ${this.filterName(this.getTableName(table))} IS '${tableComment.replace(/'/g, "''")}';`)
    }
    for (const column of table.columns) {
      const rawComment = this.filterComment(column.logicalName, column.description, true)
      // Java 对普通列规范换行，对分组列保留原始注释。
      const comment = column.columnGroupId ? rawComment : replaceLf(rawComment, lf())
      if (comment) {
        const tableName = this.filterName(this.getTableName(table))
        result.push(`COMMENT ON COLUMN ${tableName}.${this.filterName(column.physicalName)} IS '${comment.replace(/'/g, "''")}';`)
      }
    }
    return result
  }
}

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

/** PostgreSQL 方言 DDL 覆盖 */
export class PostgresDdlCreator extends CommentOnDdlCreator {
  protected override getPostDdl(table: TableModel): string {
    // 非 PostgreSQL 文档切换方言时会新建 PostgresTableProperties，其 withoutOIDs 默认为 true；
    // PostgreSQL 原文档则保留 XMLLoader 读取的显式值（缺失时为 false）。
    const convertedDefault = this.diagram.database !== 'PostgreSQL'
    const withoutOids = convertedDefault || table.tableProperties.withoutOids || this.commonTableProperties.withoutOids
    return `${withoutOids ? ' WITHOUT OIDS' : ''}${super.getPostDdl(table)}`
  }

  /** serial/bigserial 列的序列参数紧跟在对应 CREATE TABLE 后输出。 */
  protected override getTableSettingDdl(table: TableModel): string {
    let ddl = ''
    for (const column of table.columns) {
      if (column.typeId !== 'serial' && column.typeId !== 'bigserial') continue
      const sequence = column.autoIncrementSetting
      if (!sequence.increment && !sequence.minValue && !sequence.maxValue && !sequence.start && !sequence.cache && !sequence.cycle) continue
      ddl += `ALTER SEQUENCE ${this.filterName(`${this.getTableName(table)}_${column.physicalName}_SEQ`)}`
      if (sequence.increment) ddl += ` INCREMENT ${sequence.increment}`
      if (sequence.minValue) ddl += ` MINVALUE ${sequence.minValue}`
      if (sequence.maxValue) ddl += ` MAXVALUE ${sequence.maxValue}`
      if (sequence.start) ddl += ` RESTART ${sequence.start}`
      if (sequence.cache) ddl += ` CACHE ${sequence.cache}`
      if (sequence.cycle) ddl += ' CYCLE'
      ddl += `;${lf()}`
    }
    return ddl ? ddl + lf(2) : ''
  }

  protected override getIfExistsOption(): string {
    return 'IF EXISTS '
  }
}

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

/** SQLite 方言 DDL 覆盖 */
export class SqliteDdlCreator extends DdlCreator {
  protected override getColumnDdl(column: ColumnModel): string {
    return super.getColumnDdl(column) + (column.autoIncrement ? ' PRIMARY KEY AUTOINCREMENT' : '')
  }

  /** 自增表省略表级主键；所有外键直接写在 CREATE TABLE 内。 */
  protected override getPrimaryKeyDdl(table: TableModel): string {
    let ddl = table.columns.some((column) => column.autoIncrement) ? '' : super.getPrimaryKeyDdl(table)
    for (const relation of this.getIncomingRelations(table)) {
      const resolved = this.resolveRelation(relation)
      if (!resolved) continue
      const { source, foreignColumns, referencedColumns } = resolved
      ddl += `,${lf()}\tFOREIGN KEY (${foreignColumns.map((column) => this.filterName(column.physicalName)).join(', ')})${lf()}`
      ddl += `\tREFERENCES ${this.filterName(this.getTableName(source))} (${referencedColumns.map((name) => this.filterName(name)).join(', ')})`
    }
    return ddl
  }

  /** 按 incoming relations 递归先建父表，保持 LinkedHashSet 的插入顺序。 */
  protected override getTablesForCreateDdl(): TableModel[] {
    const results: TableModel[] = []
    const addReferencedTables = (table: TableModel): void => {
      for (const relation of this.getIncomingRelations(table)) {
        const referenced = this.tables.find((item) => item.id === relation.sourceTableId)
        if (referenced && referenced !== table && !results.includes(referenced)) {
          addReferencedTables(referenced)
          results.push(referenced)
        }
      }
    }
    for (const table of this.tables) {
      if (!results.includes(table)) {
        addReferencedTables(table)
        results.push(table)
      }
    }
    return results
  }

  protected override getCreateForeignKeys(): string {
    return ''
  }

  protected override filterName(value: string): string {
    return `[${super.filterName(value)}]`
  }
}

/** 创建指定方言的 DDLCreator */
export function createDdlCreator(
  diagram: DiagramModel,
  database: string,
  ddlTarget: DdlTarget,
  commonTableProperties?: TablePropertiesModel,
): DdlCreator {
  const profile = getDialectProfile(database)
  if (database === 'MySQL') return new MySqlDdlCreator(diagram, profile, ddlTarget, commonTableProperties)
  if (database === 'Oracle') return new OracleDdlCreator(diagram, profile, ddlTarget, commonTableProperties)
  if (database === 'SQLServer') return new SqlServerDdlCreator(diagram, profile, ddlTarget, commonTableProperties)
  if (database === 'SQLServer 2008') return new SqlServer2008DdlCreator(diagram, profile, ddlTarget, commonTableProperties)
  if (database === 'PostgreSQL') return new PostgresDdlCreator(diagram, profile, ddlTarget, commonTableProperties)
  if (database === 'H2') return new H2DdlCreator(diagram, profile, ddlTarget, commonTableProperties)
  if (database === 'SQLite') return new SqliteDdlCreator(diagram, profile, ddlTarget, commonTableProperties)
  return new DdlCreator(diagram, profile, ddlTarget, commonTableProperties)
}

/** 从 .erm 文档生成完整 SQL（Drop + Create），输出编码由调用方决定 */
export function generateDdl(document: ErmDocument, database: string, target = readDdlTarget(document)): string {
  const diagram = projectDiagram(document)
  const creator = createDdlCreator(diagram, database, target, readCommonTableProperties(document))
  return creator.getDropDdl() + creator.getCreateDdl()
}
