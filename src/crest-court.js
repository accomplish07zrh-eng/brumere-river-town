import { mix, random } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { routes } from './town-plan.js'
import { ground } from './valley.js'

const paving = '#b9b4a1', foundation = '#888779', terraceGravel = '#aaa18b'
const lerp = (a, b, t) => a.map((v, i) => mix(v, b[i], t))
const uv = ([x, , z]) => [x, z]

// Use the same outer row as the existing path mesh, including the segment breaks in the bend.
export function streetEdge(lot, name, side, from, to) {
  const route = routes.find(r => r.name === name)
  const c = Math.cos(lot.angle), s = Math.sin(lot.angle)
  const offset = side * (route.half + (route.kerb ? .31 : 0))
  const edge = route.samples.map(([x, z], i, points) => {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)]
    const dx = b[0] - a[0], dz = b[1] - a[1], run = Math.hypot(dx, dz)
    const xx = x - dz * offset / run, zz = z + dx * offset / run
    return [(xx - lot.x) * c - (zz - lot.z) * s, ground(xx, zz) + .118 - lot.y,
      (xx - lot.x) * s + (zz - lot.z) * c]
  }).filter(([, , z]) => z > -3 && z < 11)
  return trimStreetEdge(edge, from, to)
}

export function trimStreetEdge(edge, from, to) {
  function at(x) {
    const i = edge.findIndex((p, j) => j > 0 && (x - p[0]) * (x - edge[j - 1][0]) <= 0)
    const a = edge[i - 1], b = edge[i]
    return lerp(a, b, (x - a[0]) / (b[0] - a[0]))
  }
  const middle = edge.filter(([x]) => x > Math.min(from, to) && x < Math.max(from, to))
  middle.sort((a, b) => (a[0] - b[0]) * Math.sign(to - from))
  return [at(from), ...middle, at(to)]
}

function fitRow(edge, a, b) {
  const start = edge[0][0], run = edge.at(-1)[0] - start
  return edge.map(([x]) => lerp(a, b, (x - start) / run))
}

function surface(m, a, b, c, d, colour = paving, kind = 'pave') {
  m.quad(a, b, c, d, colour, kind, [a, b, c, d].map(uv))
}

function footings(m, a, b, terrain) {
  const buried = ([x, y, z]) => [x, Math.min(y, terrain(x, z)) - .18, z]
  m.quad(buried(a), buried(b), b, a, foundation, 'stone')
}

// Rows run from the downhill edge to the uphill edge, looking in the direction of travel.
function walk(m, start, end, terrain) {
  for (let i = 1; i < start.length; i++) surface(m, start[i - 1], end[i - 1], end[i], start[i])
  footings(m, start[0], end[0], terrain)
  footings(m, end.at(-1), start.at(-1), terrain)
}

export function thresholds(m, start, end, terrain, cuts) {
  let row = start
  for (const [i, t] of cuts.entries()) {
    const upper = start.map((p, j) => {
      const [x, , z] = lerp(p, end[j], t)
      return [x, row[j][1], z]
    })
    const lower = upper.map(([x, , z], j) => [x, mix(start[j][1], end[j][1], (i + 1) / cuts.length), z])
    walk(m, row, upper, terrain)
    for (let j = 1; j < lower.length; j++) {
      m.quad(lower[j - 1], lower[j], upper[j], upper[j - 1], '#a29e8e', 'stone')
    }
    row = lower
  }
  walk(m, row, end, terrain)
}

export function buildGalleryFoot(m, lot, terrain, { toe, lowerZ, width, bottom }) {
  const street = streetEdge(lot, 'Printers ascent', -1, -.06, .83)
  const tread = fitRow(street, [toe, bottom, lowerZ + width / 2], [toe, bottom, lowerZ - width / 2])
  // The two splayed thresholds keep the last regular tread level and follow the road's crossfall at its edge.
  thresholds(m, tread, street, terrain, [.32, .67])
}

function inset(points, width) {
  function inward(a, b) {
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz)
    return [dz / length, -dx / length]
  }
  return points.map(([x, z], i) => {
    const a = inward(points[(i + points.length - 1) % points.length], points[i])
    const b = inward(points[i], points[(i + 1) % points.length])
    const d = width / (1 + a[0] * b[0] + a[1] * b[1])
    return [x + (a[0] + b[0]) * d, z + (a[1] + b[1]) * d]
  })
}

function rubble(m, a, b, terrain, rng) {
  footings(m, a, b, terrain)
  const dx = b[0] - a[0], dz = b[2] - a[2], run = Math.hypot(dx, dz)
  const blocks = Math.max(1, Math.round(run / .45))
  const exposure = p => p[1] - terrain(p[0], p[2])
  const depth = Math.max(exposure(a), exposure(b), exposure(lerp(a, b, .5)))
  function face(t, d) {
    const [x, y, z] = lerp(a, b, t)
    return [x - dz * .012 / run, y - d, z + dx * .012 / run]
  }
  for (let row = 0; row * .22 + .04 < depth; row++) {
    const joints = [0]
    for (let i = 1; i < blocks; i++) joints.push((i + (row % 2 ? -.24 : .12) + (rng() - .5) * .32) / blocks)
    joints.push(1)
    for (let i = 1; i < joints.length; i++) {
      const left = joints[i - 1] + .012 / run, right = joints[i] - .012 / run
      const top = row * .22 + .055 + rng() * .027, base = top + .17 + rng() * .016
      const colour = ['#9b9987', '#a29d8c', '#969585', '#8e8d80', '#a6a08c'][Math.floor(rng() * 5)]
      m.quad(face(left, base), face(right - .025 / run, base - .012),
        face(right, top + .019), face(left + .037 / run, top), colour, 'stone')
    }
  }
}

