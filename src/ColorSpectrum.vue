<script setup lang="ts">
import { computed } from 'vue'
import { analyzeSpectrum } from './arrange.mjs'
import { project } from './editor'
import { assets } from './photos'

defineProps<{ highlight?: number }>()
defineEmits<{ hover: [index: number] }>()
const photos = computed(() => project.value.library.map(({ id }) => assets.get(id)!))
const spectrum = computed(() => analyzeSpectrum(photos.value.map((photo) => photo.color)))
</script>

<template>
  <div class="spectrum" role="group" aria-label="全部导入照片的色彩分析">
    <span>素材色谱</span>
    <div class="swatches" aria-hidden="true" @mouseleave="$emit('hover', -1)">
      <i
        v-for="s in spectrum.swatches"
        :key="s.index"
        :class="{ highlight: highlight === s.index }"
        @mouseenter="$emit('hover', s.index)"
        :title="photos[s.index].file.name"
        :style="{ backgroundColor: s.color }"
      ></i>
    </div>
    <div class="spectrum-note" role="status" :title="spectrum.tip">
      <b>{{ spectrum.label }}</b>{{ spectrum.tip }}
    </div>
  </div>
</template>
