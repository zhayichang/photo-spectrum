<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue'
import {
  Move,
  Undo2,
  Redo2,
  Download,
  Save,
  Eye,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  LayoutPanelLeft,
  Palette,
  Film,
  Plus,
  Minus,
  X,
  Maximize,
  ChevronRight,
  ChevronLeft,
  FolderOpen,
  FilePlus2,
  Keyboard,
  Lock,
  PenLine,
  FileDown,
  History,
} from '@lucide/vue'
import { assets, type Layout } from './photos'
import {
  ui,
  view,
  project as p,
  cells,
  missing,
  activeCell,
  unused,
  useUnused,
  change,
  back,
  forward,
  historyStep,
  selectPlan,
  resetView,
  editCell,
  finishCrop,
  switchPage,
  importPhotos,
  saveProject,
  openProject,
  newProject,
  unsaved,
} from './editor'
import Settings from './Settings.vue'
import Board from './Board.vue'
import Crop from './Crop.vue'
import Export from './Export.vue'
import LayoutGuide from './LayoutGuide.vue'
import ColorSpectrum from './ColorSpectrum.vue'
import ImportLibrary from './ImportLibrary.vue'
const modes = [
  { key: 'import', name: '导入', icon: ImagePlus },
  { key: 'canvas', name: '画布', icon: LayoutPanelLeft },
  { key: 'arrange', name: '排列', icon: Palette },
  { key: 'export', name: '导出', icon: Download },
]
const file = ref<HTMLInputElement>(),
  single = ref<HTMLInputElement>(),
  pack = ref<HTMLInputElement>(),
  film = ref<HTMLElement>(),
  board = ref<InstanceType<typeof Board>>()
const live = ref<Partial<Layout>>({})
const importer = ref<InstanceType<typeof ImportLibrary>>()
const loaded = computed(() => p.value.library.length > 0)
const needsCanvas = computed(() => p.value.pendingLayout || !!missing.value)
const crop = computed(() => ui.page === 'crop'),
  output = computed(() => ui.page === 'export')
