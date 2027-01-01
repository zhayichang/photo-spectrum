<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowRight, Check, Plus, Trash2, X } from '@lucide/vue'
import { assets } from './photos'
import { minPhotos, recommendedPhotos } from './geometry.mjs'
import { project, missing, removeImported, switchPage } from './editor'
import ColorSpectrum from './ColorSpectrum.vue'

defineEmits(['add'])
const photos = computed(() => project.value.library.map(({ id }) => ({ id, asset: assets.get(id)! })))
const gallery = ref<HTMLElement>()
const highlight = ref(-1)
const selected = ref(new Set<number>())
let anchor = -1

function clear() {
  selected.value.clear()
  anchor = -1
}
watch(project, () => {
  clear()
  highlight.value = -1
})
function select(index: number, e: MouseEvent) {
  const ids = selected.value
  const id = photos.value[index].id
  const multi = e.metaKey || e.ctrlKey
  if (e.shiftKey && anchor >= 0) {
    if (!multi) ids.clear()
    for (let i = Math.min(anchor, index); i <= Math.max(anchor, index); i++) ids.add(photos.value[i].id)
    return
  }
  anchor = index
  if (multi && ids.has(id)) ids.delete(id)
  else {
    if (!multi) ids.clear()
    ids.add(id)
  }
}
function removeSelection() {
  if (selected.value.size) removeImported(selected.value)
}
function reveal(index: number) {
  highlight.value = index
  if (index >= 0) gallery.value!.children[index].scrollIntoView({ block: 'nearest' })
}
defineExpose({ clear, removeSelection })
</script>

<template>
  <main class="library">
    <div class="row">
      <h3>导入照片</h3>
      <small>已导入 {{ photos.length }} 张照片</small>
      <template v-if="selected.size">
        <button class="remove-batch" @click="removeSelection">
          <Trash2 />移除 {{ selected.size }} 张
        </button>
        <button class="fine" @click="clear">取消选择</button>
      </template>
      <small v-else class="select-hint">⌘ / Ctrl 多选 · Shift 连选 · Delete 移除</small>
      <div class="grow" />
      <button :class="missing ? 'primary' : 'outline'" @click="$emit('add')"><Plus />添加照片</button>
      <button v-if="!missing" class="primary" @click="switchPage('canvas')">
        下一步 · 画布<ArrowRight />
      </button>
    </div>
    <div v-if="missing" class="minimum" role="alert">
      <strong>还需添加 {{ missing }} 张照片</strong>
      至少导入 {{ minPhotos }} 张才能开始拼图，推荐 {{ recommendedPhotos }} 张及以上。
    </div>
    <ColorSpectrum :highlight @hover="reveal" />
    <div ref="gallery" class="gallery" @click.self="clear">
      <figure
        v-for="({ id, asset }, i) in photos"
        :key="id"
        :title="asset.file.name"
        :class="{ highlight: highlight === i }"
        @mouseenter="highlight = i"
        @mouseleave="highlight = -1"
      >
        <button class="photo" :aria-pressed="selected.has(id)" @click="select(i, $event)">
          <img :src="asset.thumb" :alt="asset.file.name" loading="lazy" draggable="false" />
          <Check v-if="selected.has(id)" />
        </button>
        <button
          class="remove-one"
          :aria-label="'移除 ' + asset.file.name"
          title="从作品中移除"
          @click="removeImported(new Set([id]))"
        >
          <X />
        </button>
        <figcaption @click="select(i, $event)">{{ asset.file.name }}</figcaption>
      </figure>
    </div>
  </main>
</template>
