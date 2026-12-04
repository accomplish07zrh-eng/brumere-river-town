import { fieldBounds } from './world-domain.js'
import * as T from 'three'
import { bank, ground } from './geography.js'
import { smooth } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { describeStreet } from './shop-light-field.js'
import { air } from '#lythomere/atmosphere/brumere-surface-finishes/surfaces.js'

export { frontageLightLevels, streetShiftGains } from './shop-light-field.js'

// World X/Z in metres. At 20 cm/texel the 67 cm glazed doors have three samples.
const {west:minX, north:minZ} = fieldBounds, density = 5
const width = fieldBounds.width * density, height = fieldBounds.depth * density, count = width * height

function visit(left, top, right, bottom, pixel) {
  const i0 = Math.max(0, Math.ceil((left - minX) * density - 0.5))
  const i1 = Math.min(width - 1, Math.floor((right - minX) * density - 0.5))
  const j0 = Math.max(0, Math.ceil((top - minZ) * density - 0.5))
  const j1 = Math.min(height - 1, Math.floor((bottom - minZ) * density - 0.5))
  for (let j = j0; j <= j1; j++) {
    const z = minZ + (j + 0.5) / density
    for (let i = i0; i <= i1; i++) pixel(minX + (i + 0.5) / density, z, j * width + i)
  }
}

function bakeContact(box, data, surface) {
  const { c, s, halfX, halfZ } = box
  const feather = box.owner ? 0.82 : box.tread ? 0.30 : 0.43
  const rx = Math.abs(c) * halfX + Math.abs(s) * halfZ + feather
  const rz = Math.abs(s) * halfX + Math.abs(c) * halfZ + feather
  visit(box.x - rx, box.z - rz, box.x + rx, box.z + rz, (x, z, i) => {
    const dx = x - box.x, dz = z - box.z
    const u = Math.abs(dx * c - dz * s) - halfX, v = Math.abs(dx * s + dz * c) - halfZ
    const distance = Math.hypot(Math.max(0, u), Math.max(0, v)) + Math.min(0, Math.max(u, v))
    if (box.tread && distance < 0) surface[i] = Math.max(surface[i], box.top)
    // A foundation shades its seam on either side. Its room floor stays clear.
    const edge = box.rim && distance < 0 ? -1.45 * distance : distance
    const shade = box.contact * (1 - smooth(0, feather, edge))
    data[4 * i + 2] = Math.max(data[4 * i + 2], Math.round(255 * shade))
  })
}

function emitterSamples(source, boxes) {
  const nearby = boxes.filter(b => !(b.owner && b.owner === source.owner) &&
    Math.hypot(b.x - source.x, b.z - source.z) < source.range + source.size + b.radius)
  // Two-point quadrature across the luminous strip / lantern glass gives the
  // board, pillars and bench a small penumbra without tracing the whole scene.
  return [-1, 1].map(side => {
    const offset = side * source.size / Math.sqrt(12)
    const x = source.x + source.c * offset, z = source.z - source.s * offset
    const blockers = nearby.map(b => ({ b,
      u: (x - b.x) * b.c - (z - b.z) * b.s,
      v: (x - b.x) * b.s + (z - b.z) * b.c }))
    return { x, z, offset, blockers }
  })
}

function blocked(sample, dx, dz, y, drop) {
  for (const { b, u, v } of sample.blockers) {
    // Clip the light-to-pavement segment to the object's actual height first.
    // A ray can pass under a bench seat or over a doorstep.
    const enter = Math.max(0, (y - b.top) / drop), exit = Math.min(0.999, (y - b.bottom) / drop)
    if (exit <= enter) continue
    const mid = (enter + exit) * 0.5, half = (exit - enter) * 0.5
    const du = dx * b.c - dz * b.s, dv = dx * b.s + dz * b.c
    const mu = u + du * mid, mv = v + dv * mid
    if (Math.abs(mu) > b.halfX + Math.abs(du) * half || Math.abs(mv) > b.halfZ + Math.abs(dv) * half) continue
    // The segment normal is the remaining separating axis in the X/Z plane.
    if (Math.abs(mu * dv - mv * du) <= b.halfX * Math.abs(dv) + b.halfZ * Math.abs(du)) return true
  }
  return false
}

function transmission(p, u, v, along, y, drop) {
  const t = p.inset / (p.inset + Math.max(0, v))
  const at = along + (u - along) * t, h = y - drop * t
  const soft = 0.045 + 0.07 * t, softY = 0.08 + 0.10 * (1 - t)
  let jamb = smooth(-soft, soft, p.half - Math.abs(at))
  if (p.reveal > 0 && v > p.reveal) {
    const mouth = along + (u - along) * (p.inset + p.reveal) / (p.inset + v)
    jamb *= smooth(-soft, soft, 0.49 - Math.abs(mouth))
  }
  const glass = smooth(-softY, softY, h - p.sill) * smooth(-softY, softY, p.head - h)
  let frame = 1
  if (p.mullion !== undefined) {
    // Fraction of the sample covered by the 48 mm wooden cabinet divider.
    const overlap = Math.min(at + soft, p.mullion + 0.024) - Math.max(at - soft, p.mullion - 0.024)
    frame -= Math.max(0, overlap) / (2 * soft)
  }
  const reveal = 0.10 * (1 - smooth(0.06, 0.65, Math.abs(v)))
  return jamb * (glass * frame + reveal) * smooth(-0.09, 0.12, v)
}

