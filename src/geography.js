import { mix, smooth, noise } from '#lythomere/objects/brumere-everyday-objects/model.js'

import { bank, ground, halfRiver, lane, quay, railY, railZ, ridge, riverZ, tangent, upper } from './valley.js'
import { extendParcels } from './town-plan.js'
export { bank, ground, halfRiver, lane, quay, railY, railZ, ridge, riverZ, tangent, upper }

export const roadWidth = { quay: 3.25, upper: 2.4, lane: 2.45, ridge: 2.2 }
const streets = [quay, upper, lane, ridge]
export function roadDistance(x, z) {
  return Math.min(
    ...streets.map((f, i) => Math.abs(z - f(x)) - [1.9, 1.43, 1.48, 1.35][i]),
    Math.abs(z - railZ(x)) - 1.65,
  )
}
export const crossings = [-23.1, 24.9]
export function linksX(x, z) {
  return x + Math.sin((z - riverZ(x)) * 0.064) * 1.05
}
// The bridge decks predate the pedestrian links. Survey their southern joints so the
// new landings meet both the existing deck and the crown of the approach road.
export function pedestrianBridge(x) {
  const iron = x > 0, z = riverZ(x), angle = (iron ? .05 : .057) - Math.PI / 2
  const c = Math.cos(angle), s = Math.sin(angle), halfRun = halfRiver(x) + (iron ? .825 : 1)
  const by = Math.max(ground(x, bank(x, -1)), ground(x, bank(x, 1)))
  const deck = u => iron ? by + .323 : Math.max(by + .28, by + .16 + .71 * Math.cos(Math.min(1, Math.abs(u) / halfRun) * Math.PI / 2))
  const landingStart = halfRun - .33, landingEnd = halfRun + (iron ? 1.55 : 1.20), landingHalf = iron ? .585 : 1.10
  const local = (xx, zz) => [(xx - x) * c - (zz - z) * s, (xx - x) * s + (zz - z) * c]
  function landingY(u, v = 0) {
    const t = (u - landingStart) / (landingEnd - landingStart)
    const xx = x + c * landingEnd + s * v, zz = z - s * landingEnd + c * v
    return mix(deck(landingStart) + .014, ground(xx, zz) + .116, t)
  }
  return { id: iron ? 'iron-bridge' : 'stone-bridge', x, z, angle, local, halfRun, deck,
    halfWidth: iron ? .795 : 1.33, landingStart, landingEnd, landingHalf, landingY }
}

