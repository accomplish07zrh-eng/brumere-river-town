import * as T from 'three'
import { Model, smooth, clamp } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { makeMaterials, air } from '#lythomere/atmosphere/brumere-surface-finishes/surfaces.js'
import { layout } from './geography.js'
import { buildMasonry } from './masonry.js'
import { createFountainMotion } from './civic-square.js'
import { roomEmitters, roomGrid, surveyRoomLights } from './room-lighting.js'
import { trainCar, trainPosition, railMotion, millWheel } from './transit.js'
import { planting } from './planting.js'
import { watercourse } from './water.js'
import { groundClimate } from './climate.js'
import { daySeconds } from './sky-clock.js'
import { makeLight, illuminate, valleyLight } from './light.js'
import { atmosphere } from './atmosphere.js'
import { glazingForTrain } from './coach-glass.js'
import { fitCoachLamps, coachLevels, coachVapour } from './coach-light.js'
import { makeView } from './camera.js'
import { bakeStreetLight, streetFromBytes, streetShiftGains } from './street-light.js'
import { workingClock, swallows } from './riverside.js'
import { valleySky } from './river-air.js'
import { makePrint } from './print.js'
import { surveyValley, daylightFromBytes } from './daylight-field.js'
import { moorBoats } from '#lythomere/objects/brumere-everyday-objects/skiffs.js'

import { groupTownSurfaces } from './town-surfaces.js'
import { cacheTownShadows } from './town-shadows.js'
import { measureSightlines, townPointVisible } from './sightlines.js'
import { cutawaySection } from './cutaway.js'
import { fitBarometer } from '#lythomere/architecture/brumere-civic-buildings/civic/gaugehouse.js'
import { readSite, terrainFromSite } from './site-pack.js'

