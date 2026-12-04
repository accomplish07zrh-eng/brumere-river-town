import { ground } from './geography.js'
import { TAU, blend, clamp, mix, noise, random, smooth, tint } from '#lythomere/objects/brumere-everyday-objects/model.js'

const bark = '#71604e'
const foliage = ['#627f63', '#82956b', '#9aa678', '#718c70', '#a1ac79']
const leafUV = [[0, 0], [1, 0], [1, 1], [0, 1]]
const stoneColors = ['#a19c86', '#b4a88e', '#979580', '#aba28c', '#aaa18b']

function walkDistance(x, z, route) {
  let distance = Infinity
  for (let i = 1; i < route.length; i++) {
    const [ax, az] = route[i - 1], [bx, bz] = route[i]
    const dx = bx - ax, dz = bz - az
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1)
    distance = Math.min(distance, Math.hypot(x - ax - t * dx, z - az - t * dz))
  }
  return distance
}

// The bank continues down into the hillside behind the dry stone facing.
function soilFace(m, a, b, height) {
  const section = ([x, z]) => {
    const y = height(x, z)
    return [[x, ground(x, z) - 0.13, z], [x, y - 0.085, z], [x, y, z]]
  }
  const left = section(a), right = section(b)
  m.quad(left[0], right[0], right[1], left[1], '#998166', 'ground')
  m.quad(left[1], right[1], right[2], left[2], '#806f54', 'ground')
}

// Measure along the whole contour so the masonry bond carries around its bends.
function fieldstones(m, line, height, rand) {
  let length = 0
  const spans = line.slice(1).map(([x, z], i) => {
    const a = line[i], dx = x - a[0], dz = z - a[1], size = Math.hypot(dx, dz)
    const span = { a, start: length, size, ux: dx / size, uz: dz / size }
    length += size
    return span
  })
  function sample(d) {
    const s = spans.find((v) => d <= v.start + v.size) || spans[spans.length - 1]
    return [s.a[0] + (d - s.start) * s.ux, s.a[1] + (d - s.start) * s.uz, -s.uz, s.ux]
  }
  function point(d, depth, out) {
    const [x, z, nx, nz] = sample(d)
    const seam = (noise(x * 1.85 + depth * 11, z * 1.46) - 0.5) * 0.09
    return [x + nx * out, height(x, z) - 0.033 - depth + seam, z + nz * out]
  }
  const courses = [0, 0.19, 0.47, 0.78, 1.09, 1.39]
  const rockUV = [[0.18, 0.10], [0.45, 0.10], [0.45, 0.27], [0.18, 0.27]]
  for (let row = 1; row < courses.length; row++) {
    const top = courses[row - 1] + 0.004, bottom = courses[row] - 0.005
    let edge = 0
    while (edge < length) {
      const width = (!edge && row % 2 ? 0.23 : 0.43) + rand() * (row === 1 ? 0.52 : 0.65)
      const next = length - edge - width < 0.25 ? length : edge + width
      const l = edge + 0.008, r = next - 0.008
      edge = next
      const [x, z] = sample((l + r) * 0.5)
      if (height(x, z) - top < ground(x, z) - 0.12) continue
      const w = r - l, lip = 0.045 + rand() * 0.032 + 0.043 * top
      const bl = point(l + 0.032 * w, bottom, lip + 0.015), br = point(r - 0.043 * w, bottom, lip + 0.018)
      const sl = point(l, top + 0.026 + rand() * 0.026, lip), sr = point(r, top + 0.035 + rand() * 0.031, lip)
      const tl = point(l + (0.04 + rand() * 0.08) * w, top, lip - 0.018)
      const tr = point(r - (0.03 + rand() * 0.10) * w, top, lip - 0.022)
      const il = point(l, top, -0.13), ir = point(r, top, -0.13)
      const c = stoneColors[Math.floor(rand() * stoneColors.length)]
      m.quad(bl, br, sr, sl, c, 'stone', rockUV)
      m.quad(sl, sr, tr, tl, tint(c, 1.05), 'stone', rockUV)
      m.quad(tl, tr, ir, il, tint(c, 1.09), 'stone', rockUV)
      m.quad(bl, sl, tl, il, c, 'stone', rockUV)
      m.tri(bl, il, point(l, bottom, -0.13), c, 'stone')
      m.quad(br, ir, tr, sr, c, 'stone', rockUV)
      m.tri(br, point(r, bottom, -0.13), ir, c, 'stone')
    }
  }
}

