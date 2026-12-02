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

<!-- 通用模态对话框：统一遮罩、标题、关闭按钮和底部操作区 -->
<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue'

const props = withDefaults(
  defineProps<{
    title: string
    width?: string
    closeDisabled?: boolean
    /** 是否在标题后显示删除图标：破坏性操作远离页脚主按钮，降低误触 */
    deletable?: boolean
    deleteTitle?: string
  }>(),
  {
    width: '720px',
    closeDisabled: false,
    deletable: false,
    deleteTitle: '删除',
  },
)

const emit = defineEmits<{
  close: []
  delete: []
}>()

defineSlots<{
  default(): unknown
  footer?(): unknown
}>()

const dialog = useTemplateRef<HTMLElement>('dialog')

onMounted(() => dialog.value?.focus())

/** 请求关闭；忙碌状态由调用方禁止意外关闭 */
function requestClose(): void {
  if (!props.closeDisabled) emit('close')
}
</script>

<template>
  <div class="app-dialog__overlay" @mousedown.self="requestClose">
    <section
      ref="dialog"
      class="app-dialog"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
      :style="{ width: `min(${width}, 100%)` }"
      tabindex="-1"
      @keydown.esc.stop.prevent="requestClose"
    >
      <header class="app-dialog__header">
        <div class="app-dialog__heading">
          <h2 class="app-dialog__title">{{ title }}</h2>
          <button
            v-if="deletable"
            class="app-dialog__danger"
            type="button"
            :title="deleteTitle"
            :aria-label="deleteTitle"
            @click="emit('delete')"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M4 7h16M9 7V5h6v2M7 7l1 13h8l1-13M10 11v6M14 11v6"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </button>
        </div>
        <div class="app-dialog__header-actions">
          <button
            class="app-dialog__close"
            type="button"
            :disabled="closeDisabled"
            aria-label="关闭"
            @click="requestClose"
          >
            ×
          </button>
        </div>
      </header>
      <div class="app-dialog__body"><slot /></div>
      <footer v-if="$slots.footer" class="app-dialog__footer"><slot name="footer" /></footer>
    </section>
  </div>
</template>

<style scoped>
.app-dialog__overlay {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  padding: 24px;
  background: rgb(0 0 0 / 38%);
}

.app-dialog {
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - 48px);
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 8px;
  outline: none;
  background: var(--bg);
  box-shadow: 0 18px 56px rgb(0 0 0 / 25%);
}

.app-dialog__header {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border);
  background: var(--panel);
}

.app-dialog__heading {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
}

.app-dialog__title {
  margin: 0;
  overflow: hidden;
  font-size: 16px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.app-dialog__header-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
}

/* 标题栏删除图标：默认即红色，保证破坏性操作足够醒目 */
.app-dialog__danger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--danger, #d14343);
  cursor: pointer;
}

.app-dialog__danger:hover {
  background: var(--danger-bg);
  color: var(--danger, #d14343);
}

.app-dialog__danger svg {
  width: 16px;
  height: 16px;
}

.app-dialog__close {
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

.app-dialog__close:hover {
  background: var(--hover);
  color: var(--text);
}

.app-dialog__body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 16px;
}

.app-dialog__footer {
  display: flex;
  flex: 0 0 auto;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid var(--border);
  background: var(--panel);
}
</style>
