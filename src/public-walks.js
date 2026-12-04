import { ground, bank, lane } from './valley.js'
import { routes } from './town-plan.js'
import { buildHillEntry, stairHandrail } from './hill-entries.js'
import { TAU, mix, random } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { bench, bike, bookStack, fence, lamp, leaves } from '#lythomere/objects/brumere-everyday-objects/objects.js'

function layPath(m, points, half, finish, colour, kerb = false, elevation = .118) {
  const offsets = kerb ? [-half-.31, -half-.09, -half, 0, half, half+.09, half+.31] : [-half, 0, half]
  const lift = kerb ? [0,.025,.003,.023,.003,.025,0] : [0,.014,0]
  let previous, run=0
  for (let i=0; i<points.length; i++) {
    const [x,z] = points[i], a=points[Math.max(i-1,0)], b=points[Math.min(i+1,points.length-1)]
    const dx=b[0]-a[0], dz=b[1]-a[1], len=Math.hypot(dx,dz)
    if (len<.001) continue
    const row=offsets.map((v,k)=>{
      const xx=x-dz*v/len, zz=z+dx*v/len
      return [xx,ground(xx,zz)+elevation+lift[k],zz]
    })
    if (previous) {
      const nextRun = run + Math.hypot(x-points[i-1][0],z-points[i-1][1])
      for (let j=0;j<row.length-1;j++) {
        const edge=kerb && (j===1 || j===4), shoulder=kerb && (j===0 || j===5)
        const uv=[[run,offsets[j+1]],[nextRun,offsets[j+1]],[nextRun,offsets[j]],[run,offsets[j]]]
        m.quad(previous[j+1],row[j+1],row[j],previous[j],edge?'#b7aa90':shoulder?'#a6977b':colour,edge?'stone':shoulder?'pave':finish,uv)
      }
      run=nextRun
    }
    previous=row
  }
}
function connect(m, a, b, half, mat='pave', tone='#b4a58b') {
  const count=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.42))
  const points=Array.from({length:count+1},(_,j)=>[mix(a[0],b[0],j/count),mix(a[1],b[1],j/count)])
  layPath(m,points,half,mat,tone,false,.139)
}
function streetEntries(l) {
  const {w,d,style}=l, f=d/2
  if(style==='dyehouse')return [[.87,2.51,-.16]]
  if(style==='courtHouse')return [[(-.185+.57*.19)*w,d*.487,.026]]
  if(style==='weaversRow')return [[w*(-.225-.53*.30),-.18+d*.43+.20,.036],[w*(.267+.425*.23),.19+d*.425+.20,.036]]
  if(style==='gableLodge')return [[w*.22+.39,d*.265-2.05,.003]]
  if(style==='terraceFlat'||style==='atelierLoft')return [[w*(style==='terraceFlat'?-.24:-.27),f+.23,.05]]
  if(style==='cornerinn') {const cut=Math.min(w*.34,d*.45);return [[w/2-.10-cut/2+.61,f-.10-cut/2+.61,-.42]]}
  if(style==='readingroom')return [[(-w/2+.10)*.53,-d*.035+1.71,-.31]]
  if(style==='tearoom')return [[-.325*w+.08,.13*d+1.54,-.09]]
  if(style==='florist')return [[-.12*w,.29*d+1.07,-.23]]
  if(style==='sailworks'||style==='markethall')return [[0,f+.66,-.22]]
  return [[l.sign<0?-w*.12:w*.275,f+.7,-.26]]
}
function frontWalks(m,l) {
  if(!l.frontGate || l.style==='hillgallery')return
  if(l.hillEntry) { buildHillEntry(m, l); return }
  const c=Math.cos(l.angle),s=Math.sin(l.angle), world=(u,v)=>[l.x+u*c+v*s,l.z-u*s+v*c]
  const [gx,gz]=l.frontGate, halfStreet={quay:2.11,wharf:2.11,fore:1.70,hill:1.58,upper:l.style==='florist'?.75:1.65,crest:1.14,orchardlane:1.36}[l.zone]??1.24
  const width=l.style==='markethall'?1.88:l.style==='sailworks'?1.06:l.zone==='orchardlane'?.48:.60
  for(const [u,v,floor] of streetEntries(l)) {
    let start=world(u,v), level=l.y+floor
    if(l.style==='gableLodge') {
      const turn=world(l.w*.48,v), exit=world(l.w*.48,l.d*.46)
      connect(m,start,turn,.38);connect(m,turn,exit,.39);start=exit;level=ground(...exit)+.14
    }
    const along=(start[0]-gx)*c-(start[1]-gz)*s
    const end=[gx+c*along*.76-s*halfStreet,gz-s*along*.76-c*halfStreet]
    const foot=ground(...end)+.129,length=Math.hypot(end[0]-start[0],end[1]-start[1])
    if(length<.06) continue
    if(level-foot<.29){connect(m,start,end,width,'pave','#b7b3a2');continue}
    const dx=(end[0]-start[0])/length, dz=(end[1]-start[1])/length, yaw=Math.atan2(dx,dz)
    const count=Math.max(2,Math.ceil((level-foot)/.163)), tread=length/count
    for(let j=0;j<count;j++) {
      const t=(j+.5)/count,x=mix(start[0],end[0],t),z=mix(start[1],end[1],t),top=mix(level,foot,(j+1)/count)
      const bottom=Math.min(top-.12,ground(x,z)-.16)
      m.at(x,0,z,yaw,a=>{a.box(0,(top+bottom)/2,0,width*2,top-bottom,tread+.006,'#afad9c','stone');a.box(0,top+.009,tread*.40,width*2+.026,.031,tread*.18,'#c1bdab','stone')})
    }
    if (l.zone === 'crest' && level-foot > .87 && length > 1.4) {
      const offset = (l.id % 2 ? 1 : -1) * (width-.065)
      const at = t => [mix(start[0],end[0],t)+dz*offset, mix(level,foot,t)-.5*(level-foot)/count, mix(start[1],end[1],t)-dx*offset]
      stairHandrail(m, at(.5/count), at(1-.5/count), '#7a8175')
    }
  }
}
export function buildNeighbourhoodRoutes(m,lots,ledger) {
  for (const r of routes) layPath(m,r.samples,r.half,r.material,r.colour,r.kerb)
  for (const l of lots) frontWalks(m,l)
  for (const [x,z] of [[-50,28.2],[-35.6,37.4],[-18.5,42.2],[5.5,43.25],[32,42.4],[48.8,32.5],[-59.65,-9.35],[54.9,-17.9],[-22.65,-33.4],[-23.8,-46.8],[-14.2,-52.7],[6.65,-48.8],[6.52,-39.3]]) {
    lamp(m,x,ground(x,z)+.11,z,(...args)=>ledger.lamps.push(args),2.52)
  }
  // One side of the residential lane still follows field walls. Leave breaks at each gate.
  for (const [a,b] of [[-49,-46.5],[-37.2,-34.9],[-7.8,-4.3],[3.3,6.4],[16.8,19.2],[28.8,31.5],[39.5,41.7]]) {
    const pts=routes[0].samples.filter(([x])=>x>=a&&x<=b)
    for (let i=1;i<pts.length;i++) {
      const [x,z]=pts[i-1],[ex,ez]=pts[i], side=1.83, by=ground(x,z+side), ey=ground(ex,ez+side)
      m.beam([x,by+.27,z+side],[ex,ey+.27,ez+side],.44,.55,'#8b8571','stone')
      m.beam([x,by+.57,z+side],[ex,ey+.57,ez+side],.12,.60,'#aa9f84','stone')
    }
  }
}

