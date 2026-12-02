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

import { mkdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

// 产物文件名统一带上构建时间戳：每次构建 URL 都不同，浏览器/nginx/CDN 不会复用旧文件，
// 避免出现「新 CSS 配旧 JS」这类版本错配。同一进程内固定（watch 模式重建时靠 [hash] 区分）。
const buildStamp = Date.now()

// 压缩产物必须随包保留项目版权与许可证声明，不能依赖构建工具默认剔除注释。
const legalBanner = `/*!
 * ERMaster - DB diagram viewer/editor
 * SPDX-License-Identifier: GPL-3.0-only
 * SPDX-FileCopyrightText: 2026-Now https://jeesite.com | ThinkGem
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, version 3 of the License only.
 * See LICENSE and NOTICE in this distribution.
 */`

// 构建前清空输出目录：时间戳命名会让旧产物永久堆积，必须在写入前删掉上一次的目录。
// 不依赖内置 emptyOutDir（它在 outDir 位于项目根目录之外时会静默跳过），这里显式清理。
function cleanOutDir(): Plugin {
  let outDirPath = ''
  let cleaned = false
  return {
    name: 'erm-clean-outdir',
    apply: 'build',
    configResolved(config) {
      outDirPath = resolve(config.root, config.build.outDir)
    },
    buildStart() {
      // watch 模式每次重建都清空会让宿主短暂读不到产物，只在首次构建时清理
      if (cleaned) return
      cleaned = true
      rmSync(outDirPath, { recursive: true, force: true })
      mkdirSync(outDirPath, { recursive: true })
    },
  }
}

// dbx-plugin dev 的 ui_watch 协议：每次成功写入产物后输出独立一行，宿主才会重载 UI。
// 仅在 DBX_WATCH=1（build:watch）时启用，普通 build/静态版不受影响。
function dbxWatchSignal() {
  return {
    name: 'dbx-ui-build-signal',
    writeBundle() {
      console.log('DBX_UI_BUILD_SUCCESS')
    },
  }
}

// 主包与 CSS 注入同一份法律声明；worker 是独立构建，通过 worker.rollupOptions 注入。
function injectLegalBanner(): Plugin {
  return {
    name: 'erm-legal-banner',
    apply: 'build',
    generateBundle(_options, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type === 'chunk' && !item.code.startsWith('/*!')) {
          item.code = `${legalBanner}\n${item.code}`
        } else if (item.type === 'asset' && item.fileName.endsWith('.css')) {
          const source = typeof item.source === 'string' ? item.source : String(item.source)
          if (!source.startsWith('/*!')) item.source = `${legalBanner}\n${source}`
        }
      }
    },
  }
}

// Web 静态版与 DBX 插件 UI 共用同一份构建产物（outDir: dist），避免重复构建。
// - 使用相对路径资源（base: './'），兼容 nginx 子路径部署与宿主沙箱 iframe
// - Vue 使用 runtime-only 构建，模板全部预编译，避免 CSP 禁止 eval 的问题
export default defineConfig({
  base: './',
  plugins: [cleanOutDir(), vue(), injectLegalBanner(), ...(process.env.DBX_WATCH === '1' ? [dbxWatchSignal()] : [])],
  // 尽量保留依赖源码中的 @license / //! 注释；完整声明以包内 LICENSE 和声明文件为准。
  esbuild: {
    legalComments: 'inline',
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
    rollupOptions: {
      output: {
        entryFileNames: `assets/[name]-[hash]-${buildStamp}.js`,
        chunkFileNames: `assets/[name]-[hash]-${buildStamp}.js`,
        assetFileNames: `assets/[name]-[hash]-${buildStamp}.[ext]`,
      },
    },
  },
  worker: {
    rollupOptions: {
      output: {
        banner: legalBanner,
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
