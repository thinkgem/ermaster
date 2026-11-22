<!--
  插件主界面：顶部工具栏 + 左侧对象树 + 右侧详情。
  沙箱内没有父页面 DOM 与文件系统，所有文件操作通过 src/bridge 的宿主桥接完成。
-->
<script setup lang="ts">
import { onMounted, onUnmounted, shallowRef } from 'vue'
import { useDiagramStore } from './stores/diagram'
import ObjectTree from './views/ObjectTree.vue'
import DetailPanel from './views/DetailPanel.vue'
import DiagramCanvas from './views/DiagramCanvas.vue'
import ExportPanel from './views/ExportPanel.vue'

const store = useDiagramStore()
/** 右侧主视图：默认画布，详情视图用于编辑完整属性 */
const viewMode = shallowRef<'canvas' | 'details'>('canvas')
/** 是否显示导出对话框 */
const showExport = shallowRef(false)

onMounted(() => {
  window.addEventListener('keydown', handleHistoryShortcut)
  void store.initialize()
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleHistoryShortcut)
})

/** Cmd/Ctrl+Z 撤销，Shift+Cmd/Ctrl+Z 或 Ctrl+Y 重做 */
function handleHistoryShortcut(event: KeyboardEvent): void {
  if (!store.model || (!event.metaKey && !event.ctrlKey) || event.altKey) return
  const key = event.key.toLowerCase()
  if (key !== 'z' && key !== 'y') return
  event.preventDefault()
  if (key === 'y' || event.shiftKey) store.redo()
  else store.undo()
}

/** 打开文件：宿主 fileTransfer 或浏览器降级，由 store 统一处理 */
function openFile(): void {
  void store.openFiles()
}

/** 保存文件 */
function saveFile(): void {
  void store.save()
}
</script>

<template>
  <div class="app">
    <header class="toolbar">
      <span class="toolbar__brand">ERMaster</span>
      <button class="button" type="button" @click="openFile">
        {{ store.zh ? '打开 .erm' : 'Open .erm' }}
      </button>
      <button class="button" type="button" :disabled="!store.model" @click="saveFile">
        {{ store.zh ? '另存为' : 'Save as' }}
      </button>
      <button class="button" type="button" :disabled="!store.model" @click="showExport = true">
        {{ store.zh ? '导出' : 'Export' }}
      </button>
      <button class="button" type="button" :disabled="!store.canUndo" title="Cmd/Ctrl+Z" @click="store.undo">
        {{ store.zh ? '撤销' : 'Undo' }}
      </button>
      <button class="button" type="button" :disabled="!store.canRedo" title="Shift+Cmd/Ctrl+Z, Ctrl+Y" @click="store.redo">
        {{ store.zh ? '重做' : 'Redo' }}
      </button>
      <span v-if="store.model" class="toolbar__file" :title="store.fileName">
        {{ store.fileName }}<span v-if="store.dirty" class="toolbar__dirty"> *</span><span class="muted">（{{ store.database }}）</span>
      </span>
      <div v-if="store.model" class="toolbar__views" role="group" aria-label="视图切换">
        <button
          class="button"
          :class="{ 'button--primary': viewMode === 'canvas' }"
          type="button"
          @click="viewMode = 'canvas'"
        >
          {{ store.zh ? '画布' : 'Canvas' }}
        </button>
        <button
          class="button"
          :class="{ 'button--primary': viewMode === 'details' }"
          type="button"
          @click="viewMode = 'details'"
        >
          {{ store.zh ? '详情' : 'Details' }}
        </button>
      </div>
      <span class="toolbar__spacer"></span>
      <span v-if="store.status" class="muted">{{ store.status }}</span>
      <span class="muted">{{ store.hostAvailable ? 'DBX' : (store.zh ? '浏览器预览' : 'Browser preview') }}</span>
    </header>

    <div v-if="store.error" class="banner">{{ store.error }}</div>
    <ExportPanel v-if="showExport && store.model" @close="showExport = false" />

    <main v-if="store.model" class="workspace">
      <aside class="workspace__left"><ObjectTree /></aside>
      <section class="workspace__right">
        <DiagramCanvas v-if="viewMode === 'canvas'" />
        <DetailPanel v-else />
      </section>
    </main>

    <main v-else class="empty">
      <div class="empty__card">
        <h1>{{ store.zh ? '在 DBX 中查看 ERMaster 模型' : 'View ERMaster diagrams in DBX' }}</h1>
        <p>
          {{ store.zh
            ? '点击“打开 .erm”，或把 .erm 文件拖入此窗口。解析在浏览器内完成，不会上传任何数据。'
            : 'Open or drop an .erm file. Everything is parsed locally in this sandbox.' }}
        </p>
        <button class="button button--primary" type="button" @click="openFile">
          {{ store.zh ? '选择 .erm 文件' : 'Choose .erm file' }}
        </button>
        <p class="muted">
          {{ store.zh ? '支持原图画布、完整属性编辑、撤销重做、另存为，以及 DDL、HTML、Excel、SVG、PNG 导出。' : 'Canvas, property editing, undo/redo, save-as, and DDL/HTML/Excel/SVG/PNG export are available.' }}
        </p>
      </div>
    </main>
  </div>
</template>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border);
  background: var(--panel);
  flex: 0 0 auto;
}

.toolbar__brand {
  font-weight: 700;
  margin-right: 8px;
}

.toolbar__file {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 40%;
}

.toolbar__spacer {
  flex: 1;
}

.toolbar__views {
  display: flex;
  gap: 4px;
  flex: 0 0 auto;
}

.toolbar__dirty {
  color: var(--accent);
  font-weight: 700;
}

.hidden-input {
  display: none;
}

.banner {
  padding: 8px 12px;
  background: var(--danger-bg);
  color: var(--danger);
  font-size: 12px;
}

.workspace {
  display: grid;
  grid-template-columns: minmax(200px, 280px) 1fr;
  flex: 1;
  min-height: 0;
}

.workspace__left {
  min-height: 0;
  overflow: hidden;
}

.workspace__right {
  min-height: 0;
  overflow: hidden;
}

.empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.empty__card {
  max-width: 460px;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 12px;
  align-items: center;
}

.empty__card h1 {
  font-size: 20px;
  margin: 0;
}

.empty__card p {
  margin: 0;
  line-height: 1.6;
}
</style>
