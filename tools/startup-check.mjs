import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { arch, cpus, platform, release } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'

const { values: options } = parseArgs({ options: {
  html: { type: 'string', multiple: true },
  rounds: { type: 'string', default: '1' },
  out: { type: 'string' },
  shots: { type: 'string' },
  'trace-programs': { type: 'boolean' },
} })
const rounds = Number(options.rounds)
assert(Number.isSafeInteger(rounds) && rounds > 0, '--rounds must be a positive integer')
const viewport = { width: 1680, height: 1050 }, deviceScaleFactor = 1
const query = '?study=1&still=1', room = 'bindery', clickWindowMs = 2200
const args = [
  '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding', '--enable-webgl-draft-extensions', '--disable-gpu-shader-disk-cache',
]
const executablePath = process.env.CHROME || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium',
].find(existsSync)
assert(executablePath, 'Set CHROME to a Chromium browser executable')
const sha256 = data => createHash('sha256').update(data).digest('hex')
const inputs = await Promise.all((options.html || ['dist/index.html']).map(async html => {
  const file = resolve(html), data = await readFile(file)
  return { file, sha256: sha256(data), bytes: data.length }
}))
const report = {
  startedAt: new Date().toISOString(), inputs, query, viewport, deviceScaleFactor, headless: true,
  offline: true, clickWindowMs, args, executablePath,
  host: { platform: platform(), release: release(), arch: arch(), cpu: cpus()[0]?.model, logicalCpus: cpus().length,
    node: process.version },
  runs: [],
}
const timeout = 120000

