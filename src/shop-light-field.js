import { Vector4 } from 'three'
import { bank, crossings, ground, lane, quay, tangent, upper } from './geography.js'
import { smooth } from '#lythomere/objects/brumere-everyday-objects/model.js'

// Route each physical emitter to the circuits it actually serves. xyzw = public
// lanterns, evening trade, morning market, night duty. Lit mixes sum to one. Unlit openings route zero current in every shift.
const unlit = new Vector4(0, 0, 0, 0)
const publicLamps = new Vector4(1, 0, 0, 0),
  evening = new Vector4(0, 1, 0, 0)
const morning = new Vector4(0, 0, 1, 0),
  duty = new Vector4(0, 0, 0, 1)
const reading = new Vector4(0, 0.56, 0, 0.44),
  oven = new Vector4(0, 0, 0.28, 0.72)
const innDoor = new Vector4(0, 0.2, 0, 0.8)

function shift(
  windowLevel,
  doorLevel,
  warmth,
  windowShift,
  doorShift = doorLevel ? windowShift : unlit,
  doorWarmth = warmth,
) {
  return { windowLevel, doorLevel, warmth, windowShift, doorShift, doorWarmth }
}
const closed = shift(0, 0, 0, unlit)
const quayShifts = {
  0: shift(0.92, 0.47, 0.29, reading, evening), // bindery, the folio stays on after closing
  1: shift(0.7, 0.96, 0.71, morning, oven, 1.0), // morning bread counter and overnight oven bounce
  3: shift(0.55, 0.44, 0.57, evening, innDoor), // coffee globe and guest entry
  4: shift(0.16, 0, 0.56, morning), // mill scales
  7: shift(0.19, 0, 0.34, evening), // copper counter
  9: shift(0.46, 0.14, 0.23, morning), // sorting the first bunches
  10: shift(0.55, 0.18, 0.46, morning), // weighing produce
  11: shift(0.26, 0.07, 0.58, evening), // last tea service
  14: shift(0.31, 0.12, 0.08, duty), // pharmacy shelf light
}

// Smooth local-time transitions. Matching midnight endpoints and zero end slopes
// make the first derivative continuous as the clock crosses 24:00.
const hours = [
  [0, new Vector4(0.91, 0.1, 0, 1)],
  [2, new Vector4(0.8, 0.01, 0.12, 0.94)],
  [5, new Vector4(0.91, 0, 1, 0.82)],
  [7.5, new Vector4(0.46, 0.09, 0.96, 0.34)],
  [12, new Vector4(0.1, 0.24, 0.38, 0.1)],
  [16.5, new Vector4(0.52, 0.56, 0.1, 0.2)],
  [19.5, new Vector4(1, 1, 0, 0.72)],
  [21.5, new Vector4(1, 0.9, 0, 0.98)],
  [23, new Vector4(0.96, 0.42, 0, 1)],
  [24, new Vector4(0.91, 0.1, 0, 1)],
]
export function streetShiftGains(hour, out = new Vector4()) {
  const local = ((hour % 24) + 24) % 24
  const next = hours.findIndex(([at]) => at > local)
  const [start, from] = hours[next - 1],
    [end, to] = hours[next]
  return out.lerpVectors(from, to, smooth(start, end, local))
}

