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

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const profileDirectory = join(dirname(fileURLToPath(import.meta.url)), '../src/core/dialect/profiles')

interface DialectIndexEntry {
  id: string
  file: string
}

interface SqlTypeProfile {
  id: string
  alias: string | null
}

interface TypeKeyProfile {
  alias: string | null
  size: number
  decimal: number
  type: string
}

interface DialectProfile {
  id: string
  supportItems: Record<string, boolean>
  reservedWords: string[]
  types: SqlTypeProfile[]
  typeKeys: TypeKeyProfile[]
}

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(join(profileDirectory, file), 'utf8')) as T
}

const index = readJson<{ dialects: DialectIndexEntry[] }>('index.json')

describe('机器生成的方言 profiles', () => {
  it('覆盖 DBManagerFactory 注册的 12 个方言', () => {
    expect(index.dialects.map((entry) => entry.id)).toEqual([
      'MySQL',
      'Oracle',
      'SQLServer',
      'PostgreSQL',
      'DB2',
      'H2',
      'MSAccess',
      'HSQLDB',
      'SQLite',
      'Informix',
      'SQLServer 2008',
      'StandardSQL',
    ])
  })

  for (const entry of index.dialects) {
    it(`${entry.id} 的类型映射和元数据完整自洽`, () => {
      const profile = readJson<DialectProfile>(entry.file)
      const typeIds = new Set(profile.types.map((type) => type.id))

      expect(profile.id).toBe(entry.id)
      expect(Object.keys(profile.supportItems)).toHaveLength(7)
      expect(profile.reservedWords).toEqual([...profile.reservedWords].toSorted())
      expect(typeIds.size).toBe(profile.types.length)
      expect(profile.types.length).toBeGreaterThan(0)
      expect(profile.typeKeys.length).toBeGreaterThan(0)
      for (const key of profile.typeKeys) {
        expect(typeIds.has(key.type)).toBe(true)
        expect(Number.isInteger(key.size)).toBe(true)
        expect(Number.isInteger(key.decimal)).toBe(true)
      }
    })
  }

  it('保留跨方言转换所需的类型别名和反查规则', () => {
    const mysql = readJson<DialectProfile>('mysql.json')
    const oracle = readJson<DialectProfile>('oracle.json')

    expect(mysql.types.find((type) => type.id === 'varchar')?.alias).toBe('varchar(n)')
    expect(oracle.types.find((type) => type.id === 'integer')?.alias).toBe('number(10,0)')
    expect(mysql.typeKeys.some((key) => key.alias === 'BIGINT' && key.size === 0 && key.type === 'bigint')).toBe(true)
  })
})
