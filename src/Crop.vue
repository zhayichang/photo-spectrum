<script setup lang="ts">
import { computed, ref, watchEffect, onMounted, onBeforeUnmount } from 'vue'
import {
  ChevronLeft,
  ChevronRight,
  Grid3x3,
  Lock,
  LockOpen,
  Crosshair,
  Replace,
  Check,
  RotateCcw,
  Minus,
  Plus,
  Move,
} from '@lucide/vue'
import { cells, draft, ui, activeCell, layout, editCell, finishCrop, lock } from './editor'
import { assets, preview } from './photos'
import { geometry, clamp } from './geometry.mjs'
defineEmits(['replace'])
const photo = computed(() => assets.get(activeCell.value.id)!)
const cell = computed(() => draft.value!)
const region = ref<HTMLElement>(),
  image = ref<HTMLCanvasElement>(),
  mini = ref<HTMLCanvasElement>()
const width = ref(1),
  height = ref(1)
const resize = new ResizeObserver(([{ contentRect: r }]) => {
  width.value = r.width
  height.value = r.height
})
onMounted(() => resize.observe(region.value!))
onBeforeUnmount(() => resize.disconnect())
const g = computed(() => geometry(layout.value))
const box = computed(() => {
  const { w, h } = g.value
  const fit = Math.min((width.value * 0.79) / w, (height.value * 0.78) / h)
  const src = photo.value.preview
  const k = Math.max(w / src.width, h / src.height) * fit * cell.value.z
  return { w: w * fit, h: h * fit, iw: src.width * k, ih: src.height * k }
})
const offset = computed(() => {
  const { w, h, iw, ih } = box.value
  return {
    width: iw + 'px',
    height: ih + 'px',
    left: (width.value - w) / 2 - (iw - w) * cell.value.x + 'px',
    top: (height.value - h) / 2 - (ih - h) * cell.value.y + 'px',
  }
})
const marker = computed(() => {
  const [x, y, w, h] = g.value.rect(ui.selected),
    l = layout.value
  return {
    left: (x / l.width) * 100 + '%',
    top: (y / l.height) * 100 + '%',
    width: (w / l.width) * 100 + '%',
    height: (h / l.height) * 100 + '%',
  }
})
watchEffect(() => {
  if (!image.value || !mini.value) return
  const c = image.value,
    src = photo.value.preview
  c.width = src.width
  c.height = src.height
  c.getContext('2d')!.drawImage(src, 0, 0)
  preview(
    mini.value,
    cells.value.map((c, i) => (i === ui.selected ? cell.value : c)),
    layout.value,
    590,
  )
})
function center() {
  cell.value.x = 0.5
  cell.value.y = 0.5
}
function zoom(z: number, e?: WheelEvent) {
  const { w, h, iw, ih } = box.value
  const b = region.value!.getBoundingClientRect()
  const fx = e ? clamp(e.clientX - b.left - (b.width - w) / 2, 0, w) : w / 2
  const fy = e ? clamp(e.clientY - b.top - (b.height - h) / 2, 0, h) : h / 2
  const next = clamp(z, 1, 5),
    k = next / cell.value.z
  if (iw * k - w > 0.01)
    cell.value.x = clamp(((fx + (iw - w) * cell.value.x) * k - fx) / (iw * k - w), 0, 1)
  if (ih * k - h > 0.01)
    cell.value.y = clamp(((fy + (ih - h) * cell.value.y) * k - fy) / (ih * k - h), 0, 1)
  cell.value.z = next
}
let drag: { x: number; y: number; sx: number; sy: number } | undefined
function down(e: PointerEvent) {
  region.value!.setPointerCapture(e.pointerId)
  drag = { x: e.clientX, y: e.clientY, sx: cell.value.x, sy: cell.value.y }
}
function move(e: PointerEvent) {
  if (!drag) return
  const { w, h, iw, ih } = box.value
  if (iw - w > 0.01) cell.value.x = clamp(drag.sx - (e.clientX - drag.x) / (iw - w), 0, 1)
  if (ih - h > 0.01) cell.value.y = clamp(drag.sy - (e.clientY - drag.y) / (ih - h), 0, 1)
}
</script>
<template>
  <main class="workspace crop-view">
    <div class="row cropnav">
      <button :disabled="!ui.selected" @click="editCell(ui.selected - 1)"><ChevronLeft /></button
      >{{ ui.selected + 1 }} / {{ cells.length
      }}<button :disabled="ui.selected === cells.length - 1" @click="editCell(ui.selected + 1)">
        <ChevronRight /></button
      ><i class="bar" /><span>{{ photo.file.name }}</span>
      <div class="grow" />
      <button :class="{ accent: ui.guide }" @click="ui.guide = !ui.guide"><Grid3x3 />三分线</button>
    </div>
    <div
      class="cropzone"
      ref="region"
      @pointerdown="down"
      @pointerup="drag = undefined"
      @pointercancel="drag = undefined"
      @pointermove="move"
      @dblclick="center"
      @wheel.prevent="zoom(cell.z * Math.exp(-$event.deltaY * 0.0015), $event)"
    >
      <canvas :style="offset" ref="image"></canvas>
      <div
        class="cropbox"
        :class="{ guide: ui.guide }"
        :style="{ width: box.w + 'px', height: box.h + 'px' }"
      >
        <b v-for="i in 4" :key="i" />
      </div>
    </div>
    <div class="row tips"><Move />拖动调整位置<i class="bar" />滚轮缩放<i class="bar" />双击居中</div>
  </main>
  <aside class="inspector">
    <div class="panel-title">
      单张取景<button
        title="重置取景"
        @click="() => {
          center()
          cell.z = 1
        }"
      >
        <RotateCcw />
      </button>
    </div>
    <section class="navigation">
      <div class="mini" :style="{ width: 'min(100%, ' + (layout.width / layout.height) * 31 + 'vh)' }">
        <canvas ref="mini" /><i :style="marker" />
      </div>
      <div class="row apart fine">
        第 {{ Math.floor(ui.selected / layout.cols) + 1 }} 行 · 第
        {{ (ui.selected % layout.cols) + 1 }} 列<button @click="lock">
          <LockOpen v-if="cell.locked" /><Lock v-else />{{ cell.locked ? '解锁位置' : '锁定位置' }}
        </button>
      </div>
    </section>
    <section>
      <h3>
        缩放比例<small>{{ Math.round(g.w) }} × {{ Math.round(g.h) }} px</small>
      </h3>
      <div class="row range">
        <button @click="zoom(cell.z - 0.1)"><Minus /></button
        ><input
          type="range"
          aria-label="取景缩放"
          min="1"
          max="5"
          step=".01"
          :value="cell.z"
          @input="zoom(($event.target as HTMLInputElement).valueAsNumber)"
        /><button @click="zoom(cell.z + 0.1)"><Plus /></button
        ><output>{{ Math.round(cell.z * 100) }}%</output>
      </div>
      <div class="row">
        <button class="outline" @click="center"><Crosshair />居中</button
        ><button class="outline" @click="$emit('replace')"><Replace />替换照片</button>
      </div>
    </section>
    <div class="row apart cropfinish">
      <button @click="finishCrop(false)">取消</button
      ><button class="primary" @click="finishCrop(true)"><Check />完成取景</button>
    </div>
  </aside>
</template>