// Dimensions of the occupied cabinets, recessed door leaves and lit surfaces in
// shopwindows.js. U is across the pane. bulbY is relative to the common display sill.
const cabinets = {
  0: {
    leftPier: 0.31,
    doorPier: 0.15,
    side: 0.25,
    recess: 0.22,
    sill: 0.49,
    head: 2.03,
    front: 0.38,
    split: 0.035,
    bulbU: 0.21,
    bulbZ: 0.299,
    bulbY: 1.415,
    litSpan: 0.197,
  },
  1: {
    leftPier: 0.4,
    doorPier: 0.16,
    side: 0,
    recess: 0.12,
    sill: 0.62,
    head: 2.025,
    front: 0.22,
    split: -0.075,
    bulbU: -0.18,
    bulbZ: 0.105,
    bulbY: 1.402,
    litSpan: 0.1,
  },
  3: {
    leftPier: 0.32,
    doorPier: 0.15,
    side: 0,
    recess: 0.16,
    sill: 0.58,
    head: 1.94,
    front: 0.3,
    split: 0.055,
    bulbU: 0.26,
    bulbZ: -0.12,
    bulbY: 1.448,
    litSpan: 0.08,
  },
  4: {
    leftPier: 0.48,
    doorPier: 0.28,
    side: 0,
    recess: 0.23,
    sill: 0.69,
    head: 2.02,
    front: 0.15,
    bulbU: -0.17,
    bulbZ: -0.12,
    bulbY: 1.432,
    litSpan: 0.09,
  },
  7: {
    leftPier: 0.23,
    doorPier: 0.11,
    side: 0,
    recess: 0.23,
    sill: 0.73,
    head: 1.9,
    front: 0.15,
    bulbU: 0.28,
    bulbZ: -0.09,
    bulbY: 1.362,
    litSpan: 0.1,
  },
  9: {
    leftPier: 0.68,
    doorPier: 0.39,
    side: 0,
    recess: 0.12,
    doorHead: 1.91,
    sill: 0.41,
    head: 1.74,
    front: 0.22,
    bulbU: 0.32,
    bulbZ: 0.083,
    bulbY: 1.448,
    litSpan: 0.08,
  },
  10: {
    leftPier: 0.52,
    doorPier: 0.24,
    side: 0,
    recess: 0.14,
    sill: 0.51,
    head: 1.84,
    front: 0.23,
    bulbU: 0.28,
    bulbZ: 0.115,
    bulbY: 1.282,
    litSpan: 0.1,
  },
  11: {
    leftPier: 0.29,
    doorPier: 0.13,
    side: 0.19,
    recess: 0.18,
    sill: 0.64,
    head: 2.0,
    front: 0.34,
    split: 0.005,
    bulbU: 0.28,
    bulbZ: 0.11,
    bulbY: 1.318,
    litSpan: 0.08,
  },
  14: {
    leftPier: 0.25,
    doorPier: 0.12,
    side: 0.23,
    recess: 0.22,
    sill: 0.66,
    head: 2.02,
    front: 0.38,
    split: -0.005,
    bulbU: 0.2,
    bulbZ: 0.278,
    bulbY: 1.425,
    litSpan: 0.29,
  },
}
const benches = new Map([
  [-42, 1],
  [-26, -1],
  [-8, 1],
  [12, 1],
  [30, 1],
  [44, 1],
])

/** Read-only levels for a ground-floor display or glazed door, available before baking. */
export function frontageLightLevels(lot) {
  if (lot.zone === 'quay') return quayShifts[lot.sign] ?? closed
  if (lot.sign < 0 || lot.style === 'hall' || lot.style === 'glasshouse') return closed
  if (lot.style === 'kiln') return shift(0.48, 0, 0.93, duty)
  if (lot.style === 'signal') return shift(0.35, 0, 0.16, duty)
  if (lot.style === 'boatshop') return shift(0.24, 0.06, 0.37, morning)
  if (lot.style === 'inn' || lot.sign === 3) return shift(0.36, 0.28, 0.6, evening, innDoor)
  if (lot.sign === 0) return shift(0.22, 0.05, 0.32, evening)
  return closed
}

