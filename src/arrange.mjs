// 每张图只分析实际可见区域。沿用实验 I 的 OKLab 加权色相。
const linear = Array.from({ length: 256 }, (_, i) => {
  const v = i / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
})

export function describe({ width, height, data }) {
  let sumL = 0,
    sumA = 0,
    sumB = 0,
    total = 0
  for (let i = 0; i < width * height; i++) {
    const r = linear[data[i * 4]],
      g = linear[data[i * 4 + 1]],
      b = linear[data[i * 4 + 2]]
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
    const w = 1 + 9 * Math.hypot(A, B)
    sumL += 0.38 * L * w
    sumA += A * w
    sumB += B * w
    total += w
  }
  return [sumL / total, sumA / total, sumB / total]
}

// 逐张补足当前选片尚未覆盖的颜色。相近照片已被代表后，重复入选的收益会降低。
export function selectColors(colors, count, required = []) {
  if (required.length > count) throw Error('锁定的照片多于格位，请先解锁部分照片或增加格位')
  if (count >= colors.length) return colors.map((_, i) => i)
  const distances = colors.map(([l, a, b]) =>
    Float64Array.from(colors, ([x, y, z]) => Math.hypot(l - x, a - y, b - z)),
  )
  const chosen = new Set()
  const nearest = new Float64Array(colors.length).fill(1)
  function include(i) {
    chosen.add(i)
    for (let j = 0; j < colors.length; j++) nearest[j] = Math.min(nearest[j], distances[i][j])
  }
  required.forEach(include)
  while (chosen.size < count) {
    let best = -1,
      bestGain = -1
    for (let i = 0; i < colors.length; i++) {
      if (chosen.has(i)) continue
      let gain = 0
      const d = distances[i]
      for (let j = 0; j < colors.length; j++) gain += Math.max(0, nearest[j] - d[j])
      if (gain > bestGain) {
        bestGain = gain
        best = i
      }
    }
    include(best)
  }
  return [...chosen].sort((a, b) => a - b)
}

export function arrange(colors, slots, cols, rows, direction, reverse) {
  const n = colors.length
  if (n < 2) return colors.map((_, i) => i)
  const order = colors
    .map(([l, a, b], i) => ({ i, l, hue: (Math.atan2(b, a) + 0.9 + 2 * Math.PI) % (2 * Math.PI) }))
    .sort((a, b) => (reverse ? -1 : 1) * (a.hue - b.hue))
  const cells = slots
    .map((slot, i) => {
      const x = ((slot % cols) + 0.5) / cols,
        y = (Math.floor(slot / cols) + 0.5) / rows
      if (direction === 'right') return { i, along: x, across: 2 * y - 1 }
      if (direction === 'down') return { i, along: y, across: 2 * x - 1 }
      const v = direction === 'up' ? 1 - y : y
      const along = x + v
      return { i, along, across: (x - v) / Math.min(along, 2 - along) }
    })
    .sort((a, b) => a.along - b.along || a.across - b.across)
  const result = new Array(n)
  // 按渐变方向划分色带，同一色带内按明度排列。
  const span = Math.min(cols, rows)
  const bands =
    direction === 'down' || direction === 'right'
      ? [...cells.reduce((m, c) => m.set(c.along, [...(m.get(c.along) || []), c]), new Map()).values()]
      : Array.from({ length: Math.ceil(n / span) }, (_, i) => cells.slice(i * span, (i + 1) * span))
  let start = 0
  for (const band of bands) {
    const group = order.slice(start, start + band.length).sort((a, b) => a.l - b.l)
    band.sort((a, b) => a.across - b.across).forEach((c, i) => {
      result[c.i] = group[i].i
    })
    start += band.length
  }
  return result
}
