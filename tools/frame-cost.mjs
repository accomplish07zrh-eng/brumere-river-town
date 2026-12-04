import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

// One browser at a time. Count actual GL work, asynchronous GPU timers and animation-callback wall time separately.
const baseline = process.argv[2] === 'before'
const root = resolve('captures/optics-performance')
const folder = join(root, process.env.TOWN_PASS || (baseline ? 'before' : 'after'))
const html = resolve(baseline ? join(root, 'before/index.html') : (process.env.TOWN_HTML || 'dist/index.html'))
const chrome = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium'].find(existsSync)
const cameraCases = {
  town: ['town', 17.88, 'fair', 0], noon: ['town', 11.4, 'fair', 13],
  night: ['town', 23.1, 'fair', 5], dawn: ['town', 6.13, 'mist', 44],
  train: ['saloon', 19.48, 'rain', 20.7], bindery: ['bindery', 16.45, 'fair', 1],
  landing: ['landing', 8.6, 'mist', 42], bridge: ['bridge', 16.95, 'rain', 62],
  grove: ['crest', 8.4, 'fair', 29], quay: ['quay', 18.77, 'fair', 35],
  tea: ['railbend', 18.98, 'fair', 50], snow: ['quay', 17.8, 'snow', 92],
  square: ['square', 18.38, 'fair', 23], boatshop: ['boatshop', 8, 'fair', 4],
}
const comparisonViews = Object.keys(cameraCases)
Object.assign(cameraCases, {
  liveEvening: ['town', null, null, 0], liveDawn: ['town', null, null, 542], liveDay: ['town', null, null, 801],
})
const names = process.env.TOWN_SHOTS?.split(',') || comparisonViews
const timed = new Set((process.env.TOWN_BENCH ?? 'town,train,bindery,bridge').split(','))
const width = Number(process.env.WIDTH) || 1680, height = Number(process.env.HEIGHT) || 1050
const duration = Number(process.env.BENCH_MS) || 5200
const browser = await chromium.launch({executablePath:chrome, headless:true, args:['--ignore-gpu-blocklist','--force_high_performance_gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding','--enable-webgl-draft-extensions']})
const ctx = await browser.newContext({offline:true,viewport:{width,height},deviceScaleFactor:1})
await ctx.addInitScript(() => {
  const raf = window.requestAnimationFrame.bind(window)
  let gl, ext, capture = null
  const pending = []
  function poll(){
    if (!ext || !pending.length) return
    if(gl.getParameter(ext.GPU_DISJOINT_EXT)) {for (const {q} of pending) gl.deleteQuery(q);pending.length=0;return}
    while(pending.length && gl.getQueryParameter(pending[0].q,gl.QUERY_RESULT_AVAILABLE)){
      const {q,row}=pending.shift();const time=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6
      if (time>0 && Number.isFinite(time)) row.gpuMs=time
      gl.deleteQuery(q)
    }
  }
  window.requestAnimationFrame = callback => raf(ts=>{
    if(!capture) return callback(ts)
    poll()
    const row={timestamp:ts}, q=ext?gl.createQuery():null
    if(q) gl.beginQuery(ext.TIME_ELAPSED_EXT,q)
    const start=performance.now()
    try {callback(ts)} finally {
      row.submitMs=performance.now()-start
      if(q){gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push({q,row})}
    }
    const info=window.brumeStudy.read();row.calls=info.render.calls;row.triangles=info.render.triangles
    capture.push(row)
  })
  window.measureTown = async ms=>{
    gl=document.querySelector('canvas').getContext('webgl2')
    ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
    const rows=[];capture=rows
    const start=performance.now(), startMoment=brumeStudy.read().moment
    while(performance.now()-start<ms) await new Promise(raf)
    capture=null
    const endMoment=brumeStudy.read().moment
    for(let i=0;i<150 && pending.length;i++){poll();await new Promise(raf)}
    return {timer:!!ext,rows,startMoment,endMoment}
  }
  window.samplePasses = async options=>{
    const gl=document.querySelector('canvas').getContext('webgl2'), counts={},restore=[]
    const viewport=Array.from(gl.getParameter(gl.VIEWPORT));let key=viewport[2]+'x'+viewport[3]
    const hook=(name,wrap)=>{const orig=gl[name];gl[name]=wrap(orig.bind(gl));restore.push(()=>{gl[name]=orig})}
    hook('viewport',next=>(x,y,w,h)=>{key=w+'x'+h;return next(x,y,w,h)})
    for(const method of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){
      hook(method,next=>(...args)=>{const c=counts[key]??={calls:0,triangles:0};c.calls++;const count=method.includes('Elements')?args[1]:args[2]; if(args[0]===4)c.triangles+=count/3*(method.includes('Instanced')?args.at(-1):1);return next(...args)})
    }
    const multi=gl.getExtension('WEBGL_multi_draw')
    if(multi){const orig=multi.multiDrawElementsWEBGL;multi.multiDrawElementsWEBGL=function(mode,countsArray,offset,type,starts,first,draws){const c=counts[key]??={calls:0,triangles:0};c.calls++;for(let i=0;i<draws;i++)if(mode===4)c.triangles+=countsArray[offset+i]/3;return orig.apply(this,arguments)};restore.push(()=>multi.multiDrawElementsWEBGL=orig)}
    try{brumeStudy.set(options);await new Promise(raf)}finally{for(const undo of restore)undo()}
    return counts
  }
  window.nextTownFrame=()=>new Promise(raf)
})
const page=await ctx.newPage();page.setDefaultTimeout(150000)
const errors=[],remote=[]
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errors.push(m.text().slice(0,1200))});page.on('request',r=>{if(/^https?:/.test(r.url()))remote.push(r.url())})
const result={file:html,sha256:createHash('sha256').update(await readFile(html)).digest('hex'),browser:browser.version(),viewport:[width,height],duration,errors,remote,cases:{}}
const summary=values=>{const a=values.filter(Number.isFinite).sort((x,y)=>x-y), pick=p=>a[Math.min(a.length-1,Math.floor((a.length-1)*p))];return {n:a.length,mean:a.length?a.reduce((s,x)=>s+x,0)/a.length:null,p50:pick(.50),p95:pick(.95),max:a.at(-1)}}
await mkdir(folder,{recursive:true})
try{
  await page.goto(pathToFileURL(html).href+'?study=1&still=1',{timeout:150000});await page.waitForFunction(()=>brumeStudy?.read().ready)
  Object.assign(result,await page.evaluate(()=>{const g=document.querySelector('canvas').getContext('webgl2'),ext=g.getExtension('WEBGL_debug_renderer_info');return {gpu:ext?g.getParameter(ext.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER),firstFrameMs:performance.getEntriesByName('brumere:first-frame')[0].startTime,quality:brumeStudy.read().quality}}))
  console.log(result.browser,result.gpu,'first frame',result.firstFrameMs)
  for(const name of names){
    const [view,hour,weather,moment]=cameraCases[name]; const stage={view,hour,weather,moment,still:true}
    await page.evaluate(async s=>{brumeStudy.set(s);for(let i=0;i<6;i++)await nextTownFrame()},stage)
    await page.screenshot({path:join(folder,name+'.jpg'),type:'jpeg',quality:95})
    const c=result.cases[name]={stage,registration:await page.evaluate(()=>{const t=brumeStudy.read();return {target:t.target,span:t.cameraHeight,train:t.train,windowMoisture:t.windowMoisture,coachLights:t.coachLights,rooms:t.rooms,size:t.size,memory:t.memory,quality:t.quality}})}
    if(timed.has(name)){
      c.passes=await page.evaluate(stage=>samplePasses(stage),stage)
      await page.evaluate(async stage=>{brumeStudy.set({...stage,still:false});for(let i=0;i<50;i++)await nextTownFrame()},stage)
      if(hour===null)await page.evaluate(s=>brumeStudy.set({...s,still:false}),stage)
      const {timer,rows,startMoment,endMoment}=await page.evaluate(ms=>measureTown(ms),duration)
      c.motionRange=[startMoment,endMoment]
      c.timer=timer;c.gpuMs=summary(rows.map(r=>r.gpuMs));c.submitMs=summary(rows.map(r=>r.submitMs));c.intervalMs=summary(rows.slice(1).map((r,i)=>r.timestamp-rows[i].timestamp));c.calls=summary(rows.map(r=>r.calls));c.triangles=summary(rows.map(r=>r.triangles));c.rows=rows
      console.log(name,JSON.stringify({gpu:c.gpuMs,cpu:c.submitMs,interval:c.intervalMs,calls:c.calls,passes:c.passes}))
    }
    await writeFile(join(folder,'frame-cost.json'),JSON.stringify(result,null,2))
  }
  if(errors.length||remote.length)throw Error(JSON.stringify({errors,remote}))
}finally{await browser.close()}
