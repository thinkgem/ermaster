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

<!--
  导出面板：统一输出 DDL、HTML、XLSX、SVG、PNG。
  文件保存统一交给 store，经宿主 fileTransfer.beginSave 完成。
-->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { dialectProfiles } from '../../core/dialect/registry'
import { ddlFileName, ddlRelativePath, ddlZipFileName } from '../../core/export/paths'
import { useDiagramStore, type ExportFormat } from '../../stores/diagram'

const emit = defineEmits<{
  close: []
  /** 打开 ERM 设置的导出选项页签 */
  openOptions: []
}>()

const store = useDiagramStore()
const selectedDatabases = ref<string[]>([])
/** 勾选的导出格式；按 formats 注册顺序依次导出 */
const selectedFormats = ref<ExportFormat[]>([])
const exporting = ref(false)
const progress = ref('')
const formats: { id: ExportFormat; extension: string; zh: string; en: string }[] = [
  { id: 'ddl', extension: '.sql', zh: 'DDL SQL', en: 'DDL SQL' },
  { id: 'html', extension: '.html', zh: 'HTML 模型报告', en: 'HTML model report' },
  { id: 'svg', extension: '.svg', zh: 'SVG 矢量图', en: 'SVG vector image' },
  { id: 'png', extension: '.png', zh: 'PNG 位图', en: 'PNG image' },
  { id: 'xlsx', extension: '.xlsx', zh: 'Excel 工作簿', en: 'Excel workbook' },
]
const filteredDatabases = computed(() => dialectProfiles)
/** 是否勾选了 DDL，决定是否显示数据库选择区 */
const needsDdl = computed(() => selectedFormats.value.includes('ddl'))

/** 勾选/取消一个导出格式；勾选顺序即导出顺序，变化后立即记忆 */
function toggleFormat(id: ExportFormat): void {
  if (exporting.value) return
  selectedFormats.value = selectedFormats.value.includes(id)
    ? selectedFormats.value.filter((item) => item !== id)
    : [...selectedFormats.value, id]
  void store.rememberExportFormats([...selectedFormats.value])
}

/** 恢复上次选择；从未保存时保持空白，由用户自行勾选 */
onMounted(async () => {
  const [rememberedFormats, remembered] = await Promise.all([store.loadExportFormats(), store.loadDdlDatabases()])
  if (rememberedFormats !== null) {
    const availableFormats = new Set(formats.map((item) => item.id))
    selectedFormats.value = [...new Set(rememberedFormats.filter((id) => availableFormats.has(id)))]
  }
  const available = new Set(dialectProfiles.map((profile) => profile.id))
  if (remembered !== null) {
    selectedDatabases.value = [...new Set(remembered.filter((id) => available.has(id)))]
    return
  }
  const fallback = available.has(store.database) ? store.database : dialectProfiles[0].id
  selectedDatabases.value = [fallback]
})

/** 选择变化立即记忆，数组顺序就是后续导出顺序 */
function rememberSelection(): void {
  void store.rememberDdlDatabases([...selectedDatabases.value])
}

/** 切换单个数据库，后选中的数据库排在后面 */
function toggleDatabase(id: string): void {
  if (exporting.value) return
  selectedDatabases.value = selectedDatabases.value.includes(id)
    ? selectedDatabases.value.filter((item) => item !== id)
    : [...selectedDatabases.value, id]
  rememberSelection()
}

/** 按注册顺序全选所有数据库 */
function selectAllDatabases(): void {
  selectedDatabases.value = dialectProfiles.map((profile) => profile.id)
  rememberSelection()
}

/** 允许清空，但导出时必须至少重新选择一项 */
function clearDatabases(): void {
  selectedDatabases.value = []
  rememberSelection()
}

/** DDL 单选输出单个 SQL；多选时工程模式按方言分目录落盘，否则打包为一个 zip */
function ddlOutputName(baseName: string): string {
  if (selectedDatabases.value.length === 0) return store.zh ? '请至少选择一个数据库' : 'Select at least one database'
  if (selectedDatabases.value.length === 1) return ddlFileName(baseName)
  const inner = selectedDatabases.value.map((id) => ddlRelativePath(baseName, id)).join(store.zh ? '、' : ', ')
  return store.isProjectMode ? inner : `${ddlZipFileName(baseName)}（${inner}）`
}

/** 所有勾选格式的输出文件名（按勾选顺序） */
const outputNames = computed(() => {
  const baseName = store.fileName.replace(/\.erm$/i, '') || 'diagram'
  return selectedFormats.value.map((id) => {
    if (id === 'ddl') return ddlOutputName(baseName)
    const extension = formats.find((item) => item.id === id)?.extension ?? ''
    return `${baseName}${extension}`
  })
})

