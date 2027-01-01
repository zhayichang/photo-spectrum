<script setup lang="ts">
import { Plus, Minus } from '@lucide/vue'
const props = withDefaults(
  defineProps<{
    value: number
    label: string
    min?: number
    max?: number
    unit?: string
    auto?: boolean
  }>(),
  { min: 1, max: 400 },
)
const emit = defineEmits<{ set: [value: number] }>()
function update(el: HTMLInputElement) {
  const n = el.valueAsNumber
  el.value = props.auto ? '' : String(props.value)
  if (Number.isInteger(n) && n >= props.min && n <= props.max) emit('set', n)
  else {
    el.setCustomValidity('请输入 ' + props.min + ' 至 ' + props.max + ' 的整数')
    el.reportValidity()
    el.setCustomValidity('')
  }
}
</script>
<template>
  <div class="field number">
    <button
      v-if="!unit"
      :aria-label="'减少' + label"
      :disabled="value <= min"
      @click="emit('set', value - 1)"
    >
      <Minus />
    </button>
    <input
      type="number"
      :aria-label="label"
      :min
      :max
      :placeholder="auto ? '自动' : undefined"
      :value="auto ? '' : value"
      @keydown.enter="($event.target as HTMLInputElement).blur()"
      @change="update($event.target as HTMLInputElement)"
    />
    <span v-if="unit">{{ unit }}</span>
    <button
      v-else
      :aria-label="'增加' + label"
      :disabled="value >= max"
      @click="emit('set', auto ? min : value + 1)"
    >
      <Plus />
    </button>
  </div>
</template>
