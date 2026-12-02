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

<!-- 备注详情：编辑文本、颜色、字体、居中；尺寸通过画布拖拽调整 -->
<script setup lang="ts">
import { computed, reactive } from 'vue'
import { toNoteDraft, type NoteDraft } from '../../core/model/editor'
import type { NoteModel } from '../../core/model/types'
import { useDiagramStore } from '../../stores/diagram'
import AppDialog from './AppDialog.vue'
import SearchableSelect from '../components/SearchableSelect.vue'

const props = defineProps<{
  note: NoteModel
}>()

const emit = defineEmits<{
  close: []
  save: [draft: NoteDraft]
  delete: []
}>()

const store = useDiagramStore()
const form = reactive<NoteDraft>(toNoteDraft(props.note))

/** 常用字体列表；font_name 存的是系统字体名 */
const FONT_OPTIONS = [
  'Arial',
  'Helvetica',
  'Segoe UI',
  'Microsoft YaHei',
  'SimSun',
  'Microsoft JhengHei',
  'PingFang SC',
  'Hiragino Sans GB',
  'Heiti SC',
  'SimHei',
  'KaiTi',
  'FangSong',
  'Times New Roman',
  'Georgia',
  'Verdana',
  'Consolas',
  'Courier New',
  'Monaco',
]

const fontOptions = computed(() => {
  // 文件中的自定义字体不在常用列表时仍然可见可选
  const values =
    form.fontName && !FONT_OPTIONS.includes(form.fontName) ? [form.fontName, ...FONT_OPTIONS] : FONT_OPTIONS
  return values.map((font) => ({ value: font, label: font }))
})

/** 编辑框实时预览样式：跟随字体与字号选择即时变化 */
const previewStyle = computed(() => ({
  fontFamily: form.fontName || 'Arial',
  fontSize: `${Math.max(6, Math.min(72, Number(form.fontSize) || 14))}px`,
}))

/** RGB 单通道转两位十六进制 */
function colorPart(value: number): string {
  return Math.min(255, Math.max(0, Math.round(value)))
    .toString(16)
    .padStart(2, '0')
}

/** RGB 与颜色输入框的十六进制值互转 */
function toHex(color: { r: number; g: number; b: number }): string {
  return `#${colorPart(color.r)}${colorPart(color.g)}${colorPart(color.b)}`
}

const colorHex = computed({
  get: () => toHex(form.color),
  set: (value: string) => {
    const match = /^#?([0-9a-f]{6})$/i.exec(value)
    if (!match) return
    form.color = {
      r: parseInt(match[1].slice(0, 2), 16),
      g: parseInt(match[1].slice(2, 4), 16),
      b: parseInt(match[1].slice(4, 6), 16),
    }
  },
})

/** 返回独立草稿，由外层决定是否写入文档；尺寸保持原值（画布上拖拽调整） */
function save(): void {
  emit('save', {
    text: form.text,
    color: { ...form.color },
    width: Math.max(80, Math.round(Number(form.width) || 80)),
    height: Math.max(40, Math.round(Number(form.height) || 40)),
    fontName: form.fontName || 'Arial',
    fontSize: Math.max(6, Math.min(72, Math.round(Number(form.fontSize) || 14))),
    referencedTableId: form.referencedTableId,
  })
}

/** 对表候选项：所有表 + 视图；空字符串表示不关联 */
const referencedTableOptions = computed(() => {
  const items = [
    ...(store.model?.tables ?? []).map((t) => ({
      id: t.id,
      logicalName: t.logicalName,
      physicalName: t.physicalName,
      kind: 'table' as const,
    })),
    ...(store.model?.views ?? []).map((v) => ({
      id: v.id,
      logicalName: v.logicalName,
      physicalName: v.physicalName,
      kind: 'view' as const,
    })),
  ]
  return [
    { value: '', label: store.zh ? '（不关联表）' : '(No table)' },
    ...items.map((item) => ({
      value: item.id,
      label: `${item.kind === 'view' ? '👁' : '📋'} ${item.logicalName || item.physicalName} (${item.physicalName})`,
    })),
  ]
})
</script>

<template>
  <AppDialog
    :title="store.zh ? '备注详情' : 'Note details'"
    width="620px"
    deletable
    :delete-title="store.zh ? '删除备注' : 'Delete note'"
    @close="emit('close')"
    @delete="emit('delete')"
  >
    <div class="note-dialog">
      <label class="note-dialog__field">
        <span>{{ store.zh ? '备注内容' : 'Text' }}</span>
        <!-- 编辑框实时预览所选字体与字号，点击确定后才应用到画布 -->
        <textarea v-model="form.text" class="input note-dialog__text" rows="10" :style="previewStyle"></textarea>
      </label>
      <label class="note-dialog__field">
        <span>{{ store.zh ? '对表' : 'Linked table' }}</span>
        <SearchableSelect
          v-model="form.referencedTableId"
          :options="referencedTableOptions"
          :placeholder="store.zh ? '不关联（仅作为自由备注）' : 'No table (standalone note)'"
        />
        <p class="muted" style="font-size: 11px; margin: 4px 0 0">
          {{
            store.zh
              ? '选择后，画布上会从备注画一条虚线到该表'
              : 'When set, a dashed helper line is drawn from the note to the table on the canvas'
          }}
        </p>
      </label>
      <div class="note-dialog__row">
        <label class="note-dialog__field note-dialog__field--color">
          <span>{{ store.zh ? '背景色' : 'Color' }}</span>
          <input v-model="colorHex" class="note-dialog__color" type="color" />
        </label>
        <label class="note-dialog__field">
          <span>{{ store.zh ? '字体' : 'Font' }}</span>
          <SearchableSelect v-model="form.fontName" :options="fontOptions" />
        </label>
        <label class="note-dialog__field">
          <span>{{ store.zh ? '字号' : 'Size' }}</span>
          <input v-model.number="form.fontSize" class="input" type="number" min="6" max="72" step="1" />
        </label>
      </div>
    </div>

    <template #footer>
      <button class="button" type="button" @click="emit('close')">{{ store.zh ? '取消' : 'Cancel' }}</button>
      <button class="button button--primary" type="button" @click="save">{{ store.zh ? '确定' : 'OK' }}</button>
    </template>
  </AppDialog>
</template>

<style scoped>
.note-dialog {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.note-dialog__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.note-dialog__field > span {
  color: var(--muted);
  font-size: 11px;
}

.note-dialog__text {
  font-family: var(--mono);
  line-height: 1.6;
  resize: vertical;
}

.note-dialog__row {
  display: grid;
  grid-template-columns: 120px repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.note-dialog__color {
  width: 100%;
  height: 32px;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--bg);
  cursor: pointer;
}

@media (max-width: 520px) {
  .note-dialog__row {
    grid-template-columns: 1fr;
  }
}
</style>
