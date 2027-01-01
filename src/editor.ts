import { ref, reactive, computed, shallowRef, nextTick } from 'vue'
import { defaults, geometry, fitCount, minPhotos } from './geometry.mjs'
import {
  type Cell,
  type Project,
  type Plan,
  type Asset,
  assets,
  readPhoto,
  freshCell,
  generate,
  maxPhotos,
  selectForGrid,
} from './photos'
import { assetIds, localDraft, packageProject, unpack, download } from './storage'

function blank(): Project {
  return {
    name: '未命名作品',
    layout: { ...defaults },
    manualGrid: false,
    pendingLayout: false,
    library: [],
    active: 'original',
    plans: { original: [] },
    direction: 'diagonal',
    reverse: false,
    keepLocks: true,
    keepCrop: true,
  }
}
export const project = shallowRef<Project>(blank())
export const layout = computed(() => project.value.layout)
export const cells = computed(() => project.value.plans[project.value.active]!)
export const activeCell = computed(() => cells.value[ui.selected])
export const capacity = computed(() => layout.value.cols * layout.value.rows)
export const missing = computed(() => Math.max(0, minPhotos - project.value.library.length))
export const unused = computed(() => {
  const used = new Set(cells.value.map((c) => c.id))
  return project.value.library.filter((c) => !used.has(c.id))
})
export const pendingGrid = computed(() => !project.value.manualGrid && !cells.value.length)
function syncGrid(p: Project, count: number) {
  if (p.manualGrid) return
  Object.assign(p.layout, fitCount(Math.min(count, 400), p.layout))
}
// 只记录原素材的 ID，分批增减、撤销或恢复草稿后仍能合并为一次提示。
function markLibraryChange(next: Project) {
  if (cells.value.length && !project.value.pendingLayout) {
    next.layoutSource = project.value.library.map((c) => c.id)
  }
  const source = next.layoutSource
  next.pendingLayout =
    next.library.length > 0 &&
    (!source ||
      source.length !== next.library.length ||
      source.some((id, i) => next.library[i].id !== id))
  if (!next.pendingLayout) delete next.layoutSource
}
// 确认只在本次编辑中有效，撤销和重做不影响它。
let autoSelectionConfirmed = false
function confirmSelection(p: Project, total: number, fromGuide = false) {
  const limit = p.layout.cols * p.layout.rows
  if (total <= limit || autoSelectionConfirmed) return true
  autoSelectionConfirmed =
    fromGuide ||
    confirm(
      '网格可容纳 ' +
        limit +
        ' 张，已选素材共 ' +
        total +
        ' 张。\n\n将按色彩和明暗自动选出最适合整幅渐变的 ' +
        limit +
        ' 张，并按规则渐变排列。其余 ' +
        (total - limit) +
        ' 张保留在素材栏，可随时替换。\n\n确定开启自动选片吗？本次编辑中不再重复询问。',
    )
  return autoSelectionConfirmed
}
export const view = reactive({ zoom: 1, x: 0, y: 0, tool: 'select' })
export const ui = reactive({
  page: 'import',
  cropFrom: 'arrange',
  selected: -1,
  strip: false,
  side: true,
  clean: false,
  grid: false,
  menu: false,
  help: false,
  suggest: false,
  updateCanvas: false,
  busy: '',
  message: '',
  error: '',
  dirty: false,
  drag: false,
  guide: true,
  sort: 'canvas',
})
export const draft = ref<Cell>()
export const back = shallowRef<Project[]>([])
export const forward = shallowRef<Project[]>([])
let nextId = 1
let timer = 0
export function message(text: string) {
  ui.message = text
  clearTimeout(timer)
  timer = window.setTimeout(() => (ui.message = ''), 3600)
}
export function fail(e: unknown) {
  ui.error = e instanceof Error ? e.message : String(e)
  console.error(e)
}
export async function task(text: string, operation: () => Promise<void>) {
  if (ui.busy) return
  ui.error = ''
  ui.busy = text
  try {
    await nextTick()
    await operation()
  } catch (e) {
    fail(e)
  } finally {
    ui.busy = ''
  }
}

