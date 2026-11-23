<!--
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
-->

<!-- 可输入过滤的单选框；选中值始终使用稳定的 option.value -->
<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef, useTemplateRef } from 'vue'

/** 下拉选项，keywords 可提供额外搜索文本 */
export interface SearchableOption {
  value: string
  label: string
  keywords?: string
  disabled?: boolean
}

const props = withDefaults(defineProps<{
  options: SearchableOption[]
  disabled?: boolean
  placeholder?: string
  clearable?: boolean
  clearLabel?: string
}>(), {
  disabled: false,
  placeholder: '',
  clearable: false,
  clearLabel: '清空',
})

const model = defineModel<string>({ default: '' })
const emit = defineEmits<{
  change: [value: string]
}>()

const root = useTemplateRef<HTMLElement>('root')
const input = useTemplateRef<HTMLInputElement>('input')
const open = shallowRef(false)
const query = shallowRef('')
const activeIndex = shallowRef(0)

/** 选中后暂时屏蔽 openList，防止 click 冒泡到 input 或浏览器 focus 把下拉再次打开 */
let suppressOpenUntil = 0

const selected = computed(() => props.options.find((option) => option.value === model.value))
const displayValue = computed(() => open.value ? query.value : selected.value?.label ?? '')
const filteredOptions = computed(() => {
  const keyword = query.value.trim().toLocaleLowerCase()
  if (!keyword) return props.options
  return props.options.filter((option) =>
    `${option.label} ${option.value} ${option.keywords ?? ''}`.toLocaleLowerCase().includes(keyword),
  )
})

/** 打开列表并全选已有文本，便于直接输入新关键词；choose 后的短暂时间内屏蔽 */
function openList(): void {
  if (props.disabled) return
  // 选中 option 后的 400ms 内忽略任何 focus/click 触发，防止 click 冒泡到 input 把下拉再次打开
  if (Date.now() < suppressOpenUntil) return
  open.value = true
  query.value = ''
  activeIndex.value = Math.max(0, filteredOptions.value.findIndex((option) => option.value === model.value))
}

/** 选中选项后立即收起列表并移出焦点 */
function choose(value: string): void {
  const option = props.options.find((item) => item.value === value)
  if (!option || option.disabled) return
  model.value = value
  query.value = ''
  emit('change', value)
  // 先设置屏蔽标记，再关闭下拉——避免 open=false 卸载菜单时 click 冒泡到 input 触发 openList
  suppressOpenUntil = Date.now() + 400
  open.value = false
  input.value?.blur()
}

/** 支持上下方向键、Enter、Esc 和快速定位 */
function handleKeydown(event: KeyboardEvent): void {
  if (props.disabled) return
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (!open.value) openList()
    const direction = event.key === 'ArrowDown' ? 1 : -1
    const count = filteredOptions.value.length
    if (count) activeIndex.value = (activeIndex.value + direction + count) % count
  } else if (event.key === 'Enter') {
    event.preventDefault()
    const option = filteredOptions.value[activeIndex.value]
    if (open.value && option) choose(option.value)
    else openList()
  } else if (event.key === 'Escape') {
    event.stopPropagation()
    open.value = false
    query.value = ''
  }
}

/** 清空选择；词典等场景通过 change 事件仅改变草稿，不立即写文档 */
function clear(): void {
  if (props.disabled) return
  model.value = ''
  query.value = ''
  open.value = false
  emit('change', '')
  input.value?.focus()
}

/** 点击组件外部时收起，不改动已选值 */
function handleOutside(event: PointerEvent): void {
  if (!root.value?.contains(event.target as globalThis.Node)) {
    open.value = false
    query.value = ''
  }
}

onMounted(() => document.addEventListener('pointerdown', handleOutside))
onUnmounted(() => document.removeEventListener('pointerdown', handleOutside))
</script>

<template>
  <div ref="root" class="search-select" :class="{ 'search-select--disabled': disabled }">
    <div class="search-select__control">
      <input
        ref="input"
        class="input search-select__input"
        type="text"
        role="combobox"
        :aria-expanded="open"
        aria-autocomplete="list"
        :value="displayValue"
        :placeholder="placeholder"
        :disabled="disabled"
        @focus="openList"
        @click="openList"
        @input="query = ($event.target as HTMLInputElement).value; open = true; activeIndex = 0"
        @keydown="handleKeydown"
      />
      <button
        v-if="clearable && model"
        class="search-select__clear"
        type="button"
        :disabled="disabled"
        :title="clearLabel"
        @mousedown.prevent
        @click="clear"
      >×</button>
    </div>
    <div v-if="open" class="search-select__menu" role="listbox">
      <button
        v-for="(option, index) in filteredOptions"
        :key="option.value || '__empty__'"
        class="search-select__option"
        :class="{ 'search-select__option--active': index === activeIndex, 'search-select__option--selected': option.value === model }"
        type="button"
        role="option"
        :aria-selected="option.value === model"
        :disabled="option.disabled"
        @mousedown.prevent
        @mouseenter="activeIndex = index"
        @click="choose(option.value)"
      >{{ option.label }}</button>
      <div v-if="filteredOptions.length === 0" class="search-select__empty">没有匹配项</div>
    </div>
  </div>
</template>

<style scoped>
.search-select {
  position: relative;
  min-width: 0;
}

.search-select__control {
  position: relative;
}

.search-select__input {
  box-sizing: border-box;
  width: 100%;
  padding-right: 28px;
}

.search-select__clear {
  position: absolute;
  top: 50%;
  right: 5px;
  width: 22px;
  height: 22px;
  transform: translateY(-50%);
  border: 0;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  font-size: 17px;
}

.search-select__menu {
  position: absolute;
  z-index: 150;
  top: calc(100% + 3px);
  right: 0;
  left: 0;
  max-height: 240px;
  overflow: auto;
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: 5px;
  background: var(--bg);
  box-shadow: 0 8px 24px rgb(0 0 0 / 16%);
}

.search-select__option {
  display: block;
  width: 100%;
  overflow: hidden;
  padding: 6px 8px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--text);
  cursor: pointer;
  font: inherit;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.search-select__option--active {
  background: var(--hover);
}

.search-select__option--selected {
  color: var(--accent);
  font-weight: 600;
}

.search-select__empty {
  padding: 10px;
  color: var(--muted);
  text-align: center;
}

.search-select--disabled {
  opacity: 0.65;
}
</style>
