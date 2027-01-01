<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, watch } from 'vue'
import {
  Image as Photo,
  Grid3x3,
  Layers,
  RotateCcw,
  Check,
  Download,
  Lock,
  Minus,
  Plus,
} from '@lucide/vue'
import { layout as l, project, cells, ui, task, message } from './editor'
import { preview } from './photos'
import { slices } from './geometry.mjs'
import { exportPhotos, type Options } from './output'
import NumberBox from './NumberBox.vue'
const allowNine = computed(
  () => l.value.width === l.value.height && l.value.cols % 3 === 0 && l.value.rows % 3 === 0,
)
function defaults(): Options {
  return {
    name: project.value.name,
    full: true,
    nine: false,
    custom: false,
    cols: 1,
    rows: 1,
    format: 'jpeg',
    scale: 1,
    quality: 96,
  }
}
const out = reactive(defaults())
const numbered = ref(true),
  split = ref(false),
  zoom = ref(1)
const selection = computed(() => {
  if (!out.nine && !out.custom) return { tiles: [], error: '' }
  try {
    return { tiles: slices(l.value, out.nine ? 3 : out.cols, out.nine ? 3 : out.rows), error: '' }
  } catch (e) {
    return { tiles: [], error: (e as Error).message }
  }
})
const tiles = computed(() => selection.value.tiles)
const count = computed(() => Number(out.full) + tiles.value.length)
function toggle(key: 'full' | 'nine' | 'custom') {
  out[key] = !out[key]
  if (key === 'custom' && out.custom) out.nine = false
  if (key === 'nine' && out.nine) out.custom = false
  split.value = key === 'full' ? !out.full : out[key]
}
const usingSplit = computed(() => split.value && tiles.value.length > 0)
const nx = computed(() => (usingSplit.value ? (out.nine ? 3 : out.cols) : 1))
const ny = computed(() => (usingSplit.value ? (out.nine ? 3 : out.rows) : 1))
const show = computed(() => (usingSplit.value ? tiles.value : [[0, 0, l.value.width, l.value.height]]))
const partSize = computed(() => (tiles.value.length ? size(tiles.value[0][2], tiles.value[0][3]) : ''))
const size = (w: number, h: number) =>
  Math.round(w * out.scale) + ' × ' + Math.round(h * out.scale) + ' px'
