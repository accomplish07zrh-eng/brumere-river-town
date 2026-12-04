import { willowBank } from '#lythomere/nature/brumere-river-gardens/willow-bank.js'
import { routeDistance } from './town-plan.js'
import { blend, clamp, mix, noise, random, smooth, TAU, tint } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { bank, crossings, ground, lane, linksX, quay, railZ, ridge, tangent, upper } from './geography.js'
import { hillsideSoil, hillsideYards, nurseryWall } from '#lythomere/nature/brumere-river-gardens/hillside-yards.js'

// Turf, washed gravel and compacted loam follow drainage and foot traffic. Lots are indexed by x
// because the terrain is authored river cross-section by river cross-section.
export function valleyCover(lots) {
  const parcels = new Map()
  for (const l of lots) {
    const entry = { ...l, C: Math.cos(l.angle), S: Math.sin(l.angle) }
    for (let bin = Math.floor((l.x - 12) / 8); bin <= Math.floor((l.x + 12) / 8); bin++) {
      if (!parcels.has(bin)) parcels.set(bin, [])
      parcels.get(bin).push(entry)
    }
  }
  return (x, z, side, fromWater, grade = 0) => {
    const landform = noise(x * 0.056 + z * 0.017, z * 0.086),
      grain = noise(x * 0.41 - z * 0.12, z * 0.46 + 17),
      seams = noise(x * 0.17 + z * 0.06, z * 0.22 + landform * 3.2),
      drainage = smooth(0.2, 0.79, noise(x * 0.087, z * 0.14 + Math.sin(x * 0.08)))
    let grass = blend('#577c67', '#a1ad85', clamp(landform * 0.63 + seams * 0.49 - drainage * 0.21, 0, 1))
    grass = blend(grass, '#739380', (1 - smooth(0.8, 7, fromWater)) * (0.39 + 0.38 * drainage))
    if (side > 0 && x > -2.6 && x < 5.2 && fromWater < 1.85) {
      const emergence = smooth(-2.6,-1.2,x) * (1-smooth(3.6,5.2,x))
      const wash = emergence * (1-smooth(.08,1.08 + .68*grain,fromWater))
      grass = blend(grass,blend('#787b61','#908b71',grain),wash*.83)
    }
    const earth = blend('#716d60', '#a9957b', seams * 0.62 + grain * 0.33)
    const gravel = blend('#827f75', '#b1aa98', grain * 0.48 + landform * 0.38)
    const distanceToStreet = Math.min(
      Math.abs(z - quay(x)) - 2.08,
      Math.abs(z - upper(x)) - 1.65,
      Math.abs(z - ridge(x)) - 1.61,
      Math.abs(z - lane(x)) - 1.75,
    )
    let passage = Math.min(distanceToStreet, routeDistance(x, z))
    if (z > ridge(x) - 1 && z < lane(x) + 2.6)
      for (const bridge of crossings)
        passage = Math.min(passage, Math.abs(x - linksX(bridge, z)) - (bridge < 0 ? 1.34 : 0.91))
    let wear = (1 - smooth(-0.12, 1.65 + seams * 0.83, passage)) * 0.77
    let court = 0
    for (const b of parcels.get(Math.floor(x / 8)) || []) {
      const dx = x - b.x,
        dz = z - b.z
      const lx = dx * b.C - dz * b.S,
        lz = dx * b.S + dz * b.C
      const fromWall = Math.hypot(Math.max(0, Math.abs(lx) - b.w / 2), Math.max(0, Math.abs(lz) - b.d / 2))
      const apron = 1 - smooth(0.16, 1.25 + 0.82 * seams, fromWall)
      wear = Math.max(wear, apron * 0.87)
      if (b.zone === 'hill' || b.zone === 'fore') {
        const strip = Math.abs(lx - Math.sign(b.x || 1) * b.w * 0.48)
        court = Math.max(
          court,
          (1 - smooth(0.3, 2.7 + grain, strip)) * (1 - smooth(1.5, 5.8, Math.abs(lz))) * 0.53,
        )
      } else if (b.zone === 'railward' || b.zone === 'upper') {
        court = Math.max(court, (1 - smooth(0.6, 3.0 + 2.2 * seams, fromWall)) * mix(0.36, 0.79, seams))
      }
    }
    const track = (1 - smooth(0, 2.3 + 1.9 * grain, Math.abs(z - railZ(x)) - 0.53)) * 0.73
    const face = smooth(0.34, 0.89, grade) * (0.31 + seams * 0.42)
    const meadow = blend(grass, earth, Math.max(court, face, 0.18 * drainage * grain))
    const surface = side < 0 ? hillsideSoil(x, z, meadow, grain) : meadow
    return tint(blend(surface, gravel, Math.max(wear, track)), 0.83 + 0.26 * seams + 0.12 * grain)
  }
}

