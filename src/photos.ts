import { crop, geometry, defaults } from './geometry.mjs'
import { arrange, describe, selectColors } from './arrange.mjs'

export type Layout = typeof defaults
export type Cell = { id: number; x: number; y: number; z: number; locked: boolean }
export type Plan = 'original' | 'strict'
export type Direction = 'right' | 'down' | 'diagonal' | 'up'
export type Project = {
  name: string
  layout: Layout
  manualGrid: boolean
  pendingLayout: boolean
  layoutSource?: number[]
  library: Cell[]
  active: Plan
  plans: Partial<Record<Plan, Cell[]>>
  direction: Direction
  reverse: boolean
  keepLocks: boolean
  keepCrop: boolean
}
export type Asset = { file: File; preview: HTMLCanvasElement; thumb: string; color: number[] }
export const maxPhotos = 1000
export const assets = new Map<number, Asset>()
export function canvas(width: number, height: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(width))
  c.height = Math.max(1, Math.round(height))
  return c
}
export async function readPhoto(file: File, previewSize: number): Promise<Asset> {
  if (!/^(image\/(jpeg|png|webp))$/i.test(file.type))
    throw Error('不支持此格式：' + file.name + '。请选择 JPG、PNG 或 WebP。')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch (e) {
    throw Error(file.name + ' 解码失败：' + (e as Error).message)
  }
  const k = Math.min(1, previewSize / Math.max(bitmap.width, bitmap.height))
  const preview = canvas(bitmap.width * k, bitmap.height * k)
  const g = preview.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, preview.width, preview.height)
  g.imageSmoothingQuality = 'high'
  g.drawImage(bitmap, 0, 0, preview.width, preview.height)
  bitmap.close()
  const factor = 160 / Math.max(preview.width, preview.height)
  const small = canvas(preview.width * factor, preview.height * factor)
  const ctx = small.getContext('2d')!
  ctx.drawImage(preview, 0, 0, small.width, small.height)
  const thumb = small.toDataURL('image/jpeg', 0.85)
  // 素材色谱只采样一次整张照片，不随画布取景变化。
  small.width = 64
  small.height = 48
  ctx.drawImage(preview, 0, 0, small.width, small.height)
  const color = describe(ctx.getImageData(0, 0, small.width, small.height))
  return { file, preview, thumb, color }
}
export function draw(
  g: CanvasRenderingContext2D,
  image: ImageBitmap | HTMLCanvasElement,
  cell: Cell,
  box: number[],
) {
  const [x, y, w, h] = box
  const [sx, sy, sw, sh] = crop(image, cell, w, h)
  g.fillStyle = '#000'
  g.fillRect(x, y, w, h)
  g.drawImage(image, sx, sy, sw, sh, x, y, w, h)
}
export function preview(c: HTMLCanvasElement, cells: Cell[], l: Layout, longEdge: number) {
  const k = longEdge / Math.max(l.width, l.height)
  c.width = Math.max(1, Math.round(l.width * k))
  c.height = Math.max(1, Math.round(l.height * k))
  const g = c.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  g.scale(c.width / l.width, c.height / l.height)
  g.fillStyle = l.bg
  g.fillRect(0, 0, l.width, l.height)
  const { rect } = geometry(l)
  cells.forEach((cell, i) => draw(g, assets.get(cell.id)!.preview, cell, rect(i)))
}

export const freshCell = (id: number): Cell => ({ id, x: 0.5, y: 0.5, z: 1, locked: false })
function sampleColors(cells: Cell[], layout: Layout) {
  const { w, h } = geometry(layout)
  const k = Math.min(1, 600 / Math.max(w, h))
  const tile = canvas(w * k, h * k)
  const tg = tile.getContext('2d')!
  tg.imageSmoothingQuality = 'high'
  const sample = canvas(64, 48)
  const g = sample.getContext('2d', { willReadFrequently: true })!
  g.imageSmoothingQuality = 'high'
  return cells.map((cell) => {
    const source = assets.get(cell.id)!.preview
    draw(tg, source, cell, [0, 0, tile.width, tile.height])
    g.drawImage(tile, 0, 0, sample.width, sample.height)
    return describe(g.getImageData(0, 0, sample.width, sample.height))
  })
}

// 只在素材或容量变化时重新选片。切换渐变方向沿用同一组照片。
export function selectForGrid(p: Project) {
  const current = p.plans[p.active]!
  const active = new Map(current.map((c) => [c.id, c]))
  const count = Math.min(p.library.length, p.layout.cols * p.layout.rows)
  p.library = p.library.map((c) => ({ ...(active.get(c.id) || c), locked: false }))
  const candidates = p.library.map((c) => {
    if (p.keepLocks && active.get(c.id)?.locked) return { ...c, locked: true }
    return p.keepCrop ? { ...c } : freshCell(c.id)
  })
  const required = candidates.flatMap((c, i) => (c.locked ? [i] : []))
  const picks: Cell[] =
    count === candidates.length
      ? candidates
      : selectColors(sampleColors(candidates, p.layout), count, required).map(
          (i: number) => candidates[i],
        )
  const original = picks.map((c) => ({ ...c }))
  // 锁定位置超出新画布时，保留照片并移到可用格位。
  const fixedIds = new Set(
    current
      .slice(0, count)
      .filter((c) => p.keepLocks && c.locked)
      .map((c) => c.id),
  )
  const rest = picks.filter((c) => !fixedIds.has(c.id))
  let next = 0
  const base = picks.map((_, i) => (fixedIds.has(current[i]?.id) ? current[i] : rest[next++]))
  p.plans = { original, strict: base }
  p.active = 'strict'
  generate(p)
}

// 先裁出可见区域再采样。只给未锁定格位做一一分配。
export function generate(p: Project) {
  const { cols, rows } = p.layout
  const base = p.plans[p.active]!
  const slots: number[] = []
  const cells = base.map((c, i) => {
    if (c.locked && p.keepLocks) return c
    slots.push(i)
    return p.keepCrop ? { ...c, locked: false } : freshCell(c.id)
  })
  const colors = sampleColors(
    slots.map((i) => cells[i]),
    p.layout,
  )
  const order: number[] = arrange(colors, slots, cols, rows, p.direction, p.reverse)
  const result = cells.map((cell) => ({ ...cell }))
  order.forEach((id, i) => {
    result[slots[i]] = { ...cells[slots[id]] }
  })
  p.plans.strict = result
  p.active = 'strict'
}