function dryingRack(m, x, y, z) {
  const oak = '#8d7356', worn = '#a88c66', frames = '#b29a77'
  m.at(x, y, z, .06, a => {
    for (const u of [-.77, .77]) {
      for (const side of [-1, 1]) {
        a.beam([u, -.034, side * .33], [u, .87, side * .25], .092, .098, oak, 'outsidewood')
      }
      a.box(u, .28, 0, .084, .07, .61, oak, 'outsidewood')
    }
    a.box(0, .28, 0, 1.65, .068, .084, oak, 'outsidewood')
    a.at(0, .90, 0, 0, screen => {
      for (const cx of [-.48, .48]) {
        for (const side of [-1, 1]) {
          screen.box(cx + side * .42, .015, 0, .055, .065, .71, frames, 'outsidewood')
          screen.box(cx, .015, side * .326, .836, .065, .052, worn, 'outsidewood')
        }
        for (let j = 0; j < 9; j++) {
          screen.box(cx + (j - 4) * .085, -.004, 0, .058, .029, .62, oak, 'outsidewood')
        }
      }
      // A few newly pressed sheets are weighted flat on removable wooden screens.
      for (const [u, v, w, d, angle, tone] of [
        [-.66, -.035, .265, .40, -.07, '#e3d8b8'], [-.27, .043, .278, .37, .09, '#d3c8ae'],
        [.34, -.055, .333, .427, -.12, '#e7d8b8'], [.69, .066, .214, .31, .05, '#d9cdb0'],
      ]) screen.at(u, .017, v, angle, sheet => {
        sheet.quad([-w / 2, 0, d / 2], [w / 2, 0, d / 2],
          [w * .48, .009, -d / 2], [-w / 2, 0, -d * .48], tone, 'paper')
      })
      screen.box(-.47, .04, .18, .70, .036, .038, worn, 'outsidewood')
      screen.box(.46, .039, -.19, .73, .034, .038, worn, 'outsidewood')
    }, .166)
  })
}

export function buildCrestCourt(m, lot, terrain, { turnY, landingX, gateBack, gateFront }, rail) {
  const outline = [
    [-9.74, 1.49], [-8.64, 2.66], [-7.97, 3.29], [-7.08, 3.68], [-5.92, 3.16],
    [-5.65, 2.63], [-5.68, 1.18], [-6.19, 1.01], [-7.70, 1.14], [-9.05, 1.28],
  ]
  // The floor runs along the contour. A slight fall towards the sitting wall drains the gravel.
  const onCourt = ([x, z]) => [x, turnY + .31 - (z - 2.2) * .015, z]
  const rim = outline.map(onCourt), inner = inset(outline, .17).map(onCourt), centre = onCourt([-7.46, 2.06])
  const rng = random(6829)
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length
    m.tri(centre, inner[i], inner[j], terraceGravel, 'macadam', [centre, inner[i], inner[j]].map(uv))
    surface(m, rim[i], rim[j], inner[j], inner[i])
    if (i !== 0 && i !== 3) rubble(m, rim[i], rim[j], terrain, rng)
  }

  // The lane's sloping edge splays into the entrance. Downhill, two risers reach the gallery stair landing.
  const lane = streetEdge(lot, 'Crest passage', 1, -9.70, -10.56)
  walk(m, lane, fitRow(lane, rim[1], rim[0]), terrain)
  const stairs = [
    [rim[3], rim[4]],
    [[-6.56, turnY, 4.59], [-5.48, turnY, 4.10]],
    [[-5.33, turnY, 5.61], [-5.42, turnY, 4.55]],
    [[landingX, turnY, gateFront], [landingX, turnY, gateBack]],
  ]
  thresholds(m, stairs[0], stairs[1], terrain, [.32, .73])
  walk(m, stairs[1], stairs[2], terrain)
  walk(m, stairs[2], stairs[3], terrain)

  // The coping is wide enough to sit on. Its railing doubles as the seat back.
  const seat = inset(outline, .39).map(onCourt)
  const cap = ([x, y, z]) => [x, y + .43, z]
  for (const i of [1, 2]) {
    const j = i + 1
    m.quad(rim[i], rim[j], cap(rim[j]), cap(rim[i]), '#999482', 'stone')
    m.quad(seat[j], seat[i], cap(seat[i]), cap(seat[j]), '#a49b87', 'stone')
    surface(m, cap(rim[i]), cap(rim[j]), cap(seat[j]), cap(seat[i]))
  }
  m.quad(seat[1], rim[1], cap(rim[1]), cap(seat[1]), '#999482', 'stone')
  m.quad(rim[3], seat[3], cap(seat[3]), cap(rim[3]), '#999482', 'stone')

  const guard = inset(outline, .047).map(onCourt)
  for (const [side, courtRun] of [[0, [3, 2, 1]], [1, [4, 5, 6]]]) {
    const started = [landingX + .04, turnY, stairs[3][side][2]]
    const points = [started, ...[2, 1].map(i => {
      const row = stairs[i]
      return lerp(row[side], row[1 - side], .026 / Math.hypot(row[0][0] - row[1][0], row[0][2] - row[1][2]))
    }), ...courtRun.map(i => guard[i])]
    for (let i = 1; i < points.length; i++) {
      const [x, y, z] = points[i - 1], [xx, yy, zz] = points[i]
      rail(x, z, y, xx, zz, yy, false, .11)
    }
  }
  const rack = onCourt([-6.90, 1.56])
  dryingRack(m, ...rack)
}
