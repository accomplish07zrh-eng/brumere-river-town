import * as T from 'three'
import { fetchResidentAsset, readResidentJSON, residentAssetURL, residentDirections } from './resident-source.js'

const gaits = ['walk', 'run']
const baseActions = ['idle', ...gaits, 'stopping']
const positive = n => Number.isFinite(n) && n > 0
const integer = n => Number.isInteger(n) && n >= 0
const coordinates = (values, count, valid) => Array.isArray(values) && values.length === count && values.every(valid)

async function readClip(source, signal) {
  const { data: clip, url } = await readResidentJSON(source.url, signal)
  const invalid = reason => { throw new Error(`${url.pathname}: ${reason}`) }
  if (clip?.format !== 'lythomere.motion.clip' || clip.version !== 1) invalid('expected lythomere.motion.clip v1')
  const { name, direction, loop, width, height, pivot, padding, durationMs, atlases, frames } = clip
  if (name !== source.name || direction !== source.direction) invalid(`expected ${source.name}/${source.direction}, got ${name}/${direction}`)
  if (typeof loop !== 'boolean' || (gaits.includes(source.action) && !loop)) {
    invalid(`invalid loop flag for ${source.action}`)
  }
  if (!integer(width) || !integer(height) || !width || !height || !coordinates(pivot, 2, Number.isFinite) ||
      pivot[0] < 0 || pivot[0] > width || pivot[1] < 0 || pivot[1] > height || !integer(padding) || !padding) invalid('invalid canvas, pivot or padding')
  if (!Array.isArray(atlases) || !atlases.length || !Array.isArray(frames) || !frames.length) invalid('missing atlases or frames')
  const pages = atlases.map(page => {
    if (!integer(page?.width) || !integer(page.height) || !page.width || !page.height) invalid('invalid atlas dimensions')
    return { ...page, url: residentAssetURL(page.file, url) }
  })
  let elapsed = 0
  const ends = frames.map((frame, index) => {
    const { page, rect, offset, durationMs: duration } = frame ?? {}
    if (!integer(page) || !pages[page] || !coordinates(rect, 4, integer) || !coordinates(offset, 2, integer) || !positive(duration)) {
      invalid(`invalid frame ${index}`)
    }
    const [x, y, w, h] = rect
    if (!w || !h || x < padding || y < padding || x + w + padding > pages[page].width || y + h + padding > pages[page].height ||
        offset[0] + w > width || offset[1] + h > height) invalid(`frame ${index} outside atlas or canvas`)
    return elapsed += duration
  })
  if (!positive(durationMs) || Math.abs(durationMs - elapsed) > Math.max(1e-6, durationMs * 1e-9)) invalid('duration disagrees with frames')
  return { width, height, pivot, frames, ends, pages, durationMs: elapsed, loop }
}

export function sequenceFrame(clip, progress) {
  const time = progress * clip.durationMs
  const index = clip.ends.findIndex(end => time < end)
  return index < 0 ? clip.frames.length - 1 : index
}

export function sequenceMotion(strides) {
  let phase = 0, travel, lastGait = null, stop = null
  return {
    reset(distance) { phase = 0; travel = distance; lastGait = stop = null },
    advance(dt, state) {
      const { distance, locomotion } = state
      const delta = travel === undefined ? 0 : Math.max(0, distance - travel)
      travel = distance
      const gait = gaits.includes(locomotion) ? locomotion : null
      if (!state.stopping || state.action !== locomotion) stop = null
      else if (!stop && lastGait) stop = { gait: lastGait, progress: phase, rest: 0, finished: false }
      const stride = (stop ? strides.stopping : undefined) ?? strides[stop?.gait ?? gait ?? lastGait]
      if (stride) {
        const step = delta / stride
        phase = (phase + step) % 1
        if (stop) stop.progress += step
      }
      if (stop && !gait) stop.rest += dt
      lastGait = gait
      return { phase, stop: stop?.finished ? null : stop }
    },
  }
}

const atlasPools = new WeakMap()

// Texture pixels belong to the renderer. Actors hold leases and keep their own pose, UVs and clock.
function atlasLoader(renderer) {
  let pool = atlasPools.get(renderer)
  if (!pool) { pool = new Map(); atlasPools.set(renderer, pool) }
  const held = new Map()
  async function load(url, signal) {
    const response = await fetchResidentAsset(url, signal)
    const bitmap = await createImageBitmap(await response.blob(), {
      colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'flipY',
    })
    if (signal.aborted || Math.max(bitmap.width, bitmap.height) > renderer.capabilities.maxTextureSize) {
      bitmap.close()
      signal.throwIfAborted()
      throw new Error(`${url.pathname}: atlas exceeds GPU texture size`)
    }
    const texture = new T.Texture(bitmap)
    texture.colorSpace = T.SRGBColorSpace
    texture.name = url.pathname
    texture.flipY = false
    texture.generateMipmaps = false
    texture.minFilter = T.LinearFilter
    texture.needsUpdate = true
    return texture
  }
  function release(url) {
    const entry = held.get(url)
    if (!entry) return
    held.delete(url)
    if (--entry.users) return
    pool.delete(url)
    entry.abort.abort()
    entry.ready.then(texture => { texture.dispose(); texture.image.close() }, () => {})
  }
  return {
    async page({url, width, height}) {
      const key = url.href
      let entry = pool.get(key)
      if (!entry) {
        const abort = new AbortController()
        entry = { abort, ready: load(url, abort.signal), users: 0 }
        pool.set(key, entry)
      }
      if (!held.has(key)) { held.set(key, entry); entry.users++ }
      const texture = await entry.ready
      if (texture.image.width !== width || texture.image.height !== height) throw new Error(`${url.pathname}: atlas dimensions disagree with clip`)
      return texture
    },
    release, dispose() { for (const key of held.keys()) release(key) },
  }
}

