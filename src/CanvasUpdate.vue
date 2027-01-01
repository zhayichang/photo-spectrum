<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ChevronRight, Grid3x3, LayoutPanelLeft, Palette, X } from '@lucide/vue'
import { capacity, cells, layout, project, switchPage, ui } from './editor'
import { fitCount } from './geometry.mjs'

const dialog = ref<HTMLDialogElement>()
const { library, layoutSource } = project.value
const total = library.length
const previous = new Set(layoutSource)
const added = layoutSource ? library.filter(({ id }) => !previous.has(id)).length : 0
const removed = layoutSource ? previous.size - (total - added) : 0
const recommended = fitCount(Math.min(total, 400), layout.value)
const proposed = recommended.cols * recommended.rows
onMounted(() => dialog.value!.showModal())
</script>

<template>
  <dialog
    ref="dialog"
    class="layout-guide canvas-update"
    aria-labelledby="update-title"
    @cancel.prevent="ui.updateCanvas = false"
    @dragover.prevent
    @drop.prevent
  >
    <div class="row apart">
      <h2 id="update-title">是否更新画布？</h2>
      <button aria-label="返回导入页" @click="ui.updateCanvas = false"><X /></button>
    </div>
    <p>
      <span v-if="added"
        >新增 <b>{{ added }} 张</b>，</span
      ><span v-if="removed"
        >移除 <b>{{ removed }} 张</b>，</span
      >共 {{ total }} 张照片。当前网格为 <b>{{ layout.cols }} × {{ layout.rows }}</b
      >，可容纳 {{ capacity }} 张。
    </p>
    <div class="update-options">
      <button autofocus @click="switchPage('canvas', 'keep')">
        <LayoutPanelLeft />
        <span
          >保留当前画布
          <small v-if="added">保留现有 {{ cells.length }} 张照片的排列，新增照片仅放入素材栏。</small>
          <small v-else>保留剩余 {{ cells.length }} 张照片的排列，不自动补位。</small>
        </span>
        <ChevronRight />
      </button>
      <button @click="switchPage('canvas', 'select')">
        <Palette />
        <span
          >重新智能选片
          <small v-if="total > capacity"
            >保留当前网格，从全部 {{ total }} 张中选出 {{ capacity }} 张重新排列。</small
          >
          <small v-else
            >保留当前网格，重新排列全部 {{ total }} 张照片<span v-if="total < capacity"
              >，留出 {{ capacity - total }} 个空格</span
            >。</small
          >
        </span>
        <ChevronRight />
      </button>
      <button @click="switchPage('canvas', 'auto')">
        <Grid3x3 />
        <span
          >重新布局
          <small
            >按最新数量自动排成 {{ recommended.cols }} × {{ recommended.rows }}，<template
              v-if="proposed > total"
              >再选择是否铺满画布。</template
            ><template v-else-if="proposed < total">智能筛选 {{ proposed }} 张。</template
            ><template v-else>使用全部照片。</template></small
          >
        </span>
        <ChevronRight />
      </button>
    </div>
  </dialog>
</template>