/** 输出位置提示：工程模式下显示写入工程内的相对路径（与 .erm 同目录） */
const outputLocation = computed(() => {
  if (!store.isProjectMode || !store.projectPath) return ''
  const dir = store.projectPath.split('/').slice(0, -1).join('/') || '.'
  return store.zh ? `将写入工程目录: ${dir}` : `Will be written in project: ${dir}`
})

/** 按勾选格式拼接说明（每种格式一段） */
const hint = computed(() => {
  const zh: Record<ExportFormat, string> = {
    ddl: store.isProjectMode
      ? '选择 1 个数据库时直接写入 .erm 同目录的 core.sql；选择多个时按方言分目录（mysql/core.sql、oracle/core.sql 等），不打包为 zip。'
      : '选择 1 个数据库时直接另存为 core.sql；选择多个时打包为一个 core-sql.zip，包内按方言分目录（mysql/core.sql、oracle/core.sql 等）。',
    html: '生成包含表、列、索引、关系、视图、序列和词典的单文件报告，样式内嵌，可离线打开。',
    xlsx: '生成目录和每表一个工作表的真实 Excel 文件；关系、视图、序列、词典和列分组按需附加。',
    svg: '按模型原始坐标、尺寸、颜色和关系折点生成矢量图，不依赖当前缩放或选中状态。',
    png: '按画布 1:1 布局输出 PNG，并按屏幕像素密度栅格化保证清晰；节点宽高按内容自适应，字段名不会截断。',
  }
  const en: Record<ExportFormat, string> = {
    ddl: store.isProjectMode
      ? 'One database writes core.sql next to the .erm file. Multiple databases get one folder per dialect (mysql/core.sql, oracle/core.sql) instead of a zip archive.'
      : 'One database saves core.sql directly. Multiple databases are packed into core-sql.zip with one folder per dialect (mysql/core.sql, oracle/core.sql).',
    html: 'Creates a self-contained offline report with tables, columns, indexes, relations, views, sequences, words and groups.',
    xlsx: 'Creates a real Excel workbook with a directory, one sheet per table, and auxiliary sheets when data exists.',
    svg: 'Uses original model coordinates, dimensions, colors and relation bendpoints, independent of zoom and selection.',
    png: 'Exports PNG at 1:1 canvas layout and rasterizes at the screen pixel density for crisp text. Node sizes fit their content so names are never truncated.',
  }
  return selectedFormats.value.map((id) => (store.zh ? zh : en)[id]).join('\n')
})

