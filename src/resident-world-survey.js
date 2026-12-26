import { Matrix4, Vector3 } from 'three'
import { walkingBounds } from './resident-world-sites.js'

// Boots can approach a low kerb more closely than shoulders can pass a jamb.
export const residentRadius = .25
const shoulderRadius = .31
const doorwayRadius = .26
export const residentHeight = 1.56
export const maxStep = .23
const supportGap = .018
const { west, east, north, south } = walkingBounds
const width = east - west, depth = south - north
const floorKinds = new Set(['ground', 'pave', 'setts', 'macadam', 'stone', 'outsidewood', 'wood', 'inner', 'brick'])
const softKinds = new Set(['leaf', 'grass', 'petal', 'leafCard', 'flowerCard', 'cloth', 'linen', 'springWater', 'fountainJet'])
const worldIdentity = new Matrix4()
const boundsOf = (values, i) => [Math.min(values[i], values[i + 3], values[i + 6]), Math.max(values[i], values[i + 3], values[i + 6])]
const binX = x => Math.floor(x - west)
const binZ = z => Math.floor(z - north)
const binNumber = (i, j) => j * width + i

function segmentDistanceSq(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, length = dx * dx + dz * dz
  const t = length > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / length)) : 0
  return (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2
}

function polygonTouches(x, z, polygon, length, radius, offset = 0) {
  let positive = false, negative = false, area = 0
  const distance = radius * radius
  for (let i = offset, j = offset + (length - 1) * 3; i < offset + length * 3; j = i, i += 3) {
    const ax = polygon[j], az = polygon[j + 2], bx = polygon[i], bz = polygon[i + 2]
    if (segmentDistanceSq(x, z, ax, az, bx, bz) < distance) return true
    const side = (bx - ax) * (z - az) - (bz - az) * (x - ax)
    positive ||= side > 0
    negative ||= side < 0
    area += ax * bz - bx * az
  }
  return Math.abs(area) > 1e-8 && !(positive && negative)
}

function clipHeight(input, length, output, plane, sign, offset = 0) {
  let written = 0, j = offset + (length - 1) * 3
  for (let i = offset; i < offset + length * 3; j = i, i += 3) {
    const a = (input[j + 1] - plane) * sign, b = (input[i + 1] - plane) * sign
    if ((a < 0) !== (b < 0)) {
      const t = a / (a - b)
      output[written++] = input[j] + (input[i] - input[j]) * t
      output[written++] = plane
      output[written++] = input[j + 2] + (input[i + 2] - input[j + 2]) * t
    }
    if (b >= 0) {
      output[written++] = input[i]
      output[written++] = input[i + 1]
      output[written++] = input[i + 2]
    }
  }
  return written / 3
}

