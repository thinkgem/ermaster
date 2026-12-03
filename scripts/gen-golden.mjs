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

// 调用 ERMaster 原版 Java 导出链，并校验、登记确定性 SQL 基线。
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, delimiter, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDirectory = dirname(fileURLToPath(import.meta.url))
const repositoryRoot = resolve(scriptDirectory, '..')
const ermasterRoot = resolve(process.argv[2] ?? join(repositoryRoot, '..', 'ermasterr'))
const fixtureDirectory = resolve(repositoryRoot, 'fixtures')
const outputDirectory = resolve(fixtureDirectory, 'golden/ddl')
// 单元测试基线只维护 test.erm：
// test.erm 覆盖索引、视图、全局序列、自增列、外键（含各方言专有写法）与大写表；
// core.erm 是真实业务模型，仅参与投影/HTML 测试，不生成 DDL 基线；
// template.erm 仅作为新建样本的模版，同样不参与基线生成。
const fixtureNames = ['test']
const requiredClasses = join(ermasterRoot, 'bin/org/insightech/er/db/DBManagerFactory.class')

if (!existsSync(requiredClasses)) {
  console.error(`未找到 ERMaster 已编译类：${requiredClasses}`)
  console.error('请先在参考仓库执行 Eclipse 构建，或传入包含 bin/ 的 ERMaster 目录。')
  process.exit(1)
}

const classpathEntries = [
  join(ermasterRoot, 'bin'),
  join(ermasterRoot, 'resources'),
  join(ermasterRoot, 'template'),
  join(ermasterRoot, 'lib/*'),
]
// XML 加载和 DDL 创建依赖 Eclipse 类型，可用环境变量指向任意 Eclipse 插件目录。
const eclipsePlugins = process.env.ERMASTER_ECLIPSE_PLUGINS ?? '/Applications/DBeaver.app/Contents/Eclipse/plugins'
if (existsSync(eclipsePlugins)) classpathEntries.push(join(eclipsePlugins, '*'))
const classpath = classpathEntries.join(delimiter)

/** 选择可运行 ERMaster Java 17 类文件的 JDK，避免默认 JAVA_HOME 仍指向 Java 8。 */
function findJava() {
  const javaHomeTool = '/usr/libexec/java_home'
  if (existsSync(javaHomeTool)) {
    const result = spawnSync(javaHomeTool, ['-v', '17+'], { encoding: 'utf8' })
    if (result.status === 0 && result.stdout.trim()) return join(result.stdout.trim(), 'bin', 'java')
  }
  if (process.env.JAVA_HOME) return join(process.env.JAVA_HOME, 'bin', 'java')
  return 'java'
}

const result = spawnSync(
  findJava(),
  [
    '-Dfile.encoding=UTF-8',
    '-Dline.separator=\n',
    '-cp',
    classpath,
    join(scriptDirectory, 'GenerateGoldenDDL.java'),
    fixtureDirectory,
    outputDirectory,
    fixtureNames.map((name) => `${name}.erm`).join(','),
  ],
  { stdio: 'inherit' },
)
if (result.error) throw result.error
if (result.status !== 0) process.exit(result.status ?? 1)

/** 校验全部基线的编码、换行和数量，并生成包含 SHA-256 的稳定清单。 */
function writeManifest() {
  const profileIndex = JSON.parse(readFileSync(join(repositoryRoot, 'src/core/dialect/profiles/index.json'), 'utf8'))
  const files = []
  const emptyFiles = []
  const decoder = new TextDecoder('utf-8', { fatal: true })

  for (const fixture of fixtureNames) {
    for (const dialect of profileIndex.dialects) {
      const fileName = dialect.file.replace(/\.json$/, '.sql')
      const relativePath = `${fixture}/${fileName}`
      const filePath = join(outputDirectory, relativePath)
      if (!existsSync(filePath)) throw new Error(`缺少基线文件：${relativePath}`)

      const content = readFileSync(filePath)
      const text = decoder.decode(content)
      if (text.includes('\r')) throw new Error(`基线包含非 LF 换行：${relativePath}`)
      if (content.length === 0) emptyFiles.push(relativePath)

      files.push({
        fixture: `${fixture}.erm`,
        dialect: dialect.id,
        path: relativePath,
        bytes: content.length,
        sha256: createHash('sha256').update(content).digest('hex'),
      })
    }
  }

  const expectedCount = fixtureNames.length * profileIndex.dialects.length
  if (files.length !== expectedCount) {
    throw new Error(
      `基线数量应为 ${expectedCount}（${fixtureNames.length} 样本 × ${profileIndex.dialects.length} 方言），实际为 ${files.length}`,
    )
  }
  const manifest = {
    generator: 'scripts/GenerateGoldenDDL.java',
    encoding: 'UTF-8',
    lineFeed: 'LF',
    sourceSettings: '保留各样本 export_ddl_setting，仅覆盖 encoding 与 lineFeed',
    files,
  }
  writeFileSync(join(outputDirectory, 'index.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

  if (emptyFiles.length > 0) console.warn(`空基线：${emptyFiles.join('、')}`)
  console.log(`已生成并校验 ${files.length} 份 SQL 基线：${outputDirectory}`)
}

writeManifest()
