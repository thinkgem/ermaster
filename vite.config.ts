/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

import { mkdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

// 产物文件名统一带上构建时间戳：每次构建 URL 都不同，浏览器/nginx/CDN 不会复用旧文件，
// 避免出现「新 CSS 配旧 JS」这类版本错配。同一进程内固定（watch 模式重建时靠 [hash] 区分）。
const buildStamp = Date.now()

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

// Web 静态版与 DBX 插件 UI 共用同一份构建产物（outDir: dist），避免重复构建。
// - 使用相对路径资源（base: './'），兼容 nginx 子路径部署与宿主沙箱 iframe
// - Vue 使用 runtime-only 构建，模板全部预编译，避免 CSP 禁止 eval 的问题
export default defineConfig({
  base: './',
  plugins: [cleanOutDir(), vue(), ...(process.env.DBX_WATCH === '1' ? [dbxWatchSignal()] : [])],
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
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
