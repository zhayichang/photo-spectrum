export const defaults = {
  width: 3600,
  height: 3600,
  cols: 1,
  rows: 1,
  gap: 12,
  margin: 0,
  bg: '#000000',
}
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi))

// 兼顾画布比例与空格数，避免质数张照片被挤成一条长列。
export function fitCount(n, layout) {
  if (!n) return { cols: 1, rows: 1 }
  const ratio = layout.width / layout.height
  let best = Infinity,
    cols = 1
  for (let c = 1; c <= n; c++) {
    const r = Math.ceil(n / c),
      empty = c * r - n
    if (c * r > 400) continue
    const score = Math.abs(Math.log(c / r / ratio)) + (4 * empty) / n
    if (score < best) {
      cols = c
      best = score
    }
  }
  return { cols, rows: Math.ceil(n / cols) }
}

export function geometry(layout) {
  const { width, height, cols, rows, gap, margin } = layout
  if (
    ![width, height, cols, rows, gap, margin].every(Number.isInteger) ||
    Math.min(width, height, cols, rows) < 1 ||
    Math.min(margin, gap) < 0
  )
    throw Error('请填写有效的画布尺寸和行列数')
  if (cols * rows > 400) throw Error('当前最多支持 400 个格位')
  if (Math.max(width, height) > 12000 || width * height > 64000000)
    throw Error('长边不能超过 12000 px，总像素不能超过 6400 万')
  const w = (width - 2 * margin - (cols - 1) * gap) / cols
  const h = (height - 2 * margin - (rows - 1) * gap) / rows
  if (Math.min(w, h) < 1) throw Error('格位空间不足，请减小间距、外边距或行列数')
  const rect = (i) => [margin + (i % cols) * (w + gap), margin + Math.floor(i / cols) * (h + gap), w, h]
  function hit(x, y) {
    x -= margin
    y -= margin
    if (x < 0 || y < 0 || x >= width - 2 * margin || y >= height - 2 * margin) return -1
    const c = Math.floor(x / (w + gap)),
      r = Math.floor(y / (h + gap))
    if (x - c * (w + gap) >= w || y - r * (h + gap) >= h) return -1
    return r * cols + c
  }
  return { w, h, rect, hit }
}

export function crop(photo, cell, w, h) {
  const scale = Math.max(w / photo.width, h / photo.height) * cell.z
  const sw = w / scale,
    sh = h / scale
  return [(photo.width - sw) * cell.x, (photo.height - sh) * cell.y, sw, sh]
}

// 按完整格位切分，切线上的间距与画布外边距不计入分图。
export function slices(layout, nx, ny) {
  const { cols, rows } = layout
  if (![nx, ny].every(Number.isInteger) || nx < 1 || ny < 1 || cols % nx || rows % ny)
    throw Error('切分列数和行数必须分别整除画布列数和行数')
  const { rect, w, h } = geometry(layout)
  const cw = cols / nx,
    rh = rows / ny
  return Array.from({ length: nx * ny }, (_, i) => {
    const start = (i % nx) * cw + Math.floor(i / nx) * rh * cols
    const [x, y] = rect(start),
      [endX, endY] = rect(start + cw - 1 + (rh - 1) * cols)
    return [x, y, endX + w - x, endY + h - y]
  })
}
