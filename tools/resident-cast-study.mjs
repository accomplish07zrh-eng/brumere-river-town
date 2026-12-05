import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { residentDirections } from '../src/resident-source.js'

// Uses the game's ordinary controller and PNG atlas renderer for every sample. The manual clock
// advances the simulation while decoding is independent of wall time. This is not a benchmark.
const [entry, manifestPath, output, ...selected] = process.argv.slice(2)
assert.ok(output, 'node tools/resident-cast-study.mjs <served town URL> <characters.json URL> <evidence folder> [ids...]')
const manifestURL = new URL(manifestPath, entry)
const available = await (await fetch(manifestURL)).json()
const ids = selected.length ? selected : Object.keys(available.characters).sort()
const folder = resolve(output), viewport = { width: 1120, height: 760 }
await mkdir(folder, { recursive: true })
const executablePath = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium'].find(existsSync)
const browser = await chromium.launch({executablePath, headless:true,args:['--force_high_performance_gpu','--ignore-gpu-blocklist','--disable-renderer-backgrounding']})
const outJSON = (name, data) => writeFile(join(folder,name), JSON.stringify(data,null,2)+'\n')
const shots = [
  ['stone-bridge',6.4,'mist',6.8,45], ['gaugehouse',21.6,'rain',5.5,-38],
  ['square',15.4,'fair',5.8,0], ['riverSteps',9.3,'snow',6.4,-90],
  ['quay',18.1,'fair',7.3,-42], ['underViaduct',14.5,'cloud',7.5,44],
  ['gallerySteps',17.6,'fair',6.8,36], ['northBank',18.9,'cloud',8.2,-45],
  ['libraryWalk',8.2,'mist',7.0,45], ['gaugeDoor',19.55,'fair',6.5,-38],
  ['crestLane',13.8,'cloud',7.5,2], ['southBank',16.8,'rain',7.7,44],
]
const report = {entry,manifest:manifestPath,viewport,browser:browser.version(),clips:[],shots:[],actors:[],errors:[],failedRequests:[]}
try {
  const page = await browser.newPage({viewport,deviceScaleFactor:1})
  page.on('pageerror',error=>report.errors.push(String(error)))
  page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text())})
  page.on('response',r=>{if(r.status()>=400)report.failedRequests.push([r.status(),new URL(r.url()).pathname])})
  await page.addInitScript(()=>{
    const native = window.requestAnimationFrame.bind(window), queue = new Map()
    let paused = false, time = 0, serial = 0
    window.requestAnimationFrame = callback => {
      const id = ++serial; queue.set(id, callback)
      if (!paused) native(stamp=>{if (!paused && queue.delete(id)) {time=stamp; callback(stamp)}})
      return id
    }
    window.cancelAnimationFrame = id=>queue.delete(id)
    window.studyClock = {pause(){paused=true},step(ms=40){time+=ms;const timers=Array.from(queue.values());queue.clear();for(const fn of timers)fn(time)}}
  })
  const url=new URL(entry);for(const [k,v] of Object.entries({study:1,still:1,hour:14.5,view:'square',weather:'fair',moment:23}))url.searchParams.set(k,v)
  await page.goto(url.href,{timeout:180000});await page.waitForFunction(()=>window.brumeStudy?.read().ready,null,{timeout:180000})
  assert.equal(await page.evaluate(()=>brumeResident.read().mode),'observe')
  assert.ok(await page.evaluate(({id,path})=>brumeStudy.selectCharacter(id,path),{id:ids[0],path:manifestURL.href}))
  assert.ok(await page.evaluate(()=>brumeResident.setMode('resident',{follow:false,focus:false})))
  await page.waitForFunction(()=>['ready','error'].includes(brumeResident.read().art),null,{timeout:120000})
  const square = await page.evaluate(()=>{
    const r=brumeResident,p=r.destinations().square
    for(const dz of [0,-1,1,-2,2,-3,3]) for(const dx of [0,-1,1,-2,2,-3,3]) {
      const x=p.x+dx,z=p.z+dz,q=r.probe(x,z)
      if(q && !q.ground.room && Array.from({length:16},(_,i)=>{const a=i*Math.PI/8,t=r.probe(x+1.3*Math.cos(a),z+1.3*Math.sin(a));return t&&!t.ground.room&&Math.abs(t.y-q.y)<.22&&r.route(q,t)}).every(Boolean))return q
    }
    throw Error('No clear ground around the square')
  })
  await page.evaluate(()=>{studyClock.pause();window.castBearing=degrees=>{const [cx,,cz]=brumeStudy.read().cameraDirection;const n=Math.hypot(cx,cz),a=-cx/n,b=-cz/n,t=degrees*Math.PI/180;return [a*Math.cos(t)+b*Math.sin(t),b*Math.cos(t)-a*Math.sin(t)]}})
  async function show(id, direction, action) {
    for(let attempt=0;attempt<600;attempt++){
      const s=await page.evaluate(()=>{studyClock.step(32);const s=brumeResident.read();return {art:s.art,artError:s.artError,paint:s.paint,mode:s.mode,position:s.position,speed:s.speed,action:s.action}})
      if(s.art==='error'||s.paint?.status==='error')throw Error(`${id} ${JSON.stringify(s)}`)
      if(s.paint?.character===id && s.paint.status==='ready' && s.paint.direction===direction && s.paint.action===action)return s
      if(attempt===0 || attempt%8===0)await page.waitForTimeout(20)
    }
    throw Error(`Could not present ${id}/${direction}/${action}: ${JSON.stringify(await page.evaluate(()=>brumeResident.read()))}`)
  }
  async function place(point,angle,framing,conditions){
    return page.evaluate(({point,angle,framing,conditions})=>{
      const r=brumeResident,p=typeof point==='string'?r.destinations()[point]:point
      if(!p||!r.place(p.x,p.z,p.ground))throw Error('Cannot enter '+JSON.stringify(point))
      brumeStudy.set({...conditions,framing:[p.x+.25,p.y+.83,p.z-.15,framing]});const v=castBearing(angle);if(!r.face(...v))throw Error('Face refused');return {point:p,vector:v}
    },{point,angle,framing,conditions})
  }
  for(const [index,id] of ids.entries()){
    const dest=join(folder,id);await mkdir(dest,{recursive:true})
    assert.ok(await page.evaluate(({id,path})=>brumeStudy.selectCharacter(id,path),{id,path:manifestURL.href}))
    const samples=[]
    for(const [i,direction] of residentDirections.entries()) {
      const degrees=i*45
      for(const action of ['idle','walk','run']) {
        const {vector}=await place(square,degrees,4.7,{weather:'fair',hour:14.5,moment:22,still:true})
        if(action!=='idle')assert.ok(await page.evaluate(({vector,action})=>brumeResident.steer(...vector,{run:action==='run',follow:false}),{vector,action}))
        const first=await show(id,direction,action)
        const result=await page.evaluate(({action})=>{
          const r=brumeResident,sequence=[],start=r.read().distance
          for(let i=0;i<6;i++) {studyClock.step(action==='idle'?95:42);const s=r.read();sequence.push({frame:s.paint.frame,phase:s.paint.progress,ground:s.ground.id,y:s.position[1],distance:s.distance})}
          const s=r.read(),c=document.querySelector('canvas'),thumb=document.createElement('canvas');thumb.width=160;thumb.height=176
          const [x,y]=r.screenPoint(...s.position),zoom=c.height/brumeStudy.read().cameraHeight
          const h=zoom*1.88,w=h*thumb.width/thumb.height;thumb.getContext('2d').drawImage(c,x-w/2,y-h*.91,w,h,0,0,thumb.width,thumb.height)
          return {sequence,distance:s.distance-start,action:s.action,paint:s.paint,thumbnail:thumb.toDataURL('image/jpeg',.9).split(',')[1]}
        },{action})
        assert.equal(result.paint.status,'ready');assert.equal(result.paint.direction,direction);assert.equal(result.paint.action,action)
        assert.ok(new Set(result.sequence.map(p=>p.frame)).size>=2,`${id}/${action}/${direction} froze`)
        assert.ok(action==='idle'?result.distance===0:result.distance>0,`${id}/${action} displacement`)
        const {thumbnail,...measured}=result,shot=`${id}/${direction}-${action}.jpg`;await writeFile(join(folder,shot),Buffer.from(thumbnail,'base64'))
        samples.push({id,direction,action,firstFrame:first.paint.frame,shot,...measured})
      }
    }
    report.clips.push(...samples)
    const actorShots=[]
    for(const [j,shot] of [shots[index%shots.length],shots[(index+5)%shots.length]].entries()){
      const [site,hour,weather,span,yaw]=shot,{point}=await place(site,yaw,span,{hour,weather,moment:48,still:true})
      const direction=residentDirections[(Math.round(yaw/45)+8)%8];await show(id,direction,'idle')
      const snap=await page.evaluate(()=>{
        for(let j=0;j<22;j++)studyClock.step(60)
        const s=brumeStudy.read(),r=brumeResident.read();return {png:document.querySelector('canvas').toDataURL('image/png').split(',')[1],paint:r.paint,position:r.position,ground:r.ground,light:s.sky,lamps:s.lamps,rooms:s.rooms,foot:brumeResident.screenPoint(...r.position),quality:s.quality,weather:s.weather,span:s.cameraHeight}
      });const {png,...state}=snap,path=`${id}/${j+1}-${site}-${weather}.png`;await writeFile(join(folder,path),Buffer.from(png,'base64'));actorShots.push({id,site,hour,weather,point,path,...state})
    }
    report.shots.push(...actorShots);report.actors.push(id);await outJSON('game-check.json',report);console.log(`${id}: ${samples.length} displayed clips and ${actorShots.length} town photographs`)
  }
  assert.ok(await page.evaluate(()=>brumeResident.setMode('observe')))
  report.returnedToObservation=await page.evaluate(()=>{studyClock.step();const r=brumeResident.read();return r.mode==='observe'&&!r.visible})
  assert.ok(report.returnedToObservation);assert.deepEqual(report.errors,[]);assert.deepEqual(report.failedRequests,[]);report.passed=true
} catch(error) {report.failure=String(error);throw error} finally {await outJSON('game-check.json',report);await browser.close()}