function makeBridgeLanding(m, bridge) {
  const { x, z, angle, landingHalf: w, landingStart: first, landingEnd: last, landingY: h } = bridge
  m.at(x, 0, z, angle, a => {
    for (let i = 0; i < 7; i++) {
      const lo = mix(first, last, i / 7), hi = mix(first, last, (i + 1) / 7)
      const lip = .075
      for (const [v, end, kerb] of [[-w, -w + lip, true], [-w + lip, w - lip, false], [w - lip, w, true]]) {
        const face = [[lo, h(lo, end), end], [hi, h(hi, end), end], [hi, h(hi, v), v], [lo, h(lo, v), v]]
        a.quad(...face, kerb ? '#c1b4a3' : i % 2 ? '#b3a897' : '#b7ae9b', kerb ? 'stone' : 'setts', face.map(([u,,z]) => [u,z]))
      }
      for (const side of [-1, 1]) {
        const v = side * w
        const trim = [[lo,h(lo,v) - .37,v],[hi,h(hi,v) - .37,v],[hi,h(hi,v),v],[lo,h(lo,v),v]]
        a.quad(...(side > 0 ? trim : trim.reverse()), '#a49c8d', 'stone')
      }
    }
  })
}
export function depositTerrain(m, sampleCover) {
  const steps = [
    0,
    0.37,
    ...Array.from({ length: 102 }, (_, i) => (i + 1) * 0.75),
    83,
    93,
    106,
    120,
    145,
    180,
  ]
  for (const side of [-1, 1]) {
    const point = (x, d) => {
      const z = bank(x, side) + d * side,
        y = ground(x, z)
      const nx = (ground(x - 0.15, z) - ground(x + 0.15, z)) / 0.3,
        nz = d < 0.38 ? 0 : (ground(x, z - 0.15) - ground(x, z + 0.15)) / 0.3,
        L = Math.hypot(nx, 1, nz)
      return {
        p: [x, y, z],
        col: sampleCover(x, z, side, d, Math.hypot(nx, nz)),
        uv: [x, z],
        n: [nx / L, 1 / L, nz / L],
      }
    }
    let prev = null
    for (let x = -185; x <= 185; x += Math.abs(x) < 74 ? 0.75 : 1.5) {
      const batch = m.batch('ground')
      const row = steps.map((distance) => {
        const sample = point(x, distance), index = batch.p.length / 3
        m.vertex(batch, sample.p, sample.n, sample.uv, sample.col)
        return index
      })
      if (prev) for (let j = 1; j < row.length; j++) {
        const a = prev[j - 1], b = prev[j], c = row[j], d = row[j - 1]
        if (side > 0) batch.i.push(a, b, c, a, c, d)
        else batch.i.push(d, c, b, d, b, a)
      }
      prev = row
    }
  }
  for (let x = -185; x < 185; x += 1.5)
    for (const s of [-1, 1]) {
      const z0 = bank(x, s),
        z1 = bank(x + 1.5, s),
        v = [
          [x, ground(x, z0), z0],
          [x + 1.5, ground(x + 1.5, z1), z1],
          [x + 1.5, -1.15, z1 - s * 0.55],
          [x, -1.15, z0 - s * 0.55],
        ]
      if (s < 0) v.reverse()
      m.quad(...v, '#897e69', 'stone')
    }
}
export function ribbon(m, fn, x0, x1, half, color, mat = 'pave', dy = 0.05, offset = 0, increment = 0.8) {
  for (let x = x0; x < x1 - 0.001; x += increment) {
    const end = Math.min(x1, x + increment)
    const p = (xx, w) => {
      const z = fn(xx) + offset + w
      return [xx, ground(xx, z) + dy, z]
    }
    const a = p(x, half),
      b = p(end, half),
      c = p(end, -half),
      d = p(x, -half)
    m.quad(a, b, c, d, color, mat, [
      [x, offset + half],
      [end, offset + half],
      [end, offset - half],
      [x, offset - half],
    ])
  }
}
const streetProfiles = new Map([
  [quay, { half: 1.7, colour: '#9a9690', finish: 'setts' }],
  [upper, { half: 1.25, colour: '#858982', finish: 'macadam' }],
  [lane, { half: 1.33, colour: '#9a9986', finish: 'macadam' }],
  [ridge, { half: 1.17, colour: '#8e826c', finish: 'macadam' }],
])
export const pavementEdge = (street) => streetProfiles.get(street).half + 0.48

const kerbHalf = .065, kerbTop = .095
export function streetKerbPoint(street, x, side) {
  const z = street(x) + side * (streetProfiles.get(street).half + kerbHalf)
  return [x, ground(x, z) + kerbTop, z]
}

