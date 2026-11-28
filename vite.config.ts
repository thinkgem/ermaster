/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

// Web 静态版与 DBX 插件 UI 共用同一份构建产物（outDir: dist），避免重复构建。
// - 使用相对路径资源（base: './'），兼容 nginx 子路径部署与宿主沙箱 iframe
// - Vue 使用 runtime-only 构建，模板全部预编译，避免 CSP 禁止 eval 的问题
export default defineConfig({
  base: './',
  plugins: [vue()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      output: {
        // 固定入口文件名，便于宿主加载与排查
        entryFileNames: 'assets/[name].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
