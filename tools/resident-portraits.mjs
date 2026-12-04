import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { cpus, platform, release } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { chromium } from 'playwright-core'
import { pedestrianBridge } from '../src/geography.js'

// node tools/resident-portraits.mjs after npm run build. One offline browser on a physical GPU.
const root = fileURLToPath(new URL('../', import.meta.url))
const html = join(root, 'dist/index.html')
const finishOnly = process.argv.includes('--finish')
const expectedSHA = process.argv.find(arg => arg.startsWith('--sha='))?.slice(6).toLowerCase()
if (expectedSHA) assert.match(expectedSHA, /^[a-f0-9]{64}$/)
const out = join(root, 'captures/resident-portraits', expectedSHA ? `build-${expectedSHA.slice(0,8)}` : '')
const viewport = { width: 1280, height: 800 }, durationMs = 12000
const chrome = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync)
const stamp = () => new Date().toISOString()
const hash = data => createHash('sha256').update(data).digest('hex')
const json = (name, value) => writeFile(join(out, name), JSON.stringify(value, null, 2) + '\n')
const url = query => { const location = pathToFileURL(html); location.search = query; return location.href }
const report = { started: stamp(), viewport, offline: true, cpu: cpus()[0]?.model, os: `${platform()} ${release()}`,
  passes: [], photos: [], issues: [], consoleErrors: [], remoteRequests: [], passed: false }

// The bearing is shared with ordinary play. Offsets are measured in world metres from a surveyed foot point.
const exposures = [
  { name:'square-day',        site:'square',       offset:[2.00,1.05,-.85], span:12.8, hour:13.3,  weather:'fair',  moment:31,   yaw:0 },
  { name:'square-evening',    site:'square',       offset:[.87,.85,-.15],   span:5.8,  hour:18.6,  weather:'fair',  moment:43,   yaw:-42, action:'wave', at:1.02 },
  { name:'stone-bridge-dawn', site:'stone-bridge', offset:[.15,.76,-.9],    span:13.7, hour:6.18,  weather:'mist',  moment:90,   yaw:137 },
  { name:'stone-bridge-rain', site:'stone-bridge', offset:[.18,.77,-.28],   span:6.0,  hour:16.4,  weather:'rain',  moment:59,   yaw:44, action:'look', at:1.42 },
  { name:'under-arch-cloud',  site:'underViaduct', offset:[.56,1.70,-.95],  span:10.8, hour:11.65, weather:'cloud', moment:0,    yaw:-48 },
  { name:'under-arch-dusk',   site:'underViaduct', offset:[.24,1.05,-.24],  span:6.8,  hour:18.22, weather:'fair',  moment:20.7, yaw:0, action:'listen', at:.95 },
  { name:'river-steps-snow',  site:'riverSteps',   offset:[-.65,.75,-.60],  span:10.4, hour:10.4,  weather:'snow',  moment:75,   yaw:-90 },
  { name:'river-steps-blue',  site:'riverSteps',   offset:[-.35,.82,.3],    span:5.6,  hour:19.92, weather:'fair',  moment:93,   yaw:-40, action:'curtsey', at:1.02 },
  { name:'gaugehouse-night',  site:'gaugehouse',   offset:[.86,.84,-.42],   span:6.6,  hour:22.2,  weather:'rain',  moment:20,   yaw:0, action:'drowse', at:1.8 },
  { name:'gaugehouse-dawn',   site:'gaugehouse',   offset:[.67,.87,-.35],   span:5.4,  hour:7.12,  weather:'mist',  moment:15,   yaw:48, action:'stretch', at:1.42 },
  { name:'town-afternoon',    site:'square',       view:'town',                         hour:15.3,  weather:'fair',  moment:12,   yaw:90 },
]
const closeSquare = {site:'square', offset:[0,.83,0], span:5.4, hour:15.8, weather:'fair', moment:21, yaw:0}
for (const [name, yaw] of [['front-right',45],['profile-right',90]]) exposures.push({ ...closeSquare, name:`square-${name}`, yaw })
const benches = [
  { name:'square', site:'square', view:'square', hour:13.3, weather:'fair', moment:31 },
  { name:'river', site:'stone-bridge', view:'bridge', hour:16.4, weather:'rain', moment:59 },
]
function distribution(samples) {
  const a = samples.filter(Number.isFinite).sort((x,y) => x-y)
  if (!a.length) return null
  const at = q => a[Math.max(0, Math.ceil(q*a.length)-1)]
  return { count:a.length, p50:at(.50), p95:at(.95), p99:at(.99), max:a.at(-1) }
}
function installFrameMeter() {
  const raf = window.requestAnimationFrame.bind(window)
  let recording = null, gl, timer, disjoint = 0
  const pending = []
  function poll() {
    if (!pending.length) return
    if (gl.getParameter(timer.GPU_DISJOINT_EXT)) {
      for (const {query} of pending) gl.deleteQuery(query)
      pending.length = 0; disjoint++; return
    }
    while (pending.length && gl.getQueryParameter(pending[0].query, gl.QUERY_RESULT_AVAILABLE)) {
      const {row, query} = pending.shift(), ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6
      gl.deleteQuery(query)
      if (ms > 0 && Number.isFinite(ms)) row.gpuMs = ms
    }
  }
  window.requestAnimationFrame = callback => raf(ts => {
    if (!recording) return callback(ts)
    poll()
    const row = { ts }, query = timer && pending.length < 40 ? gl.createQuery() : null
    if (query) gl.beginQuery(timer.TIME_ELAPSED_EXT, query)
    const start = performance.now()
    try { callback(ts) } finally {
      row.submitMs = performance.now() - start
      if (query) { gl.endQuery(timer.TIME_ELAPSED_EXT); pending.push({ query, row }) }
    }
    const t = brumeStudy.read()
    if (t.frame > recording.frame) {
      recording.frame = t.frame
      Object.assign(row, { calls:t.render.calls, triangles:t.render.triangles, shadowPixels:t.shadows.framePixels })
      recording.rows.push(row)
    }
  })
  window.measureResidentFrames = async (ms, shuttle) => {
    gl = document.querySelector('canvas').getContext('webgl2')
    timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'); disjoint = 0
    const rows = [], start = performance.now()
    recording = { rows, frame:brumeStudy.read().frame }
    let lastCheck=start, target=1
    const walking = shuttle && {checks:0,inMotion:0,turns:0,visible:0}
    while (performance.now()-start < ms) {
      await new Promise(raf)
      const now=performance.now()
      if (!shuttle || now-lastCheck<100) continue
      lastCheck=now
      const r=brumeResident, state=r.read(), px=r.screenPoint(...state.position)
      walking.checks++
      if (state.speed>.05) walking.inMotion++
      if (px[0]>=0 && px[0]<innerWidth && px[1]>=0 && px[1]<innerHeight) walking.visible++
      if (!state.path.length) {
        target=1-target
        const p=shuttle[target]
        if (!r.moveTo(p.x,p.z,{...p.ground,follow:false})) throw Error('Could not turn on the fixed-lens walking route')
        walking.turns++
      }
    }
    recording = null
    const end = performance.now()
    while (pending.length && performance.now()-end < 2000) { poll(); await new Promise(raf) }
    for (const {query} of pending) gl.deleteQuery(query)
    pending.length = 0
    return { rows, disjoint, timer:!!timer, wallMs:end-start, walking }
  }
}

