<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watchEffect } from 'vue'
import {
  MousePointer2,
  Hand,
  ZoomIn,
  ZoomOut,
  Grid3x3,
  Eye,
  Maximize,
  Lock,
  LockOpen,
  Replace,
  Crop,
  Trash2,
  Plus,
  Minus,
  PanelRight,
} from '@lucide/vue'
import { preview } from './photos'
import { clamp, geometry, minPhotos, recommendedPhotos } from './geometry.mjs'
import {
  layout,
  pendingGrid,
  cells,
  ui,
  view,
  resetView,
  swap,
  editCell,
  activeCell,
  lock,
  removeSelected,
} from './editor'
const props = defineProps<{ live: Partial<typeof layout.value> }>()
defineEmits(['add', 'replace', 'open'])
const board = ref<HTMLCanvasElement>(),
  stage = ref<HTMLElement>()
const W = ref(800),
  H = ref(800)
const observer = new ResizeObserver(([entry]) => {
  W.value = entry.contentRect.width
  H.value = entry.contentRect.height
})
onMounted(() => observer.observe(stage.value!))
onBeforeUnmount(() => observer.disconnect())
const l = computed(() => {
  const test = { ...layout.value, ...props.live }
  if (
    test.width - (test.cols - 1) * test.gap - 2 * test.margin < test.cols ||
    test.height - (test.rows - 1) * test.gap - 2 * test.margin < test.rows
  )
    return layout.value
  return test
})
const geom = computed(() => geometry(l.value))
const k = computed(() =>
  Math.max(
    0.001,
    Math.min(
      (W.value - (ui.clean ? 32 : 164)) / l.value.width,
      (H.value - (ui.clean ? 32 : 108)) / l.value.height,
    ),
  ),
)
const width = computed(() => l.value.width * k.value)
const height = computed(() => l.value.height * k.value)
const style = computed(() => ({
  width: width.value + 'px',
  height: height.value + 'px',
  transform: 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.zoom + ')',
}))
watchEffect(() => {
  if (board.value && cells.value.length)
    preview(
      board.value,
      cells.value,
      l.value,
      Math.min(
        4096,
        Math.ceil(
          (Math.max(width.value, height.value) * devicePixelRatio * Math.ceil(view.zoom)) / 512,
        ) * 512,
      ),
    )
})
function pos(i: number) {
  const [x, y, w, h] = geom.value.rect(i)
  return {
    left: x * k.value + 'px',
    top: y * k.value + 'px',
    width: w * k.value + 'px',
    height: h * k.value + 'px',
  }
}
function hit(e: MouseEvent) {
  const box = board.value!.getBoundingClientRect()
  const i = geom.value.hit(
    ((e.clientX - box.left) * l.value.width) / box.width,
    ((e.clientY - box.top) * l.value.height) / box.height,
  )
  return i >= cells.value.length ? -1 : i
}
function zoom(factor: number, e?: MouseEvent) {
  const box = stage.value!.getBoundingClientRect()
  const x = e ? e.clientX - box.left - box.width / 2 : 0,
    y = e ? e.clientY - box.top - box.height / 2 : 0
  const z = clamp(view.zoom * factor, 0.5, 6)
  view.x = x - ((x - view.x) * z) / view.zoom
  view.y = y - ((y - view.y) * z) / view.zoom
  view.zoom = z
  if (z <= 1) {
    view.x = 0
    view.y = 0
  }
}
const target = ref(-1)
let drag: { x: number; y: number; ox: number; oy: number; slot: number; pan: boolean } | undefined
function pointer(e: PointerEvent) {
  if (!cells.value.length || e.button > 1) return
  if (!ui.clean && (view.tool === 'zoom' || view.tool === 'zoom-out')) {
    const enlarge = e.altKey ? view.tool === 'zoom-out' : view.tool === 'zoom'
    zoom(enlarge ? 1.5 : 1 / 1.5, e)
    return
  }
  const slot = hit(e)
  const pan = ui.clean || view.tool === 'hand' || e.button === 1
  if (slot < 0 && !pan) return
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  drag = { slot, x: e.clientX, y: e.clientY, ox: view.x, oy: view.y, pan }
}
function move(e: PointerEvent) {
  if (!drag) return
  if (drag.pan) {
    view.x = clamp(
      drag.ox + e.clientX - drag.x,
      -width.value * view.zoom * 0.7,
      width.value * view.zoom * 0.7,
    )
    view.y = clamp(
      drag.oy + e.clientY - drag.y,
      -height.value * view.zoom * 0.7,
      height.value * view.zoom * 0.7,
    )
  } else target.value = hit(e)
}
function up(e: PointerEvent) {
  if (drag && !drag.pan) {
    const i = hit(e)
    if (i !== drag.slot) swap(drag.slot, i)
    else ui.selected = i
  }
  drag = undefined
  target.value = -1
}
const tools = [
  { name: 'select', text: '选择', icon: MousePointer2 },
  { name: 'hand', text: '平移', icon: Hand },
  { name: 'zoom', text: '放大 · 按住 Option 缩小', icon: ZoomIn },
  { name: 'zoom-out', text: '缩小 · 按住 Option 放大', icon: ZoomOut },
]
defineExpose({ zoom })
</script>
<template>
  <main
    ref="stage"
    class="workspace"
    :class="{ empty: !cells.length }"
    @wheel.prevent="cells.length && zoom(Math.exp(-$event.deltaY * 0.002), $event)"
  >
    <template v-if="!cells.length">
      <div
        class="dropbox"
        :style="{
          width: Math.max(width, Math.min(330, W - 64)) + 'px',
          height: Math.max(height, Math.min(330, H - 60)) + 'px',
          gridTemplateColumns: 'repeat(' + l.cols + ',1fr)',
        }"
      >
        <i v-for="n in pendingGrid ? 0 : l.cols * l.rows" :key="n"></i>
        <div class="banner">
          <svg width="167" height="118" viewBox="0 0 167 118" fill="none">
            <defs>
              <linearGradient id="sky" gradientTransform="rotate(75)">
                <stop stop-color="#f1cb8b" />
                <stop offset="1" stop-color="#d48166" />
              </linearGradient>
              <linearGradient id="dark" x1="0" y1="0" x2="1" y2="1">
                <stop stop-color="#405166" />
                <stop offset="1" stop-color="#6a8ba1" />
              </linearGradient>
            </defs>
            <g transform="rotate(-17 66 71)">
              <rect
                x="13"
                y="21"
                width="81"
                height="69"
                rx="6"
                fill="#232e3b"
                stroke="#6681a6"
                stroke-width="1.4"
              />
              <rect x="19" y="27" width="69" height="51" rx="2" fill="url(#dark)" />
              <path fill="#283e59" d="M19 76V63L38 45 78 78Z" />
            </g>
            <g transform="rotate(16 108 71)">
              <rect
                x="74"
                y="21"
                width="80"
                height="69"
                rx="6"
                fill="#292f25"
                stroke="#859e85"
                stroke-width="1.4"
              />
              <rect x="80" y="27" width="68" height="51" rx="2" fill="#91a589" />
              <path fill="#465c53" d="M90 78L134 42 148 65V78Z" />
            </g>
            <rect
              x="37"
              y="29"
              width="94"
              height="73"
              rx="6"
              fill="#292727"
              stroke="#dfbf8a"
              stroke-width="1.5"
            />
            <rect x="43" y="35" width="82" height="53" rx="2" fill="url(#sky)" />
            <circle cx="99" cy="51" r="8" fill="#ffe7b0" />
            <path d="M43 69L58 58 80 75 101 63 125 78V88H43Z" fill="#ab6653" />
            <path d="M43 80L71 60 97 77 109 72 125 80V88H43Z" fill="#4a4340" />
            <path d="M43 84L63 74 79 79 102 67 125 79V88H43Z" fill="#292e33" />
          </svg>
          <strong>拖入照片，开始拼图</strong>
          <p>
            至少选择 {{ minPhotos }} 张照片，推荐 {{ recommendedPhotos }} 张及以上，<span
              >冷暖色调越丰富，渐变越明显。</span
            >
          </p>
          <p v-if="!pendingGrid">当前网格可容纳 {{ l.cols * l.rows }} 张照片</p>
          <button class="primary" @click="$emit('add')"><Plus />选择照片</button>
          <small>JPG　/　PNG　/　WebP</small>
          <button v-if="ui.page === 'import'" class="open-pack" @click="$emit('open')">
            打开已有工程
          </button>
        </div>
      </div>
    </template>
    <template v-else>
      <div
        class="sheet"
        :class="[view.tool, { locked: activeCell?.locked }]"
        :style="style"
        @pointerdown="pointer"
        @pointermove="move"
        @pointerup="up"
        @pointercancel="
          () => {
            drag = undefined
            target = -1
          }
        "
        @dblclick="!ui.clean && view.tool === 'select' && hit($event) >= 0 && editCell(hit($event))"
      >
        <canvas ref="board" aria-label="拼图画布"></canvas>
        <template v-if="!ui.clean">
          <template v-for="(cell, i) in cells" :key="cell.id"
            ><span
              v-if="ui.grid || i === ui.selected || i === target || cell.locked"
              class="frame"
              :class="{ picked: i === ui.selected || i === target, outlined: ui.grid }"
              :style="pos(i)"
              ><Lock v-if="cell.locked" /></span
          ></template>
        </template>
      </div>
      <template v-if="!ui.clean">
        <div class="row info" :style="{ width: Math.max(width, Math.min(470, W - 106)) + 'px' }">
          <Grid3x3 />{{ l.cols }} × {{ l.rows }} <i class="bar" />{{ l.width }} × {{ l.height }} px
          <span class="grow" /><button @click="ui.clean = true"><Eye />预览</button
          ><button title="隐藏面板" @click="ui.clean = true"><Maximize /></button>
        </div>
        <div class="rail">
          <button
            v-for="tool in tools"
            :key="tool.name"
            :title="tool.text"
            :aria-pressed="view.tool === tool.name"
            :class="{ on: view.tool === tool.name }"
            @click="view.tool = tool.name"
          >
            <component :is="tool.icon" />
          </button>
        </div>
        <div class="row board-actions" v-if="activeCell">
          <span
            >第 {{ Math.floor(ui.selected / l.cols) + 1 }} 行 · 第
            {{ (ui.selected % l.cols) + 1 }} 列</span
          >
          <button @click="editCell(ui.selected)"><Crop />取景</button
          ><button @click="lock">
            <LockOpen v-if="activeCell.locked" /><Lock v-else />{{ activeCell.locked ? '解锁' : '锁定' }}
          </button>
          <button @click="$emit('replace')"><Replace />替换</button>
          <button title="移出照片" @click="removeSelected"><Trash2 /></button>
        </div>
        <div v-else-if="!ui.strip && ui.page !== 'arrange'" class="row tips">
          <MousePointer2 />点击选择照片<i class="bar" />拖动交换位置<i class="bar" />双击调整取景
        </div>
        <div v-else class="row board-zoom">
          <slot />
          <template v-if="ui.strip">
            <button aria-label="缩小" @click="zoom(0.8)"><Minus /></button
            ><button @click="resetView">
              {{ view.zoom === 1 ? '适应窗口' : Math.round(view.zoom * 100) + '%' }}</button
            ><button aria-label="放大" @click="zoom(1.25)"><Plus /></button><i class="bar" /><button
              title="全屏预览"
              @click="ui.clean = true"
            >
              <Maximize />
            </button>
          </template>
        </div>
        <button v-if="!ui.side" title="展开面板" class="restore" @click="ui.side = true">
          <PanelRight />
        </button>
      </template>
      <button v-else class="exit" @click="ui.clean = false">退出预览　Esc</button>
    </template>
  </main>
</template>
