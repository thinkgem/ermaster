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

// 使用参考仓库的已编译类运行方言导出器，不修改 ERMaster 源码。
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, delimiter, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDirectory = dirname(fileURLToPath(import.meta.url))
const repositoryRoot = resolve(scriptDirectory, '..')
const ermasterRoot = resolve(process.argv[2] ?? join(repositoryRoot, '..', 'ermasterr'))
const outputDirectory = resolve(repositoryRoot, 'src/core/dialect/profiles')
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
// 仅加载方言元数据也需要 Eclipse 类型；可用环境变量指向任意 Eclipse 插件目录。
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
  ['-cp', classpath, join(scriptDirectory, 'DumpDialects.java'), ermasterRoot, outputDirectory],
  { stdio: 'inherit' },
)

if (result.error) throw result.error
process.exitCode = result.status ?? 1
