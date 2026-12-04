import { buildRidgeStoop } from './hill-entries.js'
import { orchardSpring } from '#lythomere/nature/brumere-river-gardens/orchard-spring.js'
import { TAU, random, mix, blend } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { ground, bank, quay, upper, lane, ridge, railZ, railY, tangent, pavementEdge } from './geography.js'
import { bench, pot, crate, barrel, leaves, planter, bike, fence } from '#lythomere/objects/brumere-everyday-objects/objects.js'
import { signFace } from '#lythomere/atmosphere/brumere-surface-finishes/surfaces.js'

const springX = -.28, springZ = lane(springX) - 4.4
export const springCourt = {
  x: springX, z: springZ, rx: 3.75, rz: 2.65,
  walks: [
    { width: 1.38, points: [[springX - 3.3, springZ], [springX - 2.8, springZ + 1.42], [springX - 2.05, lane(springX) - .25]] },
    { width: 1.06, points: [[springX + .65, springZ - 1.35], [springX + 1.8, springZ - 2.85], [springX + 2.18, bank(springX + 2, 1) + 1.07]] },
  ],
}

function lanePath(m, pts, width, col = '#b5a78b', mat = 'pave', dy = 0.08) {
  const samples = [pts[0]]
  for (let j = 1; j < pts.length; j++) {
    const [x, z] = pts[j - 1], [ex, ez] = pts[j]
    const pieces = Math.max(1, Math.ceil(Math.hypot(ex - x, ez - z) / 0.62))
    for (let k = 1; k <= pieces; k++) samples.push([mix(x, ex, k / pieces), mix(z, ez, k / pieces)])
  }
  let A, B
  for (let j = 0; j < samples.length; j++) {
    const at = samples[j],
      next = samples[Math.min(j + 1, samples.length - 1)],
      prev = samples[Math.max(j - 1, 0)],
      a = Math.atan2(next[1] - prev[1], next[0] - prev[0]),
      nx = (-Math.sin(a) * width) / 2,
      nz = (Math.cos(a) * width) / 2
    const point = (s) => {
      const x = at[0] + s * nx,
        z = at[1] + s * nz
      return [x, ground(x, z) + dy, z]
    }
    const a0 = point(-1),
      b0 = point(1)
    if (A)
      m.quad(
        A,
        B,
        b0,
        a0,
        col,
        mat,
        [A, B, b0, a0].map((p) => [p[0], p[2]]),
      )
    A = a0
    B = b0
  }
}
function court(m, cx, cz, rx, rz, col, dy = 0.083) {
  const n = 28,
    y = ground(cx, cz) + dy
  for (let j = 0; j < n; j++) {
    const t = (j * TAU) / n,
      u = ((j + 1) * TAU) / n,
      p = (a) => {
        const x = cx + rx * Math.cos(a),
          z = cz + rz * Math.sin(a)
        return [x, ground(x, z) + dy, z]
      }
    const a = p(t),
      b = p(u)
    m.tri([cx, y, cz], b, a, col, 'pave', [
      [cx, cz],
      [b[0], b[2]],
      [a[0], a[2]],
    ])
  }
}
function wall(m, a, b, h, col = '#a39d85') {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]),
    n = Math.ceil(len / 0.66)
  for (let j = 0; j < n; j++) {
    const u = (j + 0.5) / n,
      x = mix(a[0], b[0], u),
      z = mix(a[1], b[1], u),
      y = ground(x, z)
    m.at(x, y, z, -Math.atan2(b[1] - a[1], b[0] - a[0]), (p) => {
      p.box(0, h * 0.42, 0, len / n + 0.025, h * 1.16, 0.24, col, 'stone')
      p.box(0, h + 0.02, 0, len / n - 0.016, 0.096, 0.33, '#c1b596', 'stone')
    })
  }
  for (const [x, z] of [a, b]) {
    const y = ground(x, z)
    m.box(x, y + h * 0.52, z, 0.32, h * 1.2, 0.32, col, 'stone')
    m.box(x, y + h * 1.13, z, 0.41, 0.1, 0.41, '#c6b89a', 'stone')
  }
}
function leanTo(m, x, z, w, d, angle, seed) {
  const y = ground(x, z) + 0.07
  m.at(x, y, z, angle, (a) => {
    a.box(0, 0.085, 0, w + 0.2, 0.22, d + 0.22, '#9c9079', 'stone')
    a.box(0, 0.73, 0, w, 1.33, d, '#9c9680', 'outsidewood')
    const h = 1.63
    a.quad(
      [-w * 0.55, h - 0.12, d * 0.59],
      [w * 0.55, h - 0.12, d * 0.59],
      [w * 0.55, h + 0.27, -d * 0.59],
      [-w * 0.55, h + 0.27, -d * 0.59],
      seed % 2 ? '#76867b' : '#a68d72',
      'zinc',
    )
    a.box(-w * 0.18, 0.68, d / 2 + 0.02, w * 0.39, 1.17, 0.066, '#718477', 'outsidewood')
    a.box(w * 0.25, 0.96, d / 2 + 0.04, w * 0.29, 0.48, 0.073, '#6e7971', 'wood')
    a.box(w * 0.25, 0.98, d / 2 + 0.08, w * 0.23, 0.37, 0.046, '#abbbab', 'glass')
    a.box(w * 0.25, 0.98, d / 2 + 0.12, 0.04, 0.37, 0.028, '#7e8571', 'wood')
    a.rod([-w * 0.32, 0.64, d * 0.56], [-w * 0.32, 0.76, d * 0.56], 0.021, '#ac9c78', 'brass')
    barrel(a, w * 0.39, 0, d * 0.64, 0.68)
  })
}
function produceStand(m, x, z, angle) {
  const y = ground(x, z) + 0.1
  m.at(x, y, z, angle, (a) => {
    for (const xx of [-0.86, 0.86])
      for (const zz of [-0.42, 0.42]) a.box(xx, 0.91, zz, 0.066, 1.88, 0.064, '#8e7152', 'wood')
    for (const zz of [-0.43, 0.43]) a.box(0, 1.76, zz, 1.98, 0.1, 0.09, '#aa8c65', 'wood')
    for (let k = 0; k < 9; k++) {
      const lo = -1.02 + k * 0.228,
        hi = lo + 0.23,
        c = k % 2 ? '#c4ad82' : '#809386'
      a.quad([lo, 1.71, 0.6], [hi, 1.71, 0.6], [hi, 1.98, 0], [lo, 1.98, 0], c, 'cloth')
      a.quad([lo, 1.98, 0], [hi, 1.98, 0], [hi, 1.75, -0.58], [lo, 1.75, -0.58], c, 'cloth')
      a.box((lo + hi) / 2, 1.67, 0.6, 0.23, 0.1, 0.035, c, 'cloth')
    }
    a.box(0, 0.53, 0, 1.83, 0.09, 0.89, '#aa8964', 'wood')
    for (let k = 0; k < 3; k++) {
      const xx = (k - 1) * 0.56
      a.box(xx, 0.61, 0, 0.5, 0.12, 0.66, '#ad8c63', 'wood')
      for (let j = 0; j < 12; j++) {
        const px = xx + ((j % 3) - 1) * 0.126,
          pz = (Math.floor(j / 3) - 1.5) * 0.13
        a.lathe(
          px,
          0.66,
          pz,
          [
            [0, 0.043],
            [0.045, 0.072],
            [0.086, 0.055],
            [0.091, 0.023],
          ],
          ['#cbab64', '#a57d62', '#8e9a65'][k],
          'inner',
          7,
        )
      }
    }
    crate(a, -1.11, 0, 0.05, 0.72)
    crate(a, -1.1, 0.3, 0.04, 0.61)
  })
}
function marketPavilion(m) {
  const x = 21.45,
    z = -10.65,
    y = ground(x, z) + 0.12
  court(m, x, z, 2.35, 2.13, '#c4b49b')
  lanePath(
    m,
    [
      [21.45, -9.5],
      [22.07, -7.68],
      [23.55, -5.66],
    ],
    1.45,
  )
  lanePath(
    m,
    [
      [21.1, -12.08],
      [21.25, -14.6],
      [20.66, -17.2],
      [21.06, -20.1],
      [21.97, -22.6],
      [23.1, -24.7],
    ],
    1.13,
    '#baac93',
  )
  m.at(x, y, z, 0.16, (a) => {
    a.disk(0, 0, 0, 1.5, 0.19, '#b8a98b', 'stone', 8)
    a.disk(0, 0.13, 0, 1.34, 0.17, '#cbbda2', 'pave', 8)
    const col = '#718b7b'
    for (let j = 0; j < 8; j++) {
      const t = ((j + 0.5) * TAU) / 8,
        px = 1.15 * Math.sin(t),
        pz = 1.15 * Math.cos(t)
      a.lathe(
        px,
        0.2,
        pz,
        [
          [0, 0.09],
          [0.09, 0.102],
          [0.17, 0.065],
          [0.25, 0.041],
          [1.66, 0.034],
          [1.72, 0.065],
          [1.79, 0.079],
        ],
        col,
        'iron',
        8,
      )
      a.beam([px, 1.59, pz], [px * 0.84, 2.03, pz * 0.84], 0.039, 0.047, col, 'iron')
    }
    a.lathe(
      0,
      1.98,
      0,
      [
        [0, 1.5],
        [0.08, 1.51],
        [0.16, 1.34],
        [0.48, 0.87],
        [0.61, 0.53],
        [0.7, 0.34],
        [0.73, 0.32],
      ],
      '#80998a',
      'zinc',
      8,
    )
    a.lathe(
      0,
      2.69,
      0,
      [
        [0, 0.29],
        [0.24, 0.23],
        [0.27, 0.34],
        [0.4, 0.16],
        [0.53, 0.04],
        [0.71, 0.015],
      ],
      '#98a38a',
      'zinc',
      8,
    )
    for (let j = 0; j < 8; j++) {
      const t = (j * TAU) / 8
      const p = (r, h) => [Math.sin(t) * r, h, Math.cos(t) * r]
      a.beam(p(1.5, 2.08), p(0.86, 2.47), 0.037, 0.041, '#a2af96', 'brass')
      a.beam(p(0.86, 2.47), p(0.32, 2.7), 0.029, 0.035, '#a2af96', 'brass')
    }
    for (const xx of [-0.58, 0.5]) {
      a.box(xx, 0.52, -0.19, 0.51, 0.65, 0.52, '#ac8e66', 'wood')
      pot(a, xx, 0.86, -0.19, 0.64, xx < 0 ? 52 : 35, true)
    }
    a.at(-0.48, 0.21, 0.59, 0.32, (b) => crate(b, 0, 0, 0, 0.61))
  })
}
export function courtyards(m, lots, ledger) {
  marketPavilion(m)
  for (const l of lots) {
    if (l.bespokeCourt) continue
    const { x, z, w, d, angle: a } = l,
      C = Math.cos(a),
      S = Math.sin(a),
      P = (lx, lz) => [x + lx * C + lz * S, z - lx * S + lz * C]
    const door = l.sign >= 0 ? w * 0.275 : -w * 0.12,
      road = l.zone === 'hill' ? ridge : l.zone === 'fore' ? lane : l.zone === 'upper' ? upper : quay
    if (l.ridgePorch) {
      buildRidgeStoop(m, l)
    } else if (l.zone === 'railward') {
      const pt = P(w / 2 + 0.62, d / 2 + 0.57),
        pt2 = P(w / 2 + 0.67, -d / 2 - 1)
      lanePath(m, [P(door, d / 2 + 0.63), pt, pt2, [pt2[0] + 0.42, ridge(pt2[0] + 0.42) + pavementEdge(ridge) - 0.06]], 1.03)
    } else if (l.style !== 'mill') {
      const front = P(door, d / 2 + 0.51)
      const endX = front[0] + 0.26
      const curbZ = road(endX) + Math.sign(front[1] - road(endX)) * (pavementEdge(road) - 0.07)
      if (Math.abs(front[1] - road(endX)) > pavementEdge(road) - 0.12) lanePath(
        m,
        [front, [endX, curbZ]],
        l.sign >= 0 ? 1.4 : 1.0,
        '#bcae94',
        'pave',
        0.102,
      )
    }
    if (l.zone === 'quay' && l.style !== 'mill') {
      const pts = [
        P(-w / 2 - 0.11, d / 2 + 0.06),
        P(w / 2 + 0.12, d / 2 + 0.06),
        P(w / 2 + 0.12, d / 2 + 1.26),
        P(-w / 2 - 0.11, d / 2 + 1.26),
      ]
      const pp = pts.map(([xx, zz]) => [xx, ground(xx, zz) + 0.088, zz])
      m.quad(
        pp[3],
        pp[2],
        pp[1],
        pp[0],
        '#bcb09a',
        'pave',
        pp
          .slice()
          .reverse()
          .map((v) => [v[0], v[2]]),
      )
      const back = P(0, -d / 2 - 1.14)
      court(m, ...back, w * 0.52, 1.45, '#b5a68d')
      if (l.id % 3 !== 0) {
        const p = P(-w * 0.46, -d / 2 - 0.1),
          q = P(-w * 0.46, -d / 2 - 2.18)
        wall(m, p, q, 0.58)
        const a = P(-w * 0.46, -d / 2 - 2.18),
          b = P(w * 0.13, -d / 2 - 2.18)
        wall(m, a, b, 0.54)
      }
      if (l.id % 3 === 1) {
        const p = P(w * 0.26, -d / 2 - 0.85)
        leanTo(m, ...p, w * 0.41, 1.45, a, l.id)
      }
    } else if (l.zone !== 'quay' && l.style !== 'hall') {
      const side = l.id % 2 ? 1 : -1
      const p = P(side * (w / 2 + 0.5), d * 0.43),
        q = P(side * (w / 2 + 0.5), l.ridgePorch && l.style === 'bay' ? -d*.50 : -d*.54-1.4)
      wall(m, p, q, l.zone === 'hill' ? 0.58 : 0.41)
      const f = P(side * (w / 2 + 0.5), -d * 0.54 - 1.4),
        b = P(-side * w * 0.16, -d * 0.54 - 1.4)
      if (!(l.ridgePorch && l.style === 'bay')) wall(m, f, b, 0.47)
      const back = P(0, -d * 0.52 - 0.83)
      court(m, ...back, w * 0.47, 1.07, '#b8ab8d')
      if (l.id % 3 === 0 && l.style !== 'glasshouse') {
        const p = P(-side * w * 0.29, -d / 2 - 1.1)
        leanTo(m, ...p, w * 0.43, 1.6, a + 0.12, l.id)
      }
      if (l.id % 2 === 0) {
        const q = P(side * (w * 0.5 + 0.34), d * 0.16),
          y = ground(...q)
        m.at(q[0], y + 0.06, q[1], a + Math.PI / 2, (b) => planter(b, 0, 0, 0, 1.28, l.id))
      }
    }
  }
  const { x: fx, z: fz, rx, rz, walks } = springCourt
  court(m, fx, fz, rx, rz, '#bda98f', 0.1)
  orchardSpring(m, fx, fz)
  for (const walk of walks) lanePath(m, walk.points, walk.width)
  for (const xx of [-2.28, 2.19]) {
    bench(m, fx + xx, ground(fx + xx, fz) + 0.14, fz, xx < 0 ? Math.PI / 2 : -Math.PI / 2, 1.3)
    pot(m, fx + xx, ground(fx + xx, fz + 0.91) + 0.12, fz + 0.91, 0.62, 37, true)
  }
  const mx = 6.2,
    mz = upper(6.2) - 2.07
  court(m, mx, mz, 2.0, 1.6, '#b4a48c')
  produceStand(m, mx, mz, -0.22)
  const m2 = -18.3,
    z2 = railZ(m2) - 4.0
  court(m, m2, z2, 2.6, 1.6, '#ae9f85')
  produceStand(m, m2, z2, 0.31)
  for (const [xx, zz, rx, rz] of [
    [-18, -25, 2, 1.2],
    [30, -31, 2.2, 1.4],
  ]) {
    const pts = [
      [xx - 2.1, zz + 0.44],
      [xx - 0.63, zz - 1],
      [xx + 1.68, zz - 1.6],
    ]
    wall(m, pts[0], pts[1], 0.64)
    wall(m, pts[1], pts[2], 0.58)
  }
  for (const [x, z] of [
    [-35.2, -17.8],
    [40.7, -13.8],
  ]) {
    const y = ground(x, z)
    m.at(x, y + 0.04, z, 0.27, (b) => {
      for (let j = 0; j < 4; j++)
        b.box(0, -0.075 + j * 0.118, -j * 0.21, 1.23, 0.22, 0.33, '#b2a58c', 'stone')
    })
  }
}
