<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  PanelRightClose,
  RotateCcw,
  Link2,
  Unlink2,
  Image as ImageIcon,
  CircleCheck,
  SlidersHorizontal,
  FolderOpen,
  Lock,
  ArrowRight,
  Shuffle,
  ArrowLeftRight,
  ArrowDown,
  ArrowDownRight,
  ArrowUpRight,
} from '@lucide/vue'
import {
  project as p,
  layout as l,
  cells,
  ui,
  capacity,
  missing,
  unused,
  pendingGrid,
  selectPlan,
  regenerate,
  change,
  resetView,
  switchPage,
} from './editor'
import { defaults } from './geometry.mjs'
import type { Layout } from './photos'
import NumberBox from './NumberBox.vue'
const emit = defineEmits(['open', 'add', 'live', 'endLive'])
const ratios = ['1:1', '4:5', '3:2', '16:9', '自定义']
const directions = [
  { id: 'right', label: '从左向右', icon: ArrowRight },
  { id: 'down', label: '从上向下', icon: ArrowDown },
  { id: 'diagonal', label: '左上 → 右下', icon: ArrowDownRight },
  { id: 'up', label: '左下 → 右上', icon: ArrowUpRight },
] as const
const options = [
  ['keepLocks', '保持已锁定照片的位置'],
  ['keepCrop', '保留照片取景'],
] as const
const colors = ['#000000', '#373736', '#bfbdb6', '#ffffff']
const linked = ref(true),
  custom = ref(false)
const shape = computed(
  () =>
    ratios.find((s) => {
      const [w, h] = s.split(':').map(Number)
      return l.value.width * h === l.value.height * w
    }) || '自定义',
)
function patch(values: Partial<Layout>) {
  change((copy) => {
    Object.assign(copy.layout, values)
  })
  if (values.width || values.height) resetView()
}
function size(axis: 'width' | 'height', n: number) {
  const other = axis === 'width' ? 'height' : 'width'
  const v: Partial<Layout> = { [axis]: n }
  if (linked.value) v[other] = Math.round((l.value[other] * n) / l.value[axis])
  patch(v)
}
function ratio(s: string) {
  custom.value = s === '自定义'
  linked.value = !custom.value
  if (custom.value) return
  const [w, h] = s.split(':').map(Number)
  const k = Math.round(Math.max(l.value.width, l.value.height) / Math.max(w, h))
  patch({ width: w * k, height: h * k })
}
function grid(axis: 'cols' | 'rows', n: number) {
  change((copy) => {
    copy.manualGrid = true
    copy.layout[axis] = n
  })
}
function restoreAutoGrid() {
  change((copy) => {
    copy.manualGrid = false
  })
}
const gap = ref(0),
  margin = ref(0)