export function createSequenceArt({ camera, renderer, source, materials, stage, changed }) {
  const { id, pixelsPerMetre, strideMetres, sources } = source
  const { group, actor, shadow, gaze, right, adapt } = stage
  const { m, depth, uniforms } = materials
  const abort = new AbortController(), { signal } = abort
  const atlas = atlasLoader(renderer)
  const bundles = new Map(), coverage = Object.create(null), views = new Set()
  for (const item of sources) {
    views.add(item.direction)
    const directions = coverage[item.action] ??= []
    directions.push(item.direction)
    bundles.set(`${item.action}/${item.direction}`, { ...item, status: 'pending' })
  }
  for (const directions of Object.values(coverage)) Object.freeze(directions)
  Object.freeze(coverage)
  const projection = source.projectionDegrees ?? T.MathUtils.radToDeg(Math.asin(Math.abs(camera.getWorldDirection(new T.Vector3()).y)))
  const vertical = pixelsPerMetre * Math.cos(T.MathUtils.degToRad(projection))
  // Sample the same rounded profile as the rig, even for cropped atlas frames.
  const columns = 12, rows = 16
  const geometry = new T.PlaneGeometry(1, 1, columns, rows)
  // Keep one bound for the shadow cache and grow it as registered canvases are loaded.
  geometry.boundingBox = new T.Box3(new T.Vector3(), new T.Vector3())
  geometry.boundingSphere = new T.Sphere()
  const mesh = new T.Mesh(geometry, m)
  mesh.name = `Paint / ${id}`
  mesh.receiveShadow = mesh.castShadow = true
  mesh.customDepthMaterial = depth
  mesh.visible = shadow.visible = false
  actor.add(mesh)
  const motion = sequenceMotion(strideMetres)
  let tick = 0
  let selected, previousBundle, previousFrame, idleTime = 0, shadowFrame = 0, lastAction

  function request(bundle) {
    if (bundle.promise) return bundle.promise
    bundle.status = 'loading'
    bundle.promise = readClip(bundle, signal).then(async clip => {
      const usedPages = new Set(clip.frames.map(frame => frame.page))
      await Promise.all([...usedPages].map(async index => {
        clip.pages[index].texture = await atlas.page(clip.pages[index])
      }))
      signal.throwIfAborted()
      bundle.clip = clip
      bundle.status = 'ready'
      const x = -clip.pivot[0] / pixelsPerMetre, y = clip.pivot[1] / vertical
      geometry.boundingBox.expandByPoint(new T.Vector3(x, y - clip.height / vertical, 0))
      geometry.boundingBox.expandByPoint(new T.Vector3(x + clip.width / pixelsPerMetre, y + .1, .14))
      geometry.boundingBox.getBoundingSphere(geometry.boundingSphere)
      changed()
    }).catch(error => {
      if (signal.aborted) return
      bundle.status = 'error'
      bundle.error = error.message
      changed()
    })
    return bundle.promise
  }
  function directionFor(state) {
    const { facingX: x, facingZ: z } = state
    const angle = T.MathUtils.radToDeg(Math.atan2(x * right.x + z * right.z, x * gaze.x + z * gaze.z))
    const index = Math.round(T.MathUtils.euclideanModulo(angle, 360) / 45) % residentDirections.length
    return residentDirections[index]
  }
  function showFrame(bundle, index) {
    const { clip } = bundle, frame = clip.frames[index], page = clip.pages[frame.page]
    const [x, y, width, height] = frame.rect
    const left = (frame.offset[0] - clip.pivot[0]) / pixelsPerMetre
    const top = (clip.pivot[1] - frame.offset[1]) / vertical
    const right = left + width / pixelsPerMetre, bottom = top - height / vertical
    const u0 = x / page.width, u1 = (x + width) / page.width
    const v0 = 1 - (y + height) / page.height, v1 = 1 - y / page.height
    const { position, uv } = geometry.attributes
    for (let row = 0, i = 0; row <= rows; row++) {
      const y = T.MathUtils.lerp(top, bottom, row / rows)
      const v = T.MathUtils.lerp(v1, v0, row / rows)
      for (let col = 0; col <= columns; col++, i++) {
        position.setXY(i, T.MathUtils.lerp(left, right, col / columns), y)
        uv.setXY(i, T.MathUtils.lerp(u0, u1, col / columns), v)
      }
    }
    position.needsUpdate = uv.needsUpdate = true
    m.map = depth.map = uniforms.paint.value = page.texture
    mesh.userData.shadowPose = ++shadowFrame
  }
  function display(visible, report) {
    if (mesh.visible !== visible || group.userData.paint?.direction !== report.direction || group.userData.paint?.action !== report.action) changed()
    mesh.visible = shadow.visible = visible
    group.userData.paint = report
  }
  return {
    group, coverage, pace: source.pace,
    get visible() { return mesh.visible },
    get actions() {
      const loaded = [...bundles.values()].filter(bundle => bundle.direction === selected && bundle.clip)
      return Object.fromEntries(loaded.map(({ action, clip }) => [action, { duration: clip.durationMs / 1000, loop: clip.loop }]))
    },
    prepareAction(action, state) {
      const direction = directionFor(state), bundle = bundles.get(`${action}/${direction}`)
      if (!bundle || baseActions.includes(action) || bundle.clip?.loop) return null
      return request(bundle).then(() => {
        if (signal.aborted || directionFor(state) !== direction) return null
        if (bundle.error) throw new Error(bundle.error)
        if (bundle.clip.loop) throw new Error(`Expected a non-looping ${action}/${direction} clip`)
        return { duration: bundle.clip.durationMs / 1000, loop: false }
      })
    },
    resetMotion(distance) { motion.reset(distance); idleTime = 0; lastAction = undefined },
    update(dt, state) {
      uniforms.insideRoom.value = adapt(dt, state)
      const direction = selected = directionFor(state)
      const stopBundle = bundles.get(`stopping/${direction}`)
      const { phase, stop } = motion.advance(dt, state)
      let action = state.locomotion === 'idle' ? state.action : state.locomotion
      let progress = phase, missing
      if (stop && stopBundle) {
        action = 'stopping'
        const clip = stopBundle.clip
        if (clip && !clip.loop) progress = Math.min(1, stop.progress + stop.rest * 1000 / clip.durationMs)
        if (clip && state.locomotion === 'idle' && (clip.loop || progress === 1)) {
          stop.finished = true
          action = 'idle'
        }
      } else if (stop) {
        missing = 'stopping'
        if (state.locomotion === 'idle') stop.finished = true
        else action = stop.gait
      }
      if (lastAction !== action) { idleTime = 0; lastAction = action }
      const bundle = bundles.get(`${action}/${direction}`)
      const report = { character: id, action, direction, phase }
      if (missing) report.missing = missing
      if (bundle) bundle.seen = ++tick
      if (!bundle) {
        const status = views.has(direction) ? 'missing-action' : 'missing-view'
        return display(false, { ...report, status, error: `No clip for ${action}/${direction}` })
      }
      if (bundle.status !== 'ready') {
        request(bundle)
        return display(bundle.status === 'loading' && Boolean(previousBundle), { ...report, status: bundle.status, error: bundle.error, heldDirection: previousBundle?.direction })
      }
      const { clip } = bundle
      if (!gaits.includes(action) && action !== 'stopping') {
        idleTime += dt
        const elapsed = action === 'idle' ? idleTime * 1000 / clip.durationMs : state.actionTime / state.actionDuration
        progress = clip.loop ? elapsed % 1 : Math.min(1, elapsed)
      }
      const frame = sequenceFrame(clip, progress)
      if (bundle !== previousBundle || frame !== previousFrame) {
        showFrame(bundle, frame)
        previousBundle = bundle
        previousFrame = frame
      }
      // Retain a few neighbouring poses for quick turns, instead of pinning every visited clip.
      if (bundle.sweep !== bundle.seen-1) {
        const ready = [...bundles.values()].filter(item => item.clip)
        ready.sort((a,b) => (b.seen??0) - (a.seen??0))
        const retained = new Set(ready.slice(0,4).flatMap(item => item.clip.pages.map(page => page.url.href)))
        // An in-flight load can already hold a page lease shared with an older clip.
        if (![...bundles.values()].some(item => item.status === 'loading')) {
          for (const old of ready.slice(4)) {
            for (const page of old.clip.pages) if (!retained.has(page.url.href)) atlas.release(page.url.href)
            old.clip = old.promise = undefined
            old.status = 'pending'
          }
        }
      }
      bundle.sweep = bundle.seen
      display(true, { ...report, status: 'ready', frame, progress, page: clip.frames[frame].page })
    },
    dispose() {
      if (signal.aborted) return
      abort.abort()
      group.removeFromParent()
      atlas.dispose()
      geometry.dispose()
      m.dispose()
      depth.dispose()
      shadow.geometry.dispose()
      shadow.material.dispose()
    },
  }
}
