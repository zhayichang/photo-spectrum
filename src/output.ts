import { zipSync } from 'fflate'
import { assets, canvas, draw, type Cell, type Layout } from './photos'
import { geometry } from './geometry.mjs'
import { download } from './storage'
export type Options = {
  name: string
  full: boolean
  nine: boolean
  custom: boolean
  format: string
  scale: number
  quality: number
  cols: number
  rows: number
}
export async function exportPhotos(
  l: Layout,
  cells: Cell[],
  out: Options,
  tiles: number[][],
  progress: (text: string) => void,
) {
  const w = Math.round(l.width * out.scale),
    h = Math.round(l.height * out.scale)
  const full = canvas(w, h)
  const g = full.getContext('2d')!
  g.scale(w / l.width, h / l.height)
  g.fillStyle = l.bg
  g.fillRect(0, 0, l.width, l.height)
  g.imageSmoothingQuality = 'high'
  const { rect } = geometry(l)
  for (const [i, cell] of cells.entries()) {
    const file = assets.get(cell.id)!.file
    progress('正在渲染原图　' + (i + 1) + ' / ' + cells.length)
    const image = await createImageBitmap(file)
    try {
      draw(g, image, cell, rect(i))
    } finally {
      image.close()
    }
  }
  const encode = (c: HTMLCanvasElement) =>
    new Promise<Blob>((resolve, reject) =>
      c.toBlob(
        (blob) => {
          if (!blob || blob.type !== 'image/' + out.format)
            reject(Error('无法生成图片，请尝试较小尺寸或其他格式'))
          else resolve(blob)
        },
        'image/' + out.format,
        out.quality / 100,
      ),
    )
  const ext = out.format === 'jpeg' ? 'jpg' : out.format
  const entries: Record<string, Uint8Array> = {}
  const name = out.name.trim().replace(/[\\/:*?"<>|]/g, '_') || '四季光谱'
  progress('正在编码图片…')
  if (out.full) {
    const jpg = await encode(full)
    if (!tiles.length) {
      download(jpg, name + '.' + ext)
      full.width = 0
      return
    }
    entries[name + '-整图.' + ext] = new Uint8Array(await jpg.arrayBuffer())
  }
  for (const [i, [x, y, sw, sh]] of tiles.entries()) {
    progress('正在切分　' + (i + 1) + ' / ' + tiles.length)
    const tile = canvas((sw * w) / l.width, (sh * h) / l.height)
    tile
      .getContext('2d')!
      .drawImage(
        full,
        (x * w) / l.width,
        (y * h) / l.height,
        (sw * w) / l.width,
        (sh * h) / l.height,
        0,
        0,
        tile.width,
        tile.height,
      )
    const key = String(i + 1).padStart(Math.max(2, String(tiles.length).length), '0')
    entries[key + '.' + ext] = new Uint8Array(await (await encode(tile)).arrayBuffer())
    tile.width = 0
  }
  full.width = 0
  progress('正在打包…')
  const zip = zipSync(entries, { level: 0 })
  download(new Blob([zip as BlobPart], { type: 'application/zip' }), name + '.zip')
}