function footway(m, points, width, color, rand) {
  // Short courses fit the crossfall, with slightly eroded edges in the older service lanes.
  const section = []
  for (let j = 1; j < points.length; j++) {
    const a = points[j - 1],
      b = points[j],
      distance = Math.hypot(b[0] - a[0], b[1] - a[1])
    const steps = Math.ceil(distance / 0.49)
    if (j === 1) section.push(a)
    for (let k = 1; k <= steps; k++) section.push([mix(a[0], b[0], k / steps), mix(a[1], b[1], k / steps)])
  }
  let last,
    run = 0
  for (let i = 0; i < section.length; i++) {
    const a = section[i],
      prev = section[Math.max(0, i - 1)],
      next = section[Math.min(section.length - 1, i + 1)]
    const angle = Math.atan2(next[1] - prev[1], next[0] - prev[0]),
      w = width * (0.47 + rand() * 0.065)
    const row = [-1, 1].map((side) => {
      const x = a[0] - side * w * Math.sin(angle),
        z = a[1] + side * w * Math.cos(angle)
      return [x, ground(x, z) + 0.074, z]
    })
    const segment = Math.hypot(a[0] - prev[0], a[1] - prev[1])
    if (last)
      m.quad(last[1], row[1], row[0], last[0], color, 'setts', [
        [0, run],
        [0, run + segment],
        [width, run + segment],
        [width, run],
      ])
    last = row
    run += segment
  }
}

function fieldwall(m, points, height, material = '#928a72') {
  const rand = random(Math.floor((points[0][0] + 78) * 131))
  for (let k = 1; k < points.length; k++) {
    const [ax, az] = points[k - 1],
      [bx, bz] = points[k],
      distance = Math.hypot(bx - ax, bz - az)
    const cx = (bx - ax) / distance,
      cz = (bz - az) / distance
    const point = (v, side, high) => {
      const x = ax + cx * v - side * cz * 0.18,
        z = az + cz * v + cx * side * 0.18
      return [x, ground(x, z) + high, z]
    }
    const rows = Math.ceil(height / 0.24)
    for (let j = 0; j < rows; j++) {
      let s = 0
      while (s < distance - 0.02) {
        const e = Math.min(distance, s + 0.36 + rand() * 0.53)
        const low = (j * height) / rows - 0.05,
          high = ((j + 1) * height) / rows - 0.054 - rand() * 0.012
        const c = tint(material, 0.77 + rand() * 0.33)
        const a = s + 0.005,
          b = Math.max(a, e - 0.005)
        for (const side of [1, -1]) {
          const face = [point(a, side, low), point(b, side, low), point(b, side, high), point(a, side, high)]
          if (side < 0) face.reverse()
          m.quad(...face, c, 'stone')
        }
        if (j === rows - 1)
          m.quad(
            point(a, 1, high),
            point(b, 1, high),
            point(b, -1, high),
            point(a, -1, high),
            tint(c, 1.1),
            'stone',
          )
        for (const v of [a, b]) {
          const ends = [point(v, -1, low), point(v, 1, low), point(v, 1, high), point(v, -1, high)]
          if (v === b) ends.reverse()
          m.quad(...ends, c, 'stone')
        }
        s = e
      }
    }
  }
}

