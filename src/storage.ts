import { assets, maxPhotos, type Project } from './photos'
import { geometry } from './geometry.mjs'

export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
export function assetIds(p: Project) {
  return new Set(p.library.map((c) => c.id))
}

// 文件头为清单字节数，后接 UTF-8 清单与未改动的原始文件。避免大批照片转 base64。
export function packageProject(project: Project) {
  const photos = [...assetIds(project)].map((id) => {
    const { name, type, size } = assets.get(id)!.file
    return { id, name, type, size }
  })
  const header = new TextEncoder().encode(JSON.stringify({ format: 'spectrum-1', project, photos }))
  const length = new ArrayBuffer(4)
  new DataView(length).setUint32(0, header.length, true)
  return new Blob([length, header, ...photos.map((x) => assets.get(x.id)!.file)])
}
export async function unpack(blob: Blob) {
  const length = new DataView(await blob.slice(0, 4).arrayBuffer()).getUint32(0, true)
  if (length > 4000000) throw Error('工程清单过大')
  let cursor = 4 + length
  const {
    format,
    project: { gridCount, ...p },
    photos,
  } = JSON.parse(await blob.slice(4, cursor).text()) as {
    format: string
    project: Project & { gridCount?: number }
    photos: { id: number; size: number; name: string; type: string }[]
  }
  if (
    format !== 'spectrum-1' ||
    photos.length > maxPhotos ||
    !Object.hasOwn(p.plans, p.active) ||
    !p.plans.original
  )
    throw Error('工程格式或版本不支持')
  geometry(p.layout)
  const count = p.plans.original.length
  p.library ??= p.plans.original.map((c) => ({ ...c, locked: false }))
  // 旧工程曾按计划张数生成网格，沿用保存时的行列，避免再次编辑时改变布局。
  p.manualGrid = !!gridCount || (p.manualGrid ?? true)
  p.pendingLayout ??= false
  // 沿用旧工程保存时的画面和取景，用户主动重新排列时才应用规则渐变。
  const savedMode: string = p.active
  if (savedMode === 'bands' || savedMode === 'smooth') {
    p.plans.strict = p.plans[p.active]
    if (savedMode === 'bands') p.direction = 'down'
    p.active = 'strict'
  }
  const { original, strict } = p.plans
  p.plans = strict ? { original, strict } : { original }
  if (!Object.hasOwn(p.plans, p.active)) p.active = 'original'
  const files = new Map<number, File>()
  for (const { id, size, name, type } of photos) {
    if (!Number.isSafeInteger(id) || id < 0 || !Number.isSafeInteger(size) || size < 1 || files.has(id))
      throw Error('素材信息无效')
    files.set(id, new File([blob.slice(cursor, cursor + size)], name, { type }))
    cursor += size
  }
  if (cursor !== blob.size) throw Error('工程数据不完整')
  if (
    !p.library.length ||
    (p.layoutSource !== undefined &&
      (!Array.isArray(p.layoutSource) ||
        p.layoutSource.length > maxPhotos ||
        !p.layoutSource.every((id) => Number.isSafeInteger(id) && id > 0))) ||
    (!count && !p.pendingLayout) ||
    files.size !== p.library.length ||
    assetIds(p).size !== files.size ||
    count > p.layout.cols * p.layout.rows ||
    !/^#[a-f0-9]{6}$/i.test(p.layout.bg)
  )
    throw Error('画布参数无效')
  const selected = new Set(p.plans.original!.map((c) => c.id))
  for (const plan of [p.library, ...Object.values(p.plans)]) {
    if (
      (plan !== p.library && (plan.length !== count || !plan.every((c) => selected.has(c.id)))) ||
      new Set(plan.map((c) => c.id)).size !== plan.length ||
      !plan.every(
        (c) =>
          files.has(c.id) &&
          [c.x, c.y, c.z].every(Number.isFinite) &&
          c.x >= 0 &&
          c.x <= 1 &&
          c.y >= 0 &&
          c.y <= 1 &&
          c.z >= 1 &&
          c.z <= 5,
      )
    )
      throw Error('排列中的格位或照片无效')
  }
  return { project: p, files }
}

// 仅用户明确保存时把带原图的草稿写入当前浏览器。
export async function localDraft(data?: Blob): Promise<Blob | undefined> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('photo-spectrum', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('drafts')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  try {
    return await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction('drafts', data ? 'readwrite' : 'readonly')
      const table = tx.objectStore('drafts')
      const req = data ? table.put(data, 'last') : table.get('last')
      tx.oncomplete = () => resolve(data ? undefined : req.result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}
