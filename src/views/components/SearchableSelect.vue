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

<!-- 可输入过滤的单选框；选中值始终使用稳定的 option.value -->
<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef, useTemplateRef, watch } from 'vue'

/** 下拉选项，keywords 可提供额外搜索文本 */
export interface SearchableOption {
  value: string
  label: string
  keywords?: string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    options: SearchableOption[]
    disabled?: boolean
    placeholder?: string
    clearable?: boolean
    clearLabel?: string
  }>(),
  {
    disabled: false,
    placeholder: '',
    clearable: false,
    clearLabel: '清空',
  },
)

const model = defineModel<string>({ default: '' })
const emit = defineEmits<{
  change: [value: string]
}>()

const root = useTemplateRef<HTMLElement>('root')
const input = useTemplateRef<HTMLInputElement>('input')
const menu = useTemplateRef<HTMLElement>('menu')
const open = shallowRef(false)
const query = shallowRef('')
const activeIndex = shallowRef(0)
/** 菜单使用 fixed 定位渲染到 body，避免被对话框等滚动容器的 overflow 裁剪 */
const menuStyle = shallowRef<Record<string, string>>({})

/** 选中后暂时屏蔽 openList，防止 click 冒泡到 input 或浏览器 focus 把下拉再次打开 */
let suppressOpenUntil = 0

const selected = computed(() => props.options.find((option) => option.value === model.value))
const displayValue = computed(() => (open.value ? query.value : (selected.value?.label ?? '')))
const filteredOptions = computed(() => {
  const keyword = query.value.trim().toLocaleLowerCase()
  if (!keyword) return props.options
  return props.options.filter((option) =>
    `${option.label} ${option.value} ${option.keywords ?? ''}`.toLocaleLowerCase().includes(keyword),
  )
})

/** 根据输入框位置计算菜单坐标；下方空间不足时向上展开 */
function updateMenuPosition(): void {
  const control = root.value?.querySelector<HTMLElement>('.search-select__control')
  if (!control) return
  const rect = control.getBoundingClientRect()
  const gap = 3
  const margin = 8
  const spaceBelow = window.innerHeight - rect.bottom - margin
  const spaceAbove = rect.top - margin
  const openUp = spaceBelow < Math.min(160, spaceAbove)
  const available = Math.max(80, openUp ? spaceAbove : spaceBelow)
  const style: Record<string, string> = {
    left: `${rect.left}px`,
    width: `${rect.width}px`,
    maxHeight: `${Math.min(240, available)}px`,
  }
  if (openUp) style.bottom = `${window.innerHeight - rect.top + gap}px`
  else style.top = `${rect.bottom + gap}px`
  menuStyle.value = style
}

/** 展开状态变化时同步监听滚动与窗口尺寸，保证菜单始终跟随输入框 */
watch(open, (value) => {
  if (value) {
    updateMenuPosition()
    window.addEventListener('resize', updateMenuPosition)
    window.addEventListener('scroll', updateMenuPosition, true)
  } else {
    window.removeEventListener('resize', updateMenuPosition)
    window.removeEventListener('scroll', updateMenuPosition, true)
  }
})

/** 打开列表并全选已有文本，便于直接输入新关键词；choose 后的短暂时间内屏蔽 */
function openList(): void {
  if (props.disabled) return
  // 选中 option 后的 400ms 内忽略任何 focus/click 触发，防止 click 冒泡到 input 把下拉再次打开
  if (Date.now() < suppressOpenUntil) return
  open.value = true
  query.value = ''
  activeIndex.value = Math.max(
    0,
    filteredOptions.value.findIndex((option) => option.value === model.value),
  )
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

/** 点击组件或菜单外部时收起，不改动已选值 */
function handleOutside(event: PointerEvent): void {
  const target = event.target as globalThis.Node
  if (root.value?.contains(target) || menu.value?.contains(target)) return
  open.value = false
  query.value = ''
}

/** 移除展开期间注册的窗口监听，避免组件销毁后泄漏 */
function removePositionListeners(): void {
  window.removeEventListener('resize', updateMenuPosition)
  window.removeEventListener('scroll', updateMenuPosition, true)
}

onMounted(() => document.addEventListener('pointerdown', handleOutside))
onUnmounted(() => {
  document.removeEventListener('pointerdown', handleOutside)
  removePositionListeners()
})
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
        @input="
          query = ($event.target as HTMLInputElement).value;
          open = true;
          activeIndex = 0
        "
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
      >
        ×
      </button>
    </div>
    <Teleport to="body">
      <div v-if="open" ref="menu" class="search-select__menu" :style="menuStyle" role="listbox">
        <button
          v-for="(option, index) in filteredOptions"
          :key="option.value || '__empty__'"
          class="search-select__option"
          :class="{
            'search-select__option--active': index === activeIndex,
            'search-select__option--selected': option.value === model,
          }"
          type="button"
          role="option"
          :aria-selected="option.value === model"
          :disabled="option.disabled"
          @mousedown.prevent
          @mouseenter="activeIndex = index"
          @click="choose(option.value)"
        >
          {{ option.label }}
        </button>
        <div v-if="filteredOptions.length === 0" class="search-select__empty">没有匹配项</div>
      </div>
    </Teleport>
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

/* 菜单渲染到 body 并使用 fixed 定位，避免被对话框等 overflow 容器裁剪 */
.search-select__menu {
  position: fixed;
  z-index: 1000;
  box-sizing: border-box;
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
