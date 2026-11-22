<script setup lang="ts">
/**
 * 工作台根组件（M0 骨架）。
 * 目标：验证宿主初始化、主题/语言读取，以及 .erm 文件的选择与读取通道。
 */
import { onMounted, onUnmounted, ref } from 'vue'
import { getHost, hostReady, isZhLocale } from './bridge/host'
import { onFilesDropped, pickTextFiles } from './bridge/files'

const zh = isZhLocale()
const status = ref(zh ? '正在等待宿主初始化…' : 'Waiting for host…')
const fileName = ref('')
const fileInfo = ref('')
const preview = ref('')
const dragging = ref(false)
let offDrop: (() => void) | undefined

onMounted(async () => {
  await hostReady()
  const host = getHost()
  status.value = zh
    ? `已就绪 · 语言 ${host?.locale ?? 'unknown'} · 主题 ${host?.theme?.appearance ?? 'unknown'}`
    : `Ready · locale ${host?.locale ?? 'unknown'} · theme ${host?.theme?.appearance ?? 'unknown'}`
  offDrop = onFilesDropped((files) => loadFile(files[0]))
})

onUnmounted(() => offDrop?.())

/** 读取并展示选中的 .erm 文件概要信息 */
function loadFile(file?: { name: string; text: string }) {
  if (!file) return
  fileName.value = file.name
  fileInfo.value = zh
    ? `大小 ${(file.text.length / 1024).toFixed(1)} KB`
    : `Size ${(file.text.length / 1024).toFixed(1)} KB`
  preview.value = file.text.slice(0, 400)
}

async function openFile() {
  const files = await pickTextFiles()
  loadFile(files[0])
}
</script>

<template>
  <main class="page" :class="{ dragging }">
    <header class="header">
      <h1>ERMaster</h1>
      <p class="status">{{ status }}</p>
    </header>

    <section class="card">
      <button class="dbx-btn dbx-btn--primary" type="button" @click="openFile">
        {{ zh ? '打开 .erm 文件' : 'Open .erm file' }}
      </button>
      <span class="hint">{{ zh ? '或将文件拖入此区域' : 'or drop a file here' }}</span>
      <p v-if="fileName" class="file">{{ fileName }} · {{ fileInfo }}</p>
      <pre v-if="preview" class="preview">{{ preview }}</pre>
    </section>
  </main>
</template>

<style scoped>
.page {
  padding: 24px;
  display: grid;
  gap: 16px;
  align-content: start;
}
.header h1 {
  margin: 0 0 4px;
  font-size: 20px;
}
.status {
  margin: 0;
  opacity: 0.7;
}
.card {
  display: grid;
  gap: 12px;
  justify-items: start;
  padding: 20px;
  border: 1px solid color-mix(in srgb, CanvasText 14%, transparent);
  border-radius: 12px;
}
.hint {
  opacity: 0.6;
}
.file {
  margin: 0;
  font-weight: 600;
}
.preview {
  width: 100%;
  max-height: 320px;
  overflow: auto;
  margin: 0;
  padding: 12px;
  border-radius: 8px;
  background: color-mix(in srgb, CanvasText 6%, transparent);
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-all;
}
.dragging .card {
  outline: 2px dashed #2f6fed;
}
</style>
