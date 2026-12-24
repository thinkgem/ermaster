#!/usr/bin/env node
/**
 * 生成 GitHub Release 资产：
 *   - <plugin-id>-<version>.zip  静态站点（dist/ 内容，可用于静态部署）
 *   - <plugin-id>-<version>-<target>.dbxp  DBX 插件候选包（未签名，官方命名）
 *   - LICENSE / NOTICE / LIC3RD.txt  许可证材料，包含在 dbxp 与 zip 内
 *   - release-candidates.json  DBX Store 自动同步器使用的候选描述
 *
 * 版本、身份、权限全部从 manifest.json 读取，避免与包内信息不一致。
 *
 * 参数：
 *   <version>        可选，必须与 manifest 版本一致；省略时使用 manifest 版本
 *   --static-only    只生成静态站点 zip 后退出，不打包 dbxp、不生成候选描述。
 *                    发布工作流的 static-bundle 任务用它单独上传静态站点包。
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const manifestPath = path.join(root, 'manifest.json')
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

const args = process.argv.slice(2)
/** 只生成静态站点 zip（发布工作流补充上传时使用） */
const staticOnly = args.includes('--static-only')
const versionArg = args.find((arg) => arg !== '--static-only')
const version = versionArg || manifest.version
if (version !== manifest.version) {
  throw new Error(`Requested version ${version} does not match manifest.json version ${manifest.version}`)
}
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
  throw new Error(`Invalid release version: ${version}`)
}

const outDir = path.join(root, 'dist-release')
rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })

const staticDir = path.join(root, 'dist')
if (!existsSync(path.join(staticDir, 'index.html'))) {
  throw new Error(`Static build missing: ${staticDir}/index.html (run pnpm build first)`)
}

// 重新生成根目录 NOTICE / LIC3RD.txt 并同步到 dist/，供 dbxp 与 zip 打包使用；发布目录本身只放分发资产。
execFileSync('pnpm', ['licenses:generate'], { cwd: root, stdio: 'inherit' })

const zipName = `${manifest.id}-${version}.zip`
// public/files/ 是本地开发用的示例模型目录（已在 .gitignore 中忽略），vite build 会把它
// 原样复制进 dist/。它不属于干净构建产物，打 zip 时排除，避免脏工作树的本地文件进入
// 发布包；dbxp 由 dbx-plugin.toml 的 include 列表控制，本来就不包含该目录。
execFileSync('zip', ['-q', '-r', path.join(outDir, zipName), '.', '-x', '*.DS_Store', 'files/*', 'files'], {
  cwd: staticDir,
  stdio: 'inherit',
})
console.log(`Static bundle: ${path.relative(root, path.join(outDir, zipName))}`)

// 只补静态站点包时到此为止：发布工作流的 dbxp 与候选元数据由官方可复用工作流生成
if (staticOnly) process.exit(0)

execFileSync('pnpm', ['plugin:package'], { cwd: root, stdio: 'inherit' })
const dbxpName = `${manifest.id}-${version}-universal.dbxp`
const dbxpPath = path.join(outDir, dbxpName)
if (!existsSync(dbxpPath)) throw new Error(`Packaged plugin not found: ${dbxpPath}`)
const bytes = readFileSync(dbxpPath)
const sha256 = createHash('sha256').update(bytes).digest('hex')
console.log(`Plugin candidate: ${path.relative(root, dbxpPath)} (${bytes.length} bytes, sha256 ${sha256})`)

const candidate = {
  plugin: {
    id: manifest.id,
    name: manifest.name,
    publisher: manifest.publisher,
    version: manifest.version,
    description: manifest.description || '',
    permissions: [...(manifest.permissions || [])].sort(),
  },
  artifacts: [
    {
      target: 'universal',
      url: dbxpName,
      sha256,
      size: bytes.length,
    },
  ],
}
writeFileSync(path.join(outDir, 'release-candidates.json'), `${JSON.stringify(candidate, null, 2)}\n`)
console.log('Release candidate metadata: dist-release/release-candidates.json')
