<!--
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
-->

<!-- 工程内非 .erm 文件预览：文本、HTML 沙箱渲染、图片与占位提示 -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { DBX_IN_APP_FILE_EXTENSIONS } from '../../bridge/project'
import { useDiagramStore } from '../../stores/diagram'
import AppDialog from './AppDialog.vue'

const store = useDiagramStore()
const preview = computed(() => store.projectFilePreview)
/** 预览对话框内 HTML 的展示方式：渲染 / 源码 */
const previewMode = ref<'render' | 'source'>('render')
/** 当前预览文件是否可渲染（是 HTML 且内容为文本） */
const previewIsHtml = computed(() => {
  const current = preview.value
  if (!current || current.kind !== 'text') return false
  return /\.(html?|xhtml)$/i.test(current.relativePath)
})
/** 渲染预览里的 HTML 再叠加一层限制性 CSP：禁止脚本、外链资源与表单提交 */
const PREVIEW_CSP = [
  "default-src 'none'",
  "style-src 'unsafe-inline'",
  'img-src data:',
  'font-src data:',
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')
const PREVIEW_CSP_META = `<meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}">`

/** 把 CSP meta 放进 srcdoc 文档头部，不破坏 doctype 与已有结构 */
function withPreviewCsp(html: string): string {
  const head = /<head\b[^>]*>/i.exec(html)
  if (head) {
    const at = head.index + head[0].length
    return `${html.slice(0, at)}${PREVIEW_CSP_META}${html.slice(at)}`
  }
  const root = /<html\b[^>]*>/i.exec(html)
  if (root) {
    const at = root.index + root[0].length
    return `${html.slice(0, at)}<head>${PREVIEW_CSP_META}</head>${html.slice(at)}`
  }
  return `${PREVIEW_CSP_META}${html}`
}
const previewSrcdoc = computed(() => (preview.value?.content ? withPreviewCsp(preview.value.content) : ''))

// 切换到另一个文件时回到渲染模式
watch(
  () => preview.value?.relativePath,
  () => {
    previewMode.value = 'render'
  },
)
/** 预览文件扩展名（小写） */
const previewExtension = computed(() => {
  const path = preview.value?.relativePath ?? ''
  const name = path.split('/').pop() ?? ''
  return name.includes('.') ? (name.split('.').pop()?.toLowerCase() ?? '') : ''
})
/** SQL/脚本可在 DBX 页签打开（与工程树共用宿主白名单） */
const previewCanOpenInApp = computed(() => DBX_IN_APP_FILE_EXTENSIONS.has(previewExtension.value))
/** 系统文件管理器名称（按运行平台显示不同文案） */
const fileManagerLabel = computed(() => {
  const ua = navigator.userAgent
  if (/Mac/i.test(ua)) return store.zh ? '在访达中显示' : 'Show in Finder'
  if (/Windows/i.test(ua)) return store.zh ? '在资源管理器中显示' : 'Show in Explorer'
  return store.zh ? '在文件管理器中显示' : 'Show in file manager'
})
/** 文件大小格式化；宿主未返回大小时显示占位符 */
function formatFileSize(size: number | null): string {
  if (size === null) return '—'
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}
</script>

<template>
  <AppDialog v-if="preview" :title="preview.name" width="720px" @close="store.closeProjectFilePreview()">
    <p class="muted file-preview__path">{{ preview.relativePath }}</p>
    <p class="muted file-preview__meta">{{ store.zh ? '大小' : 'Size' }}：{{ formatFileSize(preview.size) }}</p>
    <!-- HTML 提供渲染与源码两种方式；渲染使用无脚本沙箱，避免执行页面脚本 -->
    <div v-if="previewIsHtml" class="file-preview__tabs">
      <button
        class="file-preview__tab"
        :class="{ 'file-preview__tab--active': previewMode === 'render' }"
        type="button"
        @click="previewMode = 'render'"
      >
        {{ store.zh ? '渲染' : 'Rendered' }}
      </button>
      <button
        class="file-preview__tab"
        :class="{ 'file-preview__tab--active': previewMode === 'source' }"
        type="button"
        @click="previewMode = 'source'"
      >
        {{ store.zh ? '源码' : 'Source' }}
      </button>
    </div>
    <iframe
      v-if="previewIsHtml && previewMode === 'render'"
      class="file-preview__frame"
      :srcdoc="previewSrcdoc"
      sandbox=""
      referrerpolicy="no-referrer"
      :title="preview.name"
    ></iframe>
    <pre v-else-if="preview.kind === 'text'" class="file-preview__body">{{ preview.content }}</pre>
    <img
      v-if="preview.kind === 'image' && preview.dataUrl"
      class="file-preview__image"
      :src="preview.dataUrl"
      :alt="preview.name"
    />
    <p v-else-if="preview.kind === 'image'" class="muted">
      {{ store.zh ? '正在加载图片…' : 'Loading image…' }}
    </p>
    <p v-else-if="preview.kind === 'too-large'" class="banner">
      {{ store.zh ? '文件超过 10MB，已跳过内容预览。' : 'File is larger than 10 MB; content preview skipped.' }}
    </p>
    <p v-else-if="preview.kind === 'binary'" class="banner">
      {{ store.zh ? '暂不支持该文件格式内容预览。' : 'Content preview is not supported for this file format.' }}
    </p>
    <p v-if="store.error" class="banner">{{ store.error }}</p>
    <template #footer>
      <button v-if="previewCanOpenInApp" class="button" type="button" @click="void store.openPreviewInApp()">
        {{ store.zh ? '在 DBX 中打开' : 'Open in DBX' }}
      </button>
      <button class="button" type="button" @click="void store.openPreviewExternally()">
        {{ store.zh ? '用系统应用打开' : 'Open with system app' }}
      </button>
      <button class="button" type="button" @click="void store.revealPreviewInFolder()">{{ fileManagerLabel }}</button>
      <button class="button" type="button" @click="store.closeProjectFilePreview()">
        {{ store.zh ? '关闭' : 'Close' }}
      </button>
    </template>
  </AppDialog>
</template>

<style scoped>
/** 非 .erm 文件预览对话框 */
.file-preview__path {
  margin: 0 0 4px;
  font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 12px;
  word-break: break-all;
}

.file-preview__meta {
  margin: 0 0 8px;
  font-size: 12px;
}

/** HTML 渲染 / 源码切换 */
.file-preview__tabs {
  display: flex;
  gap: 6px;
  margin: 0 0 8px;
}

.file-preview__tab {
  padding: 3px 10px;
  border: 1px solid var(--border);
  border-radius: 5px;
  background: transparent;
  color: var(--muted);
  font-size: 12px;
  cursor: pointer;
}

.file-preview__tab--active {
  border-color: var(--accent);
  color: var(--accent);
}

/** HTML 渲染容器；无脚本沙箱 */
.file-preview__frame {
  width: 100%;
  height: 52vh;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: #fff;
}

/** 图片预览 */
.file-preview__image {
  display: block;
  max-width: 100%;
  max-height: 52vh;
  margin: 0 auto;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: #fff;
  object-fit: contain;
}

.file-preview__body {
  max-height: 52vh;
  margin: 0;
  padding: 10px 12px;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface-2, rgba(127, 127, 127, 0.06));
  font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