export function resetView() {
  Object.assign(view, { zoom: 1, x: 0, y: 0, tool: 'select' })
}
function releaseUnused() {
  const live = new Set<number>()
  for (const p of [project.value, ...back.value, ...forward.value])
    for (const id of assetIds(p)) live.add(id)
  for (const id of assets.keys()) if (!live.has(id)) assets.delete(id)
}
function commit(p: Project) {
  back.value = [...back.value.slice(-19), project.value]
  forward.value = []
  project.value = p
  ui.dirty = true
  releaseUnused()
}
export function change(edit: (copy: Project) => void, fromGuide = false) {
  ui.error = ''
  const next = structuredClone(project.value)
  try {
    edit(next)
    if (next.pendingLayout) {
      commit(next)
      return
    }
    syncGrid(next, next.library.length)
    geometry(next.layout)
    const count = Math.min(next.library.length, next.layout.cols * next.layout.rows)
    // 保留画布后可能同时有空格和备用照片。取景、锁定等操作不应触发补位。
    const gridChanged =
      next.layout.cols !== layout.value.cols ||
      next.layout.rows !== layout.value.rows ||
      next.manualGrid !== project.value.manualGrid
    if ((gridChanged || fromGuide) && next.plans.original!.length !== count) {
      if (!confirmSelection(next, next.library.length, fromGuide)) return
      selectForGrid(next)
      ui.selected = -1
      message('已从 ' + next.library.length + ' 张素材中放入 ' + count + ' 张')
    }
    if (JSON.stringify(next) !== JSON.stringify(project.value)) commit(next)
  } catch (e) {
    fail(e)
  }
}
export function historyStep(redo = false) {
  const [from, to] = redo ? [forward, back] : [back, forward]
  if (!from.value.length) return
  to.value = [...to.value, project.value]
  project.value = from.value.at(-1)!
  from.value = from.value.slice(0, -1)
  ui.selected = -1
  ui.dirty = true
  ui.error = ''
  if (missing.value || project.value.pendingLayout) {
    ui.page = 'import'
    ui.strip = false
    ui.clean = false
  }
  message(redo ? '已重做' : '已撤销')
}
export function selectPlan(key: Plan) {
  if (key === project.value.active) return
  if (!project.value.plans[key]) {
    change(generate)
    if (!project.value.plans[key]) return
  }
  project.value = { ...project.value, active: key }
  ui.dirty = true
  ui.selected = -1
}
export function regenerate(patch: Partial<Pick<Project, 'direction' | 'reverse'>> = {}) {
  change((p) => {
    Object.assign(p, patch)
    generate(p)
  })
  ui.selected = -1
}
export function switchPage(name: string, update?: 'keep' | 'select' | 'auto') {
  if (missing.value && (name === 'arrange' || name === 'export')) {
    return message('请再添加 ' + missing.value + ' 张照片')
  }
  if (ui.page === 'crop' && name !== 'crop') finishCrop(true)
  // 分批导入期间只管理素材，进入画布时再一次性选片、排列。
  if (project.value.pendingLayout && name !== 'import') {
    if (name !== 'canvas' || missing.value) return
    if (cells.value.length && !update) {
      ui.updateCanvas = true
      return
    }
    ui.updateCanvas = false
    const next = structuredClone(project.value)
    const total = next.library.length
    ui.error = ''
    try {
      if (update) next.manualGrid = update !== 'auto'
      if (update !== 'keep') {
        syncGrid(next, total)
        geometry(next.layout)
        if (!confirmSelection(next, total, !!update)) return
        selectForGrid(next)
      }
    } catch (e) {
      fail(e)
      return
    }
    next.pendingLayout = false
    delete next.layoutSource
    project.value = next
    ui.dirty = true
    ui.strip = true
    ui.suggest = (!update || update === 'auto') && capacity.value > total
    ui.message = ''
  }
  ui.menu = false
  ui.page = name
  ui.side = true
  ui.clean = false
}
export function editCell(index: number) {
  if (ui.page === 'crop') finishCrop(true)
  ui.cropFrom = ui.page
  ui.selected = index
  draft.value = { ...cells.value[index] }
  ui.page = 'crop'
  ui.side = true
  ui.clean = false
}
export function finishCrop(save: boolean) {
  if (save && draft.value) {
    const copy = { ...draft.value }
    change((p) => {
      p.plans[p.active]![ui.selected] = copy
    })
  }
  draft.value = undefined
  ui.page = ui.cropFrom
}
export function swap(a: number, b: number) {
  if (a === b || !cells.value[a] || !cells.value[b]) return
  if (cells.value[a].locked || cells.value[b].locked) return message('请先解锁照片，再交换位置')
  change((p) => {
    const plan = p.plans[p.active]!
    ;[plan[a], plan[b]] = [plan[b], plan[a]]
  })
  ui.selected = b
}
export function lock() {
  if (!activeCell.value) return
  change((p) => {
    const c = p.plans[p.active]![ui.selected]
    c.locked = !c.locked
  })
  if (draft.value) draft.value.locked = activeCell.value.locked
}
export function useUnused(id: number) {
  if (!activeCell.value) return message('请先在画布上选中要替换的照片')
  if (activeCell.value.locked) return message('请先解锁照片')
  if (ui.page === 'crop') finishCrop(true)
  const old = activeCell.value
  change((p) => {
    const incoming = p.library.find((c) => c.id === id)!
    p.library[p.library.findIndex((c) => c.id === old.id)] = { ...old, locked: false }
    for (const plan of Object.values(p.plans)) {
      const i = plan.findIndex((c) => c.id === old.id)
      plan[i] = { ...incoming, locked: plan[i].locked }
    }
  })
  message('已替换，原照片保留在未使用素材中')
}
export function removeImported(ids: Set<number>) {
  if (!confirm('从当前作品移除 ' + ids.size + ' 张照片？本地原图不受影响，可以撤销。')) return
  const next = structuredClone(project.value)
  next.library = next.library.filter((c) => !ids.has(c.id))
  for (const plan of Object.values(next.plans)) {
    // 保留仍在作品中的锁定照片的位置，其余照片依次补位。
    const count = plan.filter((c) => !ids.has(c.id)).length
    if (count === plan.length) continue
    const free = plan.filter((c, i) => !ids.has(c.id) && (!c.locked || i >= count))
    let i = 0
    for (let j = 0; j < count; j++) {
      if (!plan[j].locked || ids.has(plan[j].id)) plan[j] = free[i++]
    }
    plan.length = count
  }
  markLibraryChange(next)
  if (!next.library.length) {
    next.plans = { original: [] }
    next.active = 'original'
  }
  commit(next)
  ui.selected = -1
  message('已移除 ' + ids.size + ' 张照片，可撤销')
}
export function removeSelected() {
  if (!activeCell.value) return
  if (
    !confirm(
      unused.value.length
        ? '将此照片从作品中移出，并用未使用的照片补位？原文件不变。'
        : '将此照片从作品中移出？其余照片会依次补位，原文件不变。',
    )
  )
    return
  const id = activeCell.value.id
  change((p) => {
    p.library = p.library.filter((c) => c.id !== id)
    const spare = unused.value[0]
    for (const plan of Object.values(p.plans)) {
      const i = plan.findIndex((c) => c.id === id)
      if (spare) plan[i] = { ...spare }
      else plan.splice(i, 1)
    }
    if (!p.plans.original!.length) {
      p.active = 'original'
      p.plans = { original: [] }
    }
  })
  ui.selected = -1
  if (missing.value) {
    ui.page = 'import'
    ui.strip = false
  }
}
function restart(p: Project) {
  autoSelectionConfirmed = false
  project.value = p
  back.value = []
  forward.value = []
  releaseUnused()
  Object.assign(ui, {
    page: missing.value || p.pendingLayout ? 'import' : 'arrange',
    selected: -1,
    dirty: false,
    strip: false,
    menu: false,
    side: true,
    clean: false,
    error: '',
    grid: false,
    suggest: false,
    updateCanvas: false,
    sort: 'canvas',
  })
  draft.value = undefined
  resetView()
}
export const unsaved = computed(
  () => ui.dirty || (!!draft.value && JSON.stringify(draft.value) !== JSON.stringify(activeCell.value)),
)
const canLeave = () => !unsaved.value || confirm('当前修改还没有保存，确定离开这份作品吗？')
export function newProject() {
  if (canLeave()) restart(blank())
}

