import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { cpus } from 'node:os'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { pedestrianBridge } from '../src/geography.js'

// Identical off-line camera, world positions and distance-triggered inputs for either build.
const [html, directory] = process.argv.slice(2)
assert.ok(html && directory, 'node tools/resident-gait-proof.mjs BUILD.html OUTPUT_DIRECTORY')
await mkdir(directory, { recursive: true })
const executablePath = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium'].find(existsSync)
const viewport = { width: 1024, height: 720 }
const browser = await chromium.launch({ executablePath, headless: true, args: ['--force_high_performance_gpu', '--ignore-gpu-blocklist','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows'] })
try {
  const context = await browser.newContext({ viewport, offline: true, deviceScaleFactor: 1 })
  // Read the actual affine matrices sent to WebGL, including the baseline executable.
  await context.addInitScript(() => {
    const api = WebGL2RenderingContext.prototype, get = api.getUniformLocation, put = api.uniform4fv, targets = new WeakSet()
    api.getUniformLocation = function(program, name) { const slot=get.call(this,program,name); if(slot && /^poseBasis(?:\[0\])?$/.test(name)) targets.add(slot); return slot }
    api.uniform4fv = function(slot, data, ...rest) { if(targets.has(slot)) window.residentMatrices = data; return put.call(this, slot, data, ...rest) }
  })
  const page = await context.newPage(), errors=[], requests=[]
  page.on('pageerror', e=>errors.push(String(e)))
  page.on('console', m=>{if(m.type()==='error') errors.push(m.text())})
  page.on('request', req=>{if(/^https?:/.test(req.url()))requests.push(req.url())})
  const url=pathToFileURL(resolve(html)); url.search='study=1&view=bridge&still=1&hour=14.5&weather=fair&moment=23'
  await page.goto(url.href, {timeout:180000}); await page.waitForFunction(()=>window.brumeStudy?.read().ready,null,{timeout:150000})
  const gpu = (await (await browser.newBrowserCDPSession()).send('SystemInfo.getInfo')).gpu
  const cdp=await context.newCDPSession(page)
  const before = await page.evaluate(()=>({memory:brumeStudy.read().memory, state:brumeResident.read().mode}))
  const loadStart=performance.now()
  assert.ok(await page.evaluate(()=>brumeResident.setMode('resident',{follow:false,focus:false})))
  await page.waitForFunction(()=>['ready','error'].includes(brumeResident.read().art),null,{timeout:90000})
  const loadMs=performance.now()-loadStart
  const deck=pedestrianBridge(-23.1), route={cx:deck.x,cz:deck.z,vx:Math.cos(deck.angle),vz:-Math.sin(deck.angle),id:deck.id}
  const stage=await page.evaluate(({cx,cz,vx,vz,id})=>{
    const r=brumeResident, p=r.probe(cx-3.05*vx,cz-3.05*vz,{layer:id}), end=r.probe(cx+3.05*vx,cz+3.05*vz,{layer:id}), mid=r.probe(cx,cz,{layer:id})
    if (!p || !end || !mid || !r.route(p,end) || !r.place(p.x,p.z,p.ground)) throw Error('Bridge course is not connected')
    r.face(vx,vz); brumeStudy.set({framing:[mid.x,mid.y+.74,mid.z,5.6],residentPaused:false})
    return {p,end,mid,ground:r.read().ground}
  },route)
  await page.waitForTimeout(900)
  await page.screenshot({path:join(directory,'bridge-start.png')})
  const run=await page.evaluate(async ({vx,vz})=>{
    const r=brumeResident, study=brumeStudy, rig=JSON.parse(document.getElementById('resident-rig.json').textContent)
    const gl=document.querySelector('canvas').getContext('webgl2'), glInfo=gl.getExtension('WEBGL_debug_renderer_info')
    const jointIndices=['shoe.L','shoe.R'].map(id=>rig.boneNames.indexOf(id))
    const canv=document.querySelector('canvas'),stream=canv.captureStream(30),mime=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(MediaRecorder.isTypeSupported)
    const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:8500000}), chunks=[],rows=[],marks=[], stills={}
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
    const done=new Promise((ok,fail)=>{recorder.onstop=ok;recorder.onerror=e=>fail(e.error)})
    let mark=0, start=performance.now(), last=start, stopTime=null, turnStart=0, settleAt=0
    const origin=r.read().distance, tests=[['walk',()=>r.steer(vx,vz)],['accelerate',()=>r.steer(vx,vz,{run:true})],['decelerate',()=>r.steer(vx,vz)],['stop',()=>r.stop()],['turn-return',()=>r.steer(-vx,-vz)],['return-stop',()=>r.stop()]]
    const next=(elapsed,s)=>{const [event,act]=tests[mark++];act();marks.push({event,elapsed,total:s.distance-origin});return elapsed}
    recorder.start(500)
    try {
      for(;;){
        await new Promise(requestAnimationFrame)
        const now=performance.now(), t=(now-start)/1000,s=r.read(), distance=s.distance-origin
        if(t>28)throw Error(`Bridge run failed at marker ${mark}, distance ${distance}`)
        if(mark===0 && t>.65)next(t,s)
        else if(mark===1 && distance>=1.70)next(t,s)
        else if(mark===2 && distance>=4.15)next(t,s)
        else if(mark===3 && distance>=5.35)stopTime=next(t,s)
        else if(mark===4 && t>stopTime+.85){turnStart=distance;next(t,s)}
        else if(mark===5 && distance-turnStart>=2.6)settleAt=next(t,s)
        const view=Object.values(rig.views).find(v=>v.angle===s.paint?.view),mat=window.residentMatrices
        const shoes=view && mat ? jointIndices.map(i=>{const [x,y]=view.rest[i],j=4*i;return [mat[j]*x-mat[j+1]*y+mat[j+2],mat[j+1]*x+mat[j]*y+mat[j+3]]}):null
        const rootPx=r.screenPoint(...s.position)
        rows.push({t,dtMs:now-last,distance,position:s.position,rootPx,speed:s.speed,action:s.action,yaw:s.paint?.view,shoes,ground:s.ground.id,artFrame:s.paint?.frame});last=now
        if(mark===6 && t>settleAt+.8)break
      }
    } finally {recorder.stop();await done;stream.getTracks().forEach(track=>track.stop())}
    const blob=new Blob(chunks,{type:mime}), data=await new Promise(ok=>{const f=new FileReader();f.onload=()=>ok(f.result.split(',')[1]);f.readAsDataURL(blob)})
    const ss=study.read();return {data,rows,marks,renderer:glInfo&&gl.getParameter(glInfo.UNMASKED_RENDERER_WEBGL),memory:ss.memory,quality:ss.quality,actualSize:ss.size,endState:r.read().action}
  },route)
  const {data,rows,...metrics}=run
  await writeFile(join(directory,'bridge-gait.webm'),Buffer.from(data,'base64'))
  await writeFile(join(directory,'frames.json'), JSON.stringify(rows))
  await page.screenshot({path:join(directory,'bridge-stop.png')})
  assert.deepEqual([...new Set(rows.map(s=>s.action))].sort(),['idle','run','walk']);assert.ok(rows.some(r=>r.shoes));assert.equal(metrics.endState,'idle')
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  const sorted=rows.slice(1).map(r=>r.dtMs).sort((a,b)=>a-b)
  const memory=await cdp.send('Runtime.getHeapUsage')
  const summary={buildSHA256:createHash('sha256').update(await readFile(html)).digest('hex'),viewport,stage,before,loadMs,errors,requests,...metrics,frames:rows.length,dtMs:{median:sorted[Math.floor(sorted.length*.5)],p95:sorted[Math.floor(sorted.length*.95)]},cpu:cpus()[0]?.model,browser:browser.version(),gpu:gpu.devices.map(({vendorString,deviceString})=>({vendorString,deviceString})), memoryHeap:memory}
  await writeFile(join(directory,'capture.json'),JSON.stringify(summary,null,2)+'\n');console.log(JSON.stringify({frames:rows.length,renderer:metrics.renderer,timing:summary.dtMs,path:directory}))
} finally {await browser.close()}