/** 依次导出所有勾选格式；任一失败或取消则停在当前项并保留面板 */
async function runExport(): Promise<void> {
  exporting.value = true
  progress.value = ''
  try {
    for (const format of selectedFormats.value) {
      const label = formats.find((item) => item.id === format)
      progress.value = store.zh ? `正在导出 ${label?.zh ?? format}…` : `Exporting ${label?.en ?? format}…`
      // 连续导出必须串行：原生保存对话框与工程写入不能并行，失败也要立即停止
      const saving = format === 'ddl' ? store.exportDdlBatch([...selectedDatabases.value]) : store.exportFile(format)
      // oxlint-disable-next-line eslint/no-await-in-loop
      const saved = await saving
      if (!saved) {
        progress.value = store.error || store.status
        return
      }
    }
    store.notify(
      store.zh ? `已导出 ${selectedFormats.value.length} 种格式` : `Exported ${selectedFormats.value.length} formats`,
    )
    emit('close')
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <div class="export-overlay" @click.self="!exporting && emit('close')">
    <section
      class="export-panel"
      role="dialog"
      aria-modal="true"
      :aria-label="store.zh ? '导出模型' : 'Export diagram'"
    >
      <header class="export-panel__header">
        <h2>{{ store.zh ? '导出模型' : 'Export diagram' }}</h2>
        <button
          class="export-panel__close"
          type="button"
          :disabled="exporting"
          :aria-label="store.zh ? '关闭' : 'Close'"
          :title="store.zh ? '关闭' : 'Close'"
          @click="emit('close')"
        >
          ×
        </button>
      </header>

      <div class="export-panel__body">
        <div class="export-field">
          <span>{{ store.zh ? '导出格式（可多选，可同时导出）' : 'Formats (multiple allowed)' }}</span>
          <div class="export-panel__formats" role="group" :aria-label="store.zh ? '导出格式' : 'Formats'">
            <label v-for="item in formats" :key="item.id" class="export-panel__database">
              <input
                type="checkbox"
                :checked="selectedFormats.includes(item.id)"
                :disabled="exporting"
                @change="toggleFormat(item.id)"
              />
              <span>{{ store.zh ? item.zh : item.en }}</span>
            </label>
          </div>
        </div>

        <div v-if="needsDdl" class="export-field">
          <div class="export-panel__database-head">
            <span>
              {{ store.zh ? '目标数据库（可多选，按勾选顺序导出）' : 'Target databases (exported in selection order)' }}
            </span>
            <span class="export-panel__database-actions">
              <button class="button button--mini" type="button" :disabled="exporting" @click="selectAllDatabases">
                {{ store.zh ? '全选' : 'All' }}
              </button>
              <button class="button button--mini" type="button" :disabled="exporting" @click="clearDatabases">
                {{ store.zh ? '清空' : 'Clear' }}
              </button>
              <button class="button button--mini" type="button" :disabled="exporting" @click="emit('openOptions')">
                {{ store.zh ? '导出选项' : 'Export options' }}
              </button>
            </span>
          </div>
          <div class="export-panel__databases" role="group" :aria-label="store.zh ? '目标数据库' : 'Target databases'">
            <label v-for="profile in filteredDatabases" :key="profile.id" class="export-panel__database">
              <input
                type="checkbox"
                :checked="selectedDatabases.includes(profile.id)"
                :disabled="exporting"
                @change="toggleDatabase(profile.id)"
              />
              <span>{{ profile.id }}</span>
              <span v-if="selectedDatabases.includes(profile.id)" class="muted">
                #{{ selectedDatabases.indexOf(profile.id) + 1 }}
              </span>
            </label>
            <div v-if="filteredDatabases.length === 0" class="muted export-panel__empty">
              {{ store.zh ? '没有匹配的数据库' : 'No matching databases' }}
            </div>
          </div>
        </div>

        <div class="export-field">
          <span>{{ store.zh ? '输出文件' : 'Output files' }}</span>
          <code class="export-panel__filename">{{ outputNames.join(store.zh ? '、' : ', ') }}</code>
          <span v-if="outputLocation" class="muted export-panel__location">
            {{ outputLocation }}
          </span>
        </div>

        <p class="muted export-panel__hint">{{ hint }}</p>
        <p
          v-if="progress"
          class="export-panel__progress"
          :class="{ 'export-panel__progress--error': store.error }"
          role="status"
        >
          {{ progress }}
        </p>
      </div>

      <footer class="export-panel__footer">
        <button
          class="button button--primary"
          type="button"
          :disabled="exporting || selectedFormats.length === 0 || (needsDdl && selectedDatabases.length === 0)"
          @click="runExport"
        >
          {{ exporting ? (store.zh ? '导出中…' : 'Exporting…') : store.zh ? '导出文件' : 'Export files' }}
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
  width: min(540px, 100%);
  max-height: calc(100vh - 48px);
  overflow: auto;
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

/* 与 AppDialog 一致的叉号关闭按钮 */
.export-panel__close {
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  font-size: 22px;
  line-height: 1;
}

.export-panel__close:hover:not(:disabled) {
  background: var(--hover);
  color: var(--text);
}

.export-panel__close:disabled {
  cursor: default;
  opacity: 0.5;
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

.export-panel__database-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.export-panel__database-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

/* 小型操作按钮：与目标数据库标题同一行，占用更少空间 */
.button--mini {
  padding: 2px 8px;
  font-size: 12px;
  line-height: 1.5;
}

.export-panel__formats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px;
  padding: 4px;
  border: 1px solid var(--border);
  border-radius: 5px;
}

.export-panel__databases {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  max-height: 210px;
  overflow: auto;
  padding: 4px;
  border: 1px solid var(--border);
  border-radius: 5px;
}

.export-panel__database {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  padding: 6px 8px;
  border-radius: 4px;
  cursor: pointer;
}

.export-panel__database:hover {
  background: var(--hover);
}

.export-panel__database span:nth-child(2) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.export-panel__empty {
  grid-column: 1 / -1;
  padding: 12px;
  text-align: center;
}

.export-panel__filename {
  overflow-wrap: anywhere;
  font-family: var(--mono);
}

.export-panel__hint,
.export-panel__progress {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
}

.export-panel__hint {
  white-space: pre-line;
}

.export-panel__progress {
  padding: 8px 10px;
  border-radius: 4px;
  background: var(--hover);
}

.export-panel__progress--error {
  color: var(--danger, #b42318);
}

.export-panel__footer {
  justify-content: flex-end;
  border-top: 1px solid var(--border);
}

@media (max-width: 520px) {
  .export-panel__databases {
    grid-template-columns: 1fr;
  }
}
</style>
