import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeSpectrum, arrange, describe, selectColors } from './arrange.mjs'
import {
  defaults,
  geometry,
  fitCount,
  crop,
  slices,
  gridSuggestions,
  minPhotos,
  recommendedPhotos,
} from './geometry.mjs'

const slots = Array.from({ length: 64 }, (_, i) => i)
test('自动选片覆盖不同色彩，避免只选导入顺序靠前的同色照片', () => {
  const red = [0.23, 0.17, 0.04],
    blue = [0.16, -0.06, -0.17],
    green = [0.25, -0.15, 0.1]
  const pool = [red, red, red, blue, green]
  assert.deepEqual(selectColors(pool, 3), [0, 3, 4])
  assert.deepEqual(selectColors(pool, 3, [2]), [2, 3, 4])
  assert.deepEqual(selectColors(pool, 1, [4]), [4])
  assert.throws(() => selectColors(pool, 1, [0, 3]), /锁定/)
  assert.deepEqual(selectColors(pool, 6), [0, 1, 2, 3, 4])
})
test('无彩色照片按明度补足，重复素材仍能放满网格', () => {
  const dark = [0.04, 0, 0],
    middle = [0.18, 0, 0],
    light = [0.35, 0, 0]
  assert.deepEqual(selectColors([dark, dark, middle, light], 3), [0, 2, 3])
  assert.equal(new Set(selectColors(Array(12).fill(dark), 8)).size, 8)
})
const colors = slots.map((i) => [((i * 43) % 109) / 300, Math.cos(i * 1.4) / 8, Math.sin(i * 1.4) / 8])

test('素材色谱保留每张照片，按色相排序，灰阶按明度放在末尾', () => {
  const samples = [
    [0.38, 0, 0],
    [0.1, 0, -0.1],
    [0, 0, 0],
    [0.2, 0.1, 0.05],
  ]
  const { swatches, label } = analyzeSpectrum(samples)
  assert.deepEqual(
    swatches.map((s) => s.index),
    [3, 1, 2, 0],
  )
  assert.equal(swatches.at(-1).light, 1)
  assert.equal(label, '素材较少')
})
test('冷暖偏向、缺少过渡色与中性色素材分别给出建议', () => {
  const warm = Array(40).fill([0.22, 0.18, 0.08])
  const cool = Array(40).fill([0.12, -0.02, -0.14])
  assert.equal(analyzeSpectrum(warm).label, '整体偏暖')
  assert.equal(analyzeSpectrum(cool).label, '整体偏冷')
  const mixed = analyzeSpectrum([...warm, ...cool, [0.25, -0.1, 0.1]])
  assert.equal(mixed.label, '过渡色较少')
  assert.match(mixed.tip, /绿/)
  assert.equal(mixed.swatches.length, 81)
  const gray = slots.map((i) => [i / 200, 0.001, -0.002])
  assert.equal(analyzeSpectrum(gray).label, '中性色为主')
  assert.match(analyzeSpectrum(gray).tip, /明暗层次明显/)
})
test('色相相近时不夸大色差，色相丰富时区分明暗层次', () => {
  assert.equal(analyzeSpectrum(Array(36).fill([0.2, -0.13, 0.09])).label, '色调集中')
  assert.equal(analyzeSpectrum(colors).label, '色彩丰富')
  assert.equal(analyzeSpectrum(colors.map(([, a, b]) => [0.22, a, b])).label, '明暗接近')
})