// Reuse the town's unculled triangles, including transparent window panes. The camera
// cuts and batches change what can be seen, and never change whether a wall is solid.
export async function collisionSurvey(roots, samples, yieldIfBusy) {
  const bins = new Array(width * depth)
  for (let index=0;index<samples.length;index++) {
    if ((index & 2047)===0) {const pause=yieldIfBusy(); if(pause) await pause}
    const { x, z, hints } = samples[index]
    const at = binNumber(binX(x), binZ(z))
    const bin = bins[at] ??= { low: Infinity, high: -Infinity, faces: [] }
    for (const hint of hints) {
      bin.low = Math.min(bin.low, hint.min - .00001)
      bin.high = Math.max(bin.high, hint.max + residentHeight)
    }
  }
  // A face occupies 16 doubles: its three XYZ vertices, six bounds, and its projected
  // determinant (zero for non-walkable faces). Bins share integer offsets into this table.
  const stride = 16, leftX = 9, rightX = 10, backZ = 11, frontZ = 12, lowY = 13, highY = 14, determinant = 15
  let faces = 0, table = new Float64Array(stride * 16384)
  const vertices = new Float64Array(9), point = new Vector3(), clipped = new Float64Array(15), scratch = new Float64Array(15)
  const allocate = (indices, positions, matrix, start, count, walkable) => {
    for (let i = start; i < start + count; i += 3) {
      for (let j = 0; j < 3; j++) {
        const vertex = (indices ? indices[i + j] : i + j) * 3
        if (matrix) {
          point.set(positions[vertex], positions[vertex + 1], positions[vertex + 2]).applyMatrix4(matrix)
          point.toArray(vertices, j * 3)
        } else {
          vertices[j * 3] = positions[vertex]
          vertices[j * 3 + 1] = positions[vertex + 1]
          vertices[j * 3 + 2] = positions[vertex + 2]
        }
      }
      const [left, right] = boundsOf(vertices, 0), [back, front] = boundsOf(vertices, 2)
      const a = Math.max(0, binX(left - shoulderRadius)), b = Math.min(width - 1, binX(right + shoulderRadius)),
        c = Math.max(0, binZ(back - shoulderRadius)), d = Math.min(depth - 1, binZ(front + shoulderRadius))
      if (a > b || c > d) continue
      const [low, high] = boundsOf(vertices, 1)
      let offset = -1
      for (let j = c; j <= d; j++) for (let k = a; k <= b; k++) {
        const bin = bins[binNumber(k, j)]
        if (!bin || low > bin.high || high + .025 < bin.low) continue
        if (offset === -1) {
          const [ax, ay, az, bx, by, bz, cx, cy, cz] = vertices
          const dx = bx - ax, dy = by - ay, dz = bz - az, ex = cx - ax, ey = cy - ay, ez = cz - az
          const yNormal = dz * ex - dx * ez
          const floor = walkable && yNormal > .00000001 && yNormal >= .61 * Math.hypot(dy * ez - dz * ey, yNormal, dx * ey - dy * ex)
          offset = faces++ * stride
          if (offset === table.length) {
            const expanded = new Float64Array(table.length * 2)
            expanded.set(table)
            table = expanded
          }
          table.set(vertices, offset)
          table[offset + leftX] = left
          table[offset + rightX] = right
          table[offset + backZ] = back
          table[offset + frontZ] = front
          table[offset + lowY] = low
          table[offset + highY] = high
          table[offset + determinant] = floor ? -yNormal : 0
        }
        bin.faces.push(offset)
      }
    }
  }
  const meshes=[]
  for (const root of roots) {
    root.updateWorldMatrix(true, true)
    root.traverse(mesh => {if (mesh.isMesh && !mesh.isInstancedMesh) meshes.push(mesh)})
  }
  for (const mesh of meshes) {
      const kind = mesh.name.replace(/^Town · /, '')
      if (softKinds.has(kind)) continue
      const positions = mesh.geometry.attributes.position
      if (!positions || positions.isInterleavedBufferAttribute) continue
      const index = mesh.geometry.index, matrix = mesh.matrixWorld.equals(worldIdentity) ? null : mesh.matrixWorld
      const tiles=mesh.tiles ?? [{fullFirst:0,fullCount:index?.count ?? positions.count}]
      for (const tile of tiles) {
        const end=tile.fullFirst+tile.fullCount
        for (let first=tile.fullFirst;first<end;first+=2304) {
          const pause=yieldIfBusy(); if(pause) await pause
          allocate(index?.array,positions.array,matrix,first,Math.min(end-first,2304),floorKinds.has(kind))
        }
      }
  }

  table = table.slice(0, faces * stride)
  function nearby(x, z) {
    const i = binX(x), j = binZ(z)
    return i >= 0 && i < width && j >= 0 && j < depth ? bins[binNumber(i, j)]?.faces : null
  }
  const edge = new Vector3()
  function support(x, z, hint, normal) {
    let best = -Infinity, face = -1
    for (const i of nearby(x, z) ?? []) {
      const det = table[i + determinant]
      if (!det || table[i + lowY] > hint.max || table[i + highY] < Math.max(best, hint.min) ||
        x < table[i + leftX] - supportGap || x > table[i + rightX] + supportGap ||
        z < table[i + backZ] - supportGap || z > table[i + frontZ] + supportGap) continue
      const ax = table[i], ay = table[i + 1], az = table[i + 2], xx = x - ax, zz = z - az
      const u = (xx * (table[i + 8] - az) - zz * (table[i + 6] - ax)) / det
      const v = ((table[i + 3] - ax) * zz - (table[i + 5] - az) * xx) / det
      if ((u < -1e-7 || v < -1e-7 || u + v > 1.0000001) && !polygonTouches(x, z, table, 3, supportGap, i)) continue
      const y = ay + u * (table[i + 4] - ay) + v * (table[i + 7] - ay)
      if (y >= hint.min && y <= hint.max && y > best) { best = y; face = i }
    }
    if (normal) {
      normal.set(0, 1, 0)
      if (face >= 0) {
        const i = face
        point.fromArray(table, i)
        edge.fromArray(table, i + 3).sub(point)
        normal.fromArray(table, i + 6).sub(point).cross(edge).negate().normalize()
      }
    }
    return face >= 0 ? best : null
  }

  function clear(x, z, y, hint) {
    const low = y + maxStep - .008, high = y + residentHeight
    const upperRadius = hint?.layer === 'gaugehouse' ? doorwayRadius : shoulderRadius
    for (const i of nearby(x, z) ?? []) {
      const bottom = table[i + lowY], top = table[i + highY]
      const radius = top > y + .56 ? upperRadius : residentRadius
      if (top <= low || bottom >= high || x < table[i + leftX] - radius || x > table[i + rightX] + radius ||
        z < table[i + backZ] - radius || z > table[i + frontZ] + radius) continue
      let polygon = table, length = 3, offset = i
      if (bottom < low) {
        length = clipHeight(polygon, length, clipped, low, 1, offset)
        polygon = clipped
        offset = 0
      }
      if (top > high) {
        length = clipHeight(polygon, length, scratch, high, -1, offset)
        polygon = scratch
        offset = 0
      }
      if (length > 1 && polygonTouches(x, z, polygon, length, radius, offset)) return false
    }
    return true
  }
  return { support, clear, faces, tableBytes: table.byteLength }
}
