import { maxStep, collisionSurvey } from './resident-world-survey.js'
import { surveyWalkingSites, walkingBounds } from './resident-world-sites.js'

const cell = .20, sweepStep = .036
const { west, east, north, south } = walkingBounds
const columns = Math.round((east - west) / cell), rows = Math.round((south - north) / cell)
const offsets = [[1,0], [0,1], [-1,0], [0,-1], [1,1], [-1,1], [-1,-1], [1,-1]]
const centreX = i => west + (i + .5) * cell, centreZ = j => north + (j + .5) * cell
const indexX = x => Math.floor((x - west) / cell), indexZ = z => Math.floor((z - north) / cell)
const distance = (a,b) => Math.hypot(a.x - b.x, a.z - b.z)

function layersMeet(a, b) {
  if (a.layer === b.layer) return true
  if (a.layer === 'land') return b.portal
  if (b.layer === 'land') return a.portal
  return a.portal && b.portal
}

// A* can requeue a node with a shorter distance; stale queue entries are dropped on pop.
class RouteQueue {
  items = []
  push(entry) {
    const list = this.items
    let i = list.length
    while (i > 0) {
      const p = (i - 1) >> 1
      if (list[p].score <= entry.score) break
      list[i] = list[p]
      i = p
    }
    list[i] = entry
  }
  pop() {
    const list = this.items, first = list[0], entry = list.pop()
    if (list.length) {
      let i = 0
      while (2 * i + 1 < list.length) {
        let next = 2 * i + 1
        if (next + 1 < list.length && list[next + 1].score < list[next].score) next++
        if (list[next].score >= entry.score) break
        list[i] = list[next]
        i = next
      }
      list[i] = entry
    }
    return first
  }
}