// Stations give west-to-east cuts through a terrace: x, downhill edge, uphill tie-in.
function terrace(m, stations, walk, roots, seed) {
  const rand = random(seed)
  const levels = stations.map(([x, , back]) => ground(x, back) + 0.08)
  function height(x, z) {
    let i = 1
    while (i < stations.length - 1 && stations[i][0] < x) i++
    const a = stations[i - 1], b = stations[i], t = (x - a[0]) / (b[0] - a[0])
    return mix(levels[i - 1], levels[i], t) + (mix(a[2], b[2], t) - z) * 0.035
  }
  function surface(x, z, across) {
    const grain = noise(x * 1.8, z * 1.8)
    let color = blend('#92936e', '#a8a47e', grain)
    color = blend(color, '#899678', smooth(0.67, 1, across) * 0.68)
    for (const [cx, cz, radius] of roots) {
      const d = Math.hypot(x - cx, (z - cz) * 1.18) / radius
      color = blend(color, '#877052', 1 - smooth(0.57, 1.19, d + 0.17 * (grain - 0.5)))
    }
    color = blend(color, '#c6b494', 1 - smooth(0.24, 0.64, walkDistance(x, z, walk) + 0.12 * (grain - 0.5)))
    return { p: [x, height(x, z), z], uv: [x, z], c: tint(color, 0.94 + 0.10 * grain) }
  }
  let previous
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1], b = stations[i]
    const strips = Math.ceil(Math.max(b[0] - a[0], Math.abs(b[1] - a[1])) / 0.32)
    for (let j = previous ? 1 : 0; j <= strips; j++) {
      const t = j / strips, x = mix(a[0], b[0], t)
      const front = mix(a[1], b[1], t), back = mix(a[2], b[2], t)
      const row = Array.from({ length: 11 }, (_, k) => surface(x, mix(front, back, k / 10), k / 10))
      if (previous) {
        for (let k = 1; k < row.length; k++) {
          const q = [previous[k - 1], row[k - 1], row[k], previous[k]]
          m.quad(...q.map((v) => v.p), '#fff', 'ground', q.map((v) => v.uv), q.map((v) => v.c))
        }
      }
      previous = row
    }
  }
  const front = stations.map(([x, z]) => [x, z])
  const back = stations.map(([x, , z]) => [x, z]).reverse()
  const rim = [...front, ...back]
  for (let i = 0; i < rim.length; i++) soilFace(m, rim[i], rim[(i + 1) % rim.length], height)
  const wall = [back[back.length - 1], ...front, back[0]]
  let corner = 0
  for (let i = 1; i < wall.length - 1; i++) {
    const [x, z] = wall[i], ax = x - wall[i - 1][0], az = z - wall[i - 1][1]
    const bx = wall[i + 1][0] - x, bz = wall[i + 1][1] - z
    if (ax * bx + az * bz < 0.71 * Math.hypot(ax, az) * Math.hypot(bx, bz)) {
      fieldstones(m, wall.slice(corner, i + 1), height, rand)
      corner = i
    }
  }
  fieldstones(m, wall.slice(corner), height, rand)
  verge(m, stations, height, walk, rand)
  return height
}

// Each flag has a full earthen footing. The last flag meets the recessed wall opening flush.
function flight(m, from, to, lower, upper, count) {
  const centre = (t) => mix(from[0], to[0], t) + 0.045 * Math.sin(t * Math.PI)
  for (let i = 0; i < count; i++) {
    const t = i / count, end = (i + 1) / count
    const edge = (q, side, lip) => {
      const x = centre(q) + side * (0.49 + 0.018 * Math.sin(2.2 * (i + 1) + side))
      const z = mix(from[1], to[1], q)
      const y = mix(lower(x, from[1]), upper(x, to[1]) + 0.012, end) - lip
      return [x, y, z]
    }
    const top = [edge(t, -1, 0.012), edge(t, 1, 0.012), edge(end, 1, 0), edge(end, -1, 0)]
    const bed = top.map(([x, y, z]) => [x, y - 0.15, z])
    const foot = top.map(([x, , z]) => [x, ground(x, z) - 0.09, z])
    m.quad(...top, i % 3 === 1 ? '#bdb39d' : '#c6bba3', 'ground')
    for (const k of [0, 1, 3]) {
      const j = (k + 1) % 4
      m.quad(foot[k], foot[j], bed[j], bed[k], '#968069', 'ground')
      m.quad(bed[k], bed[j], top[j], top[k], '#a89e88', 'stone')
    }
  }
}

