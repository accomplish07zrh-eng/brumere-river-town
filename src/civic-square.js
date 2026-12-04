import { ground, quay, upper } from './geography.js'
import { mix, smooth, TAU, tint } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { bench, bookStack, lamp, leaves } from '#lythomere/objects/brumere-everyday-objects/objects.js'
import { basinEdge, buildOrbitalFountain, fountainSite } from '#lythomere/objects/brumere-orbital-fountain/orbital-fountain.js'

export { createFountainMotion, fountainLightAnchors } from '#lythomere/objects/brumere-orbital-fountain/orbital-fountain.js'

const { x: cx, z: cz, floor } = fountainSite
const west = -22.1, east = -8.55
const north = x => upper(x) + 1.65, south = x => quay(x) - 1.65

// From the front left coping joint, walk east and then around to the bridge.
// Straight sides on the inner court give way to the actual curves of the two streets.
const court = [
  [-0.64, 2.12], [0.64, 2.12], [1.66, 2.12], [2.54, 1.49], [3.08, 0.60], [3.08, -0.60],
  [2.46, -1.53], [1.64, -2.12], [0.62, -2.12], [-0.62, -2.12], [-1.64, -2.12], [-2.46, -1.53],
  [-3.08, -0.60], [-3.08, 0.60], [-2.54, 1.49], [-1.66, 2.12],
]
const boundary = [
  [cx - 0.71, south], [cx + 0.71, south], [cx + 2.12, south], [east, south], [east, -6.34],
  [east, -9.86], [east, north], [cx + 2.16, north], [cx + 0.82, north], [cx - 0.82, north],
  [cx - 2.16, north], [west, north], [west, -9.04], [west, -6.87], [west, south], [cx - 2.12, south],
]
const between = (a, b, u) => [mix(a[0], b[0], u), mix(a[1], b[1], u)]
const roadsideZ = ([x, side]) => typeof side === 'number' ? side : side(x)

function section(bay, u) {
  const next = (bay + 1) % court.length, a = boundary[bay], b = boundary[next]
  const [ix, iz] = between(court[bay], court[next], u), x = mix(a[0], b[0], u)
  const z = a[1] === b[1] && typeof a[1] === 'function' ? a[1](x) : mix(roadsideZ(a), roadsideZ(b), u)
  const wing = bay === 2 ? 1 - smooth(0, 0.22, u) : bay === 14 ? smooth(0.78, 1, u) : Number(bay < 2 || bay === 15)
  return { ix: cx + ix, iz: cz + iz, x, z, y: ground(x, z) + 0.112, wing }
}
function onGrade(s, v, step = v) {
  return [mix(s.ix, s.x, v), mix(floor, s.y, mix(v, step, s.wing)), mix(s.iz, s.z, v)]
}
function flag(m, a, b, c, d, colour, kind = 'pave') {
  m.quad(a, b, c, d, colour, kind, [a, b, c, d].map(p => [p[0], p[2]]))
}

function stoneApron(m, bay) {
  const next = (bay + 1) % court.length, a = basinEdge(bay, 0.98), b = basinEdge(bay + 1, 0.98)
  const point = (u, v) => {
    const inner = between(a, b, u), outer = between(court[bay], court[next], u)
    return [cx + mix(inner[0], outer[0], v), floor, cz + mix(inner[1], outer[1], v)]
  }
  const threshold = [0, 8, 12].includes(bay)
  const fans = ['#c8bba0', '#d0c3a7', '#c6b9a1', '#d4c7a9', '#cbbfa7']
  const cuts = [0, 0.32, 0.338, 0.657, 0.675, 1]
  for (let j = 0; j < cuts.length - 1; j++) {
    const u = cuts[j], end = cuts[j + 1], joint = j === 1 || j === 3
    const courses = [
      [0, 0.18, '#a29c86', 'setts'],
      [0.18, 0.70, joint ? '#938f7e' : fans[(bay * 2 + j) % fans.length], 'pave'],
      [0.70, 0.77, '#d8c9a7', 'stone'], [0.77, 0.93, '#84958c', 'stone'], [0.93, 1, '#c0b297', 'pave'],
    ]
    for (const [lo, hi, colour, kind] of courses) {
      if (threshold && lo === 0.77) continue
      flag(m, point(u, hi), point(end, hi), point(end, lo), point(u, lo), colour, kind)
    }
  }
  if (threshold) {
    // Two courses of obliquely cut tesserae turn into each other at the bridge, market and quay entries.
    const count = 9, middle = k => (k === 0 || k === count ? k : k + 0.44) / count
    for (let k = 0; k < count; k++) {
      const lo = k / count, hi = (k + 1) / count, a = middle(k), b = middle(k + 1)
      const colour = ['#87958b', '#c1b595', '#839087', '#b4a98f'][k % 4]
      flag(m, point(a, 0.85), point(b, 0.85), point(hi, 0.77), point(lo, 0.77), colour, 'stone')
      flag(m, point(lo, 0.93), point(hi, 0.93), point(b, 0.85), point(a, 0.85), tint(colour, 0.94), 'stone')
    }
  }
}