// Collect the app's animation callbacks. The Playwright waits use timer polling.
function attachProbe({ room, clickWindowMs, holdFirst, tracePrograms }) {
  const nativeFrame = window.requestAnimationFrame.bind(window)
  let prior, held, paused = holdFirst
  const probe = window.startupCheck = { rows: [], links: [], waits: [] }
  probe.resume = () => {
    paused = false
    if (held) window.requestAnimationFrame(held)
  }
  window.requestAnimationFrame = callback => nativeFrame(timestamp => {
    if (paused && probe.firstFrameMs !== undefined) {
      held = callback
      return
    }
    const start = performance.now()
    callback(timestamp)
    const end = performance.now()
    probe.firstFrameMs ??= performance.getEntriesByName('brumere:first-frame')[0]?.startTime
    if (prior !== undefined && probe.nextFrameMs === undefined) probe.nextFrameMs = start
    if (probe.click && !probe.complete) {
      const view = window.brumeStudy.read(), cut = view.rooms.find(r => r.name === room)?.cut
      const row = { startMs: start, fromClickMs: end - probe.click.deliveredAtMs,
        intervalMs: timestamp - prior, submitMs: end - start, cut, span: view.cameraHeight }
      const openOnPreviousFrame = probe.rows.at(-1)?.cut >= 0.999
      probe.rows.push(row)
      probe.complete = openOnPreviousFrame && start - probe.click.deliveredAtMs >= clickWindowMs
    }
    prior = timestamp
  })
  window.addEventListener('dblclick', event => {
    if (!event.isTrusted || event.target !== document.querySelector('canvas') || probe.click) return
    probe.click = { trusted: event.isTrusted, xy: [event.clientX, event.clientY],
      deliveredAtMs: performance.now(), eventTimestampMs: event.timeStamp }
  }, { capture: true })

  if (!tracePrograms) return
  const getContext = HTMLCanvasElement.prototype.getContext
  let installed = false
  HTMLCanvasElement.prototype.getContext = function (type, ...values) {
    const gl = getContext.call(this, type, ...values)
    if (installed || type !== 'webgl2' || !gl) return gl
    installed = true
    const shaders = new WeakMap(), programs = new WeakMap()
    const shaderSource = gl.shaderSource.bind(gl), attachShader = gl.attachShader.bind(gl), linkProgram = gl.linkProgram.bind(gl)
    gl.shaderSource = (shader, source) => {
      shaders.set(shader, { type: source.match(/#define SHADER_TYPE\s+([^\n]+)/)?.[1].trim(),
        name: source.match(/#define SHADER_NAME ([^\n]+)/)?.[1].trim(), bytes: source.length,
        planes: Number(source.match(/uniform vec4 clippingPlanes\[\s*(\d+)\s*\]/)?.[1] || 0),
        batching: /^#define USE_BATCHING$/m.test(source), instancing: /^#define USE_INSTANCING$/m.test(source),
      })
      return shaderSource(shader, source)
    }
    gl.attachShader = (program, shader) => {
      if (!programs.has(program)) programs.set(program, { shaders: [] })
      programs.get(program).shaders.push(shaders.get(shader))
      return attachShader(program, shader)
    }
    gl.linkProgram = program => {
      const entry = programs.get(program)
      if (entry && !probe.complete) {
        entry.atMs = performance.now()
        entry.index = probe.links.push(entry)
      }
      return linkProgram(program)
    }
    for (const method of ['getProgramParameter', 'getActiveUniform', 'getActiveAttrib', 'getUniformLocation',
      'drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const original = gl[method].bind(gl)
      gl[method] = (...callArgs) => {
        if (probe.complete) return original(...callArgs)
        const atMs = performance.now(), result = original(...callArgs), ms = performance.now() - atMs
        if (ms >= 8) probe.waits.push({ method, atMs, ms, program: programs.get(callArgs[0])?.index })
        return result
      }
    }
    return gl
  }
}

async function check(input, round, shotFolder) {
  const url = pathToFileURL(input.file).href + query
  const browser = await chromium.launch({ executablePath, headless: true, args })
  const errors = [], requests = new Set(), images = {}
  let page
  try {
    const context = await browser.newContext({ offline: true, viewport, deviceScaleFactor })
    await context.addInitScript(attachProbe, { room, clickWindowMs, holdFirst: Boolean(shotFolder), tracePrograms: options['trace-programs'] && !shotFolder })
    page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => {
      if (['warning', 'error'].includes(message.type()) && !message.text().includes('WEBGL_debug_renderer_info')) errors.push(message.text())
    })
    page.on('request', request => requests.add(request.url()))
    const wait = (fn, argument) => page.waitForFunction(fn, argument, { timeout, polling: 16 })
    const shot = async (name, state) => {
      const file = join(shotFolder, `${name}.png`)
      images[name] = { file, sha256: sha256(await page.screenshot({ path: file, timeout })), state }
    }
    await page.goto(url, { waitUntil: 'commit', timeout })
    if (shotFolder) {
      await wait(() => window.startupCheck.firstFrameMs !== undefined)
      const first = await page.evaluate(() => {
        const { frame, cameraHeight, target, quality, rooms } = brumeStudy.read()
        return { frame, cameraHeight, target, quality, closed: rooms.every(r => r.cut === 0) }
      })
      assert(first.frame === 1 && first.closed, 'Expected the initial overview frame')
      await shot('first', first)
      await page.evaluate(() => window.startupCheck.resume())
    }
    await wait(() => window.startupCheck.firstFrameMs !== undefined && window.brumeStudy?.read().ready)
    const point = await page.evaluate(room => window.brumeStudy.screenFor(room), room)
    assert(point?.length === 2 && point.every((x, i) => Number.isFinite(x) && x >= 0 && x < [viewport.width, viewport.height][i]), 'Bookshop off screen')
    await page.mouse.dblclick(...point, { delay: 32 })
    await wait(() => window.startupCheck.complete)

    if (shotFolder) {
      const state = () => page.evaluate(room => {
        const { cameraHeight, target, quality, rooms } = brumeStudy.read()
        return { cameraHeight, target, quality, cut: rooms.find(r => r.name === room).cut }
      }, room)
      await wait(() => Math.abs(brumeStudy.read().cameraHeight - 7.65) < 1e-8)
      await shot('bookshop', await state())
      await page.mouse.move(viewport.width / 2, viewport.height / 2)
      for (const deltaY of [165, 139]) await page.mouse.wheel(0, deltaY)
      await wait(span => Math.abs(brumeStudy.read().cameraHeight - span) < 1e-8, 7.65 * Math.exp((165 + 139) * 0.00165))
      const partial = await state()
      assert(partial.cut > 0 && partial.cut < 0.999, 'Expected a partial bookshop cut')
      await shot('bookshop-partial', partial)
    }

    const sample = await page.evaluate(() => {
      const { firstFrameMs, nextFrameMs, click, rows, links, waits } = window.startupCheck
      const canvas = document.querySelector('canvas'), gl = canvas.getContext('webgl2')
      const debug = gl.getExtension('WEBGL_debug_renderer_info')
      const { quality, size } = brumeStudy.read()
      return { firstFrameMs, nextFrameMs, click, rows, links, waits, quality, size,
        marks: Object.fromEntries(performance.getEntriesByType('mark').filter(e => e.name.startsWith('brumere:')).map(e => [e.name.slice(8), e.startTime])),
        gpu: gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
        webgl: gl.getParameter(gl.VERSION), webglError: gl.getError(), parallelCompile: Boolean(gl.getExtension('KHR_parallel_shader_compile')),
        online: navigator.onLine, userAgent: navigator.userAgent,
      }
    })
    const cdp = await browser.newBrowserCDPSession()
    const { processInfo } = await cdp.send('SystemInfo.getProcessInfo')
    const browserPid = processInfo.find(p => p.type === 'browser')?.id
    const gpuPid = processInfo.find(p => p.type === 'GPU')?.id
    assert(sample.online === false && sample.webglError === 0 && sample.click.trusted)
    assert.deepEqual([...requests].filter(request => !/^(data|blob):/.test(request)), [url])
    assert.deepEqual(errors, [])
    const { rows, links, waits, ...rest } = sample
    const max = key => rows.reduce((best, row) => row[key] > best[key] ? row : best)
    return { file: input.file, round, browser: browser.version(), browserPid, gpuPid, requests: [...requests], errors,
      ...rest, frames: rows.length, longest: max('intervalMs'), slowestSubmit: max('submitMs'),
      firstCut: rows.find(row => row.cut > 0), open: rows.find(row => row.cut >= 0.999), last: rows.at(-1),
      ...(options['trace-programs'] && !shotFolder ? { links, waits } : {}), ...(shotFolder ? { images } : {}),
    }
  } catch (error) {
    const marks = await page?.evaluate(() => performance.getEntriesByType('mark').map(entry => entry.name)).catch(() => [])
    console.error(JSON.stringify({ file: input.file, round, marks, errors, requests: [...requests] }))
    throw error
  } finally {
    await browser.close()
  }
}

async function addTrial(trial, target) {
  const sample = await trial
  target.push(sample)
  const { file, round, firstFrameMs, longest, browserPid, gpu } = sample
  console.log(JSON.stringify({ file, round, browserPid, gpu, firstFrameMs, longestGapMs: longest.intervalMs }))
  if (options.out) {
    await mkdir(dirname(resolve(options.out)), { recursive: true })
    await writeFile(options.out, JSON.stringify(report, null, 2) + '\n')
  }
}

// Reverse each other round to balance the order. Closing completes before the next launch.
for (let round = 1; round <= rounds; round++) {
  for (const input of round % 2 ? inputs : [...inputs].reverse()) await addTrial(check(input, round), report.runs)
}
if (options.shots) {
  report.visual = []
  for (const [index, input] of inputs.entries()) await addTrial(check(input, 'visual', resolve(options.shots, String(index + 1))), report.visual)
}
for (const input of inputs) assert.equal(sha256(await readFile(input.file)), input.sha256, `Input changed during measurement: ${input.file}`)
for (const { quality, size } of [...report.runs, ...(report.visual || [])]) {
  assert.deepEqual(quality, report.runs[0].quality)
  assert.deepEqual(size, report.runs[0].size)
}