const along = (p, angle, reach, rise) => [p[0] + Math.cos(angle) * reach, p[1] + rise, p[2] + Math.sin(angle) * reach]
const between = (a, b, t) => a.map((v, i) => mix(v, b[i], t))

// A folded blade catches the light along its midrib, with a narrower point at the tip.
function blade(m, base, angle, reach, rise, width, color, kind) {
  const dx = Math.cos(angle), dz = Math.sin(angle)
  const p = (t, side, lift) => [base[0] + dx * reach * t - dz * width * side,
    base[1] + rise * t + lift * width, base[2] + dz * reach * t + dx * width * side]
  const mid = p(0.51, 0, 0.62), tip = p(1, 0, -0.09)
  m.quad(base, p(0.26, 0.77, 0.10), p(0.58, 1, 0.03), mid, color, kind)
  m.tri(mid, p(0.58, 1, 0.03), tip, color, kind)
  const shade = tint(color, 0.88)
  m.quad(base, mid, p(0.61, -0.90, -0.05), p(0.29, -0.86, 0.08), shade, kind)
  m.tri(mid, tip, p(0.61, -0.90, -0.05), shade, kind)
}

// Small patches survive on the banks and leave the worn walk between the flights clear.
function verge(m, stations, height, walk, rand) {
  for (let patch = 0; patch < 24; patch++) {
    const x = mix(stations[0][0] + 0.22, stations[stations.length - 1][0] - 0.22, rand())
    const edge = patch % 3 ? 1 : 2, inward = edge === 1 ? -1 : 1
    const inset = 0.10 + rand() * 0.18, size = 0.65 + rand() * 0.74
    for (let j = 0; j < 3; j++) {
      const px = x + (rand() - 0.5) * 0.26
      const i = stations.findIndex((v) => v[0] >= px), a = stations[i - 1], b = stations[i]
      const t = (px - a[0]) / (b[0] - a[0])
      const pz = mix(a[edge], b[edge], t) + inward * (inset + (rand() - 0.5) * 0.12)
      if (walkDistance(px, pz, walk) < 0.73) continue
      const root = [px, height(px, pz) + 0.008, pz]
      for (let k = 0; k < 5; k++) {
        const c = ['#7b906c', '#8a9b72', '#9ea57b'][(j + k) % 3]
        blade(m, root, k * 1.26 + rand(), (0.09 + rand() * 0.17) * size,
          (0.033 + rand() * 0.115) * size, (0.019 + rand() * 0.025) * size, c, 'grass')
      }
    }
  }
}

// A spray follows its twig in 3D. The town's cutout texture supplies the small leaf silhouettes.
function spray(m, base, angle, reach, rise, width, color) {
  const end = along(base, angle, reach, rise)
  const side = (p, w, drop) => [p[0] - Math.sin(angle) * w, p[1] - drop, p[2] + Math.cos(angle) * w]
  m.quad(side(base, -width * 0.62, 0), side(base, width * 0.62, 0),
    side(end, width, width * 0.22), side(end, -width, -width * 0.12), color, 'leafCard', leafUV)
  for (let j = 0; j < 7; j++) {
    const t = 0.075 + j * 0.136, sign = j % 2 ? -1 : 1
    const bladeReach = width * (1.11 - 0.39 * t)
    blade(m, between(base, end, t), angle + sign * (1.26 - 0.53 * t), bladeReach,
      width * (0.33 - 0.55 * t + 0.13 * sign), bladeReach * 0.255, color, 'leaf')
  }
}

