import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

// Compare the shipped cache to a full shadow redraw from exactly the same world and camera.
const chrome = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium'].find(existsSync)
const output = resolve(process.env.SHADOW_PROOFS || 'captures/optics-performance/after/shadows')
await mkdir(output, { recursive: true })
const samples = [
  ['stopped', 'stationyard', 12.5, 'fair', 18], ['still-at-platform', 'stationyard', 12.5, 'fair', 23],
  ['departure', 'stationyard', 12.5, 'fair', 31], ['rail-and-water', 'crossing', 15.2, 'fair', 52.2],
  ['river-after-train', 'crossing', 15.2, 'fair', 62], ['clear-evening', 'town', 19.42, 'fair', 66],
  ['solar-lunar-change', 'town', 19.68, 'cloud', 80], ['moon', 'town', 22, 'fair', 82],
  ['dawn', 'town', 5.31, 'mist', 104], ['all-roofs', 'gaugegarden', 12, 'fair', 61],
  ['first-solar-increment', 'gaugegarden', 12.00036, 'fair', 61.016],
  ['fine-solar-drift', 'gaugegarden', 12.0017, 'fair', 61.08], ['slow-wheel', 'gaugegarden', 12.0038, 'fair', 61.18],
  ['partial-section', 'gaugehouse', 12, 'fair', 61, 3], ['open-section', 'gaugehouse', 12, 'fair', 61],
  ['closed-again', 'gaugegarden', 12, 'fair', 61], ['half-bookshop', 'bindery', 13.8, 'fair', 20.7, 3],
]
const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--force_high_performance_gpu','--ignore-gpu-blocklist','--disable-background-timer-throttling'] })
const cached = new Map(), report = { sha256: createHash('sha256').update(await readFile(resolve('dist/index.html'))).digest('hex'), samples: [], errors: [] }
try {
  const page = await browser.newPage({ viewport: {width: 1200, height: 750}, deviceScaleFactor: 1, offline: true })
  page.on('pageerror', e=>report.errors.push(e.message));page.on('console', m=>{if (m.type()==='error') report.errors.push(m.text())})
  await page.goto(pathToFileURL(resolve('dist/index.html')).href+'?study=1&still=1')
  await page.waitForFunction(()=>window.brumeStudy?.read().ready, {}, {timeout:120000})
  const wait = (n)=>page.evaluate(async n=>{for(let i=0;i<n;i++)await new Promise(requestAnimationFrame)}, n)
  for (const reference of [false,true]) {
    await page.evaluate(value=>brumeStudy.set({referenceShadows:value}),reference)
    for (const [name,view,hour,weather,moment,steps] of samples) {
      await page.evaluate(s=>brumeStudy.set(s),{view,hour,weather,moment,still:true})
      await wait(4)
      if (steps) {
        await page.mouse.move(600,375)
        for(let i=0;i<steps;i++) await page.mouse.wheel(0,98)
        await page.waitForFunction(n=>{const r=brumeStudy.read().rooms.find(r=>r.name===n);return r.cut>.05 && r.cut<.95},view)
        await page.waitForTimeout(1800)
        await page.evaluate(()=>brumeStudy.set({})) // Refresh the river mirror at the settled section.
        await wait(4)
      }
      if (!reference && name==='stopped') {
        const a=await page.evaluate(()=>brumeStudy.read().shadows);await wait(15)
        const b=await page.evaluate(()=>brumeStudy.read().shadows);report.frozen={start:a,end:b}
        assert.equal(a.fullUpdates,b.fullUpdates);assert.equal(a.regionUpdates,b.regionUpdates)
      }
      const image=await page.screenshot({type:'png'}), record=await page.evaluate(()=>{const s=brumeStudy.read();return {target:s.target,height:s.cameraHeight,rooms:s.rooms,shadows:s.shadows}})
      if (!reference) {cached.set(name,{image,record});continue}
      const previous=cached.get(name)
      const difference=await page.evaluate(async pair=>{
        const pixels=await Promise.all(pair.map(async source=>{
          const data=Uint8Array.from(atob(source),v=>v.charCodeAt(0)), bitmap=await createImageBitmap(new Blob([data],{type:'image/png'}))
          const c=new OffscreenCanvas(bitmap.width,bitmap.height),ctx=c.getContext('2d');ctx.drawImage(bitmap,0,0);return ctx.getImageData(0,0,c.width,c.height).data
        }))
        const [a,b]=pixels,hist=new Uint32Array(256),total=a.length/4;let sum=0,big=0
        for(let i=0;i<a.length;i+=4){const e=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));hist[e]++;sum+=e;if(e>8)big++}
        const quantile=q=>{let count=0;for(let i=0;i<256;i++){count+=hist[i];if(count>=q*total)return i}}
        return {pixels:total,meanPeakChannelDelta8bit:sum/total,p99:quantile(.99),fractionOver8:big/total}
      },[previous.image.toString('base64'),image.toString('base64')])
      report.samples.push({name,view,hour,weather,moment,cached:previous.record,reference:record,difference})
      if(['partial-section','rail-and-water','solar-lunar-change','fine-solar-drift'].includes(name) || difference.fractionOver8>.008) {
        await writeFile(join(output,name+'-cache.png'),previous.image);await writeFile(join(output,name+'-full.png'),image)
      }
      console.log(name,JSON.stringify(difference))
    }
  }
  await writeFile(join(output,'shadow-check.json'),JSON.stringify(report,null,2))
  assert.equal(report.errors.length,0)
  for(const s of report.samples) assert.ok(s.difference.fractionOver8<.012, `Shadow deviation at ${s.name}`)
  const state=n=>report.samples.find(s=>s.name===n).cached
  assert.equal(state('open-section').shadows.fullUpdates,state('closed-again').shadows.fullUpdates)
  assert.ok(state('open-section').shadows.regionUpdates<state('closed-again').shadows.regionUpdates)
  assert.ok(state('partial-section').rooms.some(r=>r.cut>.40 && r.cut<.60))
} finally { await browser.close() }