export async function buildResidentNavigation(roots, lots) {
  const start = performance.now(), sites = surveyWalkingSites(lots)
  let sliceStart = start, lastPaintTurn = start, longestSliceMs = 0, pauses = 0
  function yieldIfBusy() {
    const now = performance.now(), spent = now - sliceStart
    if (spent < 7) return null
    longestSliceMs = Math.max(longestSliceMs, spent)
    pauses++
    // Consecutive scheduler turns can resume before the browser paints the moving town.
    if (!document.hidden && now - lastPaintTurn >= 14) {
      return new Promise(resolve => requestAnimationFrame(() => {
        lastPaintTurn = sliceStart = performance.now()
        resolve()
      }))
    }
    const turn = globalThis.scheduler?.yield?.() ?? new Promise(resolve => setTimeout(resolve, 0))
    return turn.then(() => { sliceStart = performance.now() })
  }
  const grid = new Array(columns * rows), seeds = []
  for (let i = 0; i < columns; i++) {
    const pause=yieldIfBusy(); if(pause) await pause
    const x = centreX(i), section = sites.longitude(x)
    for (let j = 0; j < rows; j++) {
      const z = centreZ(j), hints = sites.permits(x, z, section)
      if (hints.length) seeds.push({ i, j, x, z, hints })
    }
  }
  const surveyed = performance.now(), collision = await collisionSurvey(roots, seeds, yieldIfBusy)
  let count = 0
  const byKind = {}, floorTypes = new Map()
  for (let index=0;index<seeds.length;index++) {
    if ((index & 127)===0) { const pause=yieldIfBusy(); if(pause) await pause }
    const { i, j, x, z, hints } = seeds[index]
    for (const hint of hints) {
      const y = collision.support(x, z, hint)
      if (y === null || !collision.clear(x, z, y, hint)) continue
      // Each grid node has its measured Y. Eligibility bounds are sampled again for exact motion.
      const type = [hint.id, hint.kind, hint.layer, hint.room, hint.portal].join('|')
      let surface = floorTypes.get(type)
      if (!surface) {
        const { id, kind, layer, room, portal } = hint
        surface = { id, kind, layer, room, portal }
        floorTypes.set(type, surface)
      }
      const node = { i, j, x, y, z, hint: surface }, slot = j * columns + i
      if (grid[slot]) grid[slot].push(node)
      else grid[slot] = [node]
      count++
      byKind[hint.kind] = (byKind[hint.kind] ?? 0) + 1
    }
  }
  const measured = performance.now()
  const at = (i,j) => i >= 0 && i < columns && j >= 0 && j < rows ? grid[j * columns + i] : null
  const atPosition = (x,z) => at(indexX(x), indexZ(z))
  const supportAt = (x, z, hint) => {
    const y = collision.support(x, z, hint)
    return y !== null && collision.clear(x, z, y, hint) ? { x, y, z, hint } : null
  }
  function sample(x, z, { y = null, layer = null } = {}) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || y !== null && !Number.isFinite(y)) return null
    let best = null
    for (const hint of sites.permits(x, z)) {
      if (layer && hint.layer !== layer) continue
      const pose = supportAt(x, z, hint)
      if (!pose || (y !== null && Math.abs(pose.y - y) > maxStep)) continue
      if (!best || (y === null ? pose.y > best.y : Math.abs(pose.y - y) < Math.abs(best.y - y))) best = pose
    }
    return best
  }

  function advance(from, x, z, target = null) {
    const steps = Math.max(1, Math.ceil(distance(from, { x, z }) / sweepStep))
    let pose = from
    for (let i = 1; i <= steps; i++) {
      const xx = from.x + (x - from.x) * i / steps, zz = from.z + (z - from.z) * i / steps
      let next = null, best = Infinity
      for (const hint of sites.permits(xx, zz)) {
        if (!layersMeet(pose.hint, hint)) continue
        const candidate = supportAt(xx, zz, hint)
        if (!candidate || Math.abs(candidate.y - pose.y) > maxStep) continue
        const same = hint.layer === pose.hint.layer, arriving = target && i === steps && hint.layer === target.hint.layer
        const score = Math.abs(candidate.y - pose.y) + (same ? 0 : .055) - (arriving ? .25 : 0)
        if (score < best) { best = score; next = candidate }
      }
      if (!next) return null
      pose = next
    }
    return pose
  }
  const reaches = (from, to) => {
    const end = advance(from, to.x, to.z, to)
    return end && end.hint.layer === to.hint.layer && Math.abs(end.y - to.y) < .045
  }
  function nearby(x, z, radius = .64, expected = {}) {
    const direct = sample(x, z, expected)
    if (direct) return direct
    let best = null, closest = radius
    const r = Math.ceil(radius / cell), i = indexX(x), j = indexZ(z)
    for (let b = j - r; b <= j + r; b++) for (let a = i - r; a <= i + r; a++) {
      for (const node of at(a, b) ?? []) {
        if (expected.layer && node.hint.layer !== expected.layer || expected.y != null && Math.abs(node.y - expected.y) > maxStep) continue
        const d = distance({ x,z }, node)
        if (d < closest) { best = node; closest = d }
      }
    }
    return best
  }
  function edges(node) {
    if (node.edges) return node.edges
    const links = []
    for (const [di, dj] of offsets) {
      const candidates = at(node.i + di, node.j + dj)
      if (!candidates) continue
      if (di && dj && (!at(node.i + di, node.j) || !at(node.i, node.j + dj))) continue
      for (const next of candidates) {
        const rise = Math.abs(node.y - next.y)
        if (rise > maxStep || !layersMeet(node.hint, next.hint)) continue
        if (node.hint.layer === 'land' && next.hint.layer === 'land' && rise < .14) {
          const x = (node.x + next.x) / 2, z = (node.z + next.z) / 2
          const min = Math.min(node.y, next.y) - .12, max = Math.max(node.y, next.y) + .12
          if (supportAt(x, z, { min, max })) links.push(next)
        } else if (reaches(node, next)) links.push(next)
      }
    }
    node.edges = links
    return links
  }
  function centre(pose, toward) {
    const i = indexX(pose.x), j = indexZ(pose.z)
    let best = null, closest = Infinity
    for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) {
      for (const node of at(a, b) ?? []) {
        if (node.hint.layer !== pose.hint.layer || Math.abs(node.y - pose.y) > maxStep) continue
        const d = distance(node, pose)
        if (d < closest && (toward ? reaches(node, pose) : reaches(pose, node))) { best = node; closest = d }
      }
    }
    return best
  }
  function findCells(first, goal) {
    const queue = new RouteQueue(), paths = new Map([[first, { cost: 0, from: null }]])
    queue.push({ node: first, cost: 0, score: distance(first, goal) })
    for (let entry; (entry = queue.pop());) {
      const { node, cost } = entry
      if (cost !== paths.get(node).cost) continue
      if (node === goal) {
        const raw = []
        for (let next = goal; next; next = paths.get(next).from) raw.push(next)
        return raw.reverse()
      }
      for (const next of edges(node)) {
        if (node.blocked?.has(next)) continue
        const length = distance(node, next), rise = Math.abs(node.y - next.y)
        const newCost = cost + length + .55 * rise
        if (newCost >= (paths.get(next)?.cost ?? Infinity)) continue
        paths.set(next, { cost: newCost, from: node })
        queue.push({ node: next, cost: newCost, score: newCost + distance(next, goal) })
      }
    }
    return null
  }
  function route(from, to) {
    if (!from || !to) return null
    if (distance(from, to) < 3 && reaches(from, to)) return [to]
    const first = centre(from, false), goal = centre(to, true)
    if (!first || !goal) return null
    // Test the exact swept circle only along the proposed path. If the midpoint grid
    // misses an obstacle, mark that link unusable and look for an alternate approach.
    let raw
    while ((raw = findCells(first, goal))) {
      raw.push(to)
      const waypoints = []
      let pose = from, i = 0
      while (i < raw.length) {
        let j = Math.min(i + 19, raw.length - 1)
        while (j >= i && !reaches(pose, raw[j])) j--
        if (j < i) {
          const blocked = pose.blocked ??= new Set()
          blocked.add(raw[i])
          break
        }
        pose = raw[j]
        waypoints.push(pose)
        i = j + 1
      }
      if (i === raw.length) return waypoints
    }
    return null
  }

  // Walk an orthographic sight ray through candidate columns, from the camera downward.
  // A bridge deck is selected before any lower surface in the same screen location.
  function pick(ray, visible = () => true) {
    if (ray.direction.y >= -.01) return null
    const start = Math.max(0, (27 - ray.origin.y) / ray.direction.y)
    const end = (-.15 - ray.origin.y) / ray.direction.y
    for (let t = start; t < end; t += .12) {
      const x = ray.origin.x + ray.direction.x * t, z = ray.origin.z + ray.direction.z * t
      const y = ray.origin.y + ray.direction.y * t
      for (const node of atPosition(x, z) ?? []) {
        if (Math.abs(node.y - y) > .19) continue
        const pose = sample(x, z, { y, layer: node.hint.layer })
        if (!pose || Math.abs(pose.y - y) > .075) continue
        if (visible(pose)) return pose
      }
    }
    return null
  }

  return {
    destinations: sites.destinations, sample, nearby, route, advance, pick,
    floorNormal({ x, y, z }, normal) {
      collision.support(x, z, { min: y - .001, max: y + .001 }, normal)
    },
    measure: { cells: count, byKind, faces: collision.faces, triangleTableBytes: collision.tableBytes, longestSliceMs:Math.max(longestSliceMs,measured-sliceStart), pauses, maskMs: surveyed - start, durationMs: measured - start },
  }
}