// The shoulders and recessed stem give even the picked apples a distinct profile.
function apple(m, x, y, z, r, blush) {
  m.lathe(x, y, z, [
    [-0.75 * r, 0], [-0.84 * r, 0.36 * r], [-0.43 * r, 0.84 * r],
    [0.15 * r, r], [0.62 * r, 0.88 * r], [0.82 * r, 0.47 * r], [0.58 * r, 0],
  ], blush, 'paint', 8)
  m.rod([x, y + 0.58 * r, z], [x + 0.23 * r, y + 1.45 * r, z], r * 0.105, bark, 'wood', 5, r * 0.07)
}

function fruitingSpur(m, start, angle, reach, rise, scale, rand, bearing) {
  const elbow = along(start, angle - 0.15, reach * 0.53, rise * 0.41)
  const tip = along(elbow, angle + 0.13, reach * 0.47, rise * 0.59)
  m.rod(start, elbow, 0.030 * scale, bark, 'wood', 6, 0.018 * scale)
  m.rod(elbow, tip, 0.019 * scale, '#867356', 'wood', 5, 0.007 * scale)
  for (let i = 0; i < 6; i++) {
    const node = i < 2 ? between(start, elbow, 0.62 + i * 0.27) : between(elbow, tip, (i - 2) / 3)
    const a = angle + (i % 2 ? 1 : -1) * (0.38 + rand() * 1.03)
    const size = scale * (0.75 + rand() * 0.32)
    spray(m, node, a, (0.23 + rand() * 0.22) * size, (0.16 + rand() * 0.26) * size,
      0.21 * size, foliage[Math.floor(rand() * foliage.length)])
  }
  if (bearing) {
    const r = (0.076 + 0.015 * rand()) * Math.min(1.08, scale)
    const c = rand() > 0.38 ? '#b56e59' : '#c69e6a'
    const node = between(elbow, tip, 0.64)
    apple(m, node[0] - 0.23 * r, node[1] - 1.45 * r, node[2], r, c)
  }
}

function bushApple(m, x, z, height, scale, scaffolds, seed) {
  const rand = random(seed), s = scale
  m.at(x, height(x, z), z, rand() * 0.46, (a) => {
    const foot = [0, -0.055, 0], knee = [0.13 * s, 0.56 * s, -0.07 * s]
    const fork = [-0.025 * s, s * 1.04, 0.075 * s]
    a.rod(foot, knee, 0.169 * s, bark, 'outsidewood', 8, 0.112 * s)
    a.rod(knee, fork, 0.117 * s, bark, 'outsidewood', 8, 0.099 * s)
    for (let i = 0; i < 4; i++) {
      const root = along(foot, i * 1.61 + 0.2, (0.27 + rand() * 0.12) * s, 0)
      a.rod(root, [0.028 * s, 0.19 * s, 0], 0.046 * s, bark, 'outsidewood', 6, 0.084 * s)
    }
    // Old heading cut inside the open centre, with the live scaffold growing past it.
    const stub = along(fork, 2.3, 0.115 * s, 0.27 * s)
    a.rod(fork, stub, 0.091 * s, bark, 'outsidewood', 7, 0.069 * s)
    a.rod(stub, along(stub, 2.3, 0.004, 0.009), 0.064 * s, '#ba9874', 'wood', 7, 0)
    scaffolds.forEach(([angle, width, lift], i) => {
      const start = between(knee, fork, [0.43, 0.92, 0.64, 1][i])
      const hand = i % 2 ? -1 : 1, spread = width * s, bend = angle - 0.38 * hand
      const heel = along(start, angle, 0.32 * spread, 0.31 * lift * s)
      const wrist = along(heel, bend, 0.45 * spread, 0.15 * lift * s)
      const end = along(wrist, bend + 0.43 * hand, 0.23 * spread, 0.37 * lift * s)
      a.rod(start, heel, 0.091 * s, bark, 'outsidewood', 7, 0.072 * s)
      a.rod(heel, wrist, 0.075 * s, bark, 'outsidewood', 7, 0.052 * s)
      a.rod(wrist, end, 0.054 * s, bark, 'outsidewood', 6, 0.029 * s)
      const sideAngle = angle + hand * 1.02
      const lateral = along(heel, sideAngle, 0.44 * spread, 0.36 * s)
      a.rod(heel, lateral, 0.053 * s, bark, 'outsidewood', 6, 0.027 * s)
      fruitingSpur(a, lateral, sideAngle + 0.21, 0.34 * spread, 0.33 * s, s, rand, i % 2 === 0)
      // A short renewal shoot beside the older fruiting wood breaks up the crown's profile.
      const bud = between(heel, wrist, 0.41), crook = along(bud, angle - hand * 1.07, 0.22 * s, 0.34 * s)
      a.rod(bud, crook, 0.039 * s, bark, 'outsidewood', 6, 0.021 * s)
      fruitingSpur(a, crook, angle - hand * 1.47, 0.36 * s, i % 2 ? 0.085 * s : 0.31 * s, 0.94 * s, rand, false)
      fruitingSpur(a, wrist, bend - 1.12, 0.42 * spread, 0.24 * s, s, rand, i % 2 === 0)
      fruitingSpur(a, end, bend + 0.68, 0.36 * spread, 0.25 * s, s, rand, true)
      fruitingSpur(a, end, bend - 0.36, 0.29 * spread, (0.33 + rand() * 0.2) * s, s, rand, false)
    })
  })
}

