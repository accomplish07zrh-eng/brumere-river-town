import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync, spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

// Record every presented pose, including fast contacts. The clock controls RAF timestamps only.
// The original world controller, collision, camera, materials and rendering run their normal frames.
const [entry, output] = process.argv.slice(2)
assert.ok(entry && output, 'node tools/resident-stride-film.mjs FILE_OR_URL OUTPUT_DIRECTORY')
await mkdir(output,{recursive:true})
const viewport={width:1024,height:720}, fps=30
const executablePath=process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium'].find(existsSync)
const ffmpeg=process.env.FFMPEG || execFileSync('python',['-c','import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())'],{encoding:'utf8'}).trim()
const encode=spawn(ffmpeg,['-hide_banner','-loglevel','error','-y','-f','image2pipe','-vcodec','mjpeg','-framerate',String(fps),'-i','pipe:0','-an','-c:v','libx264','-preset','fast','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',join(output,'street-gait.mp4')],{stdio:['pipe','ignore','pipe'],windowsHide:true})
const logs=[];encode.stderr.on('data',b=>logs.push(b));const done=new Promise((ok,fail)=>{encode.on('error',fail);encode.on('exit',code=>code===0?ok():fail(Error('Video encoder '+Buffer.concat(logs))))});done.catch(()=>{})
const browser=await chromium.launch({executablePath,headless:true,args:['--force_high_performance_gpu','--ignore-gpu-blocklist','--disable-renderer-backgrounding']})
try{
 const context=await browser.newContext({viewport,deviceScaleFactor:1,offline:!/^https?:/.test(entry)})
 await context.addInitScript(()=>{
   let paused=false, t=0, serial=0;const queue=new Map(),native=window.requestAnimationFrame.bind(window)
   function deliver(){const callbacks=Array.from(queue.values());queue.clear();for(const fn of callbacks)fn(t)}
   window.requestAnimationFrame=fn=>{const id=++serial;queue.set(id,fn);if(!paused)native(stamp=>{if(!paused&&queue.has(id)){queue.delete(id);t=stamp;fn(stamp)}});return id}
   window.cancelAnimationFrame=id=>queue.delete(id)
   window.localFilmClock={pause(){paused=true},step(ms){t+=ms;deliver()}}
 })
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 const url=/^https?:/.test(entry)?new URL(entry):pathToFileURL(resolve(entry));for(const [k,v] of Object.entries({study:1,view:'square',hour:14.5,weather:'fair',moment:23,still:1}))url.searchParams.set(k,v)
 await page.goto(url.href,{timeout:180000});await page.waitForFunction(()=>window.brumeStudy?.read().ready,null,{timeout:150000})
 assert.ok(await page.evaluate(()=>brumeResident.setMode('resident',{follow:false,focus:false})))
 await page.waitForFunction(()=>brumeResident.read().art==='ready',null,{timeout:90000})
 const course=await page.evaluate(()=>{
   const r=brumeResident,s=brumeStudy.read(),[cx,,cz]=s.cameraDirection,n=Math.hypot(cx,cz),right=[-cz/n,cx/n],spawn=r.destinations().square
   const offsets=[0,-1,1,-2,2,-3,3,-4,4,-5,5,-6,6,-7,7]
   for(const dz of offsets)for(const dx of offsets){
      const x=spawn.x+dx,z=spawn.z+dz,points=[]
      for(let k=0;k<=32;k++){const u=k*.2-3.2;const p=r.probe(x+right[0]*u,z+right[1]*u);if(!p || p.ground.room || Math.abs(p.y-spawn.y)>.65)break; points.push(p)}
      if(points.length!==33||!r.route(points[0],points[32]))continue
      if(!r.place(points[0].x,points[0].z,points[0].ground))continue
      r.face(...right);brumeStudy.set({framing:[x,points[16].y+.75,z,5.4]});return {start:points[0],end:points[32],right,center:points[16]}
   }
   throw Error('Street has no continuous, camera-parallel 6.4 metre course')
 });await page.waitForTimeout(700);await page.evaluate(()=>localFilmClock.pause())
 const pace=await page.evaluate(()=>brumeResident.read().pace ?? {walk:1.36,run:2.95})
 const walkRatio=1.36/pace.walk,runRatio=2.95/pace.run
 const stages=[15]
 for (const frames of [43*walkRatio,30*runRatio,16*walkRatio,28,39*walkRatio,22]) stages.push(stages.at(-1)+Math.round(frames))
 const rows=[]
 for(let i=0;i<stages.at(-1);i++){
   const {jpeg,...row}=await page.evaluate(({i,course,fps,stages})=>{
     const r=brumeResident,[x,z]=course.right
     if(i===stages[0])r.steer(x,z); if(i===stages[1])r.steer(x,z,{run:true}); if(i===stages[2])r.steer(x,z); if(i===stages[3])r.stop(); if(i===stages[4])r.steer(-x,-z); if(i===stages[5])r.stop()
     localFilmClock.step(1000/fps)
     const s=r.read(),c=document.querySelector('canvas');return {i,action:s.action,distance:s.distance,speed:s.speed,position:s.position,yaw:s.paint?.view,foot:r.screenPoint(...s.position),ground:s.ground.id,jpeg:c.toDataURL('image/jpeg',.96).split(',')[1]}
   },{i,course,fps,stages})
   const image=Buffer.from(jpeg,'base64');assert.ok(image.length>15000,'Canvas capture is empty');rows.push(row)
   if(!encode.stdin.write(image))await new Promise(ok=>encode.stdin.once('drain',ok))
   if([0,33,39,47,62,65,68,71,74,77,121,150].includes(i))await writeFile(join(output,`frame-${String(i).padStart(3,'0')}.jpg`),image)
 }
 encode.stdin.end();await done
 await writeFile(join(output,'sequence.json'),JSON.stringify({fps,viewport,course,pace,stages,errors,clock:'Rendered at fixed simulation time; playback frame duration is 1/30 second.',frames:rows},null,1)+'\n')
 assert.deepEqual(errors,[]); assert.equal(rows.at(-1).action,'idle'); assert.ok(rows.at(-1).distance>6);assert.ok(rows.some(r=>r.action==='run'));console.log('Rendered',rows.length,'frames;',rows.at(-1).distance.toFixed(3),'m;',output)
}finally{encode.stdin.destroy();if(encode.exitCode===null)encode.kill();await browser.close()}
