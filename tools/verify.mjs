import { createHash } from 'node:crypto'
import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve, sep } from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { layout, ground, bank, ridge, streetKerbPoint } from '../src/geography.js'
import { Model } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { buildHillEntry, buildRidgeStoop } from '../src/hill-entries.js'
const chrome =
  process.env.CHROME ||
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(existsSync)
const browser = await chromium.launch({
  executablePath: chrome,
  headless: true,
  args: ['--ignore-gpu-blocklist', '--force_high_performance_gpu', '--disable-background-timer-throttling'],
})
const folder = process.env.PLATES
  ? pathToFileURL(resolve(process.env.PLATES) + sep)
  : new URL('../captures/optics-performance/after/', import.meta.url)
await mkdir(folder, { recursive: true })
const context = await browser.newContext({
  viewport: { width: 1680, height: 1050 },
  offline: true,
  deviceScaleFactor: 1,
})
const page = await context.newPage(),
  errors = [],
  remote = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
page.on('request', (req) => {
  if (/^https?:/.test(req.url())) remote.push(req.url())
})
const result = {
  sha256: createHash('sha256').update(await readFile(new URL('../dist/index.html',import.meta.url))).digest('hex'),
  browser: browser.version(),
  platform: process.platform,
  viewport: [1680, 1050],
  errors,
  remote,
}
const set = async (o) =>
  page.evaluate(async (o) => {
    brumeStudy.set(o)
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
    return brumeStudy.read()
  }, o)