const sheet = document.createElement('canvas')
preview(sheet, cells.value, l.value, 2048)
const gap = computed(() => Math.min(16, 52 / Math.max(nx.value, ny.value)))
const space = ref<HTMLDivElement>()
const max = ref([700, 700])
const resize = new ResizeObserver(([entry]) => {
  max.value = [entry.contentRect.width - 12, entry.contentRect.height - 12]
})
onMounted(() => resize.observe(space.value!))
onUnmounted(() => resize.disconnect())
const css = computed(() => {
  const [, , w, h] = show.value[0],
    g = gap.value,
    x = nx.value,
    y = ny.value
  const k =
    zoom.value * Math.min((max.value[0] - g * (x - 1)) / (x * w), (max.value[1] - g * (y - 1)) / (y * h))
  return {
    gridTemplateColumns: 'repeat(' + x + ',' + k * w + 'px)',
    gridAutoRows: k * h + 'px',
    gap: g + 'px',
  }
})
watch(usingSplit, () => (zoom.value = 1))
function tile(c: HTMLCanvasElement, box: number[]) {
  const [x, y, w, h] = box
  const k = sheet.width / l.value.width,
    j = sheet.height / l.value.height
  c.width = Math.max(1, Math.round(w * k))
  c.height = Math.max(1, Math.round(h * j))
  c.getContext('2d')!.drawImage(sheet, x * k, y * j, w * k, h * j, 0, 0, c.width, c.height)
}
const vTile = {
  mounted: (el: HTMLCanvasElement, b: { value: number[] }) => tile(el, b.value),
  updated: (el: HTMLCanvasElement, b: { value: number[]; oldValue: number[] }) => {
    if (b.value !== b.oldValue) tile(el, b.value)
  },
}
function save() {
  task('准备导出', async () => {
    await exportPhotos(l.value, cells.value, out, tiles.value, (text) => (ui.busy = text))
    message('已生成 ' + count.value + ' 张图片')
  })
}
</script>
<template>
  <main class="out-stage">
    <div class="row apart">
      <div class="seg">
        <button :class="{ on: !usingSplit }" @click="split = false"><Photo />完整拼图</button
        ><button :disabled="!tiles.length" :class="{ on: usingSplit }" @click="split = true">
          <Grid3x3 />{{ out.nine ? '九图预览' : '切分预览' }}
        </button>
      </div>
      <label v-if="usingSplit" class="row fine"
        ><input type="checkbox" v-model="numbered" />显示发布顺序</label
      >
    </div>
    <div ref="space" class="out-scroll">
      <div class="out-grid" :style="css">
        <div v-for="(box, i) in show" :key="i">
          <canvas v-tile="box" /><span v-if="numbered && usingSplit">{{
            String(i + 1).padStart(2, '0')
          }}</span>
        </div>
      </div>
    </div>
    <div class="row apart fine">
      <span>{{ usingSplit ? '从左到右、从上到下发布。编号仅用于预览。' : '整图预览' }}</span>
      <div class="row">
        <button :disabled="zoom <= 1" @click="zoom -= 0.5"><Minus /></button
        ><button @click="zoom = 1">{{ zoom === 1 ? '适应窗口' : zoom * 100 + '%' }}</button
        ><button :disabled="zoom >= 4" @click="zoom += 0.5"><Plus /></button>
      </div>
    </div>
  </main>
  <aside class="inspector">
    <div class="panel-title">
      导出设置<button
        title="重置导出"
        @click="() => {
          Object.assign(out, defaults())
          split = false
          zoom = 1
        }"
      >
        <RotateCcw />
      </button>
    </div>
    <section>
      <h3>导出内容<small>可多选</small></h3>
      <button class="choice" :class="{ on: out.full }" @click="toggle('full')">
        <Photo /><span
          >完整拼图<small>1 张　·　{{ size(l.width, l.height) }}</small></span
        ><i><Check v-if="out.full" /></i>
      </button>
      <button class="choice" :class="{ on: out.nine }" :disabled="!allowNine" @click="toggle('nine')">
        <Grid3x3 /><span
          >朋友圈九图<small>{{
            allowNine
              ? '9 张　·　每张 ' +
                size((l.width - 2 * l.margin - 2 * l.gap) / 3, (l.height - 2 * l.margin - 2 * l.gap) / 3)
              : '需要方形画布，行列数均为 3 的倍数'
          }}</small></span
        ><i><Check v-if="out.nine" /></i>
      </button>
      <button class="choice" :class="{ on: out.custom }" @click="toggle('custom')">
        <Layers /><span
          >自定义切分<small>{{
            out.custom && partSize ? '每张 ' + partSize : '按行列设置切分方式'
          }}</small></span
        ><i><Check v-if="out.custom" /></i>
      </button>
      <div v-if="out.custom" class="row dims">
        <div>
          切分列数<NumberBox label="切分列数" :max="l.cols" :value="out.cols" @set="out.cols = $event" />
        </div>
        ×
        <div>
          切分行数<NumberBox label="切分行数" :max="l.rows" :value="out.rows" @set="out.rows = $event" />
        </div>
      </div>
      <p v-if="selection.error" class="accent">{{ selection.error }}</p>
    </section>
    <section>
      <h3>图片设置</h3>
      <label class="row apart"
        >图片格式<select class="field" v-model="out.format">
          <option value="jpeg">JPEG</option>
          <option value="png">PNG</option>
          <option value="webp">WebP</option>
        </select></label
      >
      <label class="row apart"
        >输出尺寸<select class="field" v-model="out.scale">
          <option :value="1">原始尺寸</option>
          <option v-for="v in [0.75, 0.5, 0.25]" :key="v" :value="v">{{ v * 100 }}%</option>
        </select></label
      >
      <label class="range" v-if="out.format !== 'png'"
        >图像质量<input type="range" min="1" max="100" v-model.number="out.quality" /><output
          >{{ out.quality }}%</output
        ></label
      >
    </section>
    <section>
      <h3>文件命名</h3>
      <div class="field row">
        <input aria-label="文件名称" v-model="out.name" maxlength="80" /><span
          >.{{ tiles.length ? 'zip' : out.format === 'jpeg' ? 'jpg' : out.format }}</span
        >
      </div>
      <p v-if="cells.length < l.cols * l.rows" class="accent">
        有 {{ l.cols * l.rows - cells.length }} 个空格，将使用背景色。
      </p>
    </section>
    <div class="panel-bottom">
      <div class="row apart fine">
        共 {{ count }} 张图片<span class="row"><Lock />本机生成</span>
      </div>
      <button class="primary" :disabled="!count || !!selection.error" @click="save">
        <Download />导出 {{ out.custom || out.nine ? 'ZIP' : out.format.toUpperCase() }}
      </button>
    </div>
  </aside>
</template>