function pearBough(m,x,y,z,seed) {
  const r=random(seed), bark='#6b604b', h=3.22
  m.rod([x,y-.09,z],[x+.12,y+1.4,z-.07],.12,bark,'outsidewood',8,.09)
  for (let j=0;j<6;j++) {
    const angle=j*2.4+r()*.3, reach=.56+r()*.5, dy=y+1.09+j*.115
    const fork=[x+.1+Math.cos(angle)*reach,dy+.7,z+Math.sin(angle)*reach]
    m.rod([x+.09,dy,z-.045],fork,.066,bark,'outsidewood',7,.038)
    for (let n=0;n<4;n++) {
      const t=angle+(n-1.5)*.61, tip=[fork[0]+Math.cos(t)*(.32+r()*.43),Math.min(y+h,fork[1]+.4+r()*.72),fork[2]+Math.sin(t)*(.35+r()*.35)]
      m.rod(fork,tip,.036,bark,'outsidewood',5,.01)
      for(let k=0;k<7;k++){
        const u=.17+k*.13, ox=mix(fork[0],tip[0],u),oy=mix(fork[1],tip[1],u),oz=mix(fork[2],tip[2],u), w=.36+r()*.22
        m.at(ox,oy-.08,oz,t+k*2.4, a=>a.quad([-w,-.14,0],[w,-.09,0],[w*.8,.47,-.19],[-w*.86,.40,-.22],['#77947c','#9ea581','#688575'][k%3],'leafCard',[[0,0],[1,0],[1,1],[0,1]]))
      }
      if ((j+n)%4===1) m.lathe(tip[0],tip[1]-.13,tip[2],[[0,.017],[.026,.052],[.072,.05],[.121,.022],[.139,0]],'#aa9c63','leaf',7)
    }
  }
}
function oval(m,cx,cz,rx,rz,raise,col,kind) {
  const rot=.19,c=Math.cos(rot),s=Math.sin(rot),p=(t,scale)=>{
    const dx=rx*scale*Math.cos(t), dz=rz*scale*Math.sin(t), x=cx+dx*c-dz*s,z=cz+dx*s+dz*c
    return [x,ground(x,z)+raise,z]
  }
  for(let j=0;j<36;j++){
    const a=TAU*j/36,b=TAU*(j+1)/36, mid=p(0,0)
    const inner=p(a,.55), next=p(b,.55), edge=p(a,1), end=p(b,1)
    m.tri(mid,next,inner,col,kind,[mid,next,inner].map(v=>[v[0],v[2]]))
    m.quad(inner,next,end,edge,col,kind,[inner,next,end,edge].map(v=>[v[0],v[2]]))
  }
}
export function buildReadingGarden(m,ledger) {
  const x=-23.2,z=30.6
  oval(m,x,z,4.04,3.33,.12,'#ac9f82','pave')
  oval(m,x,z,3.81,3.08,.135,'#b7a88b','macadam')
  connect(m,[-28.8,31.85],[-25.3,30.55],.56)
  connect(m,[-21.4,28.63],[-21.6,lane(-21.6)+1.25],.48,'setts','#998c74')
  const r=random(152)
  // A reading seat sits in the crook of a planted crescent, with the through-walk beside it.
  for(let j=0;j<16;j++){
    const t=-.62+j*.135,u=t+.135,px=a=>x+3.6*Math.cos(a),pz=a=>z+2.94*Math.sin(a)
    const ox=px(t),oz=pz(t),ex=px(u),ez=pz(u),by=ground(ox,oz)+.12,ey=ground(ex,ez)+.12
    m.beam([ox,by+.20,oz],[ex,ey+.20,ez],.40,.42,'#948b75','stone')
    m.beam([ox,by+.427,oz],[ex,ey+.427,ez],.10,.51,'#bcaf95','stone')
    if (j%3===0) leaves(m,ox+.28,by+.12,oz+.20,.74,r()*500|0,j%2===0)
  }
  for(const [px,pz,angle] of [[-20.8,30.1,-1.31],[-23.3,33.0,3.0],[-25.1,28.85,.22]]) bench(m,px,ground(px,pz)+.15,pz,angle,1.72)
  for(const [px,pz,seed] of [[-20.28,32.20,11],[-24.0,27.92,17]]) {
    const by=ground(px,pz)+.14
    m.disk(px,by,pz,.51,.05,'#716247','ground',18)
    m.lathe(px,by+.022,pz,[[0,.57],[.065,.57],[.065,.49],[.015,.49]],'#9e9276','stone',20)
    pearBough(m,px,by,pz,seed)
  }
  const by=ground(-21.2,28.0)
  m.at(-21.2,by+.12,28, -.28,a=>{
    a.box(0,.57,0,.12,1.16,.12,'#756345','outsidewood')
    a.box(0,1.18,-.11,.9,.78,.12,'#71664c','outsidewood')
    for(const side of [-1,1])a.box(side*.42,1.18,.08,.065,.77,.41,'#948062','wood')
    for(const h of [.82,1.23,1.56])a.box(0,h,.08,.88,.052,.39,'#8a7457','wood')
    bookStack(a,-.16,.86,.09,3);bookStack(a,.1,1.26,.09,2)
    a.at(0,1.61,.07,0,b=>b.box(0,0,0,1.02,.077,.61,'#58665e','zinc'),-.14)
  })
  lamp(m,-25.78,ground(-25.78,32.55)+.14,32.55,(...args)=>ledger.lamps.push(args),2.43)
  bike(m,-28.22,ground(-28.22,30.4)+.1,30.4,.44)
}