try {
  await page.goto(new URL('../index.html', import.meta.url).href)
  await page.waitForFunction(
    () => performance.getEntriesByName('brumere:first-frame').length > 0,
    {},
    { timeout: 120000 },
  )
  await page.waitForURL('**/dist/index.html')
  result.offlineStart = await page.evaluate(() => ({
    canvas: document.querySelectorAll('canvas').length,
    visibleText: document.body.innerText.trim(),
    firstFrameMs: Math.round(performance.getEntriesByName('brumere:first-frame')[0].startTime),
    debugApi: typeof window.brumeStudy,
  }))
  assert.equal(result.offlineStart.canvas, 1)
  assert.equal(result.offlineStart.visibleText, '')
  assert.equal(result.offlineStart.debugApi, 'undefined')
  await page.screenshot({
    path: fileURLToPath(new URL('opening.jpg', folder)),
    type: 'jpeg',
    quality: 94,
  })
  await page.goto(new URL('../dist/index.html?study=1&still=1', import.meta.url).href)
  await page.waitForFunction(() => window.brumeStudy?.read().ready)
  result.gpu = await page.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl2')
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
  })
  result.quality = await page.evaluate(() => brumeStudy.read().quality)
  result.roofProfiles={}
  const parcels=layout()
  let lipStep = 0, waterlineSamples = 0
  for (const side of [-1,1]) for (let x=-175; x<175; x+=.15) {
    const z=bank(x,side)
    lipStep=Math.max(lipStep,Math.abs(ground(x,z+.0000001)-ground(x,z-.0000001)))
    waterlineSamples++
  }
  result.waterline = { samples: waterlineSamples, greatestLipStepMetres: lipStep }
  assert.ok(lipStep < .00001, `Discontinuous river bank at the waterline: ${lipStep}`)
  result.hillsideEntries = {}
  for (const lot of parcels.filter(l => l.hillEntry || l.ridgePorch)) {
    const model = new Model({})
    const plan = lot.ridgePorch ? buildRidgeStoop(model,lot) : buildHillEntry(model,lot)
    const paving = model.batches.get('pave')
    let points = 0, clearance = Infinity
    for (let i=0; i<paving.i.length; i+=3) {
      const tri = paving.i.slice(i,i+3)
      if (tri.some(v => paving.n[3*v+1]<.75)) continue
      const samples = tri.map(v => paving.p.slice(3*v,3*v+3))
      samples.push([0,1,2].map(k => (samples[0][k]+samples[1][k]+samples[2][k])/3))
      for (const [x,y,z] of samples) { clearance=Math.min(clearance, y-ground(x,z)); points++ }
    }
    const entry = result.hillsideEntries[lot.hillEntry || `station-lane-${lot.id}`] = {points,minimumPavingClearanceMetres:clearance}
    assert.ok(points>100 && clearance>.024, `Hillside paving at ${lot.id}: ${clearance}`)
    if (lot.ridgePorch) {
      const {risers,maximumRise,minimumGoing,kerb}=plan, c=Math.cos(lot.angle), s=Math.sin(lot.angle)
      let seam=0
      for(const [u,,v] of kerb){
        const x=lot.x+c*u+s*v, x0=Math.floor(x*2)/2, t=(x-x0)*2
        const a=streetKerbPoint(ridge,x0,-1), b=streetKerbPoint(ridge,x0+.5,-1)
        const point=a.map((coord,i)=>coord+(b[i]-coord)*t)
        let gap=Infinity
        for(let i=0;i<paving.p.length;i+=3) gap=Math.min(gap,Math.hypot(...point.map((coord,k)=>coord-paving.p[i+k])))
        seam=Math.max(seam,gap)
      }
      Object.assign(entry,{risers,maximumRiseMetres:maximumRise,minimumGoingMetres:minimumGoing,kerbGapMetres:seam})
      assert.ok(seam < .001 && maximumRise <= .18 && minimumGoing >= .22, `Station lane ${lot.id}: ${JSON.stringify(entry)}`)
    }
  }
  for (const [style, crown, shoulder] of [
    ['stationhouse',[0,.56],[4.37,.56]],['markethall',[.47,0],[.47,1.91]],
    ['dyehouse',[.28,0],[-1.42,.37]],['hillgallery',[1.5,-1.1],[-2.05,-1.1]],
  ]) {
    const lot=parcels.find(p=>p.style===style),c=Math.cos(lot.angle),s=Math.sin(lot.angle)
    const points=[crown,shoulder].map(([u,v])=>[lot.x+c*u+s*v,lot.z-s*u+c*v])
    const readings=await page.evaluate(coords=>coords.map(([x,z])=>brumeStudy.shelterAt(x,z)),points)
    result.roofProfiles[style]={points,readings}
    assert.ok(readings.every(r=>r.cover>.98) && readings[0].top>readings[1].top+.22, `Roof survey: ${style} ${JSON.stringify(readings)}`)
  }
  result.doubleClicks = {}
  for (const name of ['bindery', 'bakery', 'boatshop', 'hillgallery','gaugehouse']) {
    await set({ view: 'town' })
    const point = await page.evaluate((n) => brumeStudy.screenFor(n), name)
    await page.evaluate(() => {
      const times = window.roomFrameTimes = []
      function tick(t) {
        times.push(t)
        if (window.roomFrameTimes === times) requestAnimationFrame(tick)
      }
      return new Promise(resolve => requestAnimationFrame(t => { tick(t); resolve() }))
    })
    await page.mouse.dblclick(...point)
    await page.waitForFunction((n) => brumeStudy.read().rooms.find((r) => r.name === n)?.cut > 0.99, name, {
      timeout: 45000,
    })
    result.doubleClicks[name] = await page.evaluate(async ({name, point}) => {
      await new Promise(requestAnimationFrame)
      const times = window.roomFrameTimes
      delete window.roomFrameTimes
      const gaps = times.slice(1).map((t,i) => t - times[i])
      return {cut: brumeStudy.read().rooms.find(r => r.name === name).cut, screen:point,
        capturedIntervals:gaps.length, longestFrameGapMs:Math.round(10 * Math.max(...gaps)) / 10}
    }, {name,point})
    await page.mouse.wheel(0, -110)
    await page.waitForFunction((height) => brumeStudy.read().cameraHeight < height, name === 'hillgallery' ? 8.3 : 7.1)
    for (let j = 0; j < 7; j++) {
      await page.mouse.wheel(0, 180)
      await page.evaluate(() => new Promise(requestAnimationFrame))
    }
    await page.waitForFunction(() => brumeStudy.read().rooms.every((r) => r.cut < 0.01))
  }
  const prev = await set({ view: 'quay' })
  await page.mouse.move(800, 525)
  await page.mouse.down()
  await page.mouse.move(984, 605, { steps: 14 })
  await page.mouse.up()
  await page.waitForFunction(
    (old) => Math.hypot(brumeStudy.read().target[0] - old[0], brumeStudy.read().target[2] - old[2]) > 2,
    prev.target,
  )
  result.drag = { before: prev.target, after: (await page.evaluate(() => brumeStudy.read())).target }
  result.cycle = await page.evaluate(async () => {
    const samples = []
    for (let t = 0; t <= 1080; t += 7.5) {
      brumeStudy.set({ view: 'town', hour: null, weather: null, moment: t, still: true })
      await new Promise(requestAnimationFrame)
      const a = brumeStudy.read()
      samples.push({
        hour: a.hour,
        night: a.weather.night,
        cloud: a.weather.cloud,
        mist: a.weather.mist,
        rain: a.weather.rain,
        snow: a.weather.snow,
        wet: a.wet,
        snowpack: a.snow,
        pooled: a.weather.puddles,
        clock: a.clock,
        sun: a.weather.sun,
        moon: a.weather.moon,
        key: a.sun,
        sunStrength: a.weather.sunStrength,
        moonStrength: a.weather.moonStrength,
      })
    }
    let greatestClockError = 0
    for (const a of samples)
      greatestClockError = Math.max(greatestClockError, Math.abs(a.clock + Math.PI * 2 * (a.hour % 1)))
    const ranges = {}
    for (const k of [
      'night',
      'cloud',
      'mist',
      'rain',
      'snow',
      'wet',
      'snowpack',
      'pooled',
      'sunStrength',
      'moonStrength',
    ])
      ranges[k] = [Math.min(...samples.map((v) => v[k])), Math.max(...samples.map((v) => v[k]))]
    return {
      frames: samples.length,
      solarPath: samples
        .filter((_, i) => i % 12 === 0)
        .map(({ hour, sun, moon, sunStrength, moonStrength }) => ({
          hour,
          sun,
          moon,
          sunStrength,
          moonStrength,
        })),
      hours: [...new Set(samples.map((a) => Math.floor(a.hour)))].sort((a, b) => a - b),
      ranges,
      greatestClockError,
      first: samples[0],
      last: samples.at(-1),
    }
  })
  assert.equal(result.cycle.hours.length, 24)
  assert.ok(
    result.cycle.ranges.rain[1] > 0.99 &&
      result.cycle.ranges.snow[1] > 0.8 &&
      result.cycle.ranges.mist[1] > 0.9,
  )
  assert.ok(result.cycle.greatestClockError < 1e-6)
  const groundMemory = []
  for (const t of [183, 324, 449, 574]) {
    const state = await set({ moment: t, hour: null, weather: null })
    groundMemory.push({
      t,
      hour: state.hour,
      rain: state.weather.rain,
      snow: state.weather.snow,
      wet: state.wet,
      retainedSnow: state.snow,
      puddles: state.weather.puddles,
    })
  }
  result.surfaceHistory = groundMemory
  assert.ok(groundMemory[1].rain < 0.06 && groundMemory[1].wet > 0.18 && groundMemory[1].puddles > 0.06)
  assert.ok(groundMemory[3].snow < 0.06 && groundMemory[3].retainedSnow > 0.26)
  result.continuity = await page.evaluate(async (startHour) => {
    let maximum = 0
    for (const hour of [0, 4.8, 5.6, 6.7, 9, 12.8, 15.5, 17.1, 18.15, 19.15, 21.4, 23.7]) {
      const t = ((hour - startHour + 24) % 24) * 45,
        pair = []
      for (const d of [-0.012, 0.012]) {
        brumeStudy.set({ moment: t + d, hour: null, weather: null })
        await new Promise(requestAnimationFrame)
        const x = brumeStudy.read(),
          w = x.weather
        pair.push([
          w.sunStrength,
          w.moonStrength,
          w.night,
          w.mist,
          ...w.sun,
          ...w.moon,
          x.wet,
          x.snow,
          x.lamps,
        ])
      }
      maximum = Math.max(maximum, ...pair[0].map((a, i) => Math.abs(a - pair[1][i])))
    }
    return { checkedTransitions: 12, secondsBetweenSamples: 0.024, largestAbsoluteParameterChange: maximum }
  }, result.cycle.first.hour)
  assert.ok(result.continuity.largestAbsoluteParameterChange < 0.045)
  await mkdir(new URL('samples/', folder), { recursive: true })
  result.mixedConditions = []
  let seed = 6219
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (const [i, weather] of ['snow', 'rain', 'mist', 'fair', 'cloud', 'rain', null, null, null].entries()) {
    const hour = random() * 24,
      moment = weather ? 40 + random() * 1090 : (i + 3 + 0.44 + 0.17 * random()) * 86,
      view = ['quay', 'town', 'station', 'bridge', 'arcade', 'orchard', 'viaduct', 'town', 'quay'][i]
    const state = await set({ hour, weather, moment, view })
    const image = `samples/mix-${i + 1}.jpg`
    await page.screenshot({
      path: fileURLToPath(new URL(image, folder)),
      type: 'jpeg',
      quality: 90,
    })
    result.mixedConditions.push({
      view,
      hour,
      weather,
      moment,
      image,
      cloud: state.weather.cloud,
      mist: state.weather.mist,
      rain: state.weather.rain,
      snow: state.weather.snow,
      wet: state.wet,
      pack: state.snow,
      night: state.weather.night,
    })
  }
  await set({ view: 'town', hour: null, weather: null })
  const stationA = await set({ moment: 20 }),
    stationB = await set({ moment: 22 }),
    depart = await set({ moment: 31 }),
    exit = await set({ moment: 80.999 }),
    entry = await set({ moment: 81.001 })
  result.rail = {
    duringStop: [stationA.train[0][0], stationB.train[0][0]],
    afterStop: depart.train[0][0],
    wrapNdcX: [exit, entry].map((s) => s.trainScreen.map((p) => p[0])),
  }
  assert.equal(result.rail.duringStop[0], result.rail.duringStop[1])
  assert.ok(result.rail.afterStop > result.rail.duringStop[1])
  assert.ok(result.rail.wrapNdcX.flat().every((x) => Math.abs(x) > 1))
  result.carriages = {}
  for (const [name, hour, weather, moment] of [
    ['noon', 12.18, 'fair', 20.7], ['dusk', 19.48, 'fair', 20.7],
    ['rain', 19.48, 'rain', 20.7], ['snow', 12.18, 'snow', 20.7],
    ['night', 23.22, 'mist', 20.7], ['tunnel', 12.18, 'fair', 105],
  ]) {
    const state = await set({ view: 'saloon', hour, weather, moment, still: true })
    result.carriages[name] = { lamps: state.coachLights, vapour: state.windowMoisture, x: state.train.map(p => p[0]) }
  }
  const coach = result.carriages
  for (const condition of [coach.dusk, coach.rain, coach.snow, coach.night]) assert.deepEqual(condition.x,coach.noon.x)
  assert.ok(coach.dusk.lamps.every((level,i) => level > coach.noon.lamps[i]))
  assert.ok(coach.night.lamps.every((level,i) => level > coach.noon.lamps[i]))
  assert.ok(coach.tunnel.lamps[0] > coach.noon.lamps[0] && Math.abs(coach.tunnel.x[0]-coach.noon.x[0])>60)
  assert.ok(coach.rain.vapour > coach.dusk.vapour && coach.snow.vapour > coach.noon.vapour)
  result.frames = {}
  for (const [name, hour, weather] of [
    ['day', 11.4, 'fair'],
    ['evening', 17.9, 'fair'],
    ['night', 23.1, 'fair'],
    ['rain', 18.3, 'rain'],
    ['snow', 7, 'snow'],
  ]) {
    await set({ view: 'town', hour, weather, moment: 0, still: false })
    result.frames[name] = await page.evaluate(async () => {
      const ts = [],
        start = performance.now()
      while (performance.now() - start < 5200) ts.push(await new Promise(requestAnimationFrame))
      const sorted = ts
          .slice(1)
          .map((v, i) => v - ts[i])
          .sort((a, b) => a - b),
        at = (p) => Number(sorted[Math.floor((sorted.length - 1) * p)].toFixed(2))
      const gl = document.querySelector('canvas').getContext('webgl2')
      return {
        renderedFrames: ts.length,
        elapsedMs: Math.round(ts.at(-1) - ts[0]),
        medianMs: at(0.5),
        p95Ms: at(0.95),
        p99Ms: at(0.99),
        webglError: gl.getError(),
      }
    })
    assert.equal(result.frames[name].webglError, 0)
  }
  await page.setViewportSize({ width: 430, height: 844 })
  const mobile = await set({ view: 'town', still: true })
  result.portrait = { buffer: mobile.size, span: mobile.cameraHeight }
  await page.screenshot({
    path: fileURLToPath(new URL('portrait.jpg', folder)),
    type: 'jpeg',
    quality: 92,
  })
  assert.deepEqual(mobile.size, [430, 844])
  assert.equal(errors.length, 0)
  assert.equal(remote.length, 0)
  await writeFile(new URL('runtime-check.json', folder), JSON.stringify(result, null, 2))
  console.log(
    JSON.stringify({
      gpu: result.gpu,
      offlineStart: result.offlineStart,
      rooms: Object.keys(result.doubleClicks),
      cycleHours: result.cycle.hours.length,
      rail: result.rail,
      frames: result.frames,
      errors: errors.length,
    }),
  )
} finally {
  await browser.close()
}