function bakeEmitter(source, boxes, surface, land, circuits, warmEnergy) {
  const samples = emitterSamples(source, boxes), p = source.opening, r = source.range
  visit(source.x - r, source.z - r, source.x + r, source.z + r, (x, z, i) => {
    const dx = x - source.x, dz = z - source.z, d2 = dx * dx + dz * dz
    const drop = source.y - surface[i]
    if (d2 >= r * r || drop <= 0 || !land[i]) return
    const v = p ? (x - p.x) * source.s + (z - p.z) * source.c : 0
    if (p && v < -0.09) return
    const u = p ? (x - p.x) * source.c - (z - p.z) * source.s : 0
    let incoming = 0
    for (const sample of samples) {
      const sx = x - sample.x, sz = z - sample.z
      const rr = sx * sx + sz * sz + drop * drop, dist = Math.sqrt(rr)
      const through = p ? transmission(p, u, v, p.offset + sample.offset, source.y, drop) : 1
      if (through <= 0 || blocked(sample, sx, sz, source.y, drop)) continue
      // A shaded display radiates into its front hemisphere. Free lantern glass
      // radiates all around. Both obey cosine incidence and inverse-square falloff.
      let emission = 1
      if (p) {
        const out = Math.max(0, v + p.inset), side = u - p.offset - sample.offset
        const azimuth = out * out / Math.max(0.0001, out * out + side * side)
        emission = (0.35 + 0.65 * out / dist) * (0.40 + 0.60 * azimuth)
      }
      incoming += through * emission * drop / (rr * dist)
    }
    const fade = 1 - smooth(0.53 * r * r, r * r, d2)
    const light = 0.5 * source.flux * source.level * incoming * fade * (land[i] / 255)
    const k = i * 4
    circuits[k] += light * source.shift.x
    circuits[k + 1] += light * source.shift.y
    circuits[k + 2] += light * source.shift.z
    circuits[k + 3] += light * source.shift.w
    warmEnergy[i] += light * source.warmth
  })
}

function fieldTexture(data, name) {
  const map = new T.DataTexture(data, width, height)
  map.name = name
  map.minFilter = map.magFilter = T.LinearFilter
  map.wrapS = map.wrapT = T.ClampToEdgeWrapping
  map.colorSpace = T.NoColorSpace
  map.needsUpdate = true
  return map
}

/** RGBA, linear UNORM8: exterior diffuse irradiance, (ground+2)/36,
 * near-ground ambient occlusion (1 = occluded), irradiance-weighted amber (0..1).
 * userData.shifts contains the four additive parts of R: public, evening, morning, duty.
 * userData.frontages is per shop; userData.lanterns follows the input lantern order.
 */
export function bakeStreetLight(lots, lanterns) {
  const { sources, boxes, frontages, lanterns: lampLevels } = describeStreet(lots, lanterns)
  const data = new Uint8Array(4 * count), surface = new Float32Array(count), land = new Uint8Array(count)
  const circuits = new Float32Array(4 * count), warmEnergy = new Float32Array(count)
  const shiftData = new Uint8Array(4 * count)
  for (let i = 0; i < width; i++) {
    const x = minX + (i + 0.5) / density, north = bank(x, -1), south = bank(x, 1)
    for (let j = 0; j < height; j++) {
      const z = minZ + (j + 0.5) / density, k = j * width + i, y = ground(x, z)
      data[4 * k + 1] = Math.min(255, Math.max(0, 255 * (y + 2) / 36))
      surface[k] = y + 0.085
      land[k] = Math.round(255 * smooth(-0.06, 0.20, Math.max(north - z, z - south)))
    }
  }
  for (const box of boxes) {
    box.c = Math.cos(box.angle)
    box.s = Math.sin(box.angle)
    box.halfX = box.width / 2
    box.halfZ = box.depth / 2
    box.radius = Math.hypot(box.halfX, box.halfZ)
    if (box.contact) bakeContact(box, data, surface)
  }
  for (const source of sources) bakeEmitter(source, boxes, surface, land, circuits, warmEnergy)
  for (let i = 0; i < count; i++) {
    const k = i * 4, total = circuits[k] + circuits[k + 1] + circuits[k + 2] + circuits[k + 3]
    const red = Math.min(255, Math.round(255 * total))
    if (!red) continue
    data[k] = red
    data[k + 3] = Math.round(255 * warmEnergy[i] / total)
    // Round cumulative shares, so even a one-byte fringe has exactly the same
    // energy with all circuits on. Linear texture filtering preserves this sum.
    let cumulative = 0, assigned = 0
    for (let channel = 0; channel < 3; channel++) {
      cumulative += circuits[k + channel]
      const rounded = Math.round(red * cumulative / total)
      shiftData[k + channel] = rounded - assigned
      assigned = rounded
    }
    shiftData[k + 3] = red - assigned
  }
  return streetFromBytes(data, shiftData, frontages, lampLevels)
}
export function streetFromBytes(data, shiftData, frontages, lampLevels) {
  const map = fieldTexture(data, 'Brumère · street irradiance and contact')
  const shifts = fieldTexture(shiftData, 'Brumère · public / evening / morning / night duty')
  map.userData.shifts = shifts
  map.userData.frontages = frontages
  map.userData.lanterns = lampLevels
  map.addEventListener('dispose', () => shifts.dispose())
  air.streetMap.value = map
  return map
}
