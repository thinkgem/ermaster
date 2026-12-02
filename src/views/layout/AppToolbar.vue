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

<!-- 顶部工具栏：文件、画布编辑、历史、设置与主题操作 -->
<script setup lang="ts">
import { ref } from 'vue'
import { useDiagramStore } from '../../stores/diagram'
import type { PlacementKind } from '../canvas/DiagramCanvas.vue'

defineProps<{
  placementActive: PlacementKind | null
  theme: 'light' | 'dark'
}>()

const emit = defineEmits<{
  'open-project': []
  'open-recent': [index: number]
  'delete-recent': [index: number]
  'new-file': []
  'open-file': []
  'save-file': []
  'open-save-as': []
  'start-placement': [kind: PlacementKind]
  'cancel-placement': []
  'new-relation': []
  'open-column-groups': []
  'open-settings': []
  'open-help': []
  export: []
  'toggle-theme': []
}>()

const store = useDiagramStore()
const projectHistoryOpen = ref(false)

/** 从历史目录打开工程：先收起下拉，再由根组件执行打开 */
function openRecent(index: number): void {
  projectHistoryOpen.value = false
  emit('open-recent', index)
}
</script>

<template>
  <header class="toolbar">
    <span class="toolbar__brand">ERMaster</span>
    <span class="toolbar__sep"></span>
    <!-- 工程模式入口：放在工具栏第一位；仅宿主支持目录句柄时显示，带最近工程历史下拉 -->
    <div v-if="store.projectModeAvailable" class="toolbar__split">
      <button
        class="toolbar__icon"
        type="button"
        :title="
          store.zh
            ? '打开工程文件夹（支持自动保存与同目录导出）'
            : 'Open project folder (auto-save and in-place export)'
        "
        @click="emit('open-project')"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linejoin="round"
          />
          <path d="M7 12h10M7 16h6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
        </svg>
      </button>
      <button
        v-if="store.recentProjects.length"
        class="toolbar__icon toolbar__icon--mini"
        type="button"
        :title="store.zh ? '最近打开的工程' : 'Recent projects'"
        @click="projectHistoryOpen = !projectHistoryOpen"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M8 10l4 4 4-4"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      <!-- 点击空白处关闭历史下拉 -->
      <div v-if="projectHistoryOpen" class="toolbar__history-backdrop" @click="projectHistoryOpen = false" />
      <ul v-if="projectHistoryOpen" class="toolbar__history">
        <li v-for="(item, index) in store.recentProjects" :key="`${item.name}-${index}`">
          <button
            class="toolbar__history-open"
            type="button"
            :title="
              item.id
                ? store.zh
                  ? '直接打开（授权仍在时免对话框）'
                  : 'Opens directly while the grant is still valid'
                : store.zh
                  ? '按默认目录打开'
                  : 'Open at the default folder'
            "
            @click="openRecent(index)"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path
                d="M1.75 3.5h4.2l1.2 1.6h7.1a.75.75 0 0 1 .75.75v7.4a.75.75 0 0 1-.75.75H1.75a.75.75 0 0 1-.75-.75V4.25a.75.75 0 0 1 .75-.75Z"
                fill="none"
                stroke="currentColor"
                stroke-width="1.1"
              />
            </svg>
            <span class="toolbar__history-name">{{ item.name }}</span>
            <span v-if="item.label" class="toolbar__history-label">{{ item.label }}</span>
          </button>
          <button
            class="toolbar__history-delete"
            type="button"
            :title="store.zh ? '从历史中删除' : 'Remove from history'"
            :aria-label="store.zh ? '从历史中删除' : 'Remove from history'"
            @click="emit('delete-recent', index)"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path
                d="M3.5 4.5h9M6 4.5V3h4v1.5M4.5 4.5l.5 8h6l.5-8M6.5 7v3.5M9.5 7v3.5"
                fill="none"
                stroke="currentColor"
                stroke-width="1.2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </button>
        </li>
      </ul>
    </div>
    <!-- 文件操作组：工程模式下新建工程文件（基于 template.erm），单文件模式下基于模板新建模型 -->
    <button
      class="toolbar__icon"
      type="button"
      :title="
        store.isProjectMode
          ? store.zh
            ? '在工程内新建 .erm（基于 template.erm）'
            : 'New .erm in project (from template.erm)'
          : store.zh
            ? '基于模板新建模型'
            : 'New model from template'
      "
      @click="emit('new-file')"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="1.8" />
        <path d="M12 8v8M8 12h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
      </svg>
    </button>
    <button
      class="toolbar__icon"
      type="button"
      :title="store.zh ? '打开 .erm 文件' : 'Open .erm file'"
      @click="emit('open-file')"
    >
      <!-- 打开文件夹图标：单一闭合轮廓 + 顶部 tab 折角，线条粗细/圆角与左右新建、保存图标一致，视觉重量协调 -->
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linejoin="round"
        />
      </svg>
    </button>
    <button
      class="toolbar__icon"
      type="button"
      :disabled="!store.model"
      :title="store.zh ? '另存为' : 'Save as'"
      @click="emit('save-file')"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linejoin="round"
        />
        <path d="M17 21v-8H7v8M7 3v5h8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
      </svg>
    </button>
    <!-- 工程内另存为新路径：只有已在工程模式且打开了文件时可用 -->
    <button
      v-if="store.canSaveProjectAs"
      class="toolbar__icon"
      type="button"
      :title="store.zh ? '工程内另存为新路径' : 'Save as in project'"
      @click="emit('open-save-as')"
    >
      <!-- 保存到工程内另一个位置（带箭头指向一个小文件夹轮廓） -->
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linejoin="round"
        />
        <path
          d="M12 12v5M9 14l3 3 3-3"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>
    <!-- 新建组 -->
    <span class="toolbar__sep"></span>
    <button
      class="toolbar__icon"
      type="button"
      :disabled="!store.model"
      :title="store.zh ? '新建表（在画布点击放置）' : 'New table (click canvas to place)'"
      @click="emit('start-placement', 'table')"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8" />
        <path d="M3 9h18" stroke="currentColor" stroke-width="1.8" />
        <path d="M8 9v11M14 9v11" stroke="currentColor" stroke-width="1.2" opacity="0.6" />
      </svg>
    </button>
    <button
      class="toolbar__icon"
      type="button"
      :disabled="!store.model"
      :title="store.zh ? '新建关系' : 'New relation'"
      @click="emit('new-relation')"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 7h6M4 17h6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        <circle cx="16" cy="7" r="3" fill="none" stroke="currentColor" stroke-width="1.8" />
        <circle cx="16" cy="17" r="3" fill="none" stroke="currentColor" stroke-width="1.8" />
        <path d="M19 7l3 10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
      </svg>
    </button>
    <button
      class="toolbar__icon"
      type="button"
      :disabled="!store.model"
      :title="store.zh ? '插入备注（在画布点击放置）' : 'Insert note (click canvas to place)'"
      @click="emit('start-placement', 'note')"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M4 3h12l4 4v13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linejoin="round"
        />
        <path d="M16 3v5h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
        <path d="M7 13h10M7 17h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
      </svg>
    </button>
    <button
      class="toolbar__icon"
      type="button"
      :disabled="!store.model"
      :title="store.zh ? '字段组管理' : 'Column group manager'"
      @click="emit('open-column-groups')"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="4" y="3" width="16" height="5" rx="1" fill="none" stroke="currentColor" stroke-width="1.8" />
        <rect x="4" y="10" width="16" height="5" rx="1" fill="none" stroke="currentColor" stroke-width="1.8" />
        <rect x="4" y="17" width="16" height="4" rx="1" fill="none" stroke="currentColor" stroke-width="1.8" />
      </svg>
    </button>
    <!-- 视图/导出组 -->
    <span class="toolbar__sep"></span>
    <button
      class="toolbar__icon"
      type="button"
      :disabled="!store.model"
      :title="store.zh ? '导出' : 'Export'"
      @click="emit('export')"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
        />
        <path
          d="M7 10l5 5 5-5M12 15V3"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>
    <!-- 历史组 -->
    <span class="toolbar__sep"></span>
    <button class="toolbar__icon" type="button" :disabled="!store.canUndo" title="Cmd/Ctrl+Z" @click="store.undo">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M3 7v6h6"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <path
          d="M21 17a9 9 0 0 0-15-6.7L3 13"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>
    <button
      class="toolbar__icon"
      type="button"
      :disabled="!store.canRedo"
      title="Shift+Cmd/Ctrl+Z, Ctrl+Y"
      @click="store.redo"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M21 7v6h-6"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <path
          d="M3 17a9 9 0 0 1 15-6.7L21 13"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>
    <!-- 设置 -->
    <span class="toolbar__sep"></span>
    <button
      class="toolbar__icon"
      type="button"
      :disabled="!store.model"
      :title="store.zh ? 'ERM 设置' : 'ERM settings'"
      @click="emit('open-settings')"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8" />
        <path
          d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
          fill="none"
          stroke="currentColor"
          stroke-width="1.4"
        />
      </svg>
    </button>
    <!-- 放置模式激活时显示取消按钮 -->
    <button
      v-if="placementActive"
      class="toolbar__icon toolbar__icon--warn"
      type="button"
      :title="store.zh ? '取消放置（ESC）' : 'Cancel placement (ESC)'"
      @click="emit('cancel-placement')"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8" />
        <path d="M15 9l-6 6M9 9l6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
      </svg>
    </button>
    <!-- 右侧信息区 -->
    <span class="toolbar__spacer"></span>
    <span v-if="store.model" class="toolbar__file" :title="store.fileName">
      {{ store.fileName }}
      <span v-if="store.dirty" class="toolbar__dirty">*</span>
    </span>
    <span v-if="store.status" class="muted">{{ store.status }}</span>
    <!-- 自动保存开关：仅工程模式可用，放在右上角帮助按钮之前 -->
    <label
      v-if="store.isProjectMode"
      class="toolbar__autosave"
      :title="store.zh ? '编辑后自动写回工程文件' : 'Write changes back automatically'"
    >
      <input
        type="checkbox"
        :checked="store.autoSave"
        @change="void store.setAutoSave(($event.target as HTMLInputElement).checked)"
      />
      <span>{{ store.zh ? '自动保存' : 'Auto-save' }}</span>
    </label>
    <span class="toolbar__sep"></span>
    <!-- 语言切换：显示当前语言，点击切到另一种 -->
    <button
      class="toolbar__icon toolbar__icon--lang"
      type="button"
      :title="store.zh ? 'Switch to English' : '切换到中文'"
      :aria-label="store.zh ? 'Switch to English' : '切换到中文'"
      @click="store.toggleLocale()"
    >
      <span>{{ store.zh ? '中' : 'EN' }}</span>
    </button>
    <button
      class="toolbar__icon"
      type="button"
      :title="store.zh ? '帮助与快捷键（?）' : 'Help & shortcuts (?'"
      @click="emit('open-help')"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8" />
        <path
          d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-1 .5-1.5 1-1.5 2.2"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
        />
        <circle cx="12" cy="17.5" r="0.8" fill="currentColor" />
      </svg>
    </button>
    <button
      class="toolbar__icon"
      type="button"
      :title="
        theme === 'dark'
          ? store.zh
            ? '切换到浅色主题'
            : 'Switch to light theme'
          : store.zh
            ? '切换到深色主题'
            : 'Switch to dark theme'
      "
      :aria-label="theme === 'dark' ? '浅色主题' : '深色主题'"
      @click="emit('toggle-theme')"
    >
      <svg v-if="theme === 'dark'" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="4.2" fill="currentColor" />
        <g stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
          <path
            d="M12 2.4v2.4M12 19.2v2.4M2.4 12h2.4M19.2 12h2.4M5.2 5.2l1.7 1.7M17.1 17.1l1.7 1.7M18.8 5.2l-1.7 1.7M6.9 17.1l-1.7 1.7"
          />
        </g>
      </svg>
      <svg v-else viewBox="0 0 24 24" aria-hidden="true">
        <path d="M20 14.4A8.4 8.4 0 0 1 9.6 4a8.4 8.4 0 1 0 10.4 10.4Z" fill="currentColor" />
      </svg>
    </button>
  </header>
