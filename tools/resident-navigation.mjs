import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { cpus, platform } from 'node:os'
import { resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { bank, layout, pedestrianBridge, quay, railY, railZ, riverZ } from '../src/geography.js'
import { routes } from '../src/town-plan.js'
import { fountainSite } from '#lythomere/objects/brumere-orbital-fountain/orbital-fountain.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const browserPath = process.env.CHROME || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(existsSync)
const withArt = process.argv.includes('--with-art')
const host = process.env.RESIDENT_URL || (withArt ? new URL('../dist/index.html', import.meta.url).href : 'http://127.0.0.1:4193/')
const server = withArt || process.env.RESIDENT_URL ? null : spawn(process.execPath, ['tools/serve.mjs'], {
  cwd: root, env: { ...process.env, PORT: '4193' }, windowsHide: true, stdio: 'ignore',
})
const expectedSHA = process.argv.find(arg => arg.startsWith('--sha='))?.slice(6).toLowerCase()
const bundleHash = async () => createHash('sha256').update(await readFile(fileURLToPath(host))).digest('hex')
const withArtOutput = expectedSHA ? `captures/resident-portraits/build-${expectedSHA.slice(0,8)}/route-regression` : 'captures/resident-portraits/route-regression'
const output = resolve(root, withArt ? withArtOutput : 'captures/resident-navigation')
await mkdir(output, { recursive: true })
const errors = [], report = { withArt, cpu: cpus()[0]?.model, os: platform(), viewport: [1200, 760], errors }
let browser

function localPoint(lot, u, v) {
  const c = Math.cos(lot.angle), s = Math.sin(lot.angle)
  return { x: lot.x + u * c + v * s, z: lot.z - u * s + v * c }
}
const gauge = layout().find(l => l.style === 'gaugehouse')
const stone = pedestrianBridge(-23.1)
const bridgeNorth = localPoint(stone, -stone.halfRun - .48, 0)
const bridgeSouth = localPoint(stone, stone.landingEnd + .50, 0)
const gaugeWalk = localPoint(gauge, -1.31, 2.23)
const gaugeCounter = localPoint(gauge, .49, .67)
const ascent = routes.find(route => route.name === 'Printers ascent').samples
const byLatitude = z => {
  const [x, zz] = ascent.reduce((a, b) => Math.abs(a[1] - z) < Math.abs(b[1] - z) ? a : b)
  return { x, z: zz }
}
const metrics = values => {
  const sorted = values.sort((a, b) => a - b)
  return { samples: sorted.length, medianMs: sorted[Math.floor(sorted.length * .50)], p95Ms: sorted[Math.floor(sorted.length * .95)] }
}

try {
  if (withArt && host.startsWith('file:')) {
    report.buildSHA256 = await bundleHash()
    if (expectedSHA) assert.equal(report.buildSHA256, expectedSHA, 'Unexpected offline package')
  }
  if (server) {
    for (let i = 0; ; i++) {
      if (await fetch(host).then(r => r.ok, () => false)) break
      if (i >= 49 || server.exitCode !== null) throw new Error(`Town server did not start at ${host}`)
      await new Promise(resolve => setTimeout(resolve, 100))
    }
  }
  browser = await chromium.launch({ executablePath: browserPath, headless: true,
    args: ['--force_high_performance_gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  })
  report.chromium = browser.version()
  const offline = host.startsWith('file:')
  const context = await browser.newContext({ viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1, hasTouch: true, offline })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  if (offline) page.on('request', request => { if (/^https?:/.test(request.url())) errors.push(`Remote request: ${request.url()}`) })
  const url = new URL(host)
  url.search = 'study=1&still=1&hour=13&weather=fair&view=square'
  if (!withArt) url.searchParams.set('residentArt','0')
  await page.goto(url.href)
  await page.waitForFunction(() => window.brumeStudy?.read().ready, {}, { timeout: 120000 })
  report.defaults = await page.evaluate(() => ({ ...brumeResident.read(), visibleText: document.body.innerText.trim(), canvases: document.querySelectorAll('canvas').length }))
  assert.equal(report.defaults.mode, 'observe')
  assert.equal(report.defaults.art, 'unloaded')
  assert.equal(report.defaults.visibleText, '')
  assert.equal(report.defaults.canvases, 1)
  report.renderer = await page.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl2'), info = gl.getExtension('WEBGL_debug_renderer_info')
    return { gpu: gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER), quality: brumeStudy.read().quality }
  })
  const frames = () => page.evaluate(async () => {
    const samples = []
    let previous = await new Promise(requestAnimationFrame)
    for (let i = 0; i < 42; i++) {
      const now = await new Promise(requestAnimationFrame)
      if (i >= 6) samples.push(now - previous)
      previous = now
    }
    return samples
  })
  await frames()
  report.observeFrames = metrics(await frames())
  const activated = await page.evaluate(() => brumeResident.setMode('resident', { follow: false }))
  assert.equal(activated, true)
  if (withArt) {
    await page.waitForFunction(() => ['ready','error'].includes(brumeResident.read().art))
    assert.equal(await page.evaluate(() => brumeResident.read().art),'ready')
  }
  report.navigation = await page.evaluate(() => brumeResident.read().survey)
  report.idleFrames = metrics(await frames())

  const coordinates = {
    bridgeNorth, bridgeSouth, gaugeWalk, gaugeCounter,
    river: { x: 0, z: riverZ(0) }, boundary: { x: 96, z: quay(96) }, basin: fountainSite,
    runningRail: { x: -25, z: railZ(-25), y: railY(-25) },
    northBank: { x: -12.2, z: bank(-12.2, -1) - 1.20 },
  }
  const verified = await page.evaluate(points => {
    const d = brumeResident.destinations(), probe = ({ x, z, y }) => brumeResident.probe(x, z, { y })
    for (const name of ['bridgeNorth', 'bridgeSouth', 'gaugeWalk']) d[name] = probe(points[name])
    const routes = {}
    for (const [a, b] of [
      ['square','northBank'], ['square','riverSteps'], ['square','underViaduct'], ['underViaduct','crestLane'], ['crestLane','gallerySteps'],
      ['bridgeNorth','bridgeSouth'], ['bridgeSouth','bridgeNorth'], ['iron-bridge','southBank'], ['southBank','iron-bridge'],
      ['square','balance-bridge'], ['balance-bridge','southBank'], ['square','libraryWalk'], ['square','gaugehouse'], ['gaugehouse','square'], ['gaugeWalk','gaugehouse'],
    ]) {
      if (!d[a] || !d[b]) { routes[`${a} -> ${b}`] = null; continue }
      const begin = performance.now(), path = brumeResident.route(d[a], d[b])
      routes[`${a} -> ${b}`] = path ? {
        milliseconds: performance.now() - begin,
        length: path.reduce((sum, point, i) => {
          const previous = path[i - 1] ?? d[a]
          return sum + Math.hypot(point.x - previous.x, point.z - previous.z)
        }, 0), path,
      } : null
    }
    return { d, routes, forbidden: Object.fromEntries(['river', 'boundary', 'basin', 'gaugeCounter', 'runningRail'].map(k => [k, probe(points[k])])) }
  }, coordinates)
  report.routes = verified.routes
  report.forbidden = verified.forbidden
  for (const [route, path] of Object.entries(report.routes)) assert.ok(path, `Missing route ${route}`)
  for (const [name, result] of Object.entries(report.forbidden)) assert.equal(result, null, `${name} should be impassable`)
  assert.ok(report.routes['bridgeNorth -> bridgeSouth'].length < 14)
  assert.ok(report.routes['iron-bridge -> southBank'].length < 12)
  assert.ok(report.routes['square -> libraryWalk'].path.some(p => p.ground.id === 'stone-bridge'))
  assert.ok(report.routes['square -> gaugehouse'].path.some(p => p.ground.id === 'spring-garden'))
  assert.ok(railY(-25) - verified.d.underViaduct.y > 4)

  const travel = (from, goal, run = false) => page.evaluate(async ({ start, end, run }) => {
    if (!brumeResident.place(start.x, start.z, start) || !brumeResident.moveTo(end.x, end.z, { ...end, run })) return { refused: true }
    const first = performance.now(), trail = []
    let previous = brumeResident.read(), rise = 0, count = 0
    const enteredAt = previous.distance
    while (performance.now() - first < 26000) {
      await new Promise(requestAnimationFrame)
      const frame = brumeResident.read()
      rise = Math.max(rise, Math.abs(frame.position[1] - previous.position[1]))
      if (count % 6 === 0 || frame.ground.id !== previous.ground.id || frame.action !== previous.action) {
        trail.push({ ms: performance.now() - first, position: frame.position, speed: frame.speed,
          facing: [frame.facingX, frame.facingZ], action: frame.action, ground: frame.ground })
      }
      previous = frame
      count++
      if (!frame.path.length && frame.speed < .05) break
    }
    return { finish: previous, walkedMetres: previous.distance - enteredAt, rise, trail }
  }, { start: from, end: goal, run })
  const positionError = (actual, goal) => Math.hypot(actual[0] - goal.x, actual[1] - goal.y, actual[2] - goal.z)
  const scene = (view, hour, weather) => page.evaluate(({ view, hour, weather }) => {
    brumeResident.follow(false)
    brumeStudy.set({ view, hour, weather })
  }, { view, hour, weather })
  const photo = name => page.screenshot({ path: resolve(output, `${name}.jpg`), type: 'jpeg', quality: 92 })
  const d = verified.d
  await scene('bridge', 9.3, 'fair')
  const bridgeTrip = await travel(d.bridgeNorth, d.bridgeSouth, true)
  report.bridgeTrip = bridgeTrip
  assert.ok(bridgeTrip.finish, 'Bridge travel refused')
  assert.ok(positionError(bridgeTrip.finish.position, d.bridgeSouth) < .055, 'Bridge trip stopped short')
  assert.ok(bridgeTrip.trail.some(p => p.ground.id === 'stone-bridge' && p.action === 'run'))
  await photo('stone-bridge')

  await scene('gaugehouse', 21.2, 'rain')
  await page.evaluate(() => brumeResident.follow(true))
  const indoorTrip = await travel(d.gaugeWalk, d.gaugehouse)
  report.indoorTrip = indoorTrip
  assert.ok(indoorTrip.finish && positionError(indoorTrip.finish.position, d.gaugehouse) < .055, 'Resident did not enter through the gaugehouse door')
  assert.ok(indoorTrip.trail.some(p => p.ground.id === 'gauge-threshold'))
  assert.equal(indoorTrip.finish.ground.room, 'gaugehouse')
  await page.waitForFunction(() => brumeStudy.read().rooms.find(r => r.name === 'gaugehouse')?.cut >= .99, {}, { timeout: 5000 })
  report.indoorCut = await page.evaluate(() => brumeStudy.read().rooms.find(r => r.name === 'gaugehouse').cut)
  await photo('gaugehouse-rain')

  await scene('riversteps', 15.8, 'snow')
  const nearStairs = await page.evaluate(({ x,z }) => brumeResident.probe(x,z), coordinates.northBank)
  const stepsTrip = await travel(nearStairs, d.riverSteps)
  report.stepsTrip = stepsTrip
  assert.ok(stepsTrip.finish && positionError(stepsTrip.finish.position, d.riverSteps) < .055, 'Resident did not descend the river stairs')
  assert.ok(stepsTrip.rise < .24, 'Character jumped between stair levels')
  await photo('river-steps-snow')

  await scene('ascent', 18.3, 'mist')
  const [archBefore, archAfter] = await page.evaluate(points => points.map(({ x, z }) => brumeResident.probe(x, z)),
    [byLatitude(-24.2), byLatitude(-28.1)])
  const archTrip = await travel(archBefore, archAfter)
  report.archTrip = archTrip
  assert.ok(archTrip.finish && positionError(archTrip.finish.position, archAfter) < .055, 'Resident did not walk all the way under the viaduct')
  assert.ok(archTrip.trail.every(frame => frame.position[1] < railY(frame.position[0]) - 3.5))
  await photo('under-viaduct-mist')

  await scene('gallery', 12, 'cloud')
  const slopeTrip = await travel(d.crestLane, d.gallerySteps)
  report.slopeTrip = slopeTrip
  assert.ok(slopeTrip.finish && positionError(slopeTrip.finish.position, d.gallerySteps) < .055, 'Resident did not reach the gallery stairs')
  assert.ok(slopeTrip.finish.position[1] - d.crestLane.y > 2)
  await photo('gallery-steps')

  await scene('square', 13, 'fair')
  assert.ok(await page.evaluate(p => brumeResident.place(p.x, p.z, p), d.square))
  const beforeKeys = await page.evaluate(() => brumeResident.read().distance)
  await page.keyboard.down('ArrowUp')
  await page.waitForFunction(distance => {
    const state = brumeResident.read()
    return state.distance > distance + .27 && state.action === 'walk'
  }, beforeKeys, { timeout: 3500 })
  await page.keyboard.up('ArrowUp')
  await page.waitForFunction(() => brumeResident.read().action === 'idle', {}, { timeout: 3500 })
  const afterKeys = await page.evaluate(() => brumeResident.read())
  assert.ok(afterKeys.position[2] < d.square.z - .03)
  assert.ok(afterKeys.following)

  const pointerTarget = await page.evaluate(({ x, z }) => {
    const r = brumeResident.probe(x + .65, z + .51)
    return r && brumeResident.screenPoint(r.x, r.y, r.z)
  }, d.square)
  assert.ok(pointerTarget)
  const pointer = await page.evaluate(() => brumeResident.read().distance)
  await page.mouse.click(...pointerTarget)
  await page.waitForFunction(distance => brumeResident.read().distance > distance + .08, pointer, { timeout: 5000 })
  await page.evaluate(() => brumeResident.stop())
  report.controls = { keyboard: true, mouseWalk: true }

  const spanBeforeDouble = await page.evaluate(() => brumeStudy.read().cameraHeight)
  await page.mouse.dblclick(...pointerTarget)
  await page.waitForFunction(span => Math.abs(brumeStudy.read().cameraHeight - span) > .5, spanBeforeDouble, { timeout: 5000 })
  assert.equal(await page.evaluate(() => brumeResident.read().path.length), 0)
  report.controls.doubleClickZoom = true

  await scene('square', 13, 'fair')
  assert.ok(await page.evaluate(p => brumeResident.place(p.x, p.z, p), d.square))
  const tapTarget = await page.evaluate(({ x,z }) => {
    const p = brumeResident.probe(x + .65, z + .51)
    return brumeResident.screenPoint(p.x, p.y, p.z)
  }, d.square)
  const beforeTap = await page.evaluate(() => brumeResident.read().distance)
  await page.touchscreen.tap(...tapTarget)
  await page.waitForFunction(distance => brumeResident.read().distance > distance + .08, beforeTap, { timeout: 5000 })
  await page.evaluate(() => brumeResident.stop())
  report.controls.touchWalk = true

  const cdp = await context.newCDPSession(page), beforePinch = await page.evaluate(() => brumeStudy.read().cameraHeight)
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  await touch('touchStart', [{ x: 559, y: 380, id: 1 }, { x: 641, y: 380, id: 2 }])
  await touch('touchMove', [{ x: 519, y: 380, id: 1 }, { x: 681, y: 380, id: 2 }])
  await touch('touchEnd', [])
  await page.waitForFunction(span => brumeStudy.read().cameraHeight < span - .4, beforePinch, { timeout: 5000 })
  assert.equal(await page.evaluate(() => brumeResident.read().path.length), 0)
  assert.equal(await page.evaluate(() => brumeResident.read().following), false)
  report.controls.pinchZoom = true
  await page.keyboard.press('Escape')
  assert.equal(await page.evaluate(() => brumeResident.read().mode), 'observe')
  await page.keyboard.press('KeyR')
  assert.equal(await page.evaluate(() => brumeResident.read().mode), 'resident')
  report.controls.returnToObservation = true

  url.searchParams.set('resident', '1')
  await page.goto(url.href)
  await page.waitForFunction(() => window.brumeResident?.read().mode === 'resident', {}, { timeout: 120000 })
  if (withArt) await page.waitForFunction(() => ['ready','error'].includes(brumeResident.read().art))
  assert.equal(await page.evaluate(() => brumeResident.read().art), withArt ? 'ready' : 'disabled')
  report.controls.urlOptIn = true
  assert.deepEqual(errors, [])
  if (report.buildSHA256) assert.equal(await bundleHash(), report.buildSHA256, 'Navigation package changed during capture')
  report.passed = true
  console.log(`Verified ${Object.keys(report.routes).length} routes, continuous movement and camera controls.`)
} catch (error) {
  report.failure = String(error)
  throw error
} finally {
  await browser?.close()
  server?.kill()
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2))
}
