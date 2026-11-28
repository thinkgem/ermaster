<!--
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
-->

<!-- 尚未打开模型时的首屏引导 -->
<script setup lang="ts">
import { useDiagramStore } from '../../stores/diagram'

const emit = defineEmits<{
  'open-file': []
}>()

const store = useDiagramStore()
</script>

<template>
  <main class="empty">
    <div class="empty__card">
      <h1>{{ store.zh ? '查看和编辑 ERMaster 模型' : 'View and edit ERMaster models' }}</h1>
      <p>
        {{ store.zh ? '点击“打开 .erm”，或把 .erm 文件拖入此窗口。' : 'Open or drop an .erm file.' }}
        <br />
        {{
          store.zh
            ? '所有文件解析和处理，均在本地内完成，不会上传任何数据。'
            : 'All file parsing and processing are completed locally, and no data will be uploaded.'
        }}
      </p>
      <div class="empty__actions">
        <button class="button button--primary" type="button" @click="emit('open-file')">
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

/** 首屏底部说明：与上方按钮之间额外留白，视觉上更透气 */
.empty__hint {
  margin-top: 8px;
}
</style>
