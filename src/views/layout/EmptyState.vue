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

<!-- 尚未打开模型时的首屏引导 -->
<script setup lang="ts">
import { useDiagramStore } from '../../stores/diagram'

const emit = defineEmits<{
  'open-file': []
  'open-project': []
}>()

const store = useDiagramStore()
</script>

<template>
  <main class="empty">
    <div class="empty__card">
      <h1>{{ store.zh ? '查看和编辑 ERMaster 模型' : 'View and edit ERMaster models' }}</h1>
      <p>
        {{
          store.projectModeAvailable
            ? store.zh
              ? '点击“打开工程文件夹”或“选择 .erm 文件”，也可把 .erm 文件拖入此窗口。'
              : 'Open a project folder or choose an .erm file, or drop an .erm file here.'
            : store.zh
              ? '点击“打开 .erm”，或把 .erm 文件拖入此窗口。'
              : 'Open or drop an .erm file.'
        }}
        <br />
        {{
          store.zh
            ? '所有文件解析和处理，均在本地内完成，不会上传任何数据。'
            : 'All file parsing and processing are completed locally, and no data will be uploaded.'
        }}
      </p>
      <div class="empty__actions">
        <!-- 工程模式入口：与左上角“打开工程文件夹”按钮行为一致，仅宿主支持目录句柄时显示 -->
        <button
          v-if="store.projectModeAvailable"
          class="button button--primary"
          type="button"
          :title="
            store.zh
              ? '打开工程文件夹（支持自动保存与同目录导出）'
              : 'Open project folder (auto-save and in-place export)'
          "
          @click="emit('open-project')"
        >
          {{ store.zh ? '打开工程文件夹' : 'Open project folder' }}
        </button>
        <!-- 单文件入口：工程模式不可用时保持主色，保证首屏仍有明确主操作 -->
        <button
          class="button"
          :class="{ 'button--primary': !store.projectModeAvailable }"
          type="button"
          @click="emit('open-file')"
        >
          {{ store.zh ? '选择 .erm 文件' : 'Choose .erm file' }}
        </button>
      </div>
      <p class="muted empty__hint">
        {{
          store.zh
            ? '支持画布、弹窗编辑、撤销重做、另存为，以及 DDL、HTML、Excel、SVG、PNG 导出。'
            : 'Canvas, dialog editing, undo/redo, save-as, and DDL/HTML/Excel/SVG/PNG export are available.'
        }}
      </p>
    </div>
  </main>
</template>

<style scoped>
.empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.empty__card {
  max-width: 460px;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 12px;
  align-items: center;
}

.empty__card h1 {
  font-size: 20px;
  margin: 0;
}

.empty__card p {
  margin: 0;
  line-height: 1.6;
}

/** 首屏操作区：主次按钮并排，窄屏时自动换行 */
.empty__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  justify-content: center;
}

/** 首屏底部说明：与上方按钮之间额外留白，视觉上更透气 */
.empty__hint {
  margin-top: 8px;
}
</style>