// At each riser the adjoining stone wings lose height until they meet the side walks.
// Paving panels, tread noses and risers share edges; the joints contain no overlaid decals.
const breaks = [0, 0.16, 0.36, 0.56, 0.76, 1]
function streetBay(m, bay) {
  const first = section(bay, 0), last = section(bay, 1)
  const count = Math.ceil(Math.hypot(last.x - first.x, last.z - first.z) / 0.53)
  const entry = [4, 8, 12].includes(bay), setts = [3, 5, 10, 11, 13].includes(bay)
  const cuts = Array.from({ length: count + 1 }, (_, j) => j / count)
  if (entry) cuts.push(0.066, 0.104, 0.896, 0.934)
  if (bay === 2) cuts.push(0.22)
  if (bay === 14) cuts.push(0.78)
  cuts.sort((a, b) => a - b)
  const sections = cuts.map(u => section(bay, u))
  for (let j = 0; j < sections.length - 1; j++) {
    const a = sections[j], b = sections[j + 1], u = (cuts[j] + cuts[j + 1]) / 2
    const steps = a.wing > 0 || b.wing > 0, stripe = entry && ((u > 0.066 && u < 0.104) || (u > 0.896 && u < 0.934))
    for (let k = 0; k < breaks.length - 1; k++) {
      const lo = breaks[k], hi = breaks[k + 1], level = k / 4, nose = steps && k < 4 ? hi - 0.031 : hi
      const colour = stripe ? '#90998c' : entry ? '#cbbfa5' : steps ? '#c6b99d' : setts ? '#b0ac9b' : '#bfb6a0'
      const variation = 0.977 + 0.012 * ((bay + 2 * j + 3 * k) % 5)
      flag(m, onGrade(a, nose, level), onGrade(b, nose, level), onGrade(b, lo, level), onGrade(a, lo, level),
        tint(colour, variation), stripe ? 'stone' : setts ? 'setts' : 'pave')
      if (nose === hi) continue
      const lipA = onGrade(a, hi, level), lipB = onGrade(b, hi, level)
      flag(m, lipA, lipB, onGrade(b, nose, level), onGrade(a, nose, level), '#dbccb0', 'stone')
      const lowA = onGrade(a, hi, level + 0.25), lowB = onGrade(b, hi, level + 0.25)
      if (a.wing === 0) m.tri(lipA, lowB, lipB, '#a79e87', 'stone')
      else if (b.wing === 0) m.tri(lowA, lipB, lipA, '#a79e87', 'stone')
      else m.quad(lowA, lowB, lipB, lipA, '#a79e87', 'stone')
    }
    // The small exposed skirt meets earth or the shoulder of the street at every cut.
    const endA = onGrade(a, 1), endB = onGrade(b, 1)
    m.quad([a.x, a.y - 0.18, a.z], [b.x, b.y - 0.18, b.z], endB, endA, '#ac9e87', 'stone')
  }
}

function clippedStone(m, x, z, width, depth, clip, bottom, top, colour, kind = 'stone') {
  const w = width / 2, d = depth / 2
  const corners = [[-w + clip, d], [w - clip, d], [w, d - clip], [w, -d + clip],
    [w - clip, -d], [-w + clip, -d], [-w, -d + clip], [-w, d - clip]]
  for (let i = 0; i < corners.length; i++) {
    const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % corners.length]
    const a = [x + ax, top, z + az], b = [x + bx, top, z + bz]
    m.tri([x, top, z], a, b, colour, kind, [[x, z], [a[0], a[2]], [b[0], b[2]]])
    m.quad([a[0], bottom, a[2]], [b[0], bottom, b[2]], b, a, tint(colour, 0.87), kind)
  }
}