function espalier(m, height) {
  const rand = random(4203)
  const p = (u, h, depth = 0) => {
    const x = 20.83 + u, z = -38.06 - u * 0.24
    return [x, height(x, z) + h, z + depth]
  }
  for (const u of [-1.61, 1.66]) {
    const top = p(u * 1.015, 1.58 + u * 0.023)
    m.rod(p(u, -0.035), top, 0.062, '#908269', 'outsidewood', 7, 0.047)
    m.rod(top, [top[0], top[1] + 0.032, top[2]], 0.047, '#bca886', 'wood', 7, 0.019)
  }
  for (const h of [0.66, 1.19])
    m.rod(p(-1.62, h), p(1.68, h), 0.012, '#74776b', 'iron', 5)
  const stem = p(-0.13, 0.46, 0.07), fork = p(-0.03, 1.02, 0.065)
  m.rod(p(-0.20, -0.035, 0.07), stem, 0.087, bark, 'outsidewood', 7, 0.061)
  m.rod(stem, fork, 0.064, bark, 'outsidewood', 7, 0.042)
  for (const [tier, side, length] of [[0, -1, 1.41], [0, 1, 1.55], [1, -1, 1.14], [1, 1, 1.36]]) {
    const h = tier ? 1.19 : 0.66, start = tier ? fork : stem
    const elbow = p(side * 0.35, h - 0.025, 0.085), end = p(side * length, h + 0.035, 0.05)
    m.rod(start, elbow, tier ? 0.037 : 0.051, bark, 'wood', 6, 0.032)
    m.rod(elbow, end, 0.034, bark, 'wood', 6, 0.013)
    const tie = between(elbow, end, 0.60)
    const left = p(-1.62, h), right = p(1.68, h)
    const wire = between(left, right, (tie[0] - left[0]) / (right[0] - left[0]))
    m.at(...between(tie, wire, 0.42), Math.PI / 2 + 0.23, (a) =>
      a.ring(0, 0, 0, 0.065, 0.053, 0.031, '#b99b70', 'wood', 8))
    for (let j = 0; j < 3; j++) {
      const pos = between(elbow, end, (j + 0.65) / 3)
      fruitingSpur(m, pos, (side > 0 ? 0 : Math.PI) + (j % 2 ? -0.8 : 0.49),
        0.16 + rand() * 0.10, 0.15 + rand() * 0.11, 0.68, rand, j === (tier ? 1 : 2))
    }
  }
}

function pickingLadder(m, height) {
  const x = 21.96, z = -41.93
  m.at(x, height(x, z), z, 0.91, (a) => {
    const rail = (side, t) => [side * mix(0.46, 0.135, t), mix(-0.04, 2.09, t), mix(0.46, -0.14, t)]
    for (const side of [-1, 1]) a.beam(rail(side, 0), rail(side, 1), 0.071, 0.093, '#ae8a60', 'outsidewood')
    for (let i = 1; i <= 6; i++) {
      const t = i / 7
      a.beam(rail(-1, t), rail(1, t), 0.058, 0.107, '#c7a67a', 'outsidewood')
    }
    a.rod([0.04, -0.045, -0.86], [0, 2.02, -0.145], 0.048, '#978369', 'outsidewood', 7, 0.039)
    a.rod([-0.175, 2.02, -0.121], [0.175, 2.02, -0.121], 0.029, '#63695e', 'iron', 8)
  })
}