export function streetSurfaces(m) {
  // Shared edges keep the crown of the road, its kerbstones and its pavements together on slopes.
  for (const [street, { half, colour, finish }] of streetProfiles) {
    const offsets = [-half - 0.48, -half - kerbHalf, -half + kerbHalf, 0, half - kerbHalf, half + kerbHalf, half + 0.48]
    const lift = [0.077, kerbTop, 0.075, 0.104, 0.075, kerbTop, 0.077]
    const village = street === quay || street === upper
    const shoulder = village ? '#b2a597' : '#998c75'
    const edging = village ? '#b0a28e' : '#a3977a'
    let previous
    for (let x = -133; x <= 133; x += 0.5) {
      const row = offsets.map((off, j) => {
        const verge =
          village || (j !== 0 && j !== 6) ? 0 : Math.sign(off) * (noise(x * 0.41, j * 0.87) - 0.5) * 0.38
        const z = street(x) + off + verge
        return [x, ground(x, z) + lift[j], z]
      })
      if (previous)
        for (let j = 0; j < 6; j++) {
          const kerb = j === 1 || j === 4,
            pavement = j === 0 || j === 5
          const face = [previous[j + 1], row[j + 1], row[j], previous[j]]
          m.quad(
            ...face,
            kerb ? edging : pavement ? shoulder : colour,
            kerb ? 'stone' : pavement ? (village ? 'pave' : 'macadam') : finish,
            [
              [x - 0.5, offsets[j + 1]],
              [x, offsets[j + 1]],
              [x, offsets[j]],
              [x - 0.5, offsets[j]],
            ],
          )
        }
      previous = row
    }
  }
  for (const cx of crossings)
    for (const [a, b] of [
      [ridge(cx) - 1, bank(cx, -1) - 0.2],
      [bank(cx, 1) + 0.2, lane(cx) + 2.2],
    ]) {
      for (let z = a; z < b; z += 0.65) {
        const e = Math.min(b, z + 0.65),
          W = cx < 0 ? 1.34 : 0.91,
          p = (zz, side) => {
            const x = linksX(cx, zz) + W * side
            return [x, ground(x, zz) + 0.11, zz]
          }
        m.quad(p(e, -1), p(e, 1), p(z, 1), p(z, -1), '#a69a87', 'setts', [
          [0, e],
          [W * 2, e],
          [W * 2, z],
          [0, z],
        ])
      }
    }
  for (const crossing of crossings) makeBridgeLanding(m, pedestrianBridge(crossing))
  for (const s of [-1, 1]) {
    const spans =
      s < 0
        ? [[-48, 46]]
        : [
            [-33, -10.5],
            [5, 37],
          ]
    for (const [a, b] of spans) {
      const fun = (x) => bank(x, s)
      ribbon(m, fun, a, b, 0.92, '#c6b99e', 'pave', 0.082, s * 1.0)
      for (let x = a; x < b; x += 1.25) {
        const e = Math.min(b, x + 1.25),
          z0 = fun(x),
          z1 = fun(e),
          y0 = ground(x, z0),
          y1 = ground(e, z1),
          f0 = z0 - s * 0.12,
          f1 = z1 - s * 0.12
        let pts = [
          [x, -0.52, f0],
          [e, -0.52, f1],
          [e, y1 + 0.1, f1],
          [x, y0 + 0.1, f0],
        ]
        if (s > 0) pts.reverse()
        m.quad(
          ...pts,
          '#998f7b',
          'stone',
          s < 0
            ? [
                [x, -0.52],
                [e, -0.52],
                [e, y1],
                [x, y0],
              ]
            : [
                [x, y0],
                [e, y1],
                [e, -0.52],
                [x, -0.52],
              ],
        )
        m.at((x + e) / 2, (y0 + y1) / 2 + 0.11, (z0 + z1) / 2, tangent(fun, (x + e) / 2), (a) =>
          a.box(
            0,
            0,
            0,
            (e - x) * Math.sqrt(1 + ((z1 - z0) / (e - x)) ** 2) - 0.012,
            0.17,
            0.53,
            '#d2c3a4',
            'stone',
          ),
        )
      }
    }
  }
}