function drainage(m, x, front) {
  const z = bank(x, -1),
    y = ground(x, z),
    angle = tangent((xx) => bank(xx, -1), x)
  m.at(x, 0, z + 0.19, angle, (a) => {
    const cy = y * 0.44,
      r = 0.23
    const P = (t, rad, zz) => [rad * Math.cos(t), cy + rad * Math.sin(t), zz]
    for (let i = 0; i < 9; i++) {
      const left = (Math.PI * i) / 9,
        right = (Math.PI * (i + 1)) / 9
      a.tri([0, cy, 0.015], P(left, r, 0.015), P(right, r, 0.015), '#363d37', 'paint')
      a.quad(
        P(left, r, 0.047),
        P(left, r + 0.114, 0.047),
        P(right, r + 0.114, 0.047),
        P(right, r, 0.047),
        i % 3 ? '#968a73' : '#ad9e81',
        'stone',
      )
    }
    a.box(0, cy - 0.092, 0.011, 0.46, 0.184, 0.035, '#3e443b', 'paint')
    for (const dx of [-0.13, -0.045, 0.045, 0.13]) {
      const h = Math.sqrt(r * r - dx * dx)
      a.rod([dx, cy - 0.17, 0.036], [dx, cy + h, 0.036], 0.011, '#5d6356', 'iron', 5)
    }
  })
  m.at(x - 0.17, ground(x, front) + 0.129, front, angle, (a) => {
    a.box(0, 0, 0, 0.49, 0.027, 0.34, '#504f44', 'iron')
    for (let j = 0; j < 8; j++) a.box(-0.211 + j * 0.059, 0.017, 0, 0.023, 0.026, 0.29, '#837c6a', 'iron')
  })
}

export function groundDetails(m, lots) {
  hillsideYards(m)
  willowBank(m)
  const r = random(78854)
  // A winding delivery passage through the backs of the shops; the steps above lead to the rail ward.
  footway(
    m,
    [
      [3.93, quay(3.93) - 1.55],
      [4.17, -2.58],
      [4.24, -4.38],
      [4.32, -6.09],
      [3.59, -7.49],
      [2.3, upper(2.3) + 1.45],
    ],
    0.86,
    '#918674',
    r,
  )
  footway(
    m,
    [
      [-34, upper(-34) + 1.31],
      [-33.9, -12.4],
      [-34.25, -11.1],
      [-33.54, -9.47],
      [-33.6, -7.67],
    ],
    0.86,
    '#a1957b',
    r,
  )
  // Narrow, irregular field divisions persist on the hill and on the garden side of the river.
  fieldwall(m, nurseryWall, 0.68)
  // The eastern bend of Printers ascent passes between these stone ends.
  fieldwall(m, [[3.7, -45.7], [6.4, -46.8], [7.51, -46.602]], .56, '#89866d')
  fieldwall(m, [[8.77, -46.377], [9.2, -46.3], [11, -45.8]], .56, '#89866d')
  fieldwall(
    m,
    [
      [-40.5, lane(-40.5) + 2.31],
      [-42.2, 28.8],
      [-38.4, 31.3],
      [-34.7, 31.0],
    ],
    0.55,
    '#928a70',
  )
  fieldwall(
    m,
    [
      [-13.4, lane(-13.4) + 2.3],
      [-13.86, 25.47],
      [-13.1, 29.1],
      [-9.55, 30.08],
    ],
    0.49,
    '#93876d',
  )
  fieldwall(
    m,
    [
      [-3.8, 33.2],
      [-1.88, 34.4],
      [2.03, 35.39],
      [4.15, 36.45],
    ],
    0.44,
    '#8b8468',
  )
  fieldwall(
    m,
    [
      [26.8, lane(26.8) + 2.15],
      [27.1, 36.35],
      [29.4, 37.25],
      [31.65, 36.8],
    ],
    0.6,
    '#8e856d',
  )
  for (const x of [-30.9, -4.15, 18.17, 37.05]) drainage(m, x, quay(x) + 1.51)
  // Worn stone ribbons along selected foundations turn into gravel before the street or garden.
  for (const l of lots.filter((l) => l.zone === 'hill' || l.zone === 'railward' || l.zone === 'fore')) {
    const C = Math.cos(l.angle),
      S = Math.sin(l.angle),
      side = l.id % 3 ? -1 : 1
    const corner = (dx, dz) => [l.x + C * dx + S * dz, l.z - S * dx + C * dz]
    const path = [
      corner(side * (l.w * 0.5 + 0.23), l.d * 0.39),
      corner(side * (l.w * 0.5 + 0.25), 0),
      corner(side * (l.w * 0.5 + 0.35), -l.d * 0.42),
    ]
    footway(m, path, l.zone === 'railward' ? 0.64 : 0.46, l.zone === 'railward' ? '#8f8878' : '#a09882', r)
  }
}