function pickingBasket(m, height) {
  const x = 22.66, z = -41.66
  m.at(x, height(x, z) + 0.012, z, -0.34, (a) => {
    const rim = (i, t) => [Math.cos(i * TAU / 14) * mix(0.236, 0.344, t), t * 0.245,
      Math.sin(i * TAU / 14) * mix(0.149, 0.226, t)]
    for (let i = 0; i < 14; i++) {
      a.quad(rim(i + 0.025, 0), rim(i + 0.025, 1), rim(i + 0.975, 1), rim(i + 0.975, 0),
        i % 3 === 1 ? '#b49269' : '#a5845e', 'wood')
      a.tri([0, 0.035, 0], rim(i + 1, 0.14), rim(i, 0.14), '#8e7354', 'wood')
      for (const t of [0.20, 0.67, 1]) a.rod(rim(i, t), rim(i + 1, t), 0.014, '#c2a57d', 'wood', 5)
    }
    const handle = (i) => [0.018 * Math.sin(i * Math.PI / 8), 0.22 + 0.30 * Math.sin(i * Math.PI / 8),
      0.219 * Math.cos(i * Math.PI / 8)]
    for (let i = 0; i < 8; i++) a.rod(handle(i), handle(i + 1), 0.018, '#be9e72', 'wood', 6)
    for (const [xx, zz] of [[-0.152, -0.056], [-0.083, 0.071], [0.002, -0.058], [0.079, 0.069], [0.151, -0.054]])
      apple(a, xx, 0.094, zz, 0.072, '#b98661')
    for (const [xx, zz, h, c] of [[-0.16, 0.04, 0.218, '#b87458'], [-0.046, -0.081, 0.229, '#d2a66b'],
      [0.13, 0.005, 0.222, '#b7785e'], [-0.008, 0.064, 0.216, '#bf8964']]) apple(a, xx, h, zz, 0.079, c)
  })
}

export function hillsideOrchard(m) {
  const lower = terrace(m, [
    [17.62, -37.94, -39.60], [18.85, -37.94, -39.75], [19.14, -36.90, -39.83],
    [20.50, -37.04, -40.04], [22.45, -37.52, -40.55], [24.33, -38.13, -41.05],
    [25.66, -38.74, -41.22], [26.20, -39.24, -40.98],
  ], [[18.23, -37.94], [18.54, -38.64], [20.14, -39.12], [21.96, -39.56], [23.38, -40.52]],
  [[20.63, -37.94, 0.48], [23.98, -39.06, 0.78]], 247)
  const upper = terrace(m, [
    [17.73, -40.17, -42.54], [18.63, -40.04, -42.98], [20.39, -40.34, -43.56],
    [22.14, -40.94, -44.04], [22.98, -41.24, -44.35], [23.24, -43.15, -44.43],
    [24.40, -43.15, -44.68], [24.67, -42.03, -44.87], [25.58, -42.20, -45.10], [26.12, -42.74, -44.98],
  ], [[23.82, -43.15], [23.32, -43.64], [22.56, -43.20], [21.84, -42.30], [20.86, -41.67]],
  [[20.35, -41.88, 0.95]], 602)

  flight(m, [18.10, -35.53], [18.23, -37.96], (x, z) => ground(x, z) + 0.052, lower, 8)
  flight(m, [23.38, -40.52], [23.82, -43.17], lower, upper, 7)
  espalier(m, lower)
  bushApple(m, 23.98, -39.06, lower, 0.95, [[-0.34, 0.85, 1.18], [1.58, 1.04, 0.73], [3.78, 1.20, 1.0]], 362)
  bushApple(m, 20.35, -41.88, upper, 1.13, [[-0.55, 1.24, 0.88], [1.15, 0.78, 0.78],
    [2.86, 1.13, 0.92], [4.44, 0.92, 1.22]], 813)
  pickingLadder(m, upper)
  pickingBasket(m, upper)
}
