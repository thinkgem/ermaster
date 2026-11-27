/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

/**
 * DDL 逐字符基线回归：真实 .erm × 12 个方言。
 * 不修剪尾部空行，也不做大小写或换行归一化。
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { generateDdl } from '../src/core/dialect/ddl'
import { dialectProfiles } from '../src/core/dialect/registry'
import { ErmDocument } from '../src/core/parser/erm-document'

/**
 * test：在 core 基础上补充索引、视图、全局序列、自增列、外键与大写表，是唯一的 DDL 单元测试样本；
 * core.erm 是真实业务模型，仅参与投影/HTML 测试，不维护 DDL 基线；
 * template.erm 仅作为新建样本的模版，不参与基线。
 */
const fixtureNames = ['test']

/** 方言 ID 转为基线文件名片段 */
function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/** 只报告首个差异附近内容，避免大型 SQL 的断言输出淹没有效信息 */
function differenceMessage(actual: string, expected: string): string {
  let index = 0
  while (index < actual.length && index < expected.length && actual[index] === expected[index]) index++
  const start = Math.max(0, index - 80)
  const end = index + 160
  return [
    `首个差异位置：${index}（实际长度 ${actual.length}，基线长度 ${expected.length}）`,
    `实际：${JSON.stringify(actual.slice(start, end))}`,
    `基线：${JSON.stringify(expected.slice(start, end))}`,
  ].join('\n')
}

describe('TypeScript DDL 与 Java 基线逐字符一致', () => {
  for (const fixture of fixtureNames) {
    const document = ErmDocument.parse(readFileSync(resolve(process.cwd(), 'fixtures', `${fixture}.erm`), 'utf8'))
    for (const profile of dialectProfiles) {
      it(`${fixture}.erm / ${profile.id}`, () => {
        const expected = readFileSync(
          resolve(process.cwd(), 'fixtures', 'golden', 'ddl', fixture, `${slug(profile.id)}.sql`),
          'utf8',
        )
        const actual = generateDdl(document, profile.id)
        expect(actual === expected, differenceMessage(actual, expected)).toBe(true)
      })
    }
  }

  // capital 是全局设置（settings/capital），单独用断言验证大写开关，避免额外维护一份样本
  it('test.erm / capital=true 时标识符与类型统一大写', () => {
    const source = readFileSync(resolve(process.cwd(), 'fixtures', 'test.erm'), 'utf8').replace(
      '<capital>false</capital>',
      '<capital>true</capital>',
    )
    const ddl = generateDdl(ErmDocument.parse(source), 'MySQL')
    expect(ddl).toContain('CREATE TABLE TEST_TREE')
    expect(ddl).toContain('CREATE TABLE TEST_UPPER')
    expect(ddl).toContain('VARCHAR(64)')
    expect(ddl).not.toContain('test_tree')
  })
})
