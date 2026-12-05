import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const repo = fileURLToPath(new URL('../', import.meta.url))
const delivery = '/dist/resident-production/delivery'
const manifestURL = new URL(process.env.RESIDENT_COST_MANIFEST ?? `http://127.0.0.1:4173${delivery}/characters.json`)
const motionDirections = ['front', 'front-right', 'right', 'back-right', 'back', 'back-left', 'left', 'front-left']
const evidence = path.join(repo, 'dist/resident-production/evidence/cost')
const browserPath = process.env.CHROME || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium',
].find(existsSync)
const viewport = { width: 1280, height: 720 }
const limits = { warmFrames: 100, warmMs: 2000, sampleFrames: 240, sampleMs: 4000 }
const view = { view: 'square', framing: [-15.75, 2.55, -8.28, 12], hour: 11.4, weather: 'fair', moment: 13, still: true }
const anchor = 'gpt'
const evictDirections = ['front', 'front-right', 'right', 'back-right', 'back', 'back-left']
const fileFor = url => path.join(repo, url.replace(/^\//, ''))
const readJSON = async url => JSON.parse(await readFile(fileFor(url), 'utf8'))
const sha256 = async url => createHash('sha256').update(await readFile(fileFor(url))).digest('hex')
const sum = values => values.reduce((total, value) => total + value, 0)
const countBytes = pages => sum(pages.map(page => page.bytes))
const rgbaBytes = pages => sum(pages.map(page => page.width * page.height * 4))

async function readDelivery() {
  const response = await fetch(manifestURL)
  assert.ok(response.ok, `Runtime manifest HTTP ${response.status}`)
  const manifestBody = await response.text()
  const { characters } = JSON.parse(manifestBody)
  const ids = (await readdir(fileFor(delivery), { withFileTypes: true }))
    .filter(entry => entry.isDirectory()).map(entry => entry.name).sort()
  assert.equal(ids.length, 12, 'Expected 12 delivered characters')
  assert.deepEqual(Object.keys(characters).sort(), ids, 'Runtime manifest and delivery have different characters')
  const entries = await Promise.all(ids.map(async id => {
    const character = characters[id]
    const records = await Promise.all(Object.entries(character.clips).flatMap(([action, directions]) =>
      Object.entries(directions).map(async ([direction, source]) => {
        const url = new URL(typeof source === 'string' ? source : source.url, manifestURL)
        assert.equal(url.origin, manifestURL.origin)
        assert.ok(url.pathname.startsWith(`${delivery}/${id}/`))
        const clip = await readJSON(url.pathname)
        assert.equal(clip.format, 'lythomere.motion.clip')
        assert.equal(clip.direction, direction)
        const pages = await Promise.all([...new Set(clip.frames.map(frame => frame.page))].map(async index => {
          const { file, width, height } = clip.atlases[index]
          const atlasURL = new URL(file, url).pathname
          return { url: atlasURL, width, height, bytes: (await stat(fileFor(atlasURL))).size }
        }))
        return { action, direction, url: url.pathname, durationMs: clip.durationMs, loop: clip.loop,
          frames: clip.frames.length, pages }
      })))
    const library = Object.fromEntries(records.map(record => [`${record.action}/${record.direction}`, record]))
    assert.ok(library['walk/front']?.loop && character.strideMetres.walk > 0, `${id} needs a looping walk/front`)
    const allPages = [...new Map(records.flatMap(clip => clip.pages.map(page => [page.url, page]))).values()]
    return [id, { character, library, inventory: {
      clips: records.length, frames: sum(records.map(clip => clip.frames)), atlasPages: allPages.length,
      atlasFileBytes: countBytes(allPages), atlasRGBA8BytesIfAllUploaded: rgbaBytes(allPages),
    } }]
  }))
  const assets = Object.fromEntries(entries)
  assert.ok(assets[anchor].library['idle/front'].pages.length > 1, 'Sharing test needs a multi-page clip')
  for (const direction of evictDirections) {
    assert.equal(assets[anchor].library[`walk/${direction}`].pages.length, 1, `Eviction test needs one page for walk/${direction}`)
  }
  return { assets, manifestSha256: createHash('sha256').update(manifestBody).digest('hex') }
}

if (process.argv.length !== 3 || !['--prepare', '--run'].includes(process.argv[2])) {
  throw new Error('Use --prepare for checks without a browser or --run for the coordinated WebGL measurement')
}
assert.ok(browserPath && existsSync(browserPath), 'Chrome or Edge executable was not found')
const { assets, manifestSha256 } = await readDelivery()
const ids = Object.keys(assets)
const cases = [
  { name: 'town', ids: [] },
  { name: 'single', ids: [anchor] },
  { name: 'same12', ids: Array(12).fill(anchor) },
  { name: 'mixed12', ids },
]
const timingAssets = Object.fromEntries(ids.map(id => [id, {
  stride: assets[id].character.strideMetres.walk, durationMs: assets[id].library['walk/front'].durationMs,
  pages: assets[id].library['walk/front'].pages.map(page => page.url),
}]))
if (process.argv[2] === '--prepare') {
  console.log(JSON.stringify({ browserPath, manifestURL: manifestURL.href, manifestSha256, viewport, limits, view,
    cases: cases.map(c => [c.name, c.ids.length]), characters: ids,
    inspectedClips: sum(ids.map(id => assets[id].inventory.clips)), startedBrowser: false }, null, 2))
  process.exit(0)
}

// Wrap the game's own frame callback. Native rAF remains available to the observer and the probes.
function installFrameObserver() {
  const request = window.requestAnimationFrame.bind(window)
  let lastTimestamp
  const observer = window.residentSequenceCostFrame = { next: () => new Promise(request) }
  window.requestAnimationFrame = function (callback) {
    if (callback.name !== 'renderFrame') return request(callback)
    return request(timestamp => {
      const previous = lastTimestamp ?? timestamp
      lastTimestamp = timestamp
      const capture = observer.capture
      const timer = capture?.before()
      const start = capture ? performance.now() : 0
      try {
        observer.advance?.(Math.min(0.12, Math.max(0, (timestamp - previous) / 1000)))
        callback(timestamp)
      } finally {
        capture?.after(timestamp, performance.now() - start, timer)
      }
    })
  }
}

async function installTownTest({ framing, manifest, motions, sampleLimits, singleton, directions }) {
  const T = await import('/node_modules/three/build/three.module.js')
  const [{ createResidentArt }, { air }, { roomGrid, roomEmitters }] = await Promise.all([
    import('/src/resident-art.js'),
    import('/assets/lythomere/collection/atmosphere/brumere-surface-finishes/surfaces.js'),
    import('/src/room-lighting.js'),
  ])
  const study = window.brumeStudy, resident = window.brumeResident, observer = window.residentSequenceCostFrame
  const next = observer.next
  const require = (ok, message) => { if (!ok) throw Error(message) }
  async function until(predicate, label, timeoutMs = 45000) {
    const start = performance.now()
    while (performance.now() - start < timeoutMs) {
      await next()
      if (predicate()) return
    }
    throw Error(`Timed out while ${label}`)
  }
  study.set(framing)
  const recorded = study.read()
  const old = T.Scene.prototype.onBeforeRender
  const own = Object.hasOwn(T.Scene.prototype, 'onBeforeRender')
  let engine
  T.Scene.prototype.onBeforeRender = function (renderer, scene, camera, target) {
    if (!engine && camera.isOrthographicCamera && target?.samples === recorded.quality.samples &&
        target.width === recorded.size[0] && target.height === recorded.size[1] && scene.background?.isColor &&
        scene.getObjectByName('Minute hand')) engine = { renderer, scene, camera, target }
    return old.apply(this, arguments)
  }
  try { await until(() => engine, 'locating the real town render pass') }
  finally {
    if (own) T.Scene.prototype.onBeforeRender = old
    else delete T.Scene.prototype.onBeforeRender
  }
  const { renderer, scene, camera, target } = engine
  const gl = renderer.getContext()
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  const gaze = camera.getWorldDirection(new T.Vector3()).negate().setY(0).normalize()
  const right = new T.Vector3(gaze.z, 0, -gaze.x)
  const actors = []
  const nativeBrowserInfo = {
    userAgent: navigator.userAgent, dpr: devicePixelRatio, cssSize: [innerWidth, innerHeight],
    visibility: document.visibilityState, screen: [screen.width, screen.height],
    webgl: gl.getParameter(gl.VERSION), shadingLanguage: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
    vendor: gl.getParameter(debug?.UNMASKED_VENDOR_WEBGL ?? gl.VENDOR),
    renderer: gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
    maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE), attributes: gl.getContextAttributes(), gpuTimerSupported: !!timer,
  }
  let contextLost = false
  renderer.domElement.addEventListener('webglcontextlost', () => { contextLost = true })
  require(camera.getWorldDirection(new T.Vector3()).distanceTo(new T.Vector3(...recorded.cameraDirection)) < 1e-6,
    'Captured camera differs from brumeStudy camera')
  require(await resident.setMode('resident', { follow: false, focus: false }), 'Could not start game terrain probe')
  const slots = []
  const offsets = [0, .3, -.3, .65, -.65, .95, -.95]
    .flatMap(dx => [0, .3, -.3, .65, -.65, .95, -.95].map(dz => [dx, dz]))
    .sort(([ax, az], [bx, bz]) => Math.hypot(ax, az) - Math.hypot(bx, bz))
  for (const [x0, z] of [[-21.05, -5.12], [-20.52, -11.3]]) {
    for (let index = 0; index < 6; index++) {
      const x = x0 + index * 2.06
      let point
      for (const [dx, dz] of offsets) {
        const candidate = resident.probe(x + dx, z + dz, { layer: 'land' })
        if (candidate && !candidate.ground.room && slots.every(slot => Math.hypot(slot.x - candidate.x, slot.z - candidate.z) >= 1.5)) {
          point = candidate
          break
        }
      }
      require(point, `No outdoor paving near square slot ${x},${z}`)
      slots.push({ ...point, plannedXZ: [x, z] })
    }
  }
  require(await resident.setMode('observe'), 'Could not return game to observation')
  study.set(framing)
  const restoreView = () => {
    const reading = study.read()
    return { frame: reading.frame, size: reading.size, quality: reading.quality,
      cameraHeight: reading.cameraHeight, cameraDirection: reading.cameraDirection, cameraPosition: camera.position.toArray(),
      target: reading.target, hour: reading.hour, moment: reading.moment,
      clouds: reading.weather.cloud, rain: reading.weather.rain, snow: reading.weather.snow,
      rooms: reading.rooms, shadows: reading.shadows, browserVisibility: document.visibilityState,
      memory: { textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries,
        programs: renderer.info.programs.length }, mode: resident.read().mode }
  }
  const textureHandles = new WeakMap(), textureDisposals = new WeakMap()
  let nextHandle = 0
  function inspectTexture(texture) {
    const handle = renderer.properties.has(texture) ? renderer.properties.get(texture).__webglTexture : null
    if (handle && !textureHandles.has(handle)) textureHandles.set(handle, ++nextHandle)
    if (!textureDisposals.has(texture)) {
      textureDisposals.set(texture, 0)
      texture.addEventListener('dispose', () => textureDisposals.set(texture, textureDisposals.get(texture) + 1))
    }
    return { texture, handle, handleId: handle ? textureHandles.get(handle) : null }
  }
  const textureState = ({ texture, handle, handleId }) => ({
    url: texture.name, disposeEvents: textureDisposals.get(texture), textureUuid: texture.uuid, glHandleId: handleId, glLive: Boolean(handle && gl.isTexture(handle)),
    bitmapSize: [texture.image.width, texture.image.height], mipmaps: texture.generateMipmaps,
    rgba8Bytes: texture.image.width * texture.image.height * 4,
  })
  function face(actor, direction) {
    const angle = directions.indexOf(direction) * Math.PI / 4
    actor.state.facingX = gaze.x * Math.cos(angle) + right.x * Math.sin(angle)
    actor.state.facingZ = gaze.z * Math.cos(angle) + right.z * Math.sin(angle)
    actor.direction = direction
  }
  observer.advance = dt => {
    for (const actor of actors) {
      actor.state.distance += actor.speed * dt
      actor.art.update(dt, actor.state)
    }
  }
  function markDraws(actor) {
    actor.mesh.onAfterRender = (_renderer, testScene, testCamera) => {
      if (testScene !== scene || testCamera !== camera || renderer.getRenderTarget() !== target) return
      const paint = actor.art.group.userData.paint
      if (paint.status !== 'ready' || paint.direction !== actor.direction || paint.action !== actor.state.action) return
      actor.frames.add(paint.frame)
      const texture = actor.mesh.material.map
      if (!actor.textures.has(texture.name)) actor.textures.set(texture.name, inspectTexture(texture))
    }
  }
  async function mount(ids, action = 'walk') {
    require(!actors.length, 'Clear previous case before mounting actors')
    const artists = await Promise.all(ids.map(id => createResidentArt({ camera, renderer, air, roomGrid, roomEmitters,
      character: { id, manifest }, changed: () => {} })))
    for (const [index, art] of artists.entries()) {
      const id = ids[index], { stride, durationMs } = motions[id]
      const slot = slots[ids.length === 1 ? 2 : index]
      art.group.position.set(slot.x, slot.y, slot.z)
      const mesh = art.group.getObjectByName(`Paint / ${id}`)
      const speed = action === 'walk' ? 1000 * stride / durationMs : 0
      const state = { ground: slot.ground, locomotion: action, action, distance: stride * ((index * 5) % 12) / 12, stopping: false }
      art.resetMotion(0)
      const entry = { id, art, mesh, speed, state, frames: new Set(), textures: new Map() }
      face(entry, 'front')
      markDraws(entry)
      actors.push(entry)
      scene.add(art.group)
    }
    return actors
  }
  function release(count = actors.length) {
    for (const actor of actors.splice(0, count)) actor.art.dispose()
  }
  async function waitForDraws(pageList) {
    await until(() => actors.every(actor => {
      const paint = actor.art.group.userData.paint
      require(paint?.status !== 'error' && !paint?.status?.startsWith('missing'), paint?.error ?? 'Missing clip')
      return pageList(actor.id).every(url => actor.textures.has(url))
    }), 'showing all requested atlas pages in the town pass')
  }
  function surveyActors() {
    scene.updateMatrixWorld(true)
    return actors.map(actor => {
      const foot = actor.art.group.position.clone().project(camera)
      require(Math.abs(foot.x) < .9 && Math.abs(foot.y) < .9, `Resident outside test framing ${actor.id}`)
      return { id: actor.id, worldPosition: actor.art.group.position.toArray(),
        footCss: [(foot.x + 1) * innerWidth / 2, (1 - foot.y) * innerHeight / 2],
        paintedFrames: [...actor.frames].sort((a, b) => a - b), textures: [...actor.textures.values()].map(textureState) }
    })
  }

  async function warm() {
    const start = performance.now(), first = study.read().frame
    let frames = 0
    await until(() => ++frames >= sampleLimits.warmFrames && performance.now() - start >= sampleLimits.warmMs, 'warming the town')
    return { frames: study.read().frame - first, elapsedMs: performance.now() - start }
  }
  async function measure() {
    require(!contextLost && document.visibilityState === 'visible', 'WebGL context or foreground visibility lost')
    const rows = [], pending = []
    let queryCount = 0, queueSkips = 0, disjoint = false, droppedAtDrain = 0
    function poll() {
      if (!timer || !pending.length) return
      if (gl.getParameter(timer.GPU_DISJOINT_EXT)) {
        disjoint = true
        for (const { query } of pending.splice(0)) gl.deleteQuery(query)
        return
      }
      while (pending.length && gl.getQueryParameter(pending[0].query, gl.QUERY_RESULT_AVAILABLE)) {
        const { query, row } = pending.shift()
        row.gpuMs = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6
        gl.deleteQuery(query)
      }
    }
    const firstFrame = study.read().frame
    observer.capture = {
      before() {
        if (rows.length % 8 === 0) poll()
        if (!timer || disjoint) return null
        if (pending.length >= 48) { queueSkips++; return null }
        const query = gl.createQuery()
        if (query) { gl.beginQuery(timer.TIME_ELAPSED_EXT, query); queryCount++ }
        return query
      },
      after(timestamp, submitMs, query) {
        if (query) gl.endQuery(timer.TIME_ELAPSED_EXT)
        const { calls, triangles } = renderer.info.render
        const row = { timestamp, submitMs, gpuMs: null, calls, triangles }
        rows.push(row)
        if (query) pending.push({ query, row })
      },
    }
    try {
      await until(() => rows.length > sampleLimits.sampleFrames && rows.at(-1).timestamp - rows[0].timestamp >= sampleLimits.sampleMs,
        'sampling actual game frames', 80000)
    } finally { observer.capture = null }
    const lastFrame = study.read().frame
    require(lastFrame - firstFrame === rows.length, `Frame observer captured ${rows.length} of ${lastFrame - firstFrame} frames`)
    const drainStart = performance.now()
    while (pending.length && performance.now() - drainStart < 3500) { await next(); poll() }
    if (pending.length) {
      droppedAtDrain = pending.length
      for (const { query } of pending.splice(0)) gl.deleteQuery(query)
    }
    if (timer && gl.getParameter(timer.GPU_DISJOINT_EXT)) disjoint = true
    if (disjoint) for (const row of rows) row.gpuMs = null
    require(!contextLost && document.visibilityState === 'visible', 'WebGL context or foreground visibility lost')
    return { rows, firstFrame, lastFrame, gpuTimer: { available: !!timer, queryCount, queueSkips, disjoint, droppedAtDrain } }
  }
  async function clear() {
    release()
    await next()
    await next()
    return restoreView()
  }
  window.residentSequenceCost = {
    async timings(ids) {
      await clear()
      study.set(framing)
      await mount(ids)
      await waitForDraws(id => motions[id].pages)
      const warmed = await warm()
      const painted = surveyActors()
      for (const actor of actors) actor.mesh.onAfterRender = T.Object3D.prototype.onAfterRender
      for (const actor of painted) {
        require(actor.paintedFrames.length >= 6 && actor.textures.every(texture => texture.glLive), `No live animated draw for ${actor.id}`)
      }
      const before = restoreView(), capture = await measure(), after = restoreView()
      return { before, after, warmed, painted, ...capture }
    },
    async sharing(pages) {
      const baseline = await clear()
      await mount(Array(12).fill(singleton), 'idle')
      await waitForDraws(() => pages)
      const everyone = actors.map(actor => [...actor.textures.values()])
      const lease = everyone[0]
      require(lease.length === pages.length && everyone.every(own => lease.every(({ texture }) => own.some(other => other.texture === texture))),
        'Same-character actors do not share the same Three.js textures')
      const twelve = { ...restoreView(), textures: lease.map(textureState) }
      require(twelve.textures.every(texture => texture.glLive) && new Set(lease.map(texture => texture.handle)).size === pages.length,
        'Expected one live WebGL object per atlas page')
      release(11)
      await next()
      await next()
      const one = { ...restoreView(), textures: lease.map(textureState), painted: surveyActors() }
      require(one.textures.every(texture => texture.glLive && texture.disposeEvents === 0), 'Releasing 11 actors prematurely freed a shared atlas')
      const after = await clear()
      const freed = lease.map(textureState)
      require(freed.every(texture => !texture.glLive && texture.disposeEvents === 1 && texture.bitmapSize.every(size => size === 0)),
        'Last release did not delete the GL texture and close the bitmap')
      return { baseline, twelve, one, after, freed }
    },
    async eviction(clips) {
      const baseline = await clear()
      const [actor] = await mount([singleton])
      const visited = []
      for (const { direction, page } of clips) {
        face(actor, direction)
        // Revisit must record the replacement, even when its pathname is unchanged.
        actor.textures.delete(page)
        await waitForDraws(() => [page])
        visited.push(actor.textures.get(page))
        const textures = visited.map(textureState)
        require(textures.at(-1).glLive, `No GPU atlas for ${direction}`)
        clips[visited.length - 1] = { direction, page, textures, memory: restoreView().memory }
      }
      const first = visited[0], again = visited.at(-1)
      require(first.texture !== again.texture && first.handle !== again.handle && !gl.isTexture(first.handle), 'Eviction did not replace the first view atlas')
      require(clips.every((record, index) => record.textures.filter(texture => texture.glLive).length === Math.min(index + 1, 4)),
        'Turning did not maintain the expected four-page window')
      const after = await clear()
      const freed = visited.map(textureState)
      require(freed.every(texture => !texture.glLive && texture.disposeEvents === 1 && texture.bitmapSize.every(size => size === 0)),
        'Four-view cache did not free its remaining textures')
      return { baseline, clips, after, freed }
    },
    clear,
  }
  return { webGL: nativeBrowserInfo, stage: restoreView(), slots, threeRevision: T.REVISION,
    printTarget: { width: target.width, height: target.height, samples: target.samples, type: target.texture.type } }
}

function summary(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  if (!sorted.length) return { n: 0, min: null, mean: null, p50: null, p95: null, p99: null, max: null }
  const pick = percentile => sorted[Math.ceil(percentile * sorted.length) - 1]
  return { n: sorted.length, min: sorted[0], mean: sum(sorted) / sorted.length,
    p50: pick(.50), p95: pick(.95), p99: pick(.99), max: sorted.at(-1) }
}
const intervals = rows => rows.slice(1).map((row, i) => row.timestamp - rows[i].timestamp)
function summarizeRuns(runs) {
  const rows = runs.flatMap(run => run.rows)
  const delays = runs.flatMap(run => intervals(run.rows))
  return { intervalMs: summary(delays), submitMs: summary(rows.map(row => row.submitMs)), gpuMs: summary(rows.map(row => row.gpuMs)),
    calls: summary(rows.map(row => row.calls)), triangles: summary(rows.map(row => row.triangles)),
    rafFps: 1000 * delays.length / sum(delays), intervalsOver25Ms: delays.filter(value => value > 25).length,
    intervalsOver33_4Ms: delays.filter(value => value > 33.4).length }
}
const toMiB = bytes => (bytes / 2 ** 20).toFixed(2)
const ms = time => Number.isFinite(time) ? time.toFixed(2) : '—'
const phaseVisits = evictDirections.concat(evictDirections[0]).map(direction => ({ direction, page: assets[anchor].library[`walk/${direction}`].pages[0].url }))
const idlePages = assets[anchor].library['idle/front'].pages
const timedClips = ids.map(id => assets[id].library['walk/front'])
const checkedClips = [...new Set([...timedClips, assets[anchor].library['idle/front'], ...evictDirections.map(direction => assets[anchor].library[`walk/${direction}`])])]
const fingerprints = ['/index.html', '/src/main.js', '/src/resident-art.js', '/src/resident-sequence.js', '/src/resident-source.js',
  ...new Set(checkedClips.flatMap(clip => [clip.url, ...clip.pages.map(page => page.url)]))]
const fingerprintsBefore = Object.fromEntries(await Promise.all(fingerprints.map(async url => [url, await sha256(url)])))
const browserArgs = ['--ignore-gpu-blocklist', '--force_high_performance_gpu', '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--enable-webgl-draft-extensions']
const report = {
  startedAt: new Date().toISOString(), manifest: { url: manifestURL.href, sha256: manifestSha256 },
  machine: { os: os.version(), release: os.release(), arch: os.arch(), cpu: os.cpus()[0].model, logicalProcessors: os.cpus().length,
    systemRamBytes: os.totalmem(), node: process.version, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
  method: { viewport, deviceScaleFactor: 1, headless: true, browserArgs, view, limits,
    timeline: 'Same source game frame callback and actual HDR town pass. All comparisons use front walk clips and fixed actor root positions.',
    percentiles: 'Nearest rank at ceil(p × N). rAF differences stay within each case run. No outliers removed.',
    memory: 'Three.js WebGL texture / geometry counts and program count. Bitmap size and retained WebGL handle checked separately. RGBA8 bytes are nominal base-level texture payloads.' },
  inputs: { sha256: fingerprintsBefore, characters: Object.fromEntries(ids.map(id => [id, { ...assets[id].inventory,
    pixelsPerMetre: assets[id].character.pixelsPerMetre, walk: assets[id].library['walk/front'] }])) },
  runs: [], errors: [], warnings: [], resources: {},
}

function assertBudget(sample, label) {
  const unique = [...new Map(sample.painted.flatMap(actor => actor.textures.map(texture => [texture.url, texture]))).values()]
  assert.equal(new Set(unique.map(texture => texture.glHandleId)).size, unique.length, `${label} aliases different atlas URLs`)
  assert.equal(new Set(sample.painted.flatMap(actor => actor.textures.map(texture => texture.glHandleId))).size, unique.length,
    `${label} duplicates the upload for same atlas URL`)
  assert.equal(sample.after.memory.textures - sample.afterRelease.memory.textures, unique.length, `${label} textures remaining after release`)
  assert.equal(sample.after.memory.geometries - sample.afterRelease.memory.geometries, sample.painted.length * 2, `${label} geometries remaining after release`)
  assert.deepEqual(sample.before.size, sample.after.size)
  assert.deepEqual(sample.before.target, sample.after.target)
  assert.equal(sample.before.cameraHeight, sample.after.cameraHeight)
  assert.equal(sample.before.moment, sample.after.moment)
  return { count: unique.length, rgba8Bytes: sum(unique.map(texture => texture.rgba8Bytes)),
    packagedBytes: countBytes(timedClips.flatMap(clip => clip.pages).filter(page => unique.some(texture => texture.url === page.url))) }
}

await mkdir(evidence, { recursive: true })
const work = await mkdtemp(path.join(evidence, 'browser-'))
const tempVars = ['TMP', 'TEMP', 'TMPDIR']
const previousTemp = tempVars.map(name => process.env[name])
for (const name of tempVars) process.env[name] = work
let browser
try {
  browser = await chromium.launch({ executablePath: browserPath, headless: true, args: browserArgs })
  report.browser = { executable: browserPath, version: browser.version() }
  const browserCDP = await browser.newBrowserCDPSession()
  const { gpu } = await browserCDP.send('SystemInfo.getInfo')
  report.browser.gpu = { devices: gpu.devices, featureStatus: gpu.featureStatus }
  await browserCDP.detach()
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: 'no-preference' })
  await context.addInitScript(installFrameObserver)
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  const atlasRequests = new Map()
  const requestMark = () => new Map(atlasRequests)
  const requestsSince = mark => Object.fromEntries([...atlasRequests].filter(([url, count]) => count > (mark.get(url) ?? 0))
    .map(([url, count]) => [url, count - (mark.get(url) ?? 0)]))
  page.on('pageerror', error => report.errors.push(String(error)))
  page.on('console', message => {
    if (['warning', 'error'].includes(message.type())) report.warnings.push(message.text().slice(0, 800))
  })
  page.on('response', response => {
    if (response.status() >= 400) report.errors.push(`HTTP ${response.status()} ${response.url()}`)
    const url = new URL(response.url()).pathname
    if (url.startsWith(delivery) && /\/atlas-\d+\.png$/.test(url) && response.ok()) atlasRequests.set(url, (atlasRequests.get(url) ?? 0) + 1)
  })
  const entry = new URL('/?study=1&still=1&residentArt=0', manifestURL)
  report.browser.entry = entry.href
  await page.goto(entry.href, { timeout: 120000 })
  await page.waitForFunction(() => window.brumeStudy?.read().ready, null, { timeout: 150000 })
  report.environment = await page.evaluate(installTownTest, { framing: view, manifest: manifestURL.href,
    motions: timingAssets, sampleLimits: limits, singleton: anchor, directions: motionDirections })
  assert.equal(report.environment.webGL.dpr, 1)
  assert.deepEqual(report.environment.stage.size, [viewport.width, viewport.height])
  assert.equal(report.environment.stage.mode, 'observe')
  console.log(`Town ready on ${report.environment.webGL.renderer}, timer ${report.environment.webGL.gpuTimerSupported}`)
  for (const [round, order] of [cases, [...cases].reverse()].entries()) {
    for (const subject of order) {
      const mark = requestMark()
      const started = new Date().toISOString()
      const heapBefore = await cdp.send('Runtime.getHeapUsage')
      const sample = await page.evaluate(ids => window.residentSequenceCost.timings(ids), subject.ids)
      const heapWithActors = await cdp.send('Runtime.getHeapUsage')
      if (round === 0 && ['same12', 'mixed12'].includes(subject.name)) {
        await page.screenshot({ path: path.join(evidence, `town-${subject.name}.jpg`), type: 'jpeg', quality: 94 })
      }
      sample.afterRelease = await page.evaluate(() => window.residentSequenceCost.clear())
      const heapAfter = await cdp.send('Runtime.getHeapUsage')
      const stats = summarizeRuns([sample])
      const counts = assertBudget(sample, subject.name)
      const atlasResponses = requestsSince(mark)
      assert.equal(Object.keys(atlasResponses).length, counts.count)
      assert.ok(Object.values(atlasResponses).every(count => count === 1))
      report.runs.push({ round: round + 1, case: subject.name, ids: subject.ids, started, stats, counts, atlasResponses,
        heap: { before: heapBefore, withActors: heapWithActors, after: heapAfter }, ...sample })
      console.log(`Round ${round + 1} ${subject.name} · rAF p50 ${ms(stats.intervalMs.p50)} ms · p95 ${ms(stats.intervalMs.p95)} ms · +${counts.count} atlas pages`)
    }
  }
  let mark = requestMark()
  const sharing = await page.evaluate(pages => window.residentSequenceCost.sharing(pages), idlePages.map(page => page.url))
  report.resources.sharing = { ...sharing, atlasResponses: requestsSince(mark) }
  assert.deepEqual(Object.values(report.resources.sharing.atlasResponses), idlePages.map(() => 1))
  assert.equal(sharing.twelve.memory.textures - sharing.baseline.memory.textures, idlePages.length)
  assert.equal(sharing.one.memory.textures, sharing.twelve.memory.textures)
  assert.equal(sharing.after.memory.textures, sharing.baseline.memory.textures)
  mark = requestMark()
  const eviction = await page.evaluate(clips => window.residentSequenceCost.eviction(clips), phaseVisits)
  report.resources.eviction = { ...eviction, atlasResponses: requestsSince(mark) }
  assert.equal(report.resources.eviction.atlasResponses[phaseVisits[0].page], 2)
  assert.equal(eviction.after.memory.textures, eviction.baseline.memory.textures)
  assert.deepEqual(report.errors, [])
  console.log('All GPU measurements and resource release checks finished.')
} catch (error) {
  report.failure = error.stack ?? String(error)
  throw error
} finally {
  try { await browser?.close() }
  finally {
    report.gpuFinishedAt = new Date().toISOString()
    console.log(`GPU released at ${report.gpuFinishedAt}`)
    for (const [index, name] of tempVars.entries()) {
      if (previousTemp[index] === undefined) delete process.env[name]
      else process.env[name] = previousTemp[index]
    }
    const [realWork, realEvidence] = await Promise.all([realpath(work), realpath(evidence)])
    assert.equal(path.dirname(realWork), realEvidence)
    assert.ok(path.basename(realWork).startsWith('browser-'))
    await rm(realWork, { recursive: true, force: true })
    report.cases = Object.fromEntries(cases.flatMap(subject => {
      const runs = report.runs.filter(run => run.case === subject.name)
      return runs.length ? [[subject.name, { stats: summarizeRuns(runs), counts: runs[0].counts }]] : []
    }))
    await writeFile(path.join(evidence, 'cost.json'), `${JSON.stringify(report, null, 2)}\n`)
  }
}
