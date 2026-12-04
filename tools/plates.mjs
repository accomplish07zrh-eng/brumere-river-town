import { createHash } from 'node:crypto'
import { chromium } from 'playwright-core'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
const output = process.env.PLATES || 'captures/optics-performance/after/places',
  width = Number(process.env.WIDTH) || 1680,
  height = Number(process.env.HEIGHT) || 1050
const installed =
  process.env.CHROME ||
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(existsSync)
const browser = await chromium.launch({
  executablePath: installed,
  headless: true,
  args: [
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--force_high_performance_gpu',
  ],
})
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
const errors = []
page.on('pageerror', (e) => {
  errors.push(e.message)
  console.log('PAGE', e.message)
})
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') {
    errors.push(m.text().slice(0, 1600))
    console.log(m.type(), m.text().slice(0, 1600))
  }
})
const cases = {
  saloonDay: ['saloon', 12.18, 'fair', 20.7],
  saloonBlue: ['saloon', 19.48, 'fair', 20.7],
  saloonNight: ['saloon', 23.22, 'mist', 20.7],
  saloonRain: ['saloon', 19.48, 'rain', 20.7],
  saloonSnow: ['saloon', 12.18, 'snow', 20.7],
  wheelarch: ['wheelarch',16.45,'fair',.8], wheelsAtBlue:['wheelarch',19.75,'cloud',.8], wheelsquare:['wheelsquare',9.35,'fair',1.8],
  willowbank:['willowbank',11.82,'fair',43], willowRain:['willowbank',8.07,'rain',46],
  gaugegarden:['gaugegarden',17.58,'fair',42], gaugeNight:['gaugehouse',20.7,'rain',88], chartRoom:['gaugehouse',10.4,'fair',61],
  riversteps:['riversteps',18.77,'fair',35], highWater:['riversteps',8.2,'mist',67],
  magnolia: ['magnolia', 9.65, 'fair', 37],
  teaAtDusk: ['railbend', 18.98, 'fair', 50],
  crossingBlue: ['crossing', 19.45, 'fair', 52.2],
  hillgallery: ['hillgallery', 15.1, 'fair', 27],
  hillgalleryNight: ['hillgallery', 20.4, 'cloud', 27],
  springwalk: ['springwalk', 14.1, 'fair', 3],
  dyers: ['dyers', 16.7, 'fair', 3],
  crest: ['crest', 8.4, 'fair', 29],
  studioSash:['studioSash',15.05,'fair',37], studioSashBlue:['studioSash',20.09,'cloud',37],
  pigmentWindow:['pigmentWindow',14.45,'fair',37], pearStair:['pearStair',9.22,'fair',43], pearAtBlue:['pearStair',19.55,'cloud',43],
  crestStreet:['crestStreet',9.22,'fair',43], dryingCourt:['dryingCourt',15.41,'fair',29], courtAtDusk:['dryingCourt',18.95,'cloud',28],
  gallery: ['gallery', 17.7, 'fair', 13],
  ascent: ['ascent', 7.4, 'mist', 33],
  crossing: ['crossing', 17.25, 'fair', 52.2],
  winterCrossing: ['crossing', 12.15, 'snow', 52.2],
  oldtown: ['oldtown', 17.88, 'fair', 0],
  oldtownDay: ['oldtown', 11.4, 'fair', 13],
  oldtownNight: ['oldtown', 23.1, 'fair', 5],
  square: ['square', 18.38, 'fair', 23],
  squareRain: ['square', 17.1, 'rain', 65],
  squareNight: ['square', 20.65, 'cloud', 27],
  fountain: ['fountain', 11.16, 'fair', 4],
  market: ['market', 8.76, 'fair', 27],
  stationyard: ['stationyard', 8.35, 'mist', 20.2],
  stationBlue: ['stationyard', 19.42, 'fair', 20.7],
  stationPorch: ['stationPorch', 15.4, 'fair', 22], orchardPorch: ['orchardPorch', 8.08, 'mist', 31],
  landing: ['landing', 9.38, 'fair', 42],
  ferry: ['ferry', 17.34, 'fair', 11],
  wharfRain: ['landing', 14.57, 'rain', 310],
  orchardlane: ['orchardlane', 14.88, 'fair', 23],
  readinggarden: ['readinggarden', 8.12, 'fair', 24],
  orchardSnow: ['orchardhome', 8.85, 'snow', 54],
  orchardhome: ['orchardhome', 16.5, 'fair', 10],
  millgate: ['millgate', 17.35, 'fair', 27],
  eastgate: ['eastgate', 15.55, 'cloud', 62],
  bareSquare: ['square', 18.38, 'fair', 23, 0],
  harbourtown: ['harbourtown', 18.47, 'fair', 51],
  town: ['town', 17.88, 'fair', 0],
  day: ['town', 11.4, 'fair', 13],
  dawn: ['town', 6.13, 'mist', 44],
  afternoon: ['garden', 15.3, 'fair', 32],
  twilight: ['quay', 18.77, 'fair', 35],
  riverwalk: ['riverwalk', null, null, 14],
  night: ['town', 23.1, 'fair', 5],
  rain: ['bridge', 16.95, 'rain', 62],
  snow: ['quay', 17.8, 'snow', 92],
  bindery: ['bindery', 16.45, 'fair', 1],
  bakery: ['bakery', 20, 'cloud', 2],
  boatshop: ['boatshop', 8, 'fair', 4],
  arcade: ['arcade', 18.93, 'cloud', 21],
  post: ['post', 19.25, 'cloud', 23],
  ridgeyards: ['ridgeyards', 15.27, 'fair', 27],
  viaduct: ['viaduct', 7.61, 'mist', 17],
  middaySnow: ['station', 12.65, 'snow', 14],
  morningRain: ['quay', 7.37, 'rain', 88],
  nightMist: ['arcade', 23.57, 'mist', 214],
  afterRain: ['arcade', null, null, 324],
  thaw: ['town', null, null, 574],
  baseLight: ['quay', 18.77, 'fair', 35, 0],
  station: ['station', 9.1, 'cloud', 19],
  hall: ['hall', 17.95, 'fair', 0],
  washhouse: ['washhouse', 15.8, 'fair', 19],
  orchard: ['orchard', 8.1, 'fair', 9],
}
const names = process.argv.slice(2)
await mkdir(output, { recursive: true })
const entry = new URL(process.env.TOWN_URL || new URL('../dist/index.html', import.meta.url))
const sha256 = entry.protocol === 'file:' ? createHash('sha256').update(await readFile(entry)).digest('hex') : null
entry.searchParams.set('study','1'); entry.searchParams.set('still','1')
const info = { entry: entry.href, sha256, samples: {}, errors }
try {
  await page.goto(entry.href, {
    timeout: 120000,
  })
  await page.waitForFunction(() => window.brumeStudy?.read().ready, {}, { timeout: 120000 })
  info.webgl = await page.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl2'),
      e = gl.getExtension('WEBGL_debug_renderer_info')
    return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
  })
  console.log(info.webgl)
  for (const name of names.length ? names : Object.keys(cases)) {
    const [view, hour, weather, moment, strength = 1] = cases[name]
    await page.evaluate(
      async (o) => {
        window.brumeStudy.set(o)
        for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
      },
      { view, hour, weather, moment, strength, still: true },
    )
    await page.screenshot({
      path: path.join(output, name + '.jpg'),
      type: 'jpeg',
      quality: 94,
      timeout: 90000,
    })
    info.samples[name] = await page.evaluate(() => window.brumeStudy.read())
    console.log(name, JSON.stringify(info.samples[name].render))
  }
  if (!names.length || process.env.BENCH) {
    await page.evaluate(() =>
      window.brumeStudy.set({ view: 'town', hour: null, weather: null, moment: 0, still: false }),
    )
    info.motion = await page.evaluate(async () => {
      const start = brumeStudy.read(),
        ts = []
      for (let i = 0; i < 150; i++) ts.push(await new Promise(requestAnimationFrame))
      const end = brumeStudy.read(),
        ds = ts
          .slice(1)
          .map((t, i) => t - ts[i])
          .sort((a, b) => a - b)
      return { start, end, frames: ts.length, elapsedMs: ts.at(-1) - ts[0], medianMs: ds[74], p95Ms: ds[141] }
    })
  }
  await writeFile(path.join(output, 'inspection.json'), JSON.stringify(info, null, 2))
  if (errors.length)
    throw new Error(`Browser reported ${errors.length} rendering errors or warnings. See inspection.json.`)
} finally {
  await browser.close()
}
