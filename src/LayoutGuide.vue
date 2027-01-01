<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Check, X } from '@lucide/vue'
import { capacity, cells, change, layout, message, project, ui } from './editor'
import { gridSuggestions, maxSquareSide, recommendedPhotos } from './geometry.mjs'
import { generate } from './photos'

const emit = defineEmits(['add'])
const dialog = ref<HTMLDialogElement>()
const total = project.value.library.length
const blanks = capacity.value - total
const locked = project.value.keepLocks ? cells.value.filter((c) => c.locked).length : 0
const choices = gridSuggestions(total, layout.value, locked, project.value.manualGrid)
const selected = ref(0)
const choice = computed(() => choices[selected.value])
const needsSpace = computed(
  () => choice.value.cols === choice.value.rows && choice.value.cols > maxSquareSide(layout.value),
)
onMounted(() => dialog.value!.showModal())

function apply() {
  const { cols, rows, count } = choice.value
  ui.suggest = false
  change((copy) => {
    copy.manualGrid = true
    Object.assign(copy.layout, { cols, rows })
    if (count === total) generate(copy)
  }, true)
  if (ui.error) return
  if (count > total) {
    message('已保留现有照片，再添加 ' + (count - total) + ' 张即可铺满')
    emit('add')
  }
}
</script>

<template>
  <dialog
    ref="dialog"
    class="layout-guide"
    aria-labelledby="guide-title"
    @cancel.prevent="ui.suggest = false"
    @dragover.prevent
    @drop.prevent
  >
    <div class="row apart">
      <h2 id="guide-title">选择拼图布局</h2>
      <button aria-label="关闭并保留当前布局" @click="ui.suggest = false"><X /></button>
    </div>
    <p>
      已导入 <b>{{ total }} 张</b>照片，全部放入后还剩
      <b>{{ blanks }} 格</b>。选择下方布局铺满画布，或保留空格。
    </p>
    <p v-if="total < recommendedPhotos">
      建议使用 {{ recommendedPhotos }} 张以上、色彩丰富的照片，让渐变更自然。
    </p>
    <div class="layout-options">
      <button
        v-for="(g, i) in choices"
        :key="g.cols + 'x' + g.rows"
        :aria-pressed="selected === i"
        @click="selected = i"
      >
        <i
          aria-hidden="true"
          :style="{ '--cols': g.cols, '--rows': g.rows, aspectRatio: layout.width / layout.height }"
        ></i>
        <span>
          <strong>{{ g.cols }} × {{ g.rows }}<em v-if="i === 0">推荐</em></strong>
          <small
            >{{ g.count }} 张 ·
            {{
              g.count < total
                ? '少用 ' + (total - g.count) + ' 张'
                : g.count > total
                  ? '再加 ' + (g.count - total) + ' 张'
                  : '全部使用'
            }}</small
          >
        </span>
        <Check v-if="selected === i" />
      </button>
    </div>
    <p v-if="needsSpace">画布空间不足，请先减小照片间距或外边距，或增大画布再使用方阵。</p>
    <p v-else-if="choice && choice.count < total">
      按色彩和明暗自动选片。未选中的照片会保留在素材栏，可随时替换。
    </p>
    <p v-else-if="choice && choice.count > total">已导入的照片会全部保留，补齐后将自动排列。</p>
    <div class="row apart">
      <button @click="ui.suggest = false">保留空格，继续拼图</button>
      <button v-if="choice" class="primary" :disabled="needsSpace" @click="apply">
        {{
          choice.count < total
            ? '智能筛选 ' + choice.count + ' 张'
            : choice.count > total
              ? '再添加 ' + (choice.count - total) + ' 张'
              : '使用全部 ' + total + ' 张'
        }}
      </button>
      <button
        v-else
        class="primary"
        @click="
          () => {
            ui.suggest = false
            emit('add')
          }
        "
      >
        继续添加照片
      </button>
    </div>
  </dialog>
</template>
