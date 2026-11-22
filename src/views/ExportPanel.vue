<!--
  导出面板：统一输出 DDL、HTML、XLSX、SVG、PNG。
  文件保存统一交给 store，经宿主 fileTransfer.beginSave 完成。
-->
<script setup lang="ts">
import { computed, ref } from 'vue'
import { dialectProfiles } from '../core/dialect/registry'
import { useDiagramStore, type ExportFormat } from '../stores/diagram'

const emit = defineEmits<{
  close: []
}>()

const store = useDiagramStore()
const database = ref(store.database || dialectProfiles[0].id)
const format = ref<ExportFormat>('ddl')
const exporting = ref(false)
const formats: { id: ExportFormat; extension: string; zh: string; en: string }[] = [
  { id: 'ddl', extension: '.sql', zh: 'DDL SQL', en: 'DDL SQL' },
  { id: 'html', extension: '.html', zh: 'HTML 模型报告', en: 'HTML model report' },
  { id: 'xlsx', extension: '.xlsx', zh: 'Excel 工作簿', en: 'Excel workbook' },
  { id: 'svg', extension: '.svg', zh: 'SVG 矢量图', en: 'SVG vector image' },
  { id: 'png', extension: '.png', zh: 'PNG 位图（2 倍清晰度）', en: 'PNG image (2× scale)' },
]

/** 默认文件名与当前模型一致，仅替换扩展名 */
const outputName = computed(() => {
  const extension = formats.find((item) => item.id === format.value)?.extension ?? ''
  return `${store.fileName.replace(/\.erm$/i, '') || 'diagram'}${extension}`
})

/** 按格式说明输出内容与本地渲染行为 */
const hint = computed(() => {
  const zh: Record<ExportFormat, string> = {
    ddl: '字段类型将按目标数据库自动转换；建表、索引、注释等开关沿用模型中的 DDL 导出设置。输出为 UTF-8 编码。',
    html: '生成包含表、列、索引、关系、视图、序列和词典的单文件报告，样式内嵌，可离线打开。',
    xlsx: '生成真实 Excel 工作簿，按表、列、索引、关系、视图、序列、词典和列分组拆分工作表。',
    svg: '按模型原始坐标、尺寸、颜色和关系折点生成矢量图，不依赖当前缩放或选中状态。',
    png: '在本地将 SVG 以 2 倍尺寸栅格化为 PNG；字体由当前操作系统提供，不会上传模型数据。',
  }
  const en: Record<ExportFormat, string> = {
    ddl: 'Column types are converted for the target database. DDL options from the model are preserved. Output is UTF-8.',
    html: 'Creates a self-contained offline report with tables, columns, indexes, relations, views, sequences and dictionary entries.',
    xlsx: 'Creates a real Excel workbook with separate sheets for tables, columns, indexes, relations, views, sequences, words and groups.',
    svg: 'Uses original model coordinates, dimensions, colors and relation bendpoints, independent of zoom and selection.',
    png: 'Rasterizes the SVG locally at 2× scale. System fonts are used and model data is never uploaded.',
  }
  return (store.zh ? zh : en)[format.value]
})

/** 导出当前格式；用户取消时保留面板，成功后关闭 */
async function runExport(): Promise<void> {
  exporting.value = true
  try {
    if (await store.exportFile(format.value, database.value)) emit('close')
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <div class="export-overlay" @click.self="emit('close')">
    <section class="export-panel" role="dialog" aria-modal="true" :aria-label="store.zh ? '导出模型' : 'Export diagram'">
      <header class="export-panel__header">
        <h2>{{ store.zh ? '导出模型' : 'Export diagram' }}</h2>
        <button class="button" type="button" :disabled="exporting" @click="emit('close')">
          {{ store.zh ? '关闭' : 'Close' }}
        </button>
      </header>

      <div class="export-panel__body">
        <label class="export-field">
          <span>{{ store.zh ? '导出格式' : 'Format' }}</span>
          <select v-model="format" class="input" :disabled="exporting">
            <option v-for="item in formats" :key="item.id" :value="item.id">
              {{ store.zh ? item.zh : item.en }}
            </option>
          </select>
        </label>

        <label v-if="format === 'ddl'" class="export-field">
          <span>{{ store.zh ? '目标数据库' : 'Target database' }}</span>
          <select v-model="database" class="input" :disabled="exporting">
            <option v-for="profile in dialectProfiles" :key="profile.id" :value="profile.id">
              {{ profile.id }}
            </option>
          </select>
        </label>

        <div class="export-field">
          <span>{{ store.zh ? '输出文件' : 'Output file' }}</span>
          <code class="export-panel__filename">{{ outputName }}</code>
        </div>

        <p class="muted export-panel__hint">{{ hint }}</p>
      </div>

      <footer class="export-panel__footer">
        <button class="button button--primary" type="button" :disabled="exporting" @click="runExport">
          {{ exporting ? (store.zh ? '导出中…' : 'Exporting…') : (store.zh ? '导出文件' : 'Export file') }}
        </button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.export-overlay {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.35);
}

.export-panel {
  width: min(460px, 100%);
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg);
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.2);
}

.export-panel__header,
.export-panel__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
}

.export-panel__header {
  border-bottom: 1px solid var(--border);
}

.export-panel__header h2 {
  margin: 0;
  font-size: 16px;
}

.export-panel__body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
}

.export-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.export-panel__filename {
  overflow-wrap: anywhere;
  font-family: var(--mono);
}

.export-panel__hint {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
}

.export-panel__footer {
  justify-content: flex-end;
  border-top: 1px solid var(--border);
}
</style>