// The stream contains only the live town canvas. Gesture coordinates and timestamps are saved separately.
function installVideoRecorder() {
  window.beginResidentFilm = () => {
    const stream=document.querySelector('canvas').captureStream(30)
    const mime=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(type=>MediaRecorder.isTypeSupported(type))
    const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:9000000}), chunks=[]
    const done=new Promise((resolve,reject)=>{recorder.onstop=resolve;recorder.onerror=e=>reject(e.error??Error('Canvas recording failed'))})
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
    const start=performance.now();recorder.start(500)
    return {start, async stop(){
      const wallSeconds=(performance.now()-start)/1000
      recorder.stop();try {await done} finally {stream.getTracks().forEach(track=>track.stop())}
      const blob=new Blob(chunks,{type:mime}),data=await new Promise((resolve,reject)=>{const f=new FileReader();f.onload=()=>resolve(f.result.split(',')[1]);f.onerror=reject;f.readAsDataURL(blob)})
      return {mime,bytes:blob.size,data,wallSeconds}
    }}
  }
}
function registration() {
  const s = brumeStudy.read()
  return { target:s.target, span:s.cameraHeight, direction:s.cameraDirection, size:s.size, quality:s.quality,
    hour:s.hour, moment:s.moment, sun:s.sun, sky:s.sky, wet:s.wet, snow:s.snow, train:s.train,
    weather:[s.weather.cloud,s.weather.mist,s.weather.rain,s.weather.snow,s.weather.wind], rooms:s.rooms }
}
async function settle(page, ms = 320) {
  await page.evaluate(async ms => { const t = performance.now(); do { await new Promise(requestAnimationFrame) } while (performance.now()-t < ms) }, ms)
}
async function mode(page, name) {
  assert.ok(await page.evaluate(name => brumeResident.setMode(name, { follow:false, focus:false }), name))
  if (name === 'resident') {
    await page.waitForFunction(() => ['ready','error'].includes(brumeResident.read().art), null, { timeout:30000 })
    const state = await page.evaluate(() => brumeResident.read())
    assert.equal(state.art, 'ready', state.artError)
    assert.ok(state.visible, 'Loaded resident group is hidden')
  }
}
async function location(page, shot, pose) {
  return page.evaluate(({shot,pose}) => {
    const r = brumeResident, site = r.destinations()[shot.site]
    if (!site) throw Error(`Missing walkable location ${shot.site}`)
    r.follow(false)
    if (pose) {
      if (!r.place(site.x, site.z, site.ground)) throw Error(`Cannot stand at ${shot.site}`)
      const direction = brumeStudy.read().cameraDirection, a = -direction[0], b = -direction[2]
      const angle = (shot.yaw ?? 0)*Math.PI/180
      if (!r.face(a*Math.cos(angle) + b*Math.sin(angle), b*Math.cos(angle) - a*Math.sin(angle))) throw Error('Facing refused')
    }
    const framing = shot.offset && [site.x+shot.offset[0],site.y+shot.offset[1],site.z+shot.offset[2],shot.span]
    brumeStudy.set({view:shot.view,framing,hour:shot.hour,weather:shot.weather,moment:shot.moment,still:true,residentPaused:false})
    return site
  }, { shot, pose })
}
async function memory(page, cdp) {
  // GC is outside the timing windows. These are JS/backing-store bytes and allocated Three.js resource counts.
  await cdp.send('HeapProfiler.collectGarbage')
  return { ...(await cdp.send('Runtime.getHeapUsage')), dom:await cdp.send('Memory.getDOMCounters'),
    renderer:await page.evaluate(() => brumeStudy.read().memory) }
}
async function benchmark(page, cdp, band, stage) {
  if (band.startsWith('resident')) await location(page, stage, true)
  else await page.evaluate(s => brumeStudy.set({...s,still:true,residentPaused:false}), stage)
  await settle(page, 850)
  const before = await page.evaluate(registration)
  let journey
  if (band==='resident-walking') {
    const deck = pedestrianBridge(-23.1), dx=Math.cos(deck.angle)*3.3, dz=-Math.sin(deck.angle)*3.3
    const bridgeEnds=stage.site==='stone-bridge' ? [[deck.x-dx,deck.z-dz],[deck.x+dx,deck.z+dz]] : null
    journey = await page.evaluate(({bridgeEnds,layer})=>{
      const r=brumeResident, p=r.destinations().square
      const endpoints=bridgeEnds ? bridgeEnds.map(([x,z])=>r.probe(x,z,{layer})) : [[-1.48,-.96],[.65,.51]].map(([x,z])=>r.probe(p.x+x,p.z+z))
      if (endpoints.some(e=>!e) || !r.route(endpoints[0],endpoints[1])) throw Error('Walking benchmark has an obstructed route')
      const [a,b]=endpoints
      if (!r.place(a.x,a.z,a.ground) || !r.moveTo(b.x,b.z,{...b.ground,follow:false})) throw Error('Walking benchmark could not start')
      const s=r.read();return {distance:s.distance,start:s.position,endpoints}
    },{bridgeEnds,layer:deck.id})
  }
  const sample = await page.evaluate(({ms,shuttle})=>window.measureResidentFrames(ms,shuttle), {ms:durationMs,shuttle:journey?.endpoints})
  if (journey) {
    const s=await page.evaluate(()=>brumeResident.read());journey.metres=s.distance-journey.distance;journey.finish=s.position
    Object.assign(journey,sample.walking)
    assert.ok(journey.metres>8 && journey.turns>0 && journey.visible===journey.checks && journey.inMotion>=journey.checks*.85 && !s.following,'Walking benchmark left the frame or stopped early')
  }
  assert.deepEqual(await page.evaluate(registration), before, 'Camera, light or room state moved during the benchmark')
  const reference = report.passes.find(p => p.site === stage.name)
  if (reference) assert.deepEqual(before, reference.registration, 'Performance pair has different framing, weather or quality')
  const rows = sample.rows
  assert.ok(rows.length >= 30, 'Insufficient presented frames')
  const entry = { band, site:stage.name, registration:before, journey, timer:sample.timer, disjoint:sample.disjoint,
    wallMs:sample.wallMs, intervalMs:distribution(rows.slice(1).map((r,i)=>r.ts-rows[i].ts)),
    submitMs:distribution(rows.map(r=>r.submitMs)), gpuMs:distribution(rows.map(r=>r.gpuMs)),
    calls:distribution(rows.map(r=>r.calls)), triangles:distribution(rows.map(r=>r.triangles)), memory:await memory(page,cdp) }
  report.passes.push(entry)
  await json(`frames-${band}-${stage.name}.json`, rows)
  console.log(`timing ${band}/${stage.name} interval ${entry.intervalMs.p50.toFixed(2)} / ${entry.intervalMs.p95.toFixed(2)} ms`)
}
const noiseFrames = new Map()
async function photograph(page, shot) {
  await mode(page, 'observe')
  const site = await location(page, shot, false)
  await settle(page, 250)
  // Leaving an occupied room eases the section back to its exterior over several real frames.
  await page.waitForFunction(inside=>brumeStudy.read().rooms.find(r=>r.name==='gaugehouse').cut===(inside?1:0),
    shot.site==='gaugehouse',{timeout:6000})
  const baseline = await page.evaluate(registration)
  const before = `${shot.name}-observe.png`, after = `${shot.name}-resident.png`
  const canvas = page.locator('canvas')
  await canvas.screenshot({path:join(out,before)})
  await settle(page, 90)
  noiseFrames.set(shot.name, await canvas.screenshot())
  await mode(page,'resident')
  await location(page, shot, true)
  await settle(page, 400)
  if (shot.action) {
    assert.ok(await page.evaluate(name=>brumeResident.play(name),shot.action), `Unavailable action ${shot.action}`)
    await page.waitForFunction(({action,at})=>{const s=brumeResident.read(); if (s.action!==action || s.actionTime<at) return false
      brumeStudy.set({residentPaused:true}); return true },shot,{timeout:7000})
  } else await page.evaluate(()=>brumeStudy.set({residentPaused:true}))
  await settle(page, 260)
  const check = await page.evaluate(registration)
  assert.deepEqual(check, baseline, `${shot.name} has unmatched lighting, composition, cutaway or render quality`)
  const actor = await page.evaluate(() => {
    const {position:[x,y,z],ground,paint,action,actionTime,actionWeight,facingX,facingZ} = brumeResident.read()
    const h = JSON.parse(document.getElementById('resident-rig.json').textContent).height
    return {position:[x,y,z],ground,paint,action,actionTime,actionWeight,facing:[facingX,facingZ],height:h,
      foot:brumeResident.screenPoint(x,y,z), head:brumeResident.screenPoint(x,y+h,z), shelter:brumeStudy.shelterAt(x,z)}
  })
  assert.ok(actor.paint?.frame>0, `${shot.name} has no painted pose`)
  assert.equal(actor.action, shot.action ?? 'idle')
  if (shot.site === 'gaugehouse') {
    assert.equal(actor.ground.room, 'gaugehouse')
    assert.ok(check.rooms.find(r=>r.name==='gaugehouse').cut >= .99, 'Occupied room is still roofed')
  }
  if (shot.site === 'stone-bridge') assert.equal(actor.ground.kind,'bridge')
  if (shot.site === 'riverSteps') assert.equal(actor.ground.layer,'river-steps')
  assert.ok(actor.foot.every((v,i)=>v>0 && v<[viewport.width,viewport.height][i]), 'Foot is out of frame')
  await canvas.screenshot({path:join(out,after)})
  const item = { ...shot, sitePoint:site, registration:check, actor, before, after }
  report.photos.push(item)
  console.log(`photo ${shot.name} ${actor.action} ${actor.paint.view} deg`)
}
async function prepareSquare(page) {
  await mode(page,'resident')
  const s = await location(page, {site:'square',offset:[-.1,.83,.25],span:6.5,hour:17.45,weather:'fair',moment:49,yaw:0}, true)
  await settle(page, 400)
  return s
}
async function controls(page, cdp) {
  await prepareSquare(page)
  await page.keyboard.press('Escape')
  const dormant = await page.evaluate(() => brumeResident.read())
  await page.keyboard.press('h'); await page.keyboard.press('ArrowRight')
  await settle(page, 180)
  assert.deepEqual(await page.evaluate(() => brumeResident.read().position), dormant.position)
  assert.equal(await page.evaluate(()=>brumeResident.read().visible),false)
  assert.equal(await page.evaluate(()=>brumeResident.play('wave')),false)
  await page.keyboard.press('r')
  assert.equal(await page.evaluate(()=>brumeResident.read().mode),'resident')
  assert.equal(await page.evaluate(()=>brumeResident.play('no-such-clip')),false)
  await page.keyboard.press('h')
  await page.waitForFunction(()=>{const s=brumeResident.read();return s.action==='wave'&&s.actionWeight>.99})
  await page.evaluate(()=>{
    window.actionTransition=[]
    function take(){const r=brumeResident.read();window.actionTransition.push([performance.now(),r.action,r.actionWeight,r.locomotion,r.speed]);if(window.actionTransition.length<100&&r.action!=='walk')requestAnimationFrame(take)}take()
  })
  await page.keyboard.down('ArrowLeft')
  await page.waitForFunction(()=>brumeResident.read().action==='walk',null,{timeout:3500})
  await page.keyboard.up('ArrowLeft')
  await page.waitForFunction(()=>brumeResident.read().action==='idle',null,{timeout:3000})
  const trace = await page.evaluate(()=>window.actionTransition)
  assert.ok(trace.some(row=>row[1]==='wave' && row[2]<1 && row[3]==='walk'), 'No overlap between fading wave and walking')
  const origin = await page.evaluate(()=>({target:brumeStudy.read().target,direction:brumeStudy.read().cameraDirection}))
  await page.mouse.move(450,375); await page.mouse.down(); await page.mouse.move(590,424,{steps:9}); await page.mouse.up()
  await settle(page, 550)
  const panned = await page.evaluate(()=>({following:brumeResident.read().following,target:brumeStudy.read().target,path:brumeResident.read().path}))
  assert.equal(panned.following,false); assert.equal(panned.path.length,0); assert.notDeepEqual(panned.target,origin.target)
  await page.keyboard.press('f'); assert.equal(await page.evaluate(()=>brumeResident.read().following),true)
  await page.keyboard.press('Escape')
  await settle(page, 900)
  const height = await page.evaluate(()=>brumeStudy.read().cameraHeight)
  await page.mouse.move(640,400); await page.mouse.wheel(0,155)
  await page.waitForFunction(span=>brumeStudy.read().cameraHeight>span+.3,height)
  const palm = await page.evaluate(()=>brumeStudy.read().cameraHeight)
  const touch = (type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  await touch('touchStart',[{x:575,y:396,id:1},{x:705,y:396,id:2}]);await touch('touchMove',[{x:520,y:396,id:1},{x:760,y:396,id:2}]);await touch('touchEnd',[])
  await page.waitForFunction(span=>brumeStudy.read().cameraHeight<span-.3,palm)
  await settle(page,450)
  assert.equal(await page.evaluate(()=>brumeResident.read().mode),'observe')
  const actualDirection = await page.evaluate(()=>brumeStudy.read().cameraDirection)
  assert.ok(Math.hypot(...actualDirection.map((v,i)=>v-origin.direction[i]))<1e-10)
  const visible = await page.evaluate(()=>({canvas:document.querySelectorAll('canvas').length, text:document.body.innerText.trim()}))
  assert.deepEqual(visible,{canvas:1,text:''})
  return { hiddenWhenObserving:true, hAndArrowsInObservation:'no movement', invalidClipRejected:true, keyboardWave:true,
    motionRestored:true,transition:trace,manualDragUncouples:true,fRestoresFollow:true,observeWheel:true,observePinch:true,actualDirection,visible }
}
async function filmWalk(page) {
  const center = await prepareSquare(page)
  const basename = 'first-resident-walk.webm'
  const downloaded = page.waitForEvent('download',{timeout:65000})
  // No jumps, diagnostic posing or camera cuts between recorder.start() and stop().
  const result = await page.evaluate(async center => {
    const r = brumeResident, canvas = document.querySelector('canvas'), frame = ()=>new Promise(requestAnimationFrame)
    const a = r.probe(center.x-1.48,center.z-.96), b = r.probe(center.x-.35,center.z+.33), c = r.probe(center.x-1.13,center.z+1.58)
    if (!a || !b || !c || !r.route(center,a) || !r.route(a,b) || !r.route(b,c)) throw Error('Recording path is obstructed')
    const stream = canvas.captureStream(30), mime = ['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(m=>MediaRecorder.isTypeSupported(m))
    if (!mime) throw Error('WebM encoder is unavailable')
    const chunks = [], recorder = new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:9000000})
    const done = new Promise((resolve,reject)=>{recorder.onstop=resolve;recorder.onerror=e=>reject(Error(e.error?.message??'Recorder failed'))})
    recorder.ondataavailable = e=>{if(e.data.size)chunks.push(e.data)}
    const trail = [], events = [], start=performance.now(), groundStart=r.read().position, initialDistance=r.read().distance
    const mark = label => { const s=r.read(); events.push({label,t:(performance.now()-start)/1000,foot:s.position,action:s.action}) }
    async function until(test, max=6000) {
      const since=performance.now()
      do {
        await frame();const s=r.read()
        if(s.art!=='ready')throw Error(s.artError||'Art disappeared')
        trail.push({t:(performance.now()-start)/1000,position:s.position,speed:s.speed,action:s.action,time:s.actionTime,weight:s.actionWeight,
          facing:[s.facingX,s.facingZ],paint:s.paint?.view,ground:s.ground.id,distance:s.distance})
        if(test(s,performance.now()-since))return
      }while(performance.now()-since<max)
      throw Error('Timed out in recording: '+events.at(-1)?.label)
    }
    function walkTo(point,run=false){if(!r.moveTo(point.x,point.z,{...point,run,follow:false}))throw Error('Move refused')}
    const arrived = p => s=>s.action==='idle' && !s.path.length && Math.hypot(s.position[0]-p.x,s.position[2]-p.z)<.035
    let end
    try {
      recorder.start(750);brumeStudy.set({still:false});mark('opening')
      await until((s,ms)=>ms>640);walkTo(a);mark('walk out');await until(arrived(a))
      await until((s,ms)=>ms>230);walkTo(b,true);mark('turn and run');await until(arrived(b));mark('stop')
      if(!r.play('look'))throw Error('Look refused');await until(s=>s.action==='look'&&s.actionTime>.85);mark('look')
      if(!r.play('wave'))throw Error('Wave refused');await until(s=>s.action==='wave'&&s.actionTime>1.12);mark('wave')
      walkTo(c);mark('wave into walk');await until(arrived(c));mark('feet settle')
      if(!r.play('curtsey'))throw Error('Curtsey refused');await until(s=>s.action==='curtsey'&&s.actionTime>1.05);mark('curtsey')
      await until(s=>s.action==='idle');await until((s,ms)=>ms>540);mark('closing');end=performance.now()
    } finally {
      if(recorder.state!=='inactive')recorder.stop()
      try {await done} finally {stream.getTracks().forEach(track=>track.stop());brumeStudy.set({still:true})}
    }
    const blob = new Blob(chunks,{type:mime}), link=document.createElement('a'), href=URL.createObjectURL(blob)
    link.href=href;link.download='first-resident-walk.webm';link.click();setTimeout(()=>URL.revokeObjectURL(href),5000)
    return {mime,bytes:blob.size,wallSeconds:(end-start)/1000,groundStart,walkedMetres:r.read().distance-initialDistance,events,trail,
      canvas:[canvas.width,canvas.height],path:[center,a,b,c]}
  }, center).catch(async error=>{ await page.close(); await downloaded.catch(()=>{}); throw error })
  const download = await downloaded;await download.saveAs(join(out,basename))
  assert.equal(await download.failure(),null)
  assert.ok(result.walkedMetres>3)
  const actions=new Set(result.trail.map(row=>row.action)), views = [...new Set(result.trail.map(row=>row.paint))]
  for(const semantic of ['idle','walk','run','look','wave','curtsey'])assert.ok(actions.has(semantic),`Missing ${semantic} in take`)
  assert.ok(views.length>=3,'Painted direction did not follow the turn')
  const {trail,...film}=result
  await json('walk-timeline.json',trail)
  return {...film,file:basename,sha256:hash(await readFile(join(out,basename))),views,samples:trail.length}
}
// Installed in the verification page after time measurements. Read the same two atlas weights
// the character fragment shader used and copy pixels from the just-presented WebGL canvas.
async function installPortraitReader(page) {
  await page.evaluate(async () => {
    const canvas = document.querySelector('canvas'), gl = canvas.getContext('webgl2')
    const rig = JSON.parse(document.getElementById('resident-rig.json').textContent)
    const seen = new Set(), originalUse = gl.useProgram, own = Object.hasOwn(gl,'useProgram')
    let program, slots
    try {
      gl.useProgram = function(p) {
        originalUse.call(this,p)
        if (!p || program || seen.has(p)) return
        seen.add(p)
        const loc = gl.getUniformLocation(p,'exprNextMix')
        if (loc) {
          program = p
          slots = [['expr','exprMix'],['exprNext','exprNextMix']].map(names => names.map(n=>gl.getUniformLocation(p,n)))
        }
      }
      for (let i=0; !program && i<50; i++) await new Promise(requestAnimationFrame)
    } finally { if (own) gl.useProgram=originalUse; else delete gl.useProgram }
    if (!program) throw Error('The face material was never drawn in the close shot')
    function weights() {
      const view = Object.values(rig.views).find(v=>v.angle===brumeResident.read().paint.view)
      const w = {neutral:1}
      for (const [offset,gain] of slots) {
        const mix = gl.getUniform(program,gain)
        if (mix<=0) continue
        const [u,v] = gl.getUniform(program,offset)
        const x=Math.round(u*rig.atlasSize[0]), y=Math.round(-v*rig.atlasSize[1])
        const entry=Object.entries(view.expressionOffsets).find(([,p])=>p[0]===x && p[1]===y)
        if (!entry) throw Error(`Unknown expression offset ${x},${y}`)
        w[entry[0]]=(w[entry[0]]??0)+mix; w.neutral-=mix
      }
      return w
    }
    function copy(width,height,above,reuse) {
      const result=reuse??document.createElement('canvas')
      if (!reuse) { result.width=width;result.height=height }
      let left=0,top=0
      if (above!==null) {
        const [x,y,z]=brumeResident.read().position, [cx,cy]=brumeResident.screenPoint(x,y+above,z)
        left=Math.round(cx-width/2);top=Math.round(cy-height/2)
      }
      result.getContext('2d').drawImage(canvas,left,top,width,height,0,0,width,height)
      return result
    }
    function strip(images,labels,columns=images.length) {
      const w=images[0].width,h=images[0].height, sheet=document.createElement('canvas')
      sheet.width=columns*w;sheet.height=Math.ceil(images.length/columns)*(h+27)
      const g=sheet.getContext('2d');g.fillStyle='#1b2226';g.fillRect(0,0,sheet.width,sheet.height)
      g.fillStyle='#e4e9e8';g.font='13px sans-serif'
      images.forEach((image,i)=>{ const x=i%columns*w,y=Math.floor(i/columns)*(h+27);g.drawImage(image,x,y);g.fillText(labels[i],x+5,y+h+18) })
      return sheet.toDataURL().split(',')[1]
    }
    window.portraitReader={weights,copy,strip}
  })
}
async function blinkStudy(page) {
  await mode(page,'resident'); await location(page,closeSquare,true); await settle(page,450)
  await installPortraitReader(page)
  const registrationBefore=await page.evaluate(registration)
  const result=await page.evaluate(async()=>{
    const {copy,weights,strip}=window.portraitReader, frame=()=>new Promise(requestAnimationFrame)
    const start=performance.now(), collected=[]
    let pre,active=false
    while (performance.now()-start<14500) {
      const ts=await frame(), w=weights(), closure=(w.closed??0)+.55*(w.sleepy??0)
      const state=brumeResident.read()
      if (state.action!=='idle' || state.paint.view!==0) throw Error('The idle blink camera lost its front view')
      if (!active && w.neutral>=.99995) { pre={ts,w,closure,image:copy(160,160,.93,pre?.image)};continue }
      if (!pre) continue
      if (!active) {active=true;collected.push(pre)}
      collected.push({ts,w,closure,image:copy(160,160,.93)})
      if (w.neutral<.99995) continue
      const peak=collected.findIndex(f=>(f.w.closed??0)>.999), end=collected.length-1
      const half=list=>list.filter(f=>f.closure>.30 && f.closure<.70).sort((a,b)=>Math.abs(a.closure-.5)-Math.abs(b.closure-.5))[0]
      const closing=half(collected.slice(1,peak)), opening=half(collected.slice(peak+1,end))
      if (peak<1 || !closing || !opening) { collected.length=0;pre=null;active=false;continue }
      const chosen=[collected[0],closing,collected[peak],opening,collected[end]], names=['open','closing','closed','opening','open again']
      const dt=f=>Math.round((f.ts-collected[0].ts)*100)/100
      const labels=chosen.map((f,i)=>`${names[i]}  ${Math.round(dt(f))} ms`)
      return {selected:chosen.map((f,i)=>({phase:names[i],ms:dt(f),shaderWeights:f.w})),
        sequence:collected.map(f=>({ms:dt(f),shaderWeights:f.w})),
        sourceKeys:JSON.parse(document.getElementById('resident-motions.json').textContent).frames.blink,
        png:strip(chosen.map(f=>f.image),labels),all:strip(collected.map(f=>f.image),collected.map(f=>`${Math.round(dt(f))} ms`),7)}
    }
    throw Error('No complete idle blink with both intermediate phases and full closure was captured')
  })
  assert.deepEqual(await page.evaluate(registration),registrationBefore)
  const {png,all,...timing}=result
  await writeFile(join(out,'blink-in-square.png'),Buffer.from(png,'base64'))
  await writeFile(join(out,'blink-every-frame.png'),Buffer.from(all,'base64'))
  return {...timing,registration:registrationBefore}
}
async function closeActionStudy(page) {
  await location(page,closeSquare,true); await settle(page,300)
  const base=await page.evaluate(registration)
  const take=await page.evaluate(async()=>{
    const r=brumeResident, {weights,copy,strip}=window.portraitReader
    const canvas=document.querySelector('canvas'), film=beginResidentFilm()
    const foot=r.read().position,start=film.start,wave=[],expressions=[],marks=[],plates={}
    const elapsed=()=>(performance.now()-start)/1000
    async function until(test) {
      const from=performance.now()
      do {await new Promise(requestAnimationFrame);const s=r.read()
        if(s.art!=='ready' || s.paint?.view!==0 || s.position.some((p,i)=>p!==foot[i]))throw Error('The stationary portrait changed position or view')
        if(test(s)) return s
      } while(performance.now()-from<5500)
      throw Error('Close portrait pose missing: '+JSON.stringify([r.read().action,r.read().actionTime,weights()]))
    }
    function mark(label,s,stacks=[],plate) {
      const m={label,t:elapsed(),action:s.action,seconds:s.actionTime,weight:s.actionWeight,shaderWeights:weights()};marks.push(m)
      for(const stack of stacks){const face=stack===expressions;stack.push({image:face?copy(160,160,.93):copy(242,246,.72),label})}
      if(plate) plates[plate]=copy(canvas.width,canvas.height,null)
    }
    function play(name){if(!r.play(name))throw Error(`${name} was refused`)}
    let encoded
    try {
      mark('rest',await until(s=>s.action==='idle' && weights().neutral>.999),[wave,expressions],'rest')
      const opening=elapsed();await until(()=>elapsed()-opening>.35)
      play('wave')
      for(const [label,seconds] of [['lifting',.43],['wave',.99],['second beat',1.44],['lowering',2.22]]) {
        const s=await until(s=>s.action==='wave' && s.actionTime>=seconds && (label!=='wave' || weights().smile>.95))
        mark(label,s,label==='wave'?[wave,expressions]:[wave],label==='wave'?'wave':null)
      }
      mark('at rest',await until(s=>s.action==='idle' && weights().neutral>.999),[wave])
      for(const [action,expression,seconds] of [['listen','wonder',.91],['drowse','sleepy',1.18],['stretch','closed',1.67],['look','neutral',.72]]) {
        play(action)
        mark(`${action} / ${expression}`,await until(s=>s.action===action && s.actionTime>=seconds && weights()[expression]>.95),[expressions])
      }
      const closing=elapsed();await until(()=>elapsed()-closing>.35)
    } finally {encoded=await film.stop()}
    return {...encoded,marks,foot,rest:plates.rest.toDataURL().split(',')[1],raised:plates.wave.toDataURL().split(',')[1],
      poses:strip(wave.map(p=>p.image),wave.map(p=>p.label),3),faces:strip(expressions.map(p=>p.image),expressions.map(p=>p.label))}
  })
  assert.deepEqual(await page.evaluate(registration),base,'Close portrait camera or light moved')
  const {data,rest,raised,poses,faces,...result}=take
  const files={data:'square-wave-expressions.webm',rest:'square-close-idle.png',raised:'square-close-wave.png',poses:'wave-at-native-scale.png',faces:'expression-changes.png'}
  for (const [key,bytes] of Object.entries({data,rest,raised,poses,faces})) await writeFile(join(out,files[key]),Buffer.from(bytes,'base64'))
  return {...result,files,registration:base}
}
async function touchEntry(context) {
  const page=await context.newPage(), cdp=await context.newCDPSession(page)
  const dispatch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  const pair=[{id:1,x:574,y:400},{id:2,x:706,y:400}], spread=[{id:1,x:539,y:400},{id:2,x:741,y:400}]
  try {
    await page.goto(url(''))
    await page.waitForFunction(()=>performance.getEntriesByName('brumere:first-frame').length>0,null,{timeout:120000})
    const start=await page.evaluate(()=>({state:brumeResident.read(),study:typeof brumeStudy,search:location.search}))
    assert.equal(start.state.mode,'observe');assert.equal(start.state.art,'unloaded');assert.equal(start.study,'undefined');assert.equal(start.search,'')
    await page.evaluate(()=>{
      const log=window.touchEntryEvents=[], canvas=document.querySelector('canvas');let mode=brumeResident.read().mode
      for(const name of ['pointerdown','pointerup','pointercancel'])canvas.addEventListener(name,e=>{
        if(e.pointerType==='touch')log.push({event:name,t:performance.now(),id:e.pointerId,trusted:e.isTrusted})
      },true)
      function frame(){const s=brumeResident.read();if(s.mode!==mode){mode=s.mode;log.push({event:mode,t:performance.now(),art:s.art})}requestAnimationFrame(frame)}frame()
    })
    await page.evaluate(()=>{window.touchFilm=beginResidentFilm();window.touchFilmMarks=[]})
    const mark=label=>page.evaluate(label=>window.touchFilmMarks.push({label,t:(performance.now()-window.touchFilm.start)/1000}),label)
    await mark('opening')
    await dispatch('touchStart',pair);await settle(page,540);await dispatch('touchEnd',[]);await settle(page,800)
    assert.equal(await page.evaluate(()=>brumeResident.read().mode),'observe')
    await mark('short hold released');await dispatch('touchStart',pair);await dispatch('touchMove',spread);await mark('pinch');await settle(page,850);await dispatch('touchEnd',[])
    assert.equal(await page.evaluate(()=>brumeResident.read().mode),'observe')
    async function hold(target) {
      const time=await page.evaluate(()=>performance.now())
      await dispatch('touchStart',pair)
      try {
        await page.waitForFunction(({target,time})=>window.touchEntryEvents.some(e=>e.event===target && e.t>=time),{target,time},{timeout:15000})
        await settle(page,800)
        const r=await page.evaluate(({target,time})=>{const events=window.touchEntryEvents.filter(e=>e.t>=time),switches=events.filter(e=>['observe','resident'].includes(e.event)),downs=events.filter(e=>e.event==='pointerdown')
          return {down:downs.length,trusted:downs.every(v=>v.trusted),switches:switches.length,delayMs:switches[0]?.t-downs.at(-1)?.t,mode:brumeResident.read().mode,path:brumeResident.read().path?.length??0}
        },{target,time})
        assert.equal(r.down,2);assert.equal(r.trusted,true);assert.equal(r.switches,1);assert.ok(r.delayMs>=700);assert.equal(r.mode,target);assert.equal(r.path,0)
        return r
      } finally {await dispatch('touchEnd',[])}
    }
    const entered=await hold('resident')
    await page.waitForFunction(()=>['ready','error'].includes(brumeResident.read().art),null,{timeout:30000})
    assert.equal(await page.evaluate(()=>brumeResident.read().visible),true)
    await mark('resident visible')
    await settle(page,450)
    assert.equal(await page.evaluate(()=>brumeResident.read().distance),0,'The release of the entry gesture produced a walk')
    await page.touchscreen.tap(678,449)
    await page.waitForFunction(()=>brumeResident.read().distance>.1,null,{timeout:5000});await mark('tap to walk')
    await page.waitForFunction(()=>{const s=brumeResident.read();return !s.path.length && s.speed<.01})
    const walked=await page.evaluate(()=>brumeResident.read().distance)
    const left=await hold('observe');await mark('back to observe');await settle(page,480)
    const end=await page.evaluate(()=>{const s=brumeResident.read();return {mode:s.mode,visible:s.visible,path:s.path.length,distance:s.distance,canvas:document.querySelectorAll('canvas').length,text:document.body.innerText.trim(),events:window.touchEntryEvents}})
    assert.equal(end.visible,false);assert.equal(end.mode,'observe');assert.equal(end.distance,walked);assert.equal(end.text,'');assert.equal(end.canvas,1)
    const {data,...film}=await page.evaluate(()=>window.touchFilm.stop())
    film.file='touch-entry-walk-exit.webm';film.markers=await page.evaluate(()=>window.touchFilmMarks)
    await writeFile(join(out,film.file),Buffer.from(data,'base64'))
    return {freshPage:true,initial:start,shortHoldCancelled:true,movingPinchHeldPastDeadline:true,entered,left,walked,end,film}
  } finally {await page.close()}
}
async function touchCombinations(page,cdp) {
  await prepareSquare(page)
  const target=await page.evaluate(()=>{const p=brumeResident.destinations().square,n=brumeResident.probe(p.x+.72,p.z+.48);return brumeResident.screenPoint(n.x,n.y,n.z)})
  const start=await page.evaluate(()=>brumeResident.read().distance)
  await page.touchscreen.tap(...target)
  await page.waitForFunction(d=>brumeResident.read().distance>d+.15,start)
  await page.waitForFunction(()=>{const s=brumeResident.read();return !s.path.length && s.speed<.002})
  const walked=await page.evaluate(()=>brumeResident.read().distance)
  await settle(page,400)
  const before=await page.evaluate(()=>brumeStudy.read().cameraHeight)
  await page.touchscreen.tap(640,400);await page.touchscreen.tap(640,400)
  await page.waitForFunction(span=>Math.abs(brumeStudy.read().cameraHeight-span)>.5,before)
  await settle(page,680)
  const after=await page.evaluate(()=>({mode:brumeResident.read().mode,path:brumeResident.read().path.length,distance:brumeResident.read().distance,height:brumeStudy.read().cameraHeight}))
  assert.equal(after.mode,'resident');assert.equal(after.path,0);assert.equal(after.distance,walked)
  const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  const spread=[{x:525,y:394,id:1},{x:753,y:394,id:2}]
  await touch('touchStart',[{x:575,y:394,id:1},{x:703,y:394,id:2}]);await touch('touchMove',spread);await settle(page,850);await touch('touchEnd',[])
  const pinch=await page.evaluate(()=>({mode:brumeResident.read().mode,height:brumeStudy.read().cameraHeight,distance:brumeResident.read().distance,path:brumeResident.read().path.length}))
  assert.equal(pinch.mode,'resident');assert.equal(pinch.distance,walked);assert.ok(pinch.height<after.height-.35);assert.equal(pinch.path,0)
  await mode(page,'observe');await settle(page,450)
  const a=await page.evaluate(()=>brumeStudy.read().target)
  await touch('touchStart',[{x:548,y:365,id:1}]);await touch('touchMove',[{x:625,y:380,id:1}]);await touch('touchEnd',[]);await settle(page,650)
  const b=await page.evaluate(()=>brumeStudy.read().target)
  assert.ok(Math.hypot(...a.map((v,i)=>v-b[i]))>.1)
  const empty=await page.evaluate(()=>({visible:brumeResident.read().visible,path:brumeResident.read().path.length,distance:brumeResident.read().distance}))
  await page.touchscreen.tap(515,350); await settle(page,470)
  assert.deepEqual(await page.evaluate(()=>({visible:brumeResident.read().visible,path:brumeResident.read().path.length,distance:brumeResident.read().distance})),empty)
  return {singleWalkMetres:walked-start,doubleTap:{before,after:after.height,walkedMetres:after.distance-walked},pinch,observePanMetres:Math.hypot(...a.map((v,i)=>v-b[i])),observeSingleStaysHidden:true}
}
async function activation(context) {
  const result={}
  for(const [name,option] of [['navigation','&residentArt=0'],['complete','']]){
    const page=await context.newPage(),cdp=await context.newCDPSession(page)
    try {
      await page.goto(url('study=1&view=square&still=1&hour=13.3&weather=fair&moment=31'+option))
      await page.waitForFunction(()=>window.brumeStudy?.read().ready,null,{timeout:120000})
      const before=await memory(page,cdp)
      const latency=await page.evaluate(async()=>{
        const frame=()=>new Promise(requestAnimationFrame), firstFrame=await frame(), start=performance.now(), samples=[]
        let last=firstFrame, modeAt, paintAt, lastCount=brumeStudy.read().frame
        const enabled=brumeResident.setMode('resident',{follow:false}).then(success=>{modeAt=performance.now()-start;return success})
        while(performance.now()-start<20000){
          const now=await frame(), frameCount=brumeStudy.read().frame
          if (frameCount===lastCount) continue
          const at=performance.now()-start, s=brumeResident.read()
          samples.push({at,interval:now-last,frame:frameCount,art:s.art,mode:s.mode});last=now;lastCount=frameCount
          if(s.art==='error')throw Error(s.artError)
          if(paintAt===undefined && (s.art==='disabled' || (s.visible && s.paint?.frame>0)))paintAt=at
          if(paintAt!==undefined && at>paintAt+150)break
        }
        if(!await enabled || !Number.isFinite(paintAt))throw Error('Cold activation never rendered a complete frame')
        return {modeAt,firstReadyFrameMs:paintAt,samples,schedulerYield:typeof globalThis.scheduler?.yield==='function'}
      })
      const pre=latency.samples.filter(f=>f.at<latency.modeAt), throughFirstFrame=latency.samples.filter(f=>f.at<=latency.firstReadyFrameMs)
      assert.ok(pre.length>1,'Town stopped rendering during navigation initialization')
      const after=await memory(page,cdp), s=await page.evaluate(()=>brumeResident.read())
      assert.equal(s.art,name==='complete'?'ready':'disabled')
      assert.ok(s.survey.longestSliceMs>0 && s.survey.pauses>0,'The package did not measure cooperative navigation work')
      result[name]={before,after,survey:s.survey,art:s.art,latency:{...latency,framesDuringNavigation:pre.length,
        gapsDuringNavigationMs:distribution(pre.map(f=>f.interval)),gapsThroughFirstFrameMs:distribution(throughFirstFrame.map(f=>f.interval))},
        usedHeapDeltaBytes:after.usedSize-before.usedSize,backingDeltaBytes:after.backingStorageSize-before.backingStorageSize}
    } finally {await page.close()}
  }
  return result
}
async function cancelColdEntry(context) {
  const page=await context.newPage()
  try {
    await page.goto(url('study=1&still=1&view=square'))
    await page.waitForFunction(()=>window.brumeStudy?.read().ready,null,{timeout:120000})
    // This fresh page is outside the timing samples. Let the real first scheduling turn finish,
    // then hold that continuation until the trusted Escape event has gone through the normal handler.
    await page.evaluate(()=>{
      const host=globalThis.scheduler, original=host?.yield
      if(typeof original!=='function')throw Error('Native scheduler.yield unavailable for the cancellation gate')
      const descriptor=Object.getOwnPropertyDescriptor(host,'yield')
      const marks=window.cancelMarks={armedAt:performance.now(),nativeReturned:null}
      let release
      const gate=new Promise(open=>{release=open})
      const restore=()=>{if(descriptor)Object.defineProperty(host,'yield',descriptor);else delete host.yield}
      Object.defineProperty(host,'yield',{configurable:true,writable:true,value:function(...args){
        restore();marks.nativeCalled=performance.now()
        return original.apply(this,args).then(async value=>{marks.nativeReturned=performance.now();await gate;marks.continued=performance.now();return value})
      }})
      window.releaseCancelGate=()=>{restore();release()}
      window.addEventListener('keydown',e=>{
        if(e.code==='KeyR' && marks.firstR===undefined)marks.firstR={at:performance.now(),trusted:e.isTrusted}
        if(e.code==='Escape')marks.escape={at:performance.now(),trusted:e.isTrusted,state:brumeResident.read()}
      },true)
    })
    try {
      await page.keyboard.press('r')
      await page.waitForFunction(()=>window.cancelMarks.nativeReturned!==null,null,{timeout:6000})
      await page.keyboard.press('Escape')
      const m=await page.evaluate(()=>window.cancelMarks)
      assert.ok(m.firstR.trusted && m.escape.trusted && m.firstR.at<=m.nativeCalled && m.nativeCalled<=m.nativeReturned && m.nativeReturned<=m.escape.at)
      assert.equal(m.escape.state.art,'unloaded');assert.equal(m.escape.state.mode,'observe');assert.equal(m.continued,undefined)
    } finally {await page.evaluate(()=>window.releaseCancelGate())}
    await page.waitForFunction(()=>brumeResident.read().survey?.pauses>0,null,{timeout:30000})
    await settle(page,350)
    const cancelled=await page.evaluate(()=>brumeResident.read())
    assert.equal(cancelled.mode,'observe');assert.equal(cancelled.visible,false);assert.equal(cancelled.distance,0)
    await page.keyboard.press('r');await page.waitForFunction(()=>brumeResident.read().paint?.frame>0)
    const retry=await page.evaluate(()=>brumeResident.read()),gate=await page.evaluate(()=>window.cancelMarks)
    assert.ok(gate.continued>=gate.escape.at);assert.equal(retry.mode,'resident');assert.equal(retry.art,'ready')
    return {gate,heldMs:gate.continued-gate.nativeReturned,cancelled:cancelled.mode,visibleAfterCancel:cancelled.visible,
      distanceAfterCancel:cancelled.distance,retry:retry.mode,artAfterRetry:retry.art,survey:cancelled.survey,
      timingScope:'Only the first native yield continuation in this fresh cancellation test was held. All performance samples used the original scheduler.'}
  } finally {await page.close()}
}
async function memoryCycles(page, cdp) {
  await prepareSquare(page)
  const rotate = async () => page.evaluate(async()=>{for(let i=0;i<8;i++){
    const yaw=i*Math.PI/4; if(!brumeResident.face(Math.sin(yaw),Math.cos(yaw)))throw Error('Facing refused during warmup')
    await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame)
  }})
  await rotate();await mode(page,'observe');await settle(page)
  const checkpoints = [{cycle:0,...await memory(page,cdp)}], start = Date.now()
  for(let i=1;i<=8;i++){
    await mode(page,'resident'); await rotate()
    assert.ok(await page.evaluate(()=>brumeResident.play('listen')))
    await settle(page,2450); await mode(page,'observe'); await settle(page,260)
    if(i%2===0) checkpoints.push({cycle:i,...await memory(page,cdp)})
  }
  const last=checkpoints.at(-1), first=checkpoints[0]
  if(Object.keys(first.renderer).some(k=>first.renderer[k]!==last.renderer[k]))report.issues.push('Renderer allocations changed after eight warmed observation/character cycles')
  return {elapsedSeconds:(Date.now()-start)/1000,checkpoints,usedHeapDeltaBytes:last.usedSize-first.usedSize,
    detail:'Same square lens and end mode at every checkpoint. Eight directions prewarmed; browser GC outside timed samples. GPU allocations are counts, not VRAM bytes.'}
}
async function reviewPhotos(page) {
  await page.evaluate(() => {
    window.bitmap = async text => createImageBitmap(new Blob([Uint8Array.from(atob(text),v=>v.charCodeAt(0))],{type:'image/png'}))
    window.sheet = (w,h,n) => {const c=document.createElement('canvas');c.width=w*3;c.height=(h+29)*Math.ceil(n/3);const g=c.getContext('2d');g.fillStyle='#1b2226';g.fillRect(0,0,c.width,c.height);return c}
  })
  await page.evaluate(n=>{window.views=sheet(440,275,n);window.details=sheet(360,260,n)},report.photos.length)
  for(const [i,item] of report.photos.entries()){
    const [before,after]=await Promise.all([readFile(join(out,item.before)),readFile(join(out,item.after))])
    const data = [before,noiseFrames.get(item.name),after].map(b=>b.toString('base64'));noiseFrames.delete(item.name)
    item.pixels = await page.evaluate(async ({data,actor,name,i}) => {
      const [bg,repeat,take]=await Promise.all(data.map(bitmap)),w=take.width,h=take.height
      const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
      const ctx=canvas.getContext('2d',{willReadFrequently:true})
      const read=image=>{ctx.drawImage(image,0,0);return ctx.getImageData(0,0,w,h).data}
      const a=read(bg),b=read(repeat),c=read(take),[x,y]=actor.foot,size=Math.max(7,y-actor.head[1])
      let changed=0,bodyPixels=0,controlChanges=0,bodyControl=0, x0=w,y0=h,x1=-1,y1=-1
      for(let py=0;py<h;py++)for(let px=0;px<w;px++){
        const p=(py*w+px)*4, rd=Math.max(Math.abs(a[p]-b[p]),Math.abs(a[p+1]-b[p+1]),Math.abs(a[p+2]-b[p+2]))
        const delta=Math.max(Math.abs(b[p]-c[p]),Math.abs(b[p+1]-c[p+1]),Math.abs(b[p+2]-c[p+2]))
        const body=Math.abs(px-x)<size*.82 && py>y-size*1.19 && py<y-size*.18
        if(rd>10){controlChanges++;if(body)bodyControl++}
        if(delta<=Math.max(10,rd+3))continue
        changed++
        if(body){bodyPixels++; x0=Math.min(x0,px);x1=Math.max(x1,px);y0=Math.min(y0,py);y1=Math.max(y1,py)}
      }
      function add(sheet,w,h,detail){
        const g=sheet.getContext('2d'),left=i%3*w,top=Math.floor(i/3)*(h+29)
        if(detail)g.drawImage(take,Math.max(0,Math.min(take.width-w,x-w/2)),Math.max(0,Math.min(take.height-h,y-h/2-size*.48)),w,h,left,top,w,h)
        else g.drawImage(take,left,top,w,h)
        g.fillStyle='#e4e9e8';g.font='15px sans-serif';g.fillText(name,left+8,top+h+20)
      }
      add(views,440,275,false);add(details,360,260,true)
      for(const image of [bg,repeat,take])image.close()
      return {changed,bodyPixels,controlChanges,bodyControl,bodyBounds:bodyPixels?[x0,y0,x1,y1]:null,expectedFootToHeadPx:size,
        threshold:'max RGB channel > 10 and > control variation + 3, torso region excludes the ground'}
    },{data,actor:item.actor,name:item.name,i})
    if(item.pixels.bodyPixels<Math.max(6,item.pixels.expectedFootToHeadPx**2*.025))report.issues.push(`Little visible character paint in ${item.name} (${item.pixels.bodyPixels} changed upper-body pixels)`)
    item.sha256={observe:hash(before),resident:hash(after)}
  }
  const sheets=await page.evaluate(()=>[views,details].map(c=>c.toDataURL('image/jpeg',.92).split(',')[1]))
  for(const [i,n] of ['town-portraits.jpg','portrait-details-at-native-scale.jpg'].entries())await writeFile(join(out,n),Buffer.from(sheets[i],'base64'))
}
async function decodeFilm(page,film) {
  const data=(await readFile(join(out,film.file))).toString('base64')
  const markers=film.events.filter(e=>['opening','turn and run','stop','look','wave','curtsey'].includes(e.label)).map(e=>({...e,t:e.t+(e.label==='turn and run'?.22:.02)}))
  const decoded=await page.evaluate(async ({data,marks})=>{
    const video=document.createElement('video');video.muted=true;video.playsInline=true;document.body.append(video)
    const href=URL.createObjectURL(new Blob([Uint8Array.from(atob(data),s=>s.charCodeAt(0))],{type:'video/webm'}))
    const sheet=document.createElement('canvas');sheet.width=3*400;sheet.height=2*278
    const g=sheet.getContext('2d');g.fillStyle='#1b2226';g.fillRect(0,0,sheet.width,sheet.height)
    let index=0, callbacks=0,lastMediaTime=0
    const paint=(now,info)=>{
      callbacks++;lastMediaTime=info.mediaTime
      while(index<marks.length && info.mediaTime>=marks[index].t){
        const x=(index%3)*400,y=Math.floor(index/3)*278
        g.drawImage(video,x,y,400,250);g.fillStyle='#e4e9e8';g.font='15px sans-serif';g.fillText(marks[index].label+'  '+info.mediaTime.toFixed(2)+' s',x+8,y+270);index++
      }
      if(!video.ended)video.requestVideoFrameCallback(paint)
    }
    let timeout
    const end=new Promise((resolve,reject)=>{video.onended=resolve;video.onerror=()=>reject(Error(video.error?.message));timeout=setTimeout(()=>reject(Error('Decode timed out')),45000)})
    try {
      video.src=href;video.requestVideoFrameCallback(paint);await video.play();await end
      const q=video.getVideoPlaybackQuality()
      return {width:video.videoWidth,height:video.videoHeight,decodedFrames:q.totalVideoFrames,droppedOnReplay:q.droppedVideoFrames,
        ended:video.ended,seconds:video.currentTime,lastMediaTime,callbacks,decodedMarkers:index,sheet:sheet.toDataURL('image/jpeg',.92).split(',')[1]}
    } finally {clearTimeout(timeout);video.remove();URL.revokeObjectURL(href)}
  },{data,marks:film.markers??markers})
  const {sheet,...results}=decoded
  await writeFile(join(out,film.sheet??'walk-filmstrip.jpg'),Buffer.from(sheet,'base64'))
  assert.equal(results.ended,true);assert.deepEqual([results.width,results.height],[1280,800]);assert.equal(results.decodedMarkers,6)
  assert.ok(Math.abs(results.seconds-film.wallSeconds)<.9 && results.decodedFrames>film.wallSeconds*12,'Incomplete video stream')
  return results
}