</template>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border);
  background: var(--panel);
  flex: 0 0 auto;
}

.toolbar__brand {
  font-weight: 700;
  margin-left: 4px;
  margin-right: 4px;
}

.toolbar__file {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 32%;
}

.toolbar__spacer {
  flex: 1;
}

.toolbar__dirty {
  color: var(--accent);
  font-weight: 700;
}

/** 工具栏分割线 */
.toolbar__sep {
  flex: 0 0 auto;
  width: 1px;
  height: 20px;
  margin: 0 4px;
  background: var(--border);
}

/** 工具栏自动保存开关（工程模式，帮助按钮之前） */
.toolbar__autosave {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 4px;
  font-size: 12px;
  color: var(--muted);
  white-space: nowrap;
  cursor: pointer;
}

.toolbar__autosave input {
  margin: 0;
  cursor: pointer;
}

/** 图标按钮统一风格 */
.toolbar__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  color: var(--text);
  cursor: pointer;
  transition:
    background 0.15s,
    border-color 0.15s,
    color 0.15s;
}

/* 语言切换按钮：图标位显示 中 / EN 文字 */
.toolbar__icon--lang span {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

/* 打开工程 + 历史箭头组合 */
.toolbar__split {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.toolbar__icon--mini {
  width: 16px;
  height: 30px;
}

.toolbar__icon--mini svg {
  width: 14px;
  height: 14px;
}

/* 历史下拉：点击遮罩关闭 */
.toolbar__history-backdrop {
  position: fixed;
  inset: 0;
  z-index: 40;
}

.toolbar__history {
  position: absolute;
  top: calc(100% + 4px);
  /* 组合按钮位于工具栏最左侧，向左对齐会溢出屏幕，改为向右展开 */
  left: 0;
  z-index: 50;
  min-width: min(420px, calc(100vw - 120px));
  max-width: min(720px, calc(100vw - 120px));
  max-height: 360px;
  overflow-y: auto;
  margin: 0;
  padding: 4px;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface, #fff);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.16);
}

/* 每行：打开按钮占满剩余宽度，右侧固定放删除按钮 */
.toolbar__history li {
  display: flex;
  align-items: center;
}

.toolbar__history-open {
  display: grid;
  grid-template-columns: 14px minmax(0, 1fr);
  column-gap: 6px;
  align-items: center;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--text);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}

.toolbar__history-open {
  flex: 1;
  min-width: 0;
}

.toolbar__history-delete {
  display: inline-flex;
  flex: 0 0 26px;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  margin-right: 2px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}

.toolbar__history-open:hover {
  background: var(--hover);
}

.toolbar__history-delete:hover {
  background: rgb(211 47 47 / 10%);
  color: var(--danger, #d32f2f);
}

.toolbar__history svg {
  grid-row: 1 / span 2;
  width: 14px;
  height: 14px;
  color: var(--muted);
}

/* 工程名与脱敏路径分两行显示，过长时省略 */
.toolbar__history-name,
.toolbar__history-label {
  grid-column: 2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.toolbar__history-label {
  color: var(--muted);
  font-size: 10px;
}

.toolbar__icon:hover:not(:disabled) {
  background: var(--hover, rgb(128 128 128 / 10%));
  color: var(--accent);
}

.toolbar__icon:active:not(:disabled) {
  background: var(--hover, rgb(128 128 128 / 18%));
}

.toolbar__icon:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.toolbar__icon svg {
  width: 18px;
  height: 18px;
  pointer-events: none;
}

/** 警告色：取消放置按钮 */
.toolbar__icon--warn {
  color: var(--danger, #d32f2f);
  border-color: var(--danger, #d32f2f);
}

.toolbar__icon--warn:hover:not(:disabled) {
  background: rgb(211 47 47 / 10%);
}

/** 宿主标识 */
.toolbar__host {
  font-size: 11px;
  padding: 0 4px;
}

@media (max-width: 1100px) {
  .toolbar {
    flex-wrap: wrap;
  }

  .toolbar__spacer {
    display: none;
  }
}
</style>
