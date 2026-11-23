/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

// 插件 UI 运行在沙箱 iframe 中：
// - 必须使用相对路径资源（base: './'），宿主以自定义协议加载包内文件
// - Vue 使用 runtime-only 构建，模板全部预编译，避免 CSP 禁止 eval 的问题
export default defineConfig({
  base: './',
  plugins: [vue()],
  build: {
    outDir: 'ui',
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