performance.mark('brumere:entry')
readSite().then(openTown)
function openTown(site) {
performance.mark('brumere:init-start')
const canvas = document.querySelector('canvas'),
  scene = new T.Scene(),
  renderer = new T.WebGLRenderer({
    canvas,
    // The 4-sample HDR target resolves all geometry. The display receives one full-screen triangle.
    antialias: false,
    depth: false,
    alpha: false,
    powerPreference: 'high-performance',
  })
renderer.outputColorSpace = T.SRGBColorSpace
renderer.toneMapping = T.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.08
renderer.localClippingEnabled = true
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFSoftShadowMap
renderer.shadowMap.autoUpdate = false
renderer.info.autoReset = false
performance.mark('brumere:renderer-ready')
const materials = makeMaterials(site),
  lots = layout(),
  ledger = { rooms: [], chimneys: [], lamps: [], shadows: [], berths: [] }
const lights = makeLight(scene),
  view = makeView(canvas, lots, () => setResidentMode(wantedMode === 'resident' ? 'observe' : 'resident'))
const releaseRoomLights = surveyRoomLights(lots)
performance.mark('brumere:masonry-start')
buildMasonry(scene, materials, lots, ledger, site ? terrainFromSite(site, materials) : null)
performance.mark('brumere:masonry-ready')
const daylightSurvey = site ? daylightFromBytes(site.array('sky'), site.array('shelter')) : surveyValley(lots, scene)
air.skyAccess.value = daylightSurvey.access
air.landSurvey.value = daylightSurvey.surface
for (const room of ledger.rooms) room.section = cutawaySection(room)
const flora = new Model(materials)
planting(scene, flora, materials, lots, ledger)
scene.add(flora.finish('Trunks and branches'))
const sightlines = site ? site.array('sightlines') : measureSightlines(scene, ledger.rooms)
performance.mark('brumere:batch-start')
groupTownSurfaces(scene, ledger.rooms, sightlines, materials)
performance.mark('brumere:batch-ready')
const walkingRoots = scene.children.slice()
const firstBarometerCaster = scene.children.length
const readBarometer = fitBarometer(scene, materials, lots.find(l => l.style === 'gaugehouse'))
const barometerCasters = scene.children.slice(firstBarometerCaster)
const fountainMotion = createFountainMotion(scene, materials)
const streetMap = site ? streetFromBytes(site.array('streets'), site.array('shifts'), site.frontages, site.lanterns) : bakeStreetLight(lots, ledger.lamps)
air.streetShifts.value = streetMap.userData.shifts
const firstClockAndBirds = scene.children.length
const advanceClock = workingClock(
    scene,
    materials,
    lots.find((l) => l.style === 'hall'),
  ),
  fly = swallows(scene, materials)
const clockAndBirds = scene.children.slice(firstClockAndBirds)
const illuminateCars = fitCoachLamps(materials), glazing = glazingForTrain(materials,air)
const cars = [0, 1, 2].map((i) => trainCar(materials, i)),
  wheel = millWheel(materials)
wheel.position.set(...ledger.wheelAt)
scene.add(wheel, ...cars)
glazing.attach(cars)
const runTrain = railMotion(cars)
const { boats, update: tideAtBerths } = moorBoats(scene, materials, ledger.berths)
valleySky(scene)
const water = watercourse(scene, streetMap.userData.lanterns),
  updateAir = atmosphere(scene, ledger, lots, streetMap.userData.lanterns),
  roomSets = ledger.rooms.map((r) => r.skin)
const readingLight = new T.PointLight(0xffcb91, 0, 5, 2)
scene.add(readingLight)
scene.background = new T.Color('#c9cdc6')
const shadows = cacheTownShadows(renderer, scene, lights.key, [
  ...barometerCasters, ...clockAndBirds, ...cars, wheel, ...boats, ...ledger.rooms.map((r) => r.group),
])
const params = new URLSearchParams(location.search),
  study = params.get('study') === '1',
  characterManifest = params.get('characters') ?? './characters.json',
  residentArtEnabled = !(study && params.get('residentArt') === '0')
let character = characterSelection(params.get('character'), characterManifest)
function characterSelection(id, manifest) {
  if (id === null) return null
  if (manifest.trim()) {
    try {
      const url = new URL(manifest, document.baseURI)
      url.hash = ''
      manifest = url.href
    } catch { /* Report invalid URLs through the asset loader. */ }
  }
  return { id, manifest }
}
let forcedHour = params.has('hour') ? Number(params.get('hour')) : null,
  forcedWeather = params.get('weather'),
  t = Number(params.get('moment')) || 0,
  frozen = params.get('still') === '1',
  studyRate = 1,
  studyOptics = { study, strength: 1 },
  last = 0,
  lastReflection = -10,
  dirty = true,
  frameId,
  lastWaterSpan = 0,
  lastWaterX = 0,
  lastWaterZ = 0,
  lastEnv,
  stepNo = 0
const initialHour = 18.3
view.jump(params.get('view') || 'town', true)
const print = makePrint(renderer,glazing)
function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.65))
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
  view.resize()
  water.resize(canvas.width, canvas.height)
  print.resize(canvas.width, canvas.height)
  dirty = true
}
const observer = new ResizeObserver(resize)
observer.observe(canvas)
resize()
const bg = new T.Color()
let closed = false, resident, residentStart, residentFailure, modeRequest = 0
let wantedMode = 'observe', residentPaused = false
async function setResidentMode(mode, options) {
  if (closed || (mode !== 'resident' && mode !== 'observe')) return false
  wantedMode = mode
  const request = ++modeRequest
  if (mode === 'observe') return resident?.setMode(mode) ?? true
  if (!residentStart) residentStart = import('./resident-world.js').then(async ({ createResidentWorld }) => {
    if (closed) return
    const result = await createResidentWorld({
      roots: walkingRoots, lots, world: scene, view,
      visibleFloor: p => townPointVisible(sightlines, p.x, p.y, p.z),
      loadArt: residentArtEnabled ? (character, signal, changed) => import('./resident-art.js').then(({ createResidentArt }) =>
        createResidentArt({ camera: view.camera, renderer, air, roomGrid, roomEmitters, character, signal, changed })) : null,
      trackShadow: shadows.addMovingRoot,
      changed: () => { dirty = true },
    })
    if (closed) result.dispose()
    else {
      resident = result
      resident.setCharacter(character)
      residentFailure = undefined
    }
  }).catch(error => {
    residentFailure = String(error?.message ?? error)
    residentStart = null
  })
  await residentStart
  return Boolean(!closed && request === modeRequest && resident?.setMode(mode, options))
}
const modeKeys = new AbortController()
window.addEventListener('keydown', event => {
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName)) return
  if (event.code === 'KeyR' || (event.code === 'Escape' && wantedMode === 'resident')) {
    event.preventDefault()
    setResidentMode(wantedMode === 'resident' ? 'observe' : 'resident')
  }
}, { signal: modeKeys.signal })
window.brumeResident = {
  setMode: setResidentMode,
  read: () => resident?.read() ?? { mode: 'observe', art: 'unloaded', error: residentFailure, ...(character && { character: character.id }) },
  destinations: () => resident?.destinations() ?? {},
  go: (name, options) => resident?.go(name, options) ?? false,
  moveTo: (x, z, options) => resident?.moveTo(x, z, options) ?? false,
  steer: (x, z, options) => resident?.steer(x, z, options) ?? false,
  follow: enabled => resident?.follow(enabled) ?? false,
  stop: () => resident?.stop(),
  play: semantic => resident?.play(semantic) ?? false,
  actions: () => resident?.actions() ?? {},
  ...(study && {
    face: (x, z) => resident?.face(x, z) ?? false,
    place: (x, z, options) => resident?.place(x, z, options) ?? false,
    probe: (x, z, options) => resident?.probe(x, z, options) ?? null,
    route: (from, to) => resident?.route(from, to) ?? null,
    screenPoint(x, y, z) {
      const p = new T.Vector3(x, y, z).project(view.camera), box = canvas.getBoundingClientRect()
      return [box.left + (p.x * .5 + .5) * box.width, box.top + (1 - p.y) * .5 * box.height]
    },
  }),
}
function renderFrame(ms) {
  const firstFrame = stepNo === 0
  if (firstFrame) performance.mark('brumere:frame-start')
  const real = ms * 0.001,
    dt = last ? Math.min(0.12, Math.max(0, real - last)) : 0
  last = real
  if (!frozen) t += dt * studyRate
  const residentDt = residentPaused ? 0 : dt
  resident?.advance(residentDt)
  view.step(dt)
  const hour =
    forcedHour === null ? (initialHour + (t * 24) / daySeconds) % 24 : ((forcedHour % 24) + 24) % 24
  const env = groundClimate(t, hour, forcedWeather)
  air.wet.value = env.wet
  air.snow.value = env.snowpack * 0.92
  air.puddles.value = env.puddles
  air.windDirection.value.set(env.windX, env.windZ)
  air.humidity.value = env.humidity
  Object.assign(env, illuminate(t, hour, env, lights, materials, roomSets, water))
  streetShiftGains(hour, air.shiftGains.value)
  air.cloud.value = env.cloud
  air.cloudA.value.copy(valleyLight.bankA.value)
  air.cloudB.value.copy(valleyLight.bankB.value)
  air.cloudMix.value = valleyLight.bankBlend.value
  air.rainfall.value = env.rain
  const firstLight = 1 - smooth(0.25, 1.85, Math.abs(hour - 6.24))
  air.lowMist.value =
    (0.16 * env.mist ** 1.35 + 0.074 * firstLight * env.humidity + 0.027 * env.rain + 0.023 * env.snow) *
    (1 - 0.24 * Math.min(1, env.wind))
  air.skyLight.value.copy(lights.hemi.color).multiplyScalar(lights.hemi.intensity)
  air.horizonLight.value.copy(lights.hemi.groundColor).multiplyScalar(lights.hemi.intensity)
  air.directLight.value.copy(lights.key.color).multiplyScalar(lights.key.intensity)
  air.sunVector.value.copy(lights.key.position).sub(lights.key.target.position).normalize()
  lastEnv = env
  advanceClock(hour)
  readBarometer(env.pressureHpa)
  fly(t, env)
  bg.copy(air.fog.value)
  scene.background.copy(bg)
  const tx = trainPosition(t)
  runTrain(tx)
  illuminateCars(cars,env)
  const head = cars[0],
    heading = -head.rotation.y
  air.trainHeading.value.set(Math.cos(heading), Math.sin(heading))
  air.trainHead.value.set(
    head.position.x + 3.31 * air.trainHeading.value.x,
    head.position.y + 0.72,
    head.position.z + 3.31 * air.trainHeading.value.y,
  )
  wheel.rotation.z = -t * 0.29
  tideAtBerths(t)
  fountainMotion(t, env)
  let nearest = null,
    best = Infinity
  for (const r of ledger.rooms) {
    const dist = Math.hypot(view.point.x - r.L.x, view.point.z - r.L.z)
    if (dist < best) {
      best = dist
      nearest = r
    }
  }
  const occupiedRoom = resident?.room
  for (const r of ledger.rooms) {
    const dist = Math.hypot(view.point.x - r.L.x, view.point.z - r.L.z)
    const ordinaryPeel = r === nearest ? (1 - smooth(9.8, 15.1, view.span)) * (1 - smooth(1.8, 4.3, dist)) : 0
    const occupied = occupiedRoom === r.L.style
    if (occupied || r.residentPeel) {
      const target = occupied ? (1 - smooth(13.15, 18, view.span)) * (1 - smooth(3, 6.5, dist)) : 0
      const next = r.residentPeel ?? 0
      r.residentPeel = Math.abs(target - next) < .005 ? target : next + (target - next) * (1 - Math.exp(-dt * 9.5))
    }
    const peel = Math.max(ordinaryPeel, r.residentPeel ?? 0)
    if (Math.abs(r.fade.value - peel) > 0.03 || r.fade.value < 0.999 !== peel < 0.999) dirty = true
    r.section(peel)
    r.fade.value = peel
    r.group.visible = peel < 0.999
  }
  if (nearest && !['hillgallery','gaugehouse'].includes(nearest.L.style) && nearest.fade.value > 0.02) {
    const l = nearest.L
    readingLight.position.set(l.x - 0.46, l.y + 1.99, l.z - 0.41)
    readingLight.intensity = nearest.fade.value * (1.25 + env.night * 3.6)
  } else readingLight.intensity = 0
  updateAir(t, env, canvas.height / view.span)
  resident?.render(residentDt, env)
  renderer.info.reset()
  const nearWater = water.inView(view.camera)
  const movingView =
    Math.abs(view.span - lastWaterSpan) + Math.hypot(view.point.x - lastWaterX, view.point.z - lastWaterZ) >
    view.span * 0.025
  shadows.beginFrame(view.span, canvas.height)
  if (nearWater && (dirty || movingView || real - lastReflection > 0.22)) {
    if (firstFrame) performance.mark('brumere:reflect-start')
    water.reflect(renderer, view.camera)
    if (firstFrame) performance.mark('brumere:reflect-done')
    lastReflection = real
    lastWaterSpan = view.span
    lastWaterX = view.point.x
    lastWaterZ = view.point.z
  }
  dirty = false
  if (firstFrame) performance.mark('brumere:print-start')
  print.draw(scene, view.camera, env.night, studyOptics, view.point)
  if (firstFrame) performance.mark('brumere:first-frame')
  stepNo++
  frameId = requestAnimationFrame(renderFrame)
}
performance.mark('brumere:geometry-ready')
const prepared = print.prepare(scene, view.camera, ledger.rooms)
function startFrames() {
  if (closed) return
  frameId = requestAnimationFrame(renderFrame)
  if (params.get('resident') === '1' && !modeRequest) requestAnimationFrame(() => {
    if (!modeRequest) setResidentMode('resident', { follow: !params.has('view') })
  })
}
prepared.then(startFrames, startFrames)
if (study)
  window.brumeStudy = {
    selectCharacter(id, manifest = characterManifest) {
      if (closed || !residentArtEnabled || (id !== null && (typeof id !== 'string' || !id.trim() || typeof manifest !== 'string' || !manifest.trim()))) return false
      character = characterSelection(id, manifest)
      return resident?.setCharacter(character) ?? true
    },
    shelterAt: daylightSurvey.sample,
    screenFor(style) {
      const l = lots.find((l) => l.style === style && l.hero)
      if (!l) return null
      const p = new T.Vector3(l.x, l.y + (view.span < 14 ? 1.2 : 2.8), l.z).project(view.camera)
      return [(p.x * 0.5 + 0.5) * canvas.clientWidth, (-p.y * 0.5 + 0.5) * canvas.clientHeight]
    },
    set(o = {}) {
      if ('referenceShadows' in o) shadows.useReference(o.referenceShadows)
      if ('strength' in o) studyOptics.strength = clamp(o.strength, 0, 1)
      if ('rate' in o) studyRate = clamp(o.rate, 0.05, 120)
      if ('hour' in o) forcedHour = o.hour
      if ('weather' in o) forcedWeather = o.weather
      if ('moment' in o) t = o.moment
      if ('still' in o) frozen = o.still
      if (o.view) view.jump(o.view, true)
      if (o.framing) view.frame(...o.framing)
      if ('residentPaused' in o) residentPaused = Boolean(o.residentPaused)
      dirty = true
    },
    read() {
      return {
        ready: stepNo > 1,
        frame: stepNo,
        hour: lastEnv?.hour,
        moment: t,
        finishStrength: studyOptics.strength,
        weather: lastEnv,
        cameraHeight: view.span,
        cameraDirection: view.camera.getWorldDirection(new T.Vector3()).toArray(),
        residentPaused,
        target: view.point.toArray(),
        rooms: ledger.rooms.map((r) => ({ name: r.L.style, cut: r.fade.value })),
        train: cars.map((c) => c.position.toArray()),
        coachLights: coachLevels.value.toArray(),
        windowMoisture: coachVapour.value,
        glazingPixelsPerMetre: glazing.uniforms.windowScale.value,
        wheel: wheel.rotation.z,
        sun: lights.key.position.toArray(),
        clock: scene.getObjectByName('Minute hand').rotation.z,
        trainScreen: cars.map((c) => c.position.clone().project(view.camera).toArray()),
        boat: boats[0].position.y,
        lamps: materials.lamp.emissiveIntensity,
        shiftGains: air.shiftGains.value.toArray(),
        sky: air.skyLight.value.toArray(),
        roomsAndHomes: [0, 1, 2, 3].map((k) => materials['pane' + k].emissiveIntensity),
        wet: air.wet.value,
        snow: air.snow.value,
        quality: {
          pixelRatio: renderer.getPixelRatio(),
          shadowMap: lights.key.shadow.mapSize.toArray(),
          hdr: 'RGBA16F',
          samples: print.samples,
          contactAndAtmosphere: studyOptics.strength,
        },
        render: { ...renderer.info.render },
        shadows: { ...shadows.stats },
        memory: { ...renderer.info.memory, programs: renderer.info.programs?.length },
        size: [canvas.width, canvas.height],
      }
    },
  }
window.addEventListener('pagehide', (e) => {
  if (e.persisted) return
  closed = true
  cancelAnimationFrame(frameId)
  observer.disconnect()
  modeKeys.abort()
  resident?.dispose()
  view.dispose()
  prepared.then(release, release)
})
function release() {
  const geos = new Set(),
    mats = new Set(),
    textures = new Set()
  scene.traverse((o) => {
    if (o.geometry) geos.add(o.geometry)
    if (o.material) mats.add(o.material)
    if (o.isInstancedMesh || o.isBatchedMesh) o.dispose()
  })
  for (const skin of [materials, ...roomSets]) for (const m of Object.values(skin)) mats.add(m)
  for (const g of geos) g.dispose()
  for (const m of mats) {
    for (const value of Object.values(m)) if (value?.isTexture) textures.add(value)
    if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u.value?.isTexture) textures.add(u.value)
    m.dispose()
  }
  for (const tex of textures) tex.dispose()
  releaseRoomLights()
  streetMap.dispose()
  daylightSurvey.access.dispose()
  daylightSurvey.surface.dispose()
  water.dispose()
  glazing.dispose()
  print.dispose()
  shadows.dispose()
  lights.key.shadow.dispose()
  renderer.dispose()
}
}
