// 排列时降低明度的权重，色谱显示时还原为 OKLab 明度。
const lightnessWeight = 0.38
const hueOf = (a, b) => (Math.atan2(b, a) + 0.9 + 2 * Math.PI) % (2 * Math.PI)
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
    sumL += lightnessWeight * L * w
    sumA += A * w
    sumB += B * w
    total += w
  }
  return [sumL / total, sumA / total, sumB / total]
}

// 每张素材等权。近灰色按明度展示，不用不稳定的色相判断冷暖。
export function analyzeSpectrum(colors) {
  const swatches = colors.map(([l, a, b], index) => {
    const light = l / lightnessWeight
    const hue = Math.hypot(a, b) < 0.018 ? null : (hueOf(a, b) * 180) / Math.PI
    return { index, light, hue, color: `oklab(${light} ${a} ${b})` }
  })
  swatches.sort((x, y) => (x.hue ?? 360) - (y.hue ?? 360) || x.light - y.light)
  const result = (label, tip) => ({ swatches, label, tip })
  if (colors.length < 6) return result('素材较少', '添加更多照片后再看整体色调')

  const lights = swatches.map((s) => s.light).sort((a, b) => a - b)
  const trim = Math.floor(lights.length * 0.1)
  const contrast = lights[lights.length - 1 - trim] - lights[trim] >= 0.2
  const hues = swatches.flatMap((s) => (s.hue === null ? [] : [s.hue]))
  if (hues.length < colors.length * 0.25)
    return result('中性色为主', contrast ? '明暗层次明显，冷暖渐变会较柔和' : '试试加入色彩鲜明的照片')

  // 色谱从紫红开始，经过橙黄、绿色到蓝紫。绿色附近不强行归为冷色或暖色。
  const warm = hues.filter((h) => h < 165).length / hues.length
  const cool = hues.filter((h) => h >= 205).length / hues.length
  if (cool >= 0.75) return result('整体偏冷', '可加入夕阳、灯光等橙黄色调的照片')
  if (warm >= 0.75) return result('整体偏暖', '可加入蓝天、水面等蓝青色调的照片')

  // 忽略零星色相，只看主要色带之间是否缺少过渡，不要求集齐整圈色相。
  const bins = Array(12).fill(0)
  for (const h of hues) bins[Math.floor(h / 30)]++
  const bands = bins.flatMap((n, i) => (n >= hues.length * 0.025 ? [i] : []))
  let gap = 0,
    mid = 0
  for (let i = 1; i < bands.length; i++) {
    if (bands[i] - bands[i - 1] > gap) {
      gap = bands[i] - bands[i - 1]
      mid = Math.round((bands[i] + bands[i - 1]) / 2)
    }
  }
  // 跨越色相起点的相邻紫色仍属于同一色系。
  if (gap >= 10 || (gap < 4 && bands.length < 4))
    return result('色调集中', '可加入不同色调的照片，拉开色彩差异')
  if (gap >= 4) {
    const names = ['紫红', '玫红', '红', '橙', '金黄', '黄绿', '绿', '青绿', '青', '蓝', '蓝紫', '紫']
    return result('过渡色较少', '可加入' + names[mid] + '色调的照片，让过渡更自然')
  }
  if (!contrast) return result('明暗接近', '可加入更亮或更暗的照片，增强层次')
  return result('色彩丰富', '色调过渡连贯，适合渐变排列')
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
    .map(([l, a, b], i) => ({ i, l, hue: hueOf(a, b) }))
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
    band
      .sort((a, b) => a.across - b.across)
      .forEach((c, i) => {
        result[c.i] = group[i].i
      })
    start += band.length
  }
  return result
}