test('不同张数和比例下，对角线两端分别取自首尾色带', () => {
  for (const [cols, rows] of [
    [4, 4],
    [3, 7],
    [8, 5],
  ]) {
    const ids = slots.slice(0, cols * rows)
    const ordered = ids.map((i) => [0.2, Math.cos(i / 10), Math.sin(i / 10)])
    const result = arrange(ordered, ids, cols, rows, 'diagonal', false)
    assert.ok(result[0] < Math.min(cols, rows))
    assert.ok(result.at(-1) >= ids.length - Math.min(cols, rows))
  }
})
test('非方形网格跳过锁定格位后，所有方向都只用每张照片一次', () => {
  const free = [0, 2, 3, 5, 6, 8, 9, 10, 13, 15]
  for (const direction of ['diagonal', 'down', 'right', 'up'])
    for (const reverse of [true, false]) {
      const order = arrange(colors.slice(0, free.length), free, 6, 3, direction, reverse)
      assert.deepEqual(
        order.sort((a, b) => a - b),
        slots.slice(0, free.length),
      )
    }
  assert.deepEqual(arrange([], [], 1, 1, 'diagonal', false), [])
  assert.deepEqual(arrange([colors[0]], [0], 1, 1, 'diagonal', false), [0])
})
test('纵向渐变按行分色，反转只改变色序，行内仍从暗到亮', () => {
  const ids = slots.slice(0, 6)
  const samples = [3, 1, 2, 6, 4, 5].map((l, i) => [l / 20, 0.1, i / 30])
  assert.deepEqual(arrange(samples, ids, 3, 2, 'down', false), [1, 2, 0, 4, 5, 3])
  assert.deepEqual(arrange(samples, ids, 3, 2, 'down', true), [4, 5, 3, 1, 2, 0])
  assert.deepEqual(arrange(samples, ids, 2, 3, 'right', false), [1, 4, 2, 5, 0, 3])
})
test('黑、白与红色的采样', () => {
  const rgb = (r, g, b) => describe({ width: 1, height: 1, data: [r, g, b, 255] })
  assert.deepEqual(rgb(0, 0, 0), [0, 0, 0])
  assert.ok(Math.abs(rgb(255, 255, 255)[0] - 0.38) < 1e-6)
  assert.ok(rgb(255, 0, 0)[1] > 0.2)
})
test('方形网格的间距与切分边界', () => {
  const layout = { ...defaults, width: 1800, height: 1800, cols: 6, rows: 6, gap: 12 }
  const { rect, hit } = geometry(layout)
  assert.deepEqual(rect(0), [0, 0, 290, 290])
  assert.deepEqual(rect(35), [1510, 1510, 290, 290])
  assert.equal(hit(290, 20), -1)
  assert.equal(hit(302, 302), 7)
  assert.equal(hit(1800, 400), -1)
  const nine = slices(layout, 3, 3)
  assert.equal(nine.length, 9)
  assert.deepEqual(nine[4], [604, 604, 592, 592])
  assert.throws(() => slices(layout, 4, 3), /整除/)
})
test('自定义画布扣除外边距与切线间隙', () => {
  const l = { ...defaults, width: 1920, height: 1080, cols: 6, rows: 4, margin: 6, gap: 12 }
  assert.equal(geometry(l).hit(5, 10), -1)
  assert.deepEqual(slices(l, 3, 2).at(-1), [1286, 546, 628, 528])
  assert.throws(() => geometry({ ...l, width: 8 }), /格位/)
  assert.throws(() => geometry({ ...l, rows: 100 }), /400/)
})
test('能铺满时优先使用全部照片，横竖画布采用对应的行列方向', () => {
  assert.deepEqual(fitCount(minPhotos, defaults), { cols: 6, rows: 6 })
  assert.deepEqual(fitCount(recommendedPhotos, defaults), { cols: 9, rows: 9 })
  assert.deepEqual(fitCount(24, { ...defaults, width: 5400 }), { cols: 6, rows: 4 })
  assert.deepEqual(fitCount(24, { ...defaults, height: 5400 }), { cols: 4, rows: 6 })
})
test('不推荐狭长的完整网格，提供少用和补片的选项', () => {
  const awkward = fitCount(82, defaults)
  assert.ok(awkward.cols * awkward.rows > 82)
  assert.deepEqual(
    gridSuggestions(83, defaults).map((g) => g.count),
    [81, 80, 84, 90],
  )
  const locked = gridSuggestions(83, defaults, 82)
  assert.ok(locked.length > 0 && locked.every((g) => g.count >= 82))
  assert.ok(locked.some((g) => g.cols === 10 && g.rows === 10))
})
test('已有方阵时保持原推荐，缺少时补入最接近照片数量的方阵', () => {
  assert.deepEqual(
    gridSuggestions(89, defaults).map((g) => g.count),
    [88, 81, 90, 91],
  )
  assert.deepEqual(
    gridSuggestions(155, defaults).map((g) => g.count),
    [154, 144, 156, 160],
  )
})
test('同容量的手动布局和方阵都可以选', () => {
  const choices = gridSuggestions(95, { ...defaults, cols: 5, rows: 20 }, 0, true)
  assert.ok(choices.some((g) => g.cols === 5 && g.rows === 20))
  assert.ok(choices.some((g) => g.cols === 10 && g.rows === 10))
  assert.equal(choices.length, 4)
})
test('不同画布比例下始终保留方阵，且不超过四个选项', () => {
  for (const layout of [defaults, { ...defaults, width: 6400 }, { ...defaults, height: 6400 }]) {
    for (let n = minPhotos; n <= 400; n++) {
      const choices = gridSuggestions(n, layout)
      assert.ok(choices.length <= 4)
      assert.ok(choices.some((g) => g.cols === g.rows))
    }
  }
})
test('所有未铺满的默认布局都有可行建议，且不会低于最低张数或超过格位上限', () => {
  for (let n = minPhotos; n <= 400; n++) {
    const { cols, rows } = fitCount(n, defaults)
    if (cols * rows === n) continue
    const choices = gridSuggestions(n, defaults)
    assert.ok(choices.some((g) => g.count < n))
    assert.ok(choices.some((g) => g.count > n))
    for (const grid of choices) {
      assert.equal(grid.count, grid.cols * grid.rows)
      assert.ok(grid.count >= minPhotos && grid.count <= 400)
      geometry({ ...defaults, ...grid })
    }
  }
})
test('自定义格数和取景边界', () => {
  const prime = fitCount(17, defaults)
  assert.equal(prime.cols * prime.rows, 18)
  assert.deepEqual(fitCount(18, { ...defaults, width: 6000, height: 3000 }), { cols: 6, rows: 3 })
  for (let n = 1; n <= 400; n++) {
    const grid = fitCount(n, defaults)
    assert.ok(grid.rows * grid.cols >= n)
    geometry({ ...defaults, ...grid })
  }
  const photo = { width: 1600, height: 900 }
  assert.deepEqual(crop(photo, { x: 0.5, y: 0.5, z: 1 }, 300, 300), [350, 0, 900, 900])
  assert.deepEqual(crop(photo, { x: 1, y: 1, z: 2 }, 300, 300), [1150, 450, 450, 450])
})