watch(
  l,
  () => {
    gap.value = l.value.gap
    margin.value = l.value.margin
  },
  { immediate: true },
)
function space(key: 'gap' | 'margin', n: number) {
  emit('endLive')
  patch({ [key]: n })
  gap.value = l.value.gap
  margin.value = l.value.margin
}
const original = computed(() => p.value.active === 'original')
</script>
<template>
  <aside v-if="ui.side" class="inspector">
    <div class="panel-title">
      {{ ui.page === 'canvas' ? '画布设置' : '色彩排列'
      }}<button title="收起面板" @click="ui.side = false"><PanelRightClose /></button>
    </div>
    <template v-if="ui.page === 'canvas'">
      <section>
        <h3>
          画布比例<button
            title="恢复默认尺寸"
            @click="
              () => {
                custom = false
                linked = true
                patch({ width: defaults.width, height: defaults.height })
              }
            "
          >
            <RotateCcw />
          </button>
        </h3>
        <div class="ratios row">
          <button
            v-for="(item, i) in ratios"
            :key="item"
            :class="{ on: (custom ? '自定义' : shape) === item }"
            @click="ratio(item)"
          >
            <SlidersHorizontal v-if="i === 4" /><i
              v-else
              :style="{ width: [18, 15, 26, 30][i] + 'px' }"
            />{{ item }}
          </button>
        </div>
        <div class="row sizes">
          <NumberBox
            label="画布宽度"
            :value="l.width"
            :max="12000"
            unit="px"
            @set="size('width', $event)"
          /><button aria-label="锁定画布比例" :aria-pressed="linked" @click="linked = !linked">
            <Link2 v-if="linked" /><Unlink2 v-else /></button
          ><NumberBox
            label="画布高度"
            :value="l.height"
            :max="12000"
            unit="px"
            @set="size('height', $event)"
          />
        </div>
      </section>
      <section>
        <h3>
          网格布局<small v-if="!p.manualGrid">自动布局</small>
          <button v-else class="preset" @click="restoreAutoGrid">恢复自动布局</button>
        </h3>
        <div class="row dims">
          <div>
            列数<NumberBox
              label="列数"
              :auto="pendingGrid"
              :value="l.cols"
              @set="grid('cols', $event)"
            />
          </div>
          ×
          <div>
            行数<NumberBox
              label="行数"
              :auto="pendingGrid"
              :value="l.rows"
              @set="grid('rows', $event)"
            />
          </div>
        </div>
        <div class="row hint" aria-live="polite" :class="{ accent: capacity === cells.length }">
          <CircleCheck v-if="capacity === cells.length" /><ImageIcon v-else />
          <span v-if="pendingGrid">按导入数量自动排布，也可先设置行列</span>
          <span v-else-if="unused.length"
            >共 {{ p.library.length }} 张 · 已选用 {{ cells.length }} 张 · 未使用
            {{ unused.length }} 张</span
          >
          <span v-else
            >可容纳 {{ capacity }} 张 · 已放入 {{ cells.length }} 张 · 剩余
            {{ capacity - cells.length }} 格</span
          >
        </div>
        <button
          v-if="!missing && capacity > p.library.length"
          class="layout-link"
          @click="ui.suggest = true"
        >
          查看可铺满的布局
        </button>
      </section>
      <section>
        <h3>
          间距与背景<button
            title="重置间距与背景"
            @click="patch({ gap: defaults.gap, margin: 0, bg: '#000000' })"
          >
            <RotateCcw />
          </button>
        </h3>
        <label class="range"
          >照片间距<input
            type="range"
            min="0"
            max="100"
            v-model.number="gap"
            @change="space('gap', gap)"
            @input="$emit('live', 'gap', ($event.target as HTMLInputElement).valueAsNumber)" /><NumberBox
            :value="gap"
            label="照片间距像素"
            :min="0"
            :max="100"
            unit="px"
            @set="space('gap', $event)"
        /></label>
        <label class="range"
          >外边距<input
            type="range"
            min="0"
            max="200"
            v-model.number="margin"
            @change="space('margin', margin)"
            @input="
              $emit('live', 'margin', ($event.target as HTMLInputElement).valueAsNumber)
            " /><NumberBox
            :value="margin"
            label="外边距像素"
            :min="0"
            :max="200"
            unit="px"
            @set="space('margin', $event)"
        /></label>
        <div class="row apart">
          背景颜色
          <div class="row colors">
            <button
              v-for="color in colors"
              :key="color"
              :aria-label="color"
              :style="{ background: color }"
              :class="{ on: color === l.bg }"
              @click="patch({ bg: color })"
            /><label class="wheel" title="自定义背景色"
              ><input
                type="color"
                aria-label="自定义背景色"
                :value="l.bg"
                @change="patch({ bg: ($event.target as HTMLInputElement).value })"
            /></label>
          </div>
        </div>
      </section>
      <div class="panel-bottom">
        <button v-if="cells.length && missing" class="primary" @click="$emit('add')">
          还需添加 {{ missing }} 张照片
        </button>
        <button v-else-if="cells.length" class="primary" @click="switchPage('arrange')">
          下一步 · 色彩排列<ArrowRight />
        </button>
        <template v-else
          ><div class="row center hint"><Lock />照片仅在这台设备上处理</div>
          <button class="outline" @click="$emit('open')"><FolderOpen />打开已有工程</button></template
        >
      </div>
    </template>
    <template v-else>
      <section class="modes">
        <div class="seg">
          <button :class="{ on: !original }" @click="selectPlan('strict')">规则渐变</button>
          <button :class="{ on: original }" @click="selectPlan('original')">原始顺序</button>
        </div>
      </section>
      <section v-if="!original">
        <h3>
          渐变方向<small>{{ directions.find((d) => d.id === p.direction)?.label }}</small>
        </h3>
        <div class="seg arrows">
          <button
            v-for="d in directions"
            :key="d.id"
            :title="d.label"
            :class="{ on: d.id === p.direction }"
            :aria-pressed="d.id === p.direction"
            @click="regenerate({ direction: d.id })"
          >
            <component :is="d.icon" />
          </button>
        </div>
        <div class="ramp" :class="{ reverse: p.reverse }"></div>
        <div class="row apart fine">
          {{ p.reverse ? '冷色' : '暖色'
          }}<button @click="regenerate({ reverse: !p.reverse })"><ArrowLeftRight />反转</button
          >{{ p.reverse ? '暖色' : '冷色' }}
        </div>
      </section>
      <section v-else>
        <p>按导入顺序展示照片。切回「规则渐变」可继续编辑之前的排列。</p>
      </section>
      <section>
        <h3>
          排列设置<button
            title="恢复设置"
            @click="
              () => {
                change((x) => {
                  x.keepLocks = x.keepCrop = true
                })
                ui.grid = false
              }
            "
          >
            <RotateCcw />
          </button>
        </h3>
        <button
          v-for="[key, label] in options"
          :key="key"
          class="setting"
          @click="
            change((x) => {
              x[key] = !x[key]
            })
          "
        >
          {{ label }}<i class="toggle" :class="{ on: p[key] }" />
        </button>
        <button class="setting" @click="ui.grid = !ui.grid">
          显示网格线<i class="toggle" :class="{ on: ui.grid }" />
        </button>
      </section>
      <div class="panel-bottom" :class="{ 'arrange-actions': !original }">
        <button v-if="!original" class="outline" @click="regenerate()"><Shuffle />重新排列</button>
        <button class="primary" @click="switchPage('export')">下一步 · 导出<ArrowRight /></button>
      </div>
    </template>
  </aside>
</template>