const importing = computed(() => ui.page === 'import')
const currentStep = computed(() => (crop.value ? ui.cropFrom : ui.page))
const canReplace = computed(() => activeCell.value && !activeCell.value.locked)
const seenTips = ref(new Set<string>())
const tip = computed(() => {
  if (ui.clean || ui.busy || ui.help || ui.suggest || ui.error || ui.message) return
  if (ui.page !== 'arrange' && ui.page !== 'canvas') return
  if (ui.page === 'arrange' && !activeCell.value && !seenTips.value.has('move')) return 'move'
  if (
    ui.strip &&
    unused.value.length &&
    ui.sort !== 'unused' &&
    !activeCell.value?.locked &&
    !seenTips.value.has('replace')
  )
    return 'replace'
})
watch(tip, (name, previous, onCleanup) => {
  if (previous) seenTips.value.add(previous)
  if (!name) return
  const key = 'photo-spectrum:tip:' + name
  try {
    if (localStorage.getItem(key)) {
      seenTips.value.add(name)
      return
    }
    localStorage.setItem(key, '1')
  } catch (error) {
    console.warn('无法保存操作提示状态，本次打开期间不再重复提示', error)
  }
  const timer = window.setTimeout(() => seenTips.value.add(name), 8000)
  onCleanup(() => clearTimeout(timer))
})
const library = computed(() => {
  const slots = new Map(cells.value.map((c, i) => [c.id, i]))
  return p.value.library.map(({ id }) => ({ id, i: slots.get(id) ?? -1, asset: assets.get(id)! }))
})
const thumbnails = computed(() => {
  if (ui.sort === 'unused' && unused.value.length) return library.value.filter((a) => a.i < 0)
  if (ui.sort === 'import') return library.value
  return library.value.slice().sort((a, b) => (a.i < 0 ? Infinity : a.i) - (b.i < 0 ? Infinity : b.i))
})
watch(
  () => unused.value.length,
  (n) => {
    if (!n && ui.sort === 'unused') ui.sort = 'canvas'
  },
)
watch(
  () => ui.sort,
  () => film.value?.scrollTo(0, 0),
)
watch(
  () => ui.selected,
  async () => {
    await nextTick()
    film.value?.querySelector('.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  },
)
function selected(e: Event, mode: string) {
  const el = e.target as HTMLInputElement
  const files = Array.from(el.files || [])
  el.value = ''
  if (!files.length) return
  if (mode === 'open') openProject(files[0])
  else importPhotos(files, mode === 'replace')
}
function drop(e: DragEvent) {
  ui.drag = false
  if (!e.dataTransfer || ui.busy || output.value) return
  const files = Array.from(e.dataTransfer.files)
  if (!files.length) return
  if (files.length === 1 && files[0].name.endsWith('.spectrum')) openProject(files[0])
  else if (crop.value) ui.error = '请先完成取景，或点击「替换照片」。'
  else importPhotos(files)
}
function rename() {
  const title = prompt('作品名称', p.value.name)?.trim()
  if (title)
    change((x) => {
      x.name = title.slice(0, 80)
    })
}
function filmSelect(i: number) {
  if (crop.value) editCell(i)
  else {
    ui.selected = i
    resetView()
  }
}
function goBack() {
  if (output.value) switchPage('arrange')
  else if (crop.value) finishCrop(false)
  else if (ui.clean) ui.clean = false
  else ui.selected = -1
}
window.addEventListener('keydown', (e) => {
  if (ui.busy || ui.suggest) return
  if (e.key === 'Escape') {
    if (ui.error || ui.menu || ui.help) {
      ui.menu = ui.help = false
      ui.error = ''
      return
    }
    if (importer.value) importer.value.clear()
    else goBack()
    return
  }
  if ((e.target as Element)?.matches('input,select,textarea')) return
  const cmd = e.metaKey || e.ctrlKey
  if (cmd && e.key.toLowerCase() === 's' && loaded.value) {
    e.preventDefault()
    saveProject(e.shiftKey)
    return
  }
  if (output.value) return
  if (crop.value) {
    if (e.key === 'Enter') finishCrop(true)
    const i = ui.selected + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0)
    if (i !== ui.selected && cells.value[i]) editCell(i)
    return
  }
  if (cmd && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    historyStep(e.shiftKey)
  }
  if (!loaded.value || ui.help || ui.menu) return
  if (importing.value) {
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      if (!e.repeat) importer.value?.removeSelection()
    }
    return
  }
  if (e.key === 'Tab' && !(e.target as Element)?.closest('button')) {
    e.preventDefault()
    ui.clean = !ui.clean
  }
  if (e.key === 'Enter' && activeCell.value && !(e.target as Element)?.closest('button'))
    editCell(ui.selected)
})
window.addEventListener('beforeunload', (e) => {
  if (unsaved.value) {
    e.preventDefault()
    e.returnValue = true
  }
})
</script>
<template>
  <div
    class="app"
    :inert="!!ui.busy"
    :class="{ clean: ui.clean, output, cropping: crop }"
    @dragover.prevent="ui.drag = !output"
    @dragleave="!$event.relatedTarget && (ui.drag = false)"
    @drop.prevent="drop"
    @click="ui.menu = false"
  >
    <input
      hidden
      ref="file"
      type="file"
      accept="image/jpeg,image/png,image/webp"
      multiple
      @change="selected($event, 'add')"
    />
    <input
      hidden
      ref="single"
      type="file"
      accept="image/jpeg,image/png,image/webp"
      @change="selected($event, 'replace')"
    />
    <input hidden ref="pack" type="file" accept=".spectrum" @change="selected($event, 'open')" />
    <header v-if="!ui.clean">
      <div class="brand">
        <div class="mark"><i /><i /><i /><i /><i /></div>
        四季光谱
      </div>
      <i class="bar" />
      <div class="project">
        <button class="name" @click.stop="ui.menu = !ui.menu">
          <span>{{ p.name }}</span><i v-if="unsaved" title="尚未保存" /><ChevronDown v-if="!output" />
        </button>
        <div class="popup" v-if="ui.menu && !output">
          <button @click="newProject"><FilePlus2 />新建作品</button>
          <button @click="rename"><PenLine />重命名</button>
          <button @click="pack?.click()"><FolderOpen />打开工程文件</button>
          <button @click="openProject()"><History />恢复本地草稿</button>
          <hr />
          <button :disabled="!loaded" @click="saveProject(false)">
            <Save />保存本地草稿<small>⌘ S</small>
          </button>
          <button :disabled="!loaded" @click="saveProject(true)"><FileDown />下载工程（含原图）</button>
          <button
            :disabled="needsCanvas || crop"
            @click="
              () => {
                selectPlan('original')
                switchPage('arrange')
              }
            "
          >
            <Undo2 />切回原始顺序
          </button>
        </div>
      </div>
      <nav class="pages row" aria-label="拼图步骤">
        <template v-for="(m, i) in modes" :key="m.key">
          <ChevronRight v-if="i" class="step-arrow" />
          <button
            :class="{ on: m.key === currentStep }"
            :aria-current="m.key === currentStep ? 'step' : undefined"
            :disabled="(i > 1 && needsCanvas) || (i === 1 && p.pendingLayout && !!missing)"
            :title="
              missing && i > 1
                ? '还需添加 ' + missing + ' 张照片'
                : i > 1 && p.pendingLayout
                  ? '请先进入画布'
                  : m.name
            "
            @click="switchPage(m.key)"
          >
            <component :is="m.icon" />{{ m.name }}
          </button>
        </template>
      </nav>
      <div class="row actions">
        <button title="撤销 ⌘Z" :disabled="!back.length || crop || output" @click="historyStep()">
          <Undo2 /></button
        ><button
          title="重做 ⇧⌘Z"
          :disabled="!forward.length || crop || output"
          @click="historyStep(true)"
        >
          <Redo2 /></button
        ><i class="bar" />
        <button title="预览" :disabled="!loaded || crop || importing || output" @click="ui.clean = true">
          <Eye /></button
        ><button title="保存本地草稿" :disabled="!loaded" @click="saveProject(false)"><Save /></button>
      </div>
    </header>
    <div class="middle">
      <Export v-if="output" />
      <Crop v-else-if="crop" @replace="single?.click()" />
      <ImportLibrary v-else-if="importing && loaded" ref="importer" @add="file?.click()" />
      <template v-else
        ><Board
          ref="board"
          :live
          @add="file?.click()"
          @replace="single?.click()"
          @open="pack?.click()"
        >
          <div v-if="tip === 'move'" class="row edit-tip" role="status">
            <Move />拖动照片交换位置<i class="bar" />双击调整取景
            <button aria-label="关闭排列提示" @click="seenTips.add('move')"><X /></button>
          </div>
        </Board>
        <Settings
          v-if="!ui.clean && !importing"
          @add="file?.click()"
          @open="pack?.click()"
          @live="(key, value) => (live = { [key]: value })"
          @end-live="live = {}"
      /></template>
    </div>
    <footer v-if="!output && !ui.clean && !importing">
      <div class="row bottom">
        <button class="strip-toggle" :disabled="!loaded" @click="ui.strip = !ui.strip">
          <Film />素材 <small>{{ p.library.length }}</small><ChevronDown v-if="ui.strip" /><ChevronUp
            v-else
          />
        </button>
        <template v-if="ui.strip && loaded"
          ><i class="bar" /><select aria-label="素材排序" v-model="ui.sort">
            <option value="canvas">按画布顺序</option>
            <option value="import">按导入顺序</option>
            <option v-if="unused.length" value="unused">未使用（{{ unused.length }}）</option>
          </select>
          <button
            v-if="unused.length && ui.sort !== 'unused'"
            :class="{ 'replace-ready': canReplace }"
            @click="ui.sort = 'unused'"
          >
            {{
              canReplace
                ? '从 ' + unused.length + ' 张未使用照片中替换'
                : '未使用 ' + unused.length + ' 张'
            }}
          </button>
          <div v-if="tip === 'replace'" class="row edit-tip replace-tip" role="status">
            {{
              canReplace
                ? '点击未使用的照片即可替换当前照片'
                : '选中画布上的照片，再点击未使用的照片即可替换'
            }}
            <button aria-label="关闭替换提示" @click="seenTips.add('replace')"><X /></button>
          </div>
          <small v-if="ui.sort === 'unused'">{{
            activeCell?.locked
              ? '请先解锁选中的照片'
              : canReplace
                ? '点击未使用的照片替换当前选中项'
                : '先在画布选中一张，再点击下方照片替换'
          }}</small>
        </template>
        <ColorSpectrum v-if="ui.strip && loaded && !crop && ui.sort !== 'unused'" />
        <div v-else class="grow" />
        <div class="row centerbar" v-if="loaded && !ui.strip && !crop">
          <button title="缩小" @click="board?.zoom(0.8)"><Minus /></button
          ><button @click="resetView">
            {{ view.zoom === 1 ? '适应窗口' : Math.round(view.zoom * 100) + '%' }}</button
          ><button title="放大" @click="board?.zoom(1.25)"><Plus /></button><i class="bar" /><button
            title="预览"
            @click="ui.clean = true"
          >
            <Maximize />
          </button>
        </div>
        <button v-if="loaded && !crop" @click="file?.click()"><Plus />添加照片</button
        ><i v-if="loaded" class="bar" />
        <button title="快捷键" @click="ui.help = true">
          <Keyboard /><span v-if="!loaded">快捷键</span>
        </button>
      </div>
      <div v-if="ui.strip && loaded" class="row filmrow">
        <button title="上一组" @click="film?.scrollBy({ left: -560, behavior: 'smooth' })">
          <ChevronLeft />
        </button>
        <div
          class="film"
          ref="film"
          @wheel.prevent="film?.scrollBy({ left: $event.deltaY + $event.deltaX })"
        >
          <button
            v-for="a in thumbnails"
            :key="a.id"
            :class="{ on: a.i >= 0 && ui.selected === a.i, spare: a.i < 0 }"
            :title="a.asset.file.name"
            @click="a.i < 0 ? useUnused(a.id) : filmSelect(a.i)"
            @dblclick="a.i >= 0 && editCell(a.i)"
          >
            <img :src="a.asset.thumb" :alt="a.asset.file.name" /><small>{{
              a.i < 0 ? '未使用' : String(a.i + 1).padStart(3, '0')
            }}</small
            ><Lock v-if="cells[a.i]?.locked" />
          </button>
        </div>
        <button title="下一组" @click="film?.scrollBy({ left: 560, behavior: 'smooth' })">
          <ChevronRight />
        </button>
      </div>
    </footer>
    <div class="veil" v-if="ui.help" @click.self="ui.help = false">
      <div class="help">
        <h3>
          快捷键<button aria-label="关闭" @click="ui.help = false"><X /></button>
        </h3>
        <p>拖动到另一张照片上，交换位置</p>
        <p>双击照片，调整取景</p>
        <p>选中画布上的照片，再点击素材栏中的未使用照片，即可替换</p>
        <hr />
        <p>撤销 / 重做　　⌘ Z / ⇧ ⌘ Z</p>
        <p>保存草稿　　　 ⌘ S</p>
        <p>下载工程　　　 ⇧ ⌘ S</p>
        <p>切换预览　　　 Tab</p>
        <p>取景 / 完成　　 Enter</p>
        <p>上张 / 下张　　 ← / →</p>
        <p>取消 / 返回　　 Esc</p>
        <small>Windows 请将 ⌘ 换成 Ctrl</small>
      </div>
    </div>
    <div v-if="ui.drag" class="veil drag">松开以导入照片或工程</div>
  </div>
  <LayoutGuide v-if="ui.suggest" @add="file?.click()" />
  <div v-if="ui.busy" class="veil" role="status">{{ ui.busy }}</div>
  <div v-else-if="ui.error || ui.message" class="toast row" :role="ui.error ? 'alert' : 'status'">
    {{ ui.error || ui.message }}<button title="关闭" @click="ui.error = ui.message = ''"><X /></button>
  </div>
</template>
