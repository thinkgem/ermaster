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
 * 共享枚举与候选值常量：表编辑 / ERM 设置 / 字段编辑 多处复用。
 * 集中定义避免每个组件硬编码同样的候选列表。
 */

/** MySQL 存储引擎候选值（原版 MySQLAdvancedComposite 中 initEngineCombo 列出） */
export const MYSQL_STORAGE_ENGINES = [
  'InnoDB',
  'MyISAM',
  'Memory',
  'Merge',
  'Archive',
  'Federated',
  'NDB',
  'CSV',
  'Blackhole',
]

/**
 * 字符集与排序规则映射：从 Java 版 MySQLDBManager.getCharacterSetList() / getCollationList() 抽取常用项。
 * 实际 MySQL/MariaDB 支持更多组合，这里覆盖日常 99% 场景，
 * 剩余场景允许用户直接在搜索选择中输入自定义值（SearchableSelect 已支持）。
 */
export const CHARSET_COLLATIONS: Record<string, string[]> = {
  utf8mb4: [
    'utf8mb4_general_ci',
    'utf8mb4_unicode_ci',
    'utf8mb4_0900_ai_ci',
    'utf8mb4_bin',
    'utf8mb4_croatian_ci',
    'utf8mb4_esperanto_ci',
  ],
  utf8: ['utf8_general_ci', 'utf8_unicode_ci', 'utf8_bin', 'utf8mb4_bin', 'utf8_croatian_ci'],
  latin1: ['latin1_swedish_ci', 'latin1_bin', 'latin1_german1_ci', 'latin1_german2_ci', 'latin1_spanish_ci'],
  gbk: ['gbk_chinese_ci', 'gbk_bin'],
  big5: ['big5_chinese_ci', 'big5_bin'],
  euckr: ['euckr_korean_ci', 'euckr_bin'],
  sjis: ['sjis_japanese_ci', 'sjis_bin'],
  cp932: ['cp932_japanese_ci', 'cp932_bin'],
  eucjpms: ['eucjpms_japanese_ci', 'eucjpms_bin'],
  ascii: ['ascii_general_ci', 'ascii_bin'],
  binary: ['binary'],
  cp1252: ['cp1252_general_ci', 'cp1252_bin'],
  cp866: ['cp866_general_ci', 'cp866_bin'],
  macroman: ['macroman_general_ci', 'macroman_bin'],
}

/** 常见字符集排序列表，用于无字符集→排序规则联动时的兜底 */
export const ALL_COLLATIONS = Object.values(CHARSET_COLLATIONS).flat()

/**
 * 各数据库方言的物理名保留字。
 * 用于名称校验（P0-6），仅当"校验物理名"开关开启时触发。
 * 关键字列表取 MySQL / PostgreSQL / Oracle / SQLServer 的交集。
 */
export const RESERVED_PHYSICAL_NAMES = new Set<string>([
  // 通用保留字
  'select',
  'from',
  'where',
  'insert',
  'update',
  'delete',
  'create',
  'alter',
  'drop',
  'table',
  'index',
  'view',
  'sequence',
  'trigger',
  'foreign',
  'primary',
  'unique',
  'key',
  'constraint',
  'references',
  'check',
  'default',
  'null',
  'not',
  'and',
  'or',
  'between',
  'in',
  'like',
  'is',
  'as',
  'on',
  'join',
  'left',
  'right',
  'inner',
  'outer',
  'group',
  'by',
  'order',
  'having',
  'union',
  'all',
  'distinct',
  'case',
  'when',
  'then',
  'else',
  'end',
  'exists',
  'having',
  'limit',
  'offset',
  'fetch',
  'next',
  'into',
  'values',
  'values',
  'returning',
  'with',
  'recursive',
  'lateral',
  'cross',
  // MySQL 特有
  'auto_increment',
  'engine',
  'innodb',
  'myisam',
  'tinyint',
  'mediumint',
  'bigint',
  'double',
  'float',
  'real',
  'decimal',
  'numeric',
  'date',
  'time',
  'datetime',
  'timestamp',
  'year',
  'char',
  'varchar',
  'text',
  'tinytext',
  'mediumtext',
  'longtext',
  'blob',
  'tinyblob',
  'mediumblob',
  'longblob',
  'enum',
  'set',
  'json',
  // PostgreSQL 特有
  'serial',
  'bigserial',
  'smallserial',
  'money',
  'bytea',
  'boolean',
  'character',
  'varying',
  'without',
  'oids',
  'inherits',
  'returning',
  'ilike',
  // Oracle 特有
  'number',
  'varchar2',
  'nvarchar2',
  'nchar',
  'nvarchar',
  'clob',
  'nclob',
  'blob',
  'bfile',
  'timestamp',
  'interval',
  'raw',
  'long',
  'rowid',
  'rownum',
  'dual',
  // SQLServer 特有
  'nvarchar',
  'nchar',
  'ntext',
  'bit',
  'money',
  'smallmoney',
  'datetime2',
  'datetimeoffset',
  'smalldatetime',
  'image',
  'sql_variant',
  'uniqueidentifier',
  'xml',
  'hierarchyid',
  'geography',
  'geometry',
])

/** 物理名合法的正则：只能含字母、数字、下划线；但允许以数字开头（MySQL 允许） */
export const PHYSICAL_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/

/** 非法物理名检测：只要含空格、连字符、点、@、$ 等就判非法 */
export const ILLEGAL_PHYSICAL_NAME_PATTERN = /[\s.\-@$#/\\]/
