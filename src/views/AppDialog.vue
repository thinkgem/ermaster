<!--
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
-->

<!-- 通用模态对话框：统一遮罩、标题、关闭按钮和底部操作区 -->
<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue'

const props = withDefaults(defineProps<{
  title: string
  width?: string
  closeDisabled?: boolean
}>(), {
  width: '720px',
  closeDisabled: false,
})

const emit = defineEmits<{
  close: []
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
        <h2 class="app-dialog__title">{{ title }}</h2>
        <button class="app-dialog__close" type="button" :disabled="closeDisabled" aria-label="关闭" @click="requestClose">×</button>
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

.app-dialog__title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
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