// Frontage, depth, storey count, wall colour, roof form and shop sign are chosen by lot.
const waterfront = [
  [-44, 6.2, 4.6, 2, '#d5bb91', 'mill', 4],
  [-36.4, 5.0, 4.4, 2, '#c98e7f', 'gable', 15],
  [-30.7, 4.35, 4.5, 3, '#d6bd96', 'timber', 3],
  [-17.3, 5, 4.3, 2, '#a9b7ab', 'dutch', 9],
  [-11.5, 4.8, 4.85, 3, '#c88973', 'mansard', 11],
  [-5.5, 5.45, 4.7, 2, '#d2b48c', 'bindery', 0],
  [1.25, 5.1, 4.4, 3, '#a8b8b3', 'bay', 5],
  [7.3, 5.2, 4.2, 2, '#bf937b', 'timber', 10],
  [13.2, 5.25, 4.7, 2, '#edcba3', 'bakery', 1],
  [19.5, 4.1, 4.1, 3, '#c3a79b', 'gable', 14],
  [31, 5.65, 4.6, 2, '#9fae9b', 'inn', 3],
  [38.2, 4.8, 4.2, 2, '#d9b79b', 'dutch', 6],
  [45.3, 5.4, 4.75, 2, '#ba9781', 'workshop', 7],
]
const middle = [
  [-40, 5.4, 'hip'],
  [-32.7, 4.6, 'bay'],
  [-16.5, 5.5, 'inn'],
  [-9.4, 4.15, 'dutch'],
  [0.5, 7.4, 'hall'],
  [10, 5, 'mansard'],
  [17.1, 4.2, 'gable'],
  [31.3, 5.6, 'bay'],
  [41, 5.8, 'timber'],
]
const hill = [
  [-42.3, 4.5, 'gable'],
  [-35.6, 5.6, 'inn'],
  [-29.4, 4.6, 'hip'],
  [-16.4, 5.5, 'mansard'],
  [-9.6, 5.3, 'timber'],
  [0.9, 5.8, 'gable'],
  [13.1, 5.1, 'bay'],
  [30.1, 5.4, 'dutch'],
  [36.8, 4.4, 'gable'],
]
const fore = [
  [-37.3, 5.9, 'workshop'],
  [-30.75, 4.0, 'hip'],
  [-15.6, 4.7, 'cottage'],
  [-7.6, 4.2, 'glasshouse'],
  [6.3, 5.2, 'cottage'],
  [16, 5.8, 'boatshop'],
  [33.3, 4.7, 'timber'],
  [43, 4.3, 'cottage'],
]
const paints = ['#ded0b0', '#b78975', '#c4b39d', '#a2b2a4', '#d0a58c', '#a6b2b9', '#ceba9b', '#d1aa98']
export function layout() {
  const lots = []
  function add(x, z, w, d, n, wall, style, sign, angle, zone) {
    lots.push({ id: lots.length, x, z, w, d, n, wall, style, sign, angle, zone })
  }
  for (const [x, w, d, n, c, f, sign] of waterfront) {
    const z = f === 'mill' ? bank(x, -1) - 1.36 : quay(x) - 2.35 - d / 2
    add(x, z, w, d, n, c, f, sign, tangent(quay, x) * 0.83, 'quay')
  }
  middle.forEach(([x, w, f], i) => {
    const d = f === 'hall' ? 5.4 : 4.2,
      z = upper(x) - 1.85 - d / 2
    let rz = railZ(x)
    if (Math.abs(z - rz) < d / 2 + 1.65) {
      if (i % 2) return
      rz = rz - 4.2
      add(x, rz, w, d, 2, paints[i % 8], f, i % 16, tangent(railZ, x) * 0.6, 'upper')
    } else
      add(
        x,
        z,
        w,
        d,
        f === 'hall' ? 1 : 2 + (i % 2),
        paints[i % 8],
        f,
        i % 16,
        tangent(upper, x) * 0.75,
        'upper',
      )
  })
  hill.forEach(([x, w, f], i) =>
    add(
      x,
      ridge(x) - [4.5, 5.5, 3.8, 4.1, 6.4, 4.2, 4.35, 4.05, 6.15][i],
      w,
      3.9 + (i % 2) * 0.7,
      1 + (i % 3 > 0),
      paints[(i + 2) % 8],
      f,
      -1,
      tangent(ridge, x) + Math.sin(i * 2.4) * 0.28,
      'hill',
    ),
  )
  fore.forEach(([x, w, f], i) =>
    add(
      x,
      lane(x) - 3.65 - (i % 3) * 0.22,
      w,
      f === 'boatshop' ? 4.7 : 3.95,
      f === 'timber' || f === 'hip' ? 2 : 1,
      paints[(i + 3) % 8],
      f,
      f === 'boatshop' ? 12 : -1,
      tangent(lane, x) + Math.sin(i * 3.9) * 0.28,
      'fore',
    ),
  )
  for (const [x, z, w, d, n, c, f, s, a] of [
    [-38.7, -31.0, 6.5, 3.75, 1, '#b7927b', 'kiln', 15, -0.16],
    [-29.7, -31.55, 4.65, 3.1, 1, '#9faf9c', 'workshop', -1, 0.28],
    [-8.3, -30.3, 5.25, 3.75, 2, '#c5ad91', 'cottage', -1, -0.29],
    [9.6, -25.0, 4.7, 3.05, 1, '#a7b3a2', 'signal', 8, 0.075],
    [15.5, -26.0, 4.25, 3.55, 2, '#cbb69d', 'hip', -1, -0.23],
    [35.4, -27.84, 4.9, 3.05, 1, '#bbc0a5', 'workshop', -1, 0.13],
  ])
    add(x, z, w, d, n, c, f, s, a, 'railward')
  extendParcels(lots)
  for (const l of lots) {
    const corners = []
    for (const dx of [-l.w / 2, l.w / 2]) for (const dz of [-l.d / 2, l.d / 2]) {
      const px = l.x + dx * Math.cos(l.angle) + dz * Math.sin(l.angle)
      const pz = l.z - dx * Math.sin(l.angle) + dz * Math.cos(l.angle)
      corners.push(ground(px, pz))
    }
    // In the railway vault the street drops across the existing stone sill.
    l.y = l.style === 'wheelshop' ? ground(l.x, l.z) + .24 : Math.max(...corners) + .17
    l.hero = ['bindery', 'bakery', 'boatshop', 'hillgallery', 'gaugehouse'].includes(l.style)
  }
  return lots
}