function addLot(field, lot) {
  const { x, y, z, w, d, angle, sign, style } = lot
  const c = Math.cos(angle),
    s = Math.sin(angle),
    face = d / 2
  const doorX = sign >= 0 ? 0.275 * w : -0.12 * w
  function box(u, v, width, depth, bottom, top, contact, options) {
    field.boxes.push({
      x: x + c * u + s * v,
      z: z - s * u + c * v,
      angle,
      width,
      depth,
      bottom: y + bottom,
      top: y + top,
      contact,
      ...options,
    })
  }
  if (style === 'markethall') {
    const end = w / 2 - .33, post = d / 2 - .40
    box(0, 0, w, d - .30, -1.1, .12, .60, {owner:lot, rim:true})
    for (let j=0; j<4; j++) for (const side of [-1,1])
      box(-end + end*2*j/3, side*post, .37, .37, .12, 3.16, .66)
    return
  }
  // The actual openings of the civic buildings are measured in their own local frames.
  if (['cornerinn','tearoom','readingroom','florist','sailworks','hillgallery','dyehouse','stationhouse','weaversRow','terraceFlat','atelierLoft','courtHouse','gableLodge'].includes(style)) {
    box(0,0,w-.16,d-.16,-1.2,.06,.65,{owner:lot,rim:true})
    return
  }
  // Stone plinth and the three treads in makeBuilding. The G channel always
  // keeps the terrain height even where a tread is the first light receiver.
  box(0, 0, w + 0.14, d + 0.15, -0.8, 2.59 + (lot.n - 1) * 1.99, 0.82, { owner: lot, rim: true })
  for (let i = 0; i < 3; i++) {
    const top = -0.035 - i * 0.115
    box(doorX, face + 0.27 + i * 0.2, 1.16 + i * 0.09, 0.5, top - 0.17, top, 0.39, { tread: true, rim: true })
  }
  if (style === 'mill' || (style === 'bay' && lot.zone === 'quay')) {
    const span = (w * 0.96) / 3
    for (let j = 0; j <= 3; j++) {
      const edge = j === 0 || j === 3
      const u = (j - 1.5) * span + (edge ? (1.5 - j) * 0.025 * span : 0)
      box(u, face + 0.55, span * (edge ? 0.075 : 0.15) + 0.05, 0.25, 0, 1.95, 0.7)
    }
  }
  if (style === 'bindery' || style === 'bakery')
    box(-w * 0.25, face + 0.68, 0.47, 0.22, 0.15, 0.81, 0.53, { angle: angle - 0.19 })

  // The florist sets two plank shelves into the lane, in front of its morning globe.
  if (lot.zone === 'quay' && sign === 9) {
    const u = -0.044 * w,
      v = face + 0.81,
      yaw = -0.08
    const shelfBase = ground(x + c * u + s * v, z - s * u + c * v) + 0.089 - y
    for (const [offset, bottom, top, depth] of [
      [0.075, 0.2715, 0.3405, 0.42],
      [-0.18, 0.539, 0.599, 0.25],
    ])
      box(
        u + Math.sin(yaw) * offset,
        v + Math.cos(yaw) * offset,
        1.12,
        depth,
        shelfBase + bottom,
        shelfBase + top,
        0.22,
        { angle: angle + yaw },
      )
  }

  if (sign < 0 || style === 'hall' || style === 'glasshouse') return
  const work = frontageLightLevels(lot)
  const { windowLevel, doorLevel, warmth } = work
  field.frontages.push({ lotId: lot.id, ...work })
  if (!windowLevel && !doorLevel) return

  // The source is behind the opening, and can be offset from its centre.
  function opening({ u, v, yaw = 0, width, sill, head, mullion, reveal = 0 }, lamp) {
    const theta = angle + yaw,
      C = Math.cos(theta),
      S = Math.sin(theta)
    const px = x + u * c + v * s,
      pz = z - u * s + v * c
    field.sources.push({
      x: px + lamp.offset * C - lamp.inset * S,
      y: y + lamp.height,
      z: pz - lamp.offset * S - lamp.inset * C,
      level: lamp.level,
      warmth: lamp.warmth ?? warmth,
      flux: lamp.flux ?? 4.9,
      size: lamp.size,
      c: C,
      s: S,
      range: 6.4,
      owner: lot,
      shift: lamp.shift ?? work.windowShift,
      opening: {
        x: px,
        z: pz,
        half: width / 2,
        sill: y + sill,
        head: y + head,
        mullion,
        reveal,
        inset: lamp.inset,
        offset: lamp.offset,
      },
    })
  }
  if (style === 'kiln') {
    opening(
      { u: -w * 0.29, v: face + 0.08, width: 0.78, sill: 1.19, head: 2.55 },
      { offset: 0.11, inset: 0.62, height: 1.94, size: 0.38, level: windowLevel },
    )
    return
  }
  if (style === 'signal') {
    opening(
      { u: w * 0.182, v: face + 0.085, width: w * 0.151, sill: 1.015, head: 2.085 },
      { offset: -0.13, inset: 0.53, height: 1.76, size: 0.3, level: windowLevel },
    )
    return
  }
  const cabinet = lot.zone === 'quay' ? cabinets[sign] : null
  if (cabinet) {
    const left = -w / 2 + cabinet.leftPier,
      right = doorX - 0.49 - cabinet.side - cabinet.doorPier
    const width = right - left,
      trim = cabinet.front > 0.28 ? 0.135 : 0.072
    const mullion = cabinet.split === undefined ? undefined : width * cabinet.split
    opening(
      {
        u: (left + right) / 2,
        v: face + cabinet.front,
        width: width - 2 * trim,
        sill: cabinet.sill,
        head: cabinet.head,
        mullion,
      },
      {
        offset: width * cabinet.bulbU,
        inset: cabinet.front - cabinet.bulbZ,
        height: cabinet.bulbY + cabinet.sill - 0.45,
        size: width * cabinet.litSpan,
        level: windowLevel,
        flux: style === 'bakery' ? 6.1 : 4.9,
      },
    )
  } else if (style === 'boatshop') {
    // The lamp above the hull at (0, -0.6) sends light through the sash on the +X wall.
    opening(
      { u: w / 2 + 0.081, v: -d * 0.2, yaw: Math.PI / 2, width: 1, sill: 0.785, head: 1.815 },
      { offset: 0.6 - d * 0.2, inset: w / 2 + 0.081, height: 2.09, size: 0.49, level: windowLevel },
    )
  } else {
    const left = -w / 2 + 0.27,
      right = doorX - 0.62,
      width = right - left
    opening(
      { u: (left + right) / 2, v: face + 0.145, width, sill: 0.41, head: 1.69 },
      { offset: -0.17 * width, inset: 0.64, height: 1.48, size: width * 0.46, level: windowLevel },
    )
  }
  if (doorLevel) {
    // The low oven at +0.2w lights the vestibule by reflection. Its warm second
    // bounce can reach the paving through the glazed door above the kick panel.
    const ovenRoom = style === 'bakery'
    const bookEntry = style === 'bindery'
    const pane = cabinet
      ? {
          u: doorX,
          v: face - cabinet.recess + 0.008,
          width: 0.69,
          sill: 0.79,
          head: (cabinet.doorHead ?? 1.96) - 0.235,
          reveal: cabinet.recess - 0.008,
        }
      : { u: doorX, v: face + 0.252, width: 0.67, sill: 0.73, head: 1.69 }
    opening(pane, {
      offset: ovenRoom ? 0.2 * w - doorX : bookEntry ? -0.12 : -0.16,
      inset: ovenRoom ? 1.02 : bookEntry ? 0.38 : 0.74,
      height: ovenRoom ? 1.64 : bookEntry ? 1.69 : 1.45,
      size: ovenRoom ? 0.48 : 0.33,
      level: doorLevel,
      warmth: work.doorWarmth,
      shift: work.doorShift,
      flux: ovenRoom ? 8.4 : 4.9,
    })
  }
}

