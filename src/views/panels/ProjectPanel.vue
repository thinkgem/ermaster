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

<!-- 侧栏工程文件树：目录展开、刷新与文件切换 -->
<script setup lang="ts">
import { useDiagramStore } from '../../stores/diagram'

const emit = defineEmits<{
  'open-file': [path: string]
  'close-project': []
}>()

const store = useDiagramStore()
</script>

<template>
  <div v-if="store.isProjectMode" class="project-panel">
    <div class="project-panel__head">
      <span class="project-panel__name" :title="store.projectFolder?.name">
        {{ store.projectFolder?.name }}
      </span>
      <!-- 新建工程文件统一走工具栏加号，这里只保留刷新与关闭 -->
      <!-- 刷新侧栏列表（同步外部改动） -->
      <button
        class="project-panel__mini"
        type="button"
        :title="store.zh ? '刷新工程文件列表' : 'Refresh project list'"
        @click="void store.refreshProjectFiles()"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" width="14" height="14">
          <path
            d="M4 12a8 8 0 0 1 13.6-5.7L20 8M20 4v4h-4M20 12a8 8 0 0 1-13.6 5.7L4 16M4 20v-4h4"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      <button
        class="project-panel__close"
        type="button"
        :title="store.zh ? '关闭工程' : 'Close project'"
        @click="emit('close-project')"
      >
        ×
      </button>
    </div>
    <ul class="project-panel__list">
      <li v-for="row in store.projectTreeRows" :key="row.path">
        <!-- 目录行：SVG 折叠箭头（展开时旋转 90°）+ 文件夹图标 -->
        <button
          v-if="row.isDir"
          class="project-panel__file project-panel__file--dir"
          type="button"
          :style="{ paddingLeft: `${6 + row.depth * 14}px` }"
          :title="row.path"
          @click="store.toggleProjectDir(row.path)"
        >
          <svg
            class="project-panel__chevron"
            :class="{ 'project-panel__chevron--open': row.expanded }"
            viewBox="0 0 16 16"
            aria-hidden="true"
          >
            <path
              d="M6 3.5 10.5 8 6 12.5"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <svg class="project-panel__icon" viewBox="0 0 16 16" aria-hidden="true">
            <path
              d="M1.75 3.5h4.2l1.2 1.6h7.1a.75.75 0 0 1 .75.75v7.4a.75.75 0 0 1-.75.75H1.75a.75.75 0 0 1-.75-.75V4.25a.75.75 0 0 1 .75-.75Z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.1"
            />
          </svg>
          <span class="project-panel__label">{{ row.name }}</span>
        </button>
        <!-- 文件行：文件图标 + 名称，当前文件高亮；
             左侧 17px 占位对齐目录行的折叠箭头（12px）+ 间距（5px），
             使同一层级的文件与目录图标严格对齐 -->
        <button
          v-else
          class="project-panel__file"
          :class="{ 'project-panel__file--active': row.path === store.projectPath }"
          type="button"
          :style="{ paddingLeft: `${6 + row.depth * 14 + 17}px` }"
          :title="row.path"
          @click="emit('open-file', row.path)"
        >
          <svg class="project-panel__icon" viewBox="0 0 16 16" aria-hidden="true">
            <path
              d="M4 1.75h5.5L13 5.25v9a.75.75 0 0 1-.75.75h-8.5a.75.75 0 0 1-.75-.75v-11.5a.75.75 0 0 1 .75-.75Z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.1"
            />
            <path d="M9.25 1.9V5.4h3.5" fill="none" stroke="currentColor" stroke-width="1.1" />
          </svg>
          <span class="project-panel__label">{{ row.name }}</span>
        </button>
      </li>
      <li v-if="!store.projectTreeRows.length" class="project-panel__empty">
        {{ store.zh ? '工程内没有可显示的文件' : 'No supported files in this project' }}
      </li>
    </ul>
  </div>
</template>

<style scoped>
.project-panel {
  display: flex;
  flex-direction: column;
  max-height: 45%;
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}

.project-panel__head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px 4px;
}

.project-panel__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
  font-size: 12px;
}

.project-panel__close {
  border: 0;
  background: transparent;
  color: var(--muted);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  padding: 0 2px;
}

.project-panel__close:hover {
  color: var(--text);
}

.project-panel__mini {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--muted);
  border-radius: 4px;
  cursor: pointer;
  opacity: 0.6;
  transition:
    background-color 0.12s ease,
    opacity 0.12s ease,
    color 0.12s ease;
}
.project-panel__mini:hover {
  opacity: 1;
  color: var(--text);
  background-color: rgba(128, 128, 128, 0.12);
}

.project-panel__list {
  list-style: none;
  margin: 0;
  padding: 0 6px 8px;
  overflow: auto;
}

.project-panel__file {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  text-align: left;
  border: 0;
  background: transparent;
  color: var(--text);
  font-size: 12px;
  padding: 4px 6px;
  border-radius: 4px;
  cursor: pointer;
  overflow: hidden;
  white-space: nowrap;
}

.project-panel__file:hover {
  background: var(--hover);
}

/* 目录行：chevron 与名称对齐 */
.project-panel__file--dir {
  color: var(--text);
}

/* 折叠箭头：默认指向右侧，展开时旋转 90 度 */
.project-panel__chevron {
  flex: 0 0 12px;
  width: 12px;
  height: 12px;
  color: var(--muted);
  transition: transform 0.12s ease;
}

.project-panel__chevron--open {
  transform: rotate(90deg);
}

/* 目录 / 文件图标 */
.project-panel__icon {
  flex: 0 0 14px;
  width: 14px;
  height: 14px;
  color: var(--muted);
}

.project-panel__file--active .project-panel__icon {
  color: var(--accent, #4080ff);
}

.project-panel__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.project-panel__file--active {
  background: var(--accent-soft, rgba(64, 128, 255, 0.16));
  color: var(--accent, #4080ff);
  font-weight: 600;
}

.project-panel__empty {
  padding: 4px 6px;
  font-size: 12px;
  color: var(--muted);
}
</style>
