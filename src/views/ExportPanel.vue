<!--
  导出面板：选择目标数据库方言，沿用模型中的 DDL 开关导出 UTF-8 SQL。
  文件保存统一交给 store，经宿主 fileTransfer.beginSave 完成。
-->
<script setup lang="ts">
import { computed, ref } from 'vue'
import { dialectProfiles } from '../core/dialect/registry'
import { useDiagramStore } from '../stores/diagram'

const emit = defineEmits<{
  close: []
}>()

const store = useDiagramStore()
const database = ref(store.database || dialectProfiles[0].id)
const exporting = ref(false)

/** 默认文件名与当前模型一致，仅替换扩展名 */
const outputName = computed(() => `${store.fileName.replace(/\.erm$/i, '') || 'diagram'}.sql`)

/** 导出 SQL；用户取消时保留面板，成功后关闭 */
async function exportDdl(): Promise<void> {
  exporting.value = true
  try {
    if (await store.exportDdl(database.value)) emit('close')
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <div class="export-overlay" @click.self="emit('close')">
    <section class="export-panel" role="dialog" aria-modal="true" :aria-label="store.zh ? '导出 DDL' : 'Export DDL'">
      <header class="export-panel__header">
        <h2>{{ store.zh ? '导出 DDL' : 'Export DDL' }}</h2>
        <button class="button" type="button" :disabled="exporting" @click="emit('close')">
          {{ store.zh ? '关闭' : 'Close' }}
        </button>
      </header>

      <div class="export-panel__body">
        <label class="export-field">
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

        <p class="muted export-panel__hint">
          {{ store.zh
            ? '字段类型将按目标数据库自动转换；建表、索引、注释等开关沿用模型中的 DDL 导出设置。输出为 UTF-8 编码。'
            : 'Column types are converted for the target database. DDL options from the model are preserved. Output is UTF-8.' }}
        </p>
      </div>

      <footer class="export-panel__footer">
        <button class="button button--primary" type="button" :disabled="exporting" @click="exportDdl">
          {{ exporting ? (store.zh ? '导出中…' : 'Exporting…') : (store.zh ? '导出 SQL' : 'Export SQL') }}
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
}

.export-panel__footer {
  justify-content: flex-end;
  border-top: 1px solid var(--border);
}
</style>