async function restoreCapturePass() {
  assert.ok(expectedSHA,'--finish requires the complete package SHA')
  const saved=JSON.parse(await readFile(join(out,'report.json'),'utf8'))
  assert.equal(saved.build?.sha256,expectedSHA)
  assert.ok(saved.activation?.complete && saved.film && saved.closeActions?.files && saved.touchEntry?.film)
  assert.deepEqual(saved.photos.map(p=>p.name),exposures.map(p=>p.name))
  assert.equal(saved.passes.length,benches.length*5)
  for(const pass of saved.passes){
    const rows=JSON.parse(await readFile(join(out,`frames-${pass.band}-${pass.site}.json`),'utf8'))
    assert.equal(rows.length-1,pass.intervalMs.count)
  }
  await mkdir(join(out,'diagnostics'),{recursive:true})
  if (!existsSync(join(out,'diagnostics','initial-run.json'))) await json('diagnostics/initial-run.json',saved)
  Object.assign(report,saved,{passed:false,resumedAt:stamp()})
  report.previousFailure=saved.failure??saved.previousFailure;delete report.failure
}
async function reacquireNoise(page) {
  await mode(page,'resident');await mode(page,'observe')
  for (const shot of report.photos) {
    await location(page,shot,false)
    await page.waitForFunction(inside=>brumeStudy.read().rooms.find(r=>r.name==='gaugehouse').cut===(inside?1:0),shot.site==='gaugehouse',{timeout:6000})
    await settle(page,290)
    assert.deepEqual(await page.evaluate(registration),shot.registration,`Control retake differs from the original ${shot.name} camera or light`)
    noiseFrames.set(shot.name,await page.locator('canvas').screenshot())
  }
  report.noiseControls='Repeated in a fresh offline page of the same SHA after the cancellation harness was corrected. Registered cameras, climate, cutaway and quality were checked against each original take.'
}

