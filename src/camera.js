import * as T from 'three'
import { clamp, mix, smooth } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { ground } from './geography.js'
import { townDirection as direction } from './sightlines.js'
const
  right = new T.Vector3(direction.z, 0, -direction.x).normalize(),
  away = new T.Vector3(-direction.x, 0, -direction.z).normalize()
function townBounds(lots) {
  const up = new T.Vector3().crossVectors(direction, right),
    box = new T.Box2(),
    p = new T.Vector3()
  for (const l of lots) {
    const C = Math.cos(l.angle),
      S = Math.sin(l.angle)
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        for (const h of [l.y - 0.2, l.y + (l.style === 'hall' ? 9.7 : l.n * 2.04 + 3.2)]) {
          const x = sx * (l.w / 2 + 0.3),
            z = sz * (l.d / 2 + 0.3)
          p.set(l.x + x * C + z * S, h, l.z - x * S + z * C)
          box.expandByPoint(new T.Vector2(p.dot(right), p.dot(up)))
        }
  }
  const centre = box.getCenter(new T.Vector2()),
    size = box.getSize(new T.Vector2())
  const home = right
    .clone()
    .multiplyScalar(centre.x)
    .addScaledVector(away, (centre.y - 2.9 * up.y) / direction.y)
  home.y = 2.9
  return { home, size }
}
export function makeView(canvas, lots, switchResident) {
  const { home, size } = townBounds(lots)
  const west = Math.min(...lots.map(l => l.x - l.w / 2)) - 2.8,
    east = Math.max(...lots.map(l => l.x + l.w / 2)) + 2.8,
    north = Math.min(...lots.map(l => l.z - l.d / 2)) - 2.1,
    south = Math.max(...lots.map(l => l.z + l.d / 2)) + 2.1
  const camera = new T.OrthographicCamera(-50, 50, 30, -30, 0.3, 410),
    point = home.clone(),
    goal = point.clone(),
    ray = new T.Raycaster(),
    plane = new T.Plane(new T.Vector3(0, 1, 0), -2.4),
    ptr = new T.Vector2(),
    aspect = () => canvas.clientWidth / canvas.clientHeight
  let overview = () => Math.max(size.y * 1.1, (size.x * 1.12) / aspect()),
    span = overview(),
    dest = span,
    previousOverview = span,
    composed = false,
    selected = null
  const contacts = new Map(),
    abort = new AbortController(),
    on = (target, name, fn, opts = {}) => target.addEventListener(name, fn, { ...opts, signal: abort.signal })
  function limit() {
    const allowance = smooth(0.0, 0.69, 1 - dest / overview())
    goal.x = clamp(goal.x, mix(home.x, west, allowance), mix(home.x, east, allowance))
    goal.z = clamp(goal.z, mix(home.z, north, allowance), mix(home.z, south, allowance))
    if (dest > overview() * 0.96) goal.copy(home)
  }
  function apply() {
    camera.left = (-span * aspect()) / 2
    camera.right = -camera.left
    camera.top = span / 2
    camera.bottom = -camera.top
    camera.position.copy(point).addScaledVector(direction, 128)
    camera.lookAt(point)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  let resident = null, tapTimer = 0, lastTap = null
  let holdTimer = 0
  function cancelHold() { clearTimeout(holdTimer); holdTimer = 0 }
  function cancelResidentTap() {
    clearTimeout(tapTimer)
    tapTimer = 0
  }
  function pointRay(e) {
    const box = canvas.getBoundingClientRect()
    ptr.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2)
    ray.setFromCamera(ptr, camera)
    return ray.ray
  }
  function intersect(e) {
    const line = pointRay(e)
    plane.constant = -point.y
    return line.intersectPlane(plane, new T.Vector3()) || point.clone()
  }
  function zoom(k, anchor) {
    composed = false
    const old = dest
    dest = clamp(dest * k, 5.4, overview())
    if (anchor) {
      const factor = 1 - dest / old
      goal.x += (anchor.x - goal.x) * factor
      goal.z += (anchor.z - goal.z) * factor
    }
    limit()
  }
  function move(dx, dy) {
    composed = false
    const u = span / canvas.clientHeight
    goal.addScaledVector(right, -dx * u)
    goal.addScaledVector(away, (dy * u) / direction.y)
    selected = null
    limit()
  }
  on(
    canvas,
    'wheel',
    (e) => {
      e.preventDefault()
      cancelHold()
      cancelResidentTap()
      resident?.gesture()
      const mult = e.deltaMode === 1 ? 16 : 1
      zoom(Math.exp(clamp(e.deltaY * mult, -165, 165) * 0.00165), intersect(e))
    },
    { passive: false },
  )
  on(canvas, 'pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    canvas.setPointerCapture(e.pointerId)
    cancelHold()
    const pinch = e.pointerType === 'touch' && contacts.size > 0
    if (pinch) {
      cancelResidentTap()
      lastTap = null
      for (const v of contacts.values()) v.pinch = true
    }
    contacts.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, type:e.pointerType, pinch, dragged: false })
    if (contacts.size === 2 && [...contacts.values()].every(v => v.type === 'touch' && !v.dragged)) {
      holdTimer = setTimeout(() => { holdTimer = 0; switchResident?.() }, 720)
    }
    canvas.style.cursor = 'grabbing'
  })
  on(canvas, 'pointermove', (e) => {
    const v = contacts.get(e.pointerId)
    if (!v) return
    if (Math.hypot(e.clientX-v.x0,e.clientY-v.y0) >= 6) {cancelHold(); if (!resident) v.dragged = true}
    if (resident && !v.dragged) {
      if (!v.pinch && Math.hypot(e.clientX - v.x0, e.clientY - v.y0) < 6) return
      v.dragged = true
      lastTap = null
      cancelResidentTap()
      resident.gesture()
    }
    const dx = e.clientX - v.x,
      dy = e.clientY - v.y,
      other = [...contacts.entries()].find(([id]) => id !== e.pointerId)?.[1]
    if (other) {
      const old = Math.hypot(v.x - other.x, v.y - other.y),
        dist = Math.hypot(e.clientX - other.x, e.clientY - other.y)
      if (dist > 4 && old > 4)
        zoom(
          old / dist,
          intersect({ clientX: (e.clientX + other.x) / 2, clientY: (e.clientY + other.y) / 2 }),
        )
      move(dx * 0.5, dy * 0.5)
    } else move(dx, dy)
    v.x = e.clientX
    v.y = e.clientY
  })
  function go(l, sz = 7.65) {
    selected = l
    const gallery = l.style === 'hillgallery'
    goal.set(l.x, l.y + (gallery ? 2.35 : 0.79), l.z + 0.11)
    dest = gallery ? 9.1 : sz
    limit()
  }
  function clickTo(e) {
    cancelResidentTap()
    resident?.gesture()
    composed = false
    const box = canvas.getBoundingClientRect(),
      sx = e.clientX - box.left,
      sy = e.clientY - box.top
    let best = null,
      score = Infinity
    for (const l of lots.filter((v) => v.hero)) {
      const v = new T.Vector3(l.x, l.y + (span < 14 ? 1.2 : 2.8), l.z).project(camera),
        px = (v.x * 0.5 + 0.5) * box.width,
        py = (-v.y * 0.5 + 0.5) * box.height
      const d = Math.hypot((px - sx) * 0.86, py - sy)
      if (d < Math.max(9, (3.05 * box.height) / span) && d < score) {
        best = l
        score = d
      }
    }
    if (best) {
      go(best)
      return
    }
    const p = intersect(e)
    goal.set(p.x, ground(p.x, p.z) + 1.1, p.z)
    selected = null
    dest = span < 10 ? Math.min(overview(), 24) : Math.max(10.7, span * 0.47)
    limit()
  }
  function queueResidentTap(e, delay) {
    if (!resident) return
    const point = { clientX: e.clientX, clientY: e.clientY }
    cancelResidentTap()
    tapTimer = setTimeout(() => {
      tapTimer = 0
      resident?.tap(pointRay(point))
    }, delay)
  }
  on(canvas, 'pointerup', (e) => {
    cancelHold()
    const v = contacts.get(e.pointerId)
    const tap = v && !v.pinch && !v.dragged && Math.hypot(v.x0 - e.clientX, v.y0 - e.clientY) < 7
    if (e.pointerType === 'touch' && tap) {
      const now = performance.now()
      if (lastTap && now - lastTap.t < 340 && Math.hypot(lastTap.x - e.clientX, lastTap.y - e.clientY) < 20) {
        clickTo(e)
        lastTap = null
      } else {
        lastTap = { t: now, x: e.clientX, y: e.clientY }
        queueResidentTap(e, 345)
      }
    } else if (tap && e.button === 0) queueResidentTap(e, 395)
    contacts.delete(e.pointerId)
    if (!contacts.size) canvas.style.cursor = 'grab'
  })
  on(canvas, 'pointercancel', (e) => {
    cancelHold()
    contacts.delete(e.pointerId)
    if (!contacts.size) canvas.style.cursor = 'grab'
    if (resident) { lastTap = null; cancelResidentTap() }
  })
  on(canvas, 'dblclick', clickTo)
  // Fixed-direction compositions in metres. The old survey position also anchors before/after plates.
  const viewpoints = {
    magnolia: [60.7,3.1,-3.9,12.8], railbend: [68.2,5.15,1.7,29.7],
    wheelarch: [-31.1, 5.25, -24.88, 10.2], wheelsquare: [-29.1, 6.02, -23.3, 22.6],
    stationPorch: [14.3,9.35,-37.05,8.9], orchardPorch: [27.45,9.05,-35.0,11.4],
    willowbank: [.55,.60,15.35,8.35],
    gaugegarden: [-5.6, 1.72, 14.5, 16.0], riversteps: [-8.9, 1.12, 3.0, 10.8],
    saloon: [14.6,9.91,-21.1,7.4], springwalk: [-6.45,10.77,-50.2,12.6], dyers: [-48.7,3.65,-8.6,12.4],
    studioSash: [-20.08,14.72,-54.14,6.15], pigmentWindow: [-18.65,14.83,-61.64,9.4], pearStair: [-18.73,11.18,-52.52,9.7],
    dryingCourt: [-11.3,13.8,-59.6,10.8], crestStreet: [-11.8,14.6,-57.9,19.2],
    crest: [-9.2,14,-55,26], gallery: [-5.5,17.7,-60,15.5],
    ascent: [-19.2,5.0,-32.4,21.3], crossing: [74.3,5.8,5.35,25.1],
    oldtown: [-2.4154929323204657, 2.9, -14.448644245289293, 70.39448883568498],
    square: [-16.3, 2.97, -9.7, 22.2], fountain: [-15.5, 2.6, -7.92, 9.5],
    market: [-16.9, 4.0, -17.4, 12.7], stationyard: [15.5, 7.65, -24.9, 20.0],
    landing: [58.9, 2.35, 3.66, 24.6], ferry: [65.7, 1.72, 1.8, 12.0],
    orchardlane: [-30.2, 3.9, 32.75, 26.4], readinggarden: [-26.5, 2.9, 30.5, 14.7],
    millgate: [-51.8, 3.0, -5.9, 25.7], eastgate: [52.1, 4.6, -13.4, 28.6],
    orchardhome: [-8.45, 3.0, 37.7, 14.4], harbourtown: [5.5, 4.3, -2.0, 51],
  }
  function jump(view, instant = false) {
    composed = true
    const l = lots.find((l) => l.style === view && l.hero)
    if (l) go(l)
    else if (viewpoints[view]) {
      selected = null
      const [x, y, z, height] = viewpoints[view]
      goal.set(x, y, z)
      dest = height
    } else if (view === 'quay') {
      selected = null
      goal.set(-6, 3.131, 1.1)
      dest = 22
    } else if (view === 'arcade') {
      selected = null
      goal.set(-1.6, 3.65, -0.7)
      dest = 13.7
    } else if (view === 'riverwalk') {
      selected = null
      goal.set(-3.5, 3.2, -1.4)
      dest = 46.5
    } else if (view === 'ridgeyards') {
      selected = null
      goal.set(0.6, ground(0.6, -37) + 1.2, -37)
      dest = 25
    } else if (view === 'post') {
      const office = lots.find((l) => l.zone === 'quay' && l.sign === 5)
      selected = null
      goal.set(office.x + 0.62, office.y + 3.26, office.z + office.d / 2 + 0.37)
      dest = 7.2
    } else if (view === 'viaduct') {
      selected = null
      goal.set(9.4, 6.55, -18.95)
      dest = 15.9
    } else if (view === 'station') {
      selected = null
      goal.set(13, 6, -17)
      dest = 24
    } else if (view === 'bridge') {
      selected = null
      goal.set(-23, 1.066, 6)
      dest = 19
    } else if (view === 'washhouse') {
      selected = null
      goal.set(-26.1, 2.04, 12.9)
      dest = 8.9
    } else if (view === 'orchard') {
      selected = null
      goal.set(21.6, 9.5, -39.4)
      dest = 15.8
    } else if (view === 'garden') {
      selected = null
      goal.set(-7, 2.3, 24)
      dest = 16
    } else if (view === 'hall') {
      const h = lots.find((l) => l.style === 'hall')
      selected = null
      goal.set(h.x, h.y + 3.2, h.z)
      dest = 19
    } else {
      selected = null
      goal.copy(home)
      dest = overview()
    }
    if (instant) {
      point.copy(goal)
      span = dest
      apply()
    }
  }
  apply()
  return {
    camera,
    jump,
    point,
    // Photographic registration uses the ordinary lens range and the original camera bearing.
    frame(x, y, z, height) {
      if (![x, y, z, height].every(Number.isFinite)) return
      composed = true
      selected = null
      goal.set(x, y, z)
      dest = clamp(height, 5.4, overview())
      limit()
      point.copy(goal)
      span = dest
      apply()
    },
    residentInput(input) {
      if (input === resident) return
      resident = input
      lastTap = null
      cancelResidentTap()
    },
    trackResident(position, focus = false) {
      goal.set(position.x, position.y + .86, position.z)
      if (focus) dest = Math.min(dest, 13)
      composed = true
      selected = null
      limit()
    },
    get span() {
      return span
    },
    get selected() {
      return selected
    },
    resize() {
      const n = overview()
      if (Math.abs(dest - previousOverview) < 0.1) {
        dest = n
        span = n
      }
      previousOverview = n
      apply()
    },
    step(dt) {
      let k = 1 - Math.exp(-dt * 7.4)
      point.lerp(goal, k)
      span = mix(span, dest, k)
      if (!selected && !composed && dest < overview() * 0.84) goal.y = mix(goal.y, ground(goal.x, goal.z) + 1.12, k * 0.65)
      apply()
    },
    dispose() {
      cancelHold()
      cancelResidentTap()
      abort.abort()
    },
  }
}