function addLantern(field, [x, foot, z, h]) {
  const south = z > bank(x, 1) - 1.5,
    side = south ? 1 : -1
  const byWater = Math.abs(z - bank(x, side)) < 1.6
  const bridge = 1 - smooth(2, 8, Math.min(...crossings.map((at) => Math.abs(x - at))))
  const wharf =
    1 - smooth(1.4, 6.2, Math.min(...(south ? [-11, 33] : [-40, 12]).map((at) => Math.abs(x - at))))
  const level = byWater
    ? 0.21 + 0.53 * bridge + 0.41 * wharf * (1 - bridge) + 0.23 * (h - 2.2)
    : 0.26 + 0.25 * bridge + 0.1 * (south ? wharf : 1 - smooth(1, 8, Math.abs(x - 19)))
  const warmth = byWater ? 0.53 - 0.38 * bridge + 0.17 * wharf : 0.43 - 0.17 * bridge
  const lamp = { x, y: foot + h - 0.25, z, level, warmth, shift: publicLamps }
  field.lanterns.push(lamp)
  const street = byWater ? (at) => bank(at, side) : south ? lane : upper
  const angle = tangent(street, x)
  field.sources.push({
    ...lamp,
    c: Math.cos(angle),
    s: Math.sin(angle),
    size: 0.27,
    flux: 5.6,
    range: 2.85 * h,
  })
  field.boxes.push({ x, z, angle, width: 0.28, depth: 0.28, bottom: foot, top: foot + 0.26, contact: 0.72 })
  if (byWater && !south && benches.has(x)) {
    const bx = x + benches.get(x) * 1.45,
      bz = bank(bx, -1) - 0.67,
      base = ground(bx, bz) + 0.09
    const rot = Math.PI + tangent(quay, bx)
    field.boxes.push({
      x: bx,
      z: bz,
      angle: rot,
      width: 1.6,
      depth: 0.42,
      bottom: base + 0.42,
      top: base + 0.5,
      contact: 0.26,
    })
    field.boxes.push({
      x: bx - 0.24 * Math.sin(rot),
      z: bz - 0.24 * Math.cos(rot),
      angle: rot,
      width: 1.6,
      depth: 0.06,
      bottom: base + 0.61,
      top: base + 0.88,
      contact: 0,
    })
  }
}

export function describeStreet(lots, lanterns) {
  const field = { sources: [], boxes: [], frontages: [], lanterns: [] }
  for (const lot of lots) addLot(field, lot)
  for (const lamp of lanterns) addLantern(field, lamp)
  return field
}