let browser
try {
  await mkdir(out,{recursive:true})
  if(finishOnly) await restoreCapturePass()
  const build=await stat(html), art=await stat(join(root,'src/resident-art.js'))
  for(const file of ['src/main.js','src/resident-world.js','src/resident-world-navigation.js','src/resident-world-survey.js','src/resident-world-sites.js','src/camera.js','src/resident-art.js','tools/build.mjs'])
    if (!expectedSHA) assert.ok((await stat(join(root,file))).mtimeMs<=build.mtimeMs,`${file} changed after this bundle; run npm run build`)
  report.build={file:html,bytes:build.size,sha256:hash(await readFile(html)),built:build.mtime.toISOString(),artModified:art.mtime.toISOString()}
  if (expectedSHA) assert.equal(report.build.sha256, expectedSHA, 'Requested SHA-256 differs from dist/index.html')
  browser=await chromium.launch({executablePath:chrome,headless:true,args:['--force_high_performance_gpu','--ignore-gpu-blocklist',
    '--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--enable-webgl-draft-extensions']})
  report.browser=browser.version()
  const system=await browser.newBrowserCDPSession(), gpu=(await system.send('SystemInfo.getInfo')).gpu
  report.adapters=gpu.devices.map(({vendorString,deviceString,driverVersion})=>({vendorString,deviceString,driverVersion}));await system.detach()
  const context=await browser.newContext({viewport,deviceScaleFactor:1,offline:true,hasTouch:true,acceptDownloads:true})
  await context.addInitScript(installFrameMeter)
  await context.addInitScript(installVideoRecorder)
  context.on('request',req=>{if(/^https?:/i.test(req.url()))report.remoteRequests.push(req.url())})
  const page=await context.newPage()
  page.on('console',m=>{if(m.type()==='error'){report.consoleErrors.push(m.text());console.error(m.text().slice(0,1500))}})
  page.on('pageerror',e=>report.consoleErrors.push(String(e)))
  const cdp=await context.newCDPSession(page)
  await page.goto(url('study=1&still=1&view=square&hour=13.3&weather=fair&moment=31'))
  await page.waitForFunction(()=>window.brumeStudy?.read().ready,null,{timeout:120000})
  assert.equal(await page.evaluate(()=>brumeResident.read().art),'unloaded')
  report.assets = await page.evaluate(() => [...document.querySelectorAll('script[id^=resident-]')].map(e=>[e.id.slice(9),e.textContent]))
    .then(async files => {
      const hashes = {}, rig = JSON.parse(files.find(([name])=>name==='rig.json')[1])
      assert.deepEqual(files.map(([name])=>name).sort(), ['rig.json',rig.motions,rig.texture,rig.mesh].sort())
      report.workingTreeAssetDifferences = []
      for (const [name, embedded] of files) {
        const isJSON = name.endsWith('.json')
        const bytes = Buffer.from(embedded, isJSON ? 'utf8' : 'base64')
        hashes[name] = hash(bytes)
        const source = await readFile(join(root,'assets/lythomere/collection/characters/whale-maid/runtime',name))
        const same = isJSON ? isDeepStrictEqual(JSON.parse(embedded),JSON.parse(source)) : bytes.equals(source)
        if (!same) report.workingTreeAssetDifferences.push({name,embedded:hashes[name],workingTree:hash(source)})
      }
      if (!expectedSHA) assert.deepEqual(report.workingTreeAssetDifferences,[],'Working tree and unpinned package differ')
      return hashes
    })
  report.renderer=await page.evaluate(()=>{const gl=document.querySelector('canvas').getContext('webgl2'),info=gl.getExtension('WEBGL_debug_renderer_info')
    return {name:info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):null,webgl:gl.getParameter(gl.VERSION),quality:brumeStudy.read().quality,size:brumeStudy.read().size}})
  assert.ok(report.renderer.name && !/swiftshader|llvmpipe|software|basic render|warp\b/i.test(report.renderer.name),'A physical GPU is required for this comparison')
  assert.deepEqual(report.renderer.size,[1280,800]);console.log(report.renderer.name)
  if(finishOnly){
    await reacquireNoise(page);await page.close()
  } else {
  for(const s of benches)await benchmark(page,cdp,'observe-cold',s)
  await page.keyboard.press('r')
  await page.waitForFunction(()=>['ready','error'].includes(brumeResident.read().art),null,{timeout:60000})
  assert.equal(await page.evaluate(()=>brumeResident.read().art),'ready')
  report.coldObservationKeyR=true
  report.actions=await page.evaluate(()=>brumeResident.actions())
  for(const shot of exposures)await photograph(page,shot)
  for(const [band,order] of [['resident-1',benches],['resident-walking',benches],['resident-2',[...benches].reverse()]])for(const s of order)await benchmark(page,cdp,band,s)
  await mode(page,'observe');for(const s of [...benches].reverse())await benchmark(page,cdp,'observe-returned',s)
  report.controls=await controls(page,cdp);report.touchCombinations=await touchCombinations(page,cdp);console.log('mouse, keyboard and touch controls verified')
  report.blink=await blinkStudy(page);console.log('full eyelid sequence photographed')
  report.closeActions=await closeActionStudy(page);console.log('fixed-lens wave and expression changes recorded')
  report.film=await filmWalk(page);console.log(`recorded ${report.film.file}: ${report.film.wallSeconds.toFixed(2)} s`)
  report.memoryCycles=await memoryCycles(page,cdp)
  await page.goto(url('resident=1'))
  await page.waitForFunction(()=>['ready','error'].includes(window.brumeResident?.read().art),null,{timeout:120000})
  report.production=await page.evaluate(()=>({art:brumeResident.read().art,mode:brumeResident.read().mode,study:typeof window.brumeStudy,
    hiddenHooks:[typeof brumeResident.place,typeof brumeResident.face],canvas:document.querySelectorAll('canvas').length,text:document.body.innerText.trim()}))
  assert.deepEqual(report.production,{art:'ready',mode:'resident',study:'undefined',hiddenHooks:['undefined','undefined'],canvas:1,text:''})
  await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>brumeResident.read().visible),false)
  await page.close()
  report.touchEntry=await touchEntry(context);console.log('cold production touch entry and exit verified')
  report.activation=await activation(context)
  }
  report.cancelColdEntry=await cancelColdEntry(context);console.log('trusted Escape verified inside the first native navigation yield')
  const reader=await context.newPage();await reviewPhotos(reader);report.film.decode=await decodeFilm(reader,report.film)
  report.closeActions.decode=await decodeFilm(reader,{file:report.closeActions.files.data,wallSeconds:report.closeActions.wallSeconds,events:[],
    markers:report.closeActions.marks.filter(m=>['rest','wave','listen / wonder','drowse / sleepy','stretch / closed','look / neutral'].includes(m.label)),sheet:'wave-filmstrip.jpg'})
  report.touchEntry.film.decode=await decodeFilm(reader,{...report.touchEntry.film,events:[],sheet:'touch-filmstrip.jpg'})
  assert.deepEqual(report.remoteRequests,[]);assert.deepEqual(report.consoleErrors,[])
  assert.equal(hash(await readFile(html)),report.build.sha256,'The build changed during capture; repeat on the current bundle')
  assert.deepEqual(report.issues,[])
  report.passed=true
  console.log(`Verified ${report.photos.length} registered pairs; ${report.film.decode.decodedFrames} frames decoded. ${out}`)
} catch(error){ report.failure=error.stack??String(error);throw error }
finally{ await browser?.close();report.ended=stamp();await json('report.json',report) }