function marketBasket(m, seatY) {
  m.at(-0.55, seatY, 0.264, -0.18, a => {
    a.lathe(0, 0, 0, [[0, 0.121], [0.022, 0.137], [0.15, 0.178], [0.19, 0.185], [0.19, 0.165],
      [0.04, 0.113], [0.04, 0]], '#ac885a', 'wood', 16)
    for (const [h, r] of [[0.047, 0.149], [0.092, 0.164], [0.136, 0.179], [0.184, 0.192]])
      a.lathe(0, 0, 0, [[h - 0.009, r - 0.007], [h, r], [h + 0.008, r - 0.003]], '#c09a66', 'wood', 16)
    const handle = t => [0.18 * Math.cos(t), 0.15 + 0.255 * Math.sin(t), 0.04 * Math.cos(t)]
    for (let i = 0; i < 12; i++) a.rod(handle(i * Math.PI / 12), handle((i + 1) * Math.PI / 12), 0.013, '#a37e4e', 'wood', 7)
    for (const [px, pz, height, colour] of [[-0.061, 0.062, 0.15, '#b86e4c'], [0.068, 0.030, 0.14, '#c3a257'], [0, -0.073, 0.13, '#a7a069']]) {
      a.lathe(px, height, pz, [[-0.038, 0.038], [0.003, 0.065], [0.046, 0.060], [0.072, 0.028], [0.069, 0]], colour, 'paint', 10)
      a.rod([px, height + 0.067, pz], [px + 0.010, height + 0.095, pz], 0.005, '#65523e', 'wood', 5)
    }
    a.quad([-0.109, 0.184, 0.095], [-0.018, 0.192, 0.135], [-0.020, 0.194, 0.190], [-0.128, 0.183, 0.148], '#ad7967', 'cloth')
    a.quad([-0.128, 0.183, 0.148], [-0.020, 0.194, 0.190], [-0.037, 0.084, 0.189], [-0.121, 0.116, 0.160], '#b58472', 'cloth')
  })
}

function gardenSeat(m, location, rotation, padTop, seed, furnish) {
  m.at(...location, rotation, a => {
    clippedStone(a, 0, 0, 2.38, 1.42, 0.26, -0.26, padTop, '#c7bba2', 'pave')
    bench(a, 0, padTop + 0.002, 0.26, 0, 1.83)
    furnish(a, padTop + 0.492)
    clippedStone(a, 0, -0.38, 1.99, 0.47, 0.104, padTop, padTop + 0.30, '#959c89')
    clippedStone(a, 0, -0.38, 2.04, 0.51, 0.11, padTop + 0.30, padTop + 0.365, '#c0b79b')
    clippedStone(a, 0, -0.38, 1.88, 0.365, 0.09, padTop + 0.365, padTop + 0.375, '#645d49', 'ground')
    for (let j = 0; j < 5; j++)
      leaves(a, (j - 2) * 0.345, padTop + 0.375, -0.39 + 0.038 * (j % 2),
        [0.49, 0.64, 0.56, 0.70, 0.51][j], seed + 3 * j, (j + seed) % 3 === 0)
  })
}

function toeDrain(m, location) {
  m.at(...location, 0, a => {
    a.box(0, 0.007, 0, 0.43, 0.022, 0.125, '#5c685e', 'iron')
    for (let j = 0; j < 8; j++) a.box(-0.181 + 0.052 * j, 0.023, 0, 0.019, 0.015, 0.117, '#9a977e', 'brass')
  })
}

export function buildCivicSquare(m, ledger) {
  for (let i = 0; i < court.length; i++) {
    stoneApron(m, i)
    streetBay(m, i)
  }
  // The west gate is centred on the old bridge approach. The larger pieces of
  // furniture are confined to the north-west and east shoulders of the court.
  gardenSeat(m, onGrade(section(11, 0.25), 0.636), 0.29, 0.17, 19, marketBasket)
  gardenSeat(m, onGrade(section(4, 0.52), 0.68), -1.32, 0.13, 42, (a, seatY) => bookStack(a, 0.55, seatY, 0.25, 1))
  for (const [bay, u, v, height] of [[13, 0.59, 0.70, 2.17], [5, 0.42, 0.79, 2.29]]) {
    const [x, y, z] = onGrade(section(bay, u), v)
    m.disk(x, y + 0.008, z, 0.24, 0.112, '#b7aa90', 'stone', 8)
    lamp(m, x, y + 0.064, z, (...entry) => ledger.lamps.push(entry), height)
  }
  for (const [bay, u] of [[15, 0.24], [1, 0.76]]) toeDrain(m, onGrade(section(bay, u), 0.90, 1))
  buildOrbitalFountain(m, ledger)
}
