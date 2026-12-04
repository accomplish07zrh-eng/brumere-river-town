import { createHash } from 'node:crypto'
import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve, sep } from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const executablePath =
  process.env.CHROME ||
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(existsSync)
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: [
    '--ignore-gpu-blocklist',
    '--force_high_performance_gpu',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
  ],
})
const output = process.env.PLATES
  ? pathToFileURL(resolve(process.env.PLATES) + sep)
  : new URL('../captures/optics-performance/after/', import.meta.url)
const releaseSha256 = createHash('sha256').update(await readFile(new URL('../dist/index.html', import.meta.url))).digest('hex')
const clips = [
  { name: 'lighted-crossing', view: 'railbend', hour: 18.98, weather: 'fair', moment: 46, seconds: 12, rate: 1 },
  { name: 'carriage-at-dusk', view: 'saloon', hour: 19.48, weather: 'rain', moment: 22.15, seconds: 11, rate: 1 },
  { name: 'river-evening', view: 'riverwalk', hour: null, weather: null, moment: 14, seconds: 12, rate: 1 },
  { name: 'rain-leaves-the-gauge', view: 'gaugegarden', hour: null, weather: null, moment: 884, seconds: 14, rate: 10 },
  { name: 'one-day', view: 'town', hour: null, weather: null, moment: 0, seconds: 30, rate: 36 },
]
try {
  await mkdir(output, { recursive: true })
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    offline: true,
    acceptDownloads: true,
  })
  await page.goto(new URL('../dist/index.html?study=1&still=1', import.meta.url).href)
  await page.waitForFunction(() => window.brumeStudy?.read().ready, {}, { timeout: 120000 })
  const records = []
  for (const clip of clips) {
    const download = page.waitForEvent('download', { timeout: 90000 })
    const info = await page.evaluate(async (clip) => {
      const probe = window.brumeStudy,
        frame = () => new Promise(requestAnimationFrame)
      probe.set({ ...clip, still: true, rate: clip.rate })
      for (let i = 0; i < 5; i++) await frame()
      const canvas = document.querySelector('canvas'),
        stream = canvas.captureStream(30)
      const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) =>
        MediaRecorder.isTypeSupported(t),
      )
      const options = { mimeType, videoBitsPerSecond: 5500000 }
      // Let the screen-capture encoder settle on this canvas before opening the take.
      // The town stays at its opening instant during the leader.
      const leader = new MediaRecorder(stream, options)
      const leaderEnded = new Promise((resolve) => { leader.onstop = resolve })
      leader.start()
      const leaderStart = performance.now()
      while (performance.now() - leaderStart < 2500) await frame()
      leader.stop()
      await leaderEnded
      const media = new MediaRecorder(stream, options), parts = []
      media.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data)
      }
      const stopped = new Promise((resolve) => {
        media.onstop = resolve
      })
      const start = probe.read(),
        epoch = performance.now()
      media.start(1000)
      probe.set({ still: false })
      let lastTick = null, longestRenderGap = 0
      while (probe.read().moment < clip.moment + clip.seconds * clip.rate) {
        const tick = await frame()
        if (lastTick !== null) longestRenderGap = Math.max(longestRenderGap, tick - lastTick)
        lastTick = tick
      }
      media.stop()
      probe.set({ still: true })
      const end = probe.read()
      await stopped
      stream.getTracks().forEach((t) => t.stop())
      const blob = new Blob(parts, { type: mimeType }),
        a = document.createElement('a'),
        url = URL.createObjectURL(blob)
      a.href = url
      a.download = clip.name + '.webm'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
      return {
        mimeType,
        bytes: blob.size,
        elapsedMs: Math.round(performance.now() - epoch),
        startHour: start.hour,
        endHour: end.hour,
        rain: [start.weather.rain, end.weather.rain],
        surfaceWetness: [start.wet, end.wet],
        startMoment: start.moment,
        endMoment: end.moment,
        framesRendered: end.frame - start.frame,
        longestRenderGapMs: Math.round(longestRenderGap * 10) / 10,
        canvas: [canvas.width, canvas.height],
      }
    }, clip)
    const file = await download
    await file.saveAs(fileURLToPath(new URL(clip.name + '.webm', output)))
    if (clip.name === 'rain-leaves-the-gauge' && !(info.rain[0] > .7 && info.rain[1] < .01 && info.surfaceWetness[1] > .08))
      throw Error('Recorded weather transition did not retain the wet ground after the shower')
    const mediaSha256=createHash('sha256').update(await readFile(new URL(clip.name+'.webm',output))).digest('hex')
    records.push({ ...clip, ...info, releaseSha256, mediaSha256 })
    console.log(clip.name, JSON.stringify(info))
  }
  // Decode each completed file independently through the browser's media stack.
  for (const info of records) {
    await page.goto(new URL(info.name + '.webm', output).href)
    info.decode = await page.evaluate(async () => {
      const v = document.querySelector('video')
      v.muted = true
      v.playbackRate = 2
      const ended = new Promise((resolve, reject) => {
        v.addEventListener('ended', resolve, { once: true })
        v.addEventListener('error', () => reject(Error(v.error?.message || 'Video failed to play')), {
          once: true,
        })
      })
      await v.play()
      await ended
      const quality = v.getVideoPlaybackQuality()
      return {
        width: v.videoWidth,
        height: v.videoHeight,
        decoded: quality.totalVideoFrames,
        droppedOnPlayback: quality.droppedVideoFrames,
        duration: v.currentTime,
        ended: v.ended,
      }
    })
    if (
      info.decode.width !== 1280 ||
      info.decode.height !== 800 ||
      !info.decode.ended ||
      info.decode.duration < info.seconds - 0.65 ||
      info.decode.decoded < info.seconds * 12
    ) {
      throw Error(`Incomplete recording: ${info.name} ${JSON.stringify(info.decode)}`)
    }
  }
  await writeFile(new URL('motion.json', output), JSON.stringify(records, null, 2))
} finally {
  await browser.close()
}
