<!--
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
-->

<!-- 备注详情：编辑文本、颜色、字体、居中；尺寸通过画布拖拽调整 -->
<script setup lang="ts">
import { computed, reactive } from 'vue'
import { toNoteDraft, type NoteDraft } from '../core/model/editor'
import type { NoteModel } from '../core/model/types'
import { useDiagramStore } from '../stores/diagram'
import AppDialog from './AppDialog.vue'
import SearchableSelect from './SearchableSelect.vue'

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
  'Arial', 'Helvetica', 'Segoe UI', 'Microsoft YaHei', 'SimSun',
  'Microsoft JhengHei', 'PingFang SC', 'Hiragino Sans GB', 'Heiti SC',
  'SimHei', 'KaiTi', 'FangSong',
  'Times New Roman', 'Georgia', 'Verdana', 'Consolas', 'Courier New', 'Monaco',
]

const fontOptions = computed(() => {
  // 文件中的自定义字体不在常用列表时仍然可见可选
  const values = form.fontName && !FONT_OPTIONS.includes(form.fontName)
    ? [form.fontName, ...FONT_OPTIONS]
    : FONT_OPTIONS
  return values.map((font) => ({ value: font, label: font }))
})

/** 编辑框实时预览样式：跟随字体与字号选择即时变化 */
const previewStyle = computed(() => ({
  fontFamily: form.fontName || 'Arial',
  fontSize: `${Math.max(6, Math.min(72, Number(form.fontSize) || 14))}px`,
}))

/** RGB 与颜色输入框的十六进制值互转 */
function toHex(color: { r: number; g: number; b: number }): string {
  const part = (value: number) => Math.min(255, Math.max(0, Math.round(value))).toString(16).padStart(2, '0')
  return `#${part(color.r)}${part(color.g)}${part(color.b)}`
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
  })
}
</script>

<template>
  <AppDialog
    :title="store.zh ? '备注详情' : 'Note details'"
    width="620px"
    @close="emit('close')"
  >
    <div class="note-dialog">
      <label class="note-dialog__field">
        <span>{{ store.zh ? '备注内容' : 'Text' }}</span>
        <!-- 编辑框实时预览所选字体与字号，点击确定后才应用到画布 -->
        <textarea
          v-model="form.text"
          class="input note-dialog__text"
          rows="10"
          :style="previewStyle"
        ></textarea>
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
      <button class="button note-dialog__delete" type="button" @click="emit('delete')">{{ store.zh ? '删除' : 'Delete' }}</button>
      <span class="note-dialog__footer-spacer"></span>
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

.note-dialog__delete {
  color: var(--danger);
}

.note-dialog__footer-spacer {
  flex: 1;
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