async function decode(files: Map<number, File>, total: number) {
  const batch = new Map<number, Asset>()
  for (const [id, file] of files) {
    ui.busy = '读取照片　' + (batch.size + 1) + ' / ' + files.size
    batch.set(id, await readPhoto(file, total > 400 ? 512 : 850))
  }
  return batch
}
export function importPhotos(incoming: File[], replace = false) {
  if (!incoming.length) return
  return task('读取照片', async () => {
    const p = structuredClone(project.value)
    const n = p.library.length
    const total = replace ? n : n + incoming.length
    if (replace && (!activeCell.value || incoming.length !== 1))
      throw Error('请选中要替换的照片，并选择一张新照片')
    if (total > maxPhotos) throw Error('当前最多支持 ' + maxPhotos + ' 张素材')
    const files = new Map(incoming.map((file) => [nextId++, file]))
    const ids = [...files.keys()]
    const batch = await decode(files, total)
    for (const [id, a] of batch) assets.set(id, a)
    try {
      if (replace) {
        const old = activeCell.value.id
        p.library[p.library.findIndex((c) => c.id === old)] = freshCell(ids[0])
        for (const plan of Object.values(p.plans)) {
          const i = plan.findIndex((c) => c.id === old)
          plan[i] = { ...freshCell(ids[0]), locked: plan[i].locked }
        }
      } else {
        p.library.push(...ids.map(freshCell))
        markLibraryChange(p)
      }
      commit(p)
    } finally {
      releaseUnused()
    }
    if (replace) {
      if (ui.page === 'crop') draft.value = { ...activeCell.value }
      message('已替换照片，其他格位未移动')
    } else {
      ui.selected = -1
      ui.page = 'import'
      ui.strip = true
      ui.clean = false
      ui.message = ''
      resetView()
    }
  })
}
export function saveProject(portable: boolean) {
  if (ui.page === 'crop') finishCrop(true)
  ui.menu = false
  return task('保存工程', async () => {
    const pack = packageProject(project.value)
    if (portable) download(pack, project.value.name + '.spectrum')
    else await localDraft(pack)
    ui.dirty = false
    message(portable ? '已生成包含原片的工程文件' : '草稿已保存在此浏览器')
  })
}
export function openProject(file?: File) {
  ui.menu = false
  return task('打开工程', async () => {
    const pack = file || (await localDraft())
    if (!pack) throw Error('当前浏览器还没有本地草稿')
    if (!canLeave()) return
    const { project: p, files } = await unpack(pack)
    const batch = await decode(files, files.size)
    assets.clear()
    for (const [id, a] of batch) assets.set(id, a)
    // 已移除的照片仍可能在本轮更新前的清单中，不能把它的 ID 分给新照片。
    nextId = Math.max(...files.keys(), ...(p.layoutSource ?? [])) + 1
    restart(p)
    message('已恢复工程和照片排列')
  })
}
