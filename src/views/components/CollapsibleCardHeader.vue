<!--
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
-->

<!-- 可折叠卡片标题：索引、组合唯一键等同类列表共用，统一箭头与删除按钮布局 -->
<script setup lang="ts">
defineProps<{
  expanded: boolean
  title: string
  count: string
  deleteLabel: string
}>()

defineEmits<{
  toggle: []
  delete: []
}>()
</script>

<template>
  <div class="card-header">
    <button class="card-header__toggle" type="button" :aria-expanded="expanded" @click="$emit('toggle')">
      <!-- 用矢量箭头代替字符，避免字体字形偏小、变形和基线偏移 -->
      <span class="card-header__caret" :class="{ 'card-header__caret--open': expanded }" aria-hidden="true">
        <svg viewBox="0 0 12 12">
          <path
            d="M4.5 2.5 8 6l-3.5 3.5"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </span>
      <strong class="mono">{{ title }}</strong>
      <span class="muted">{{ count }}</span>
    </button>
    <span class="card-header__spacer"></span>
    <button class="button card-header__delete" type="button" @click="$emit('delete')">{{ deleteLabel }}</button>
  </div>
</template>

<style scoped>
.card-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  min-height: 28px;
}

.card-header__toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 28px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  line-height: 1;
  cursor: pointer;
}

/* 折叠箭头：矢量绘制，固定盒子保证与文字垂直居中 */
.card-header__caret {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  color: var(--muted);
  transition: transform 0.15s ease;
}

.card-header__caret svg {
  width: 13px;
  height: 13px;
}

.card-header__caret--open {
  transform: rotate(90deg);
}

.card-header__spacer {
  flex: 1;
}

.card-header__delete {
  padding: 3px 9px;
  font-size: 12px;
  color: var(--danger);
}
</style>
