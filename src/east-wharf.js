import { ground, bank, tangent } from './valley.js'
import { mix, random, smooth, TAU } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { bridgeX } from './town-plan.js'
import { bench, barrel, crate, lamp } from '#lythomere/objects/brumere-everyday-objects/objects.js'

const oak='#88765a', iron='#596559', coping='#b5a88c'
const edge=(x,side,off=0)=>bank(x,side)+side*off
const onLand=(x,z,lift=0)=>[x,ground(x,z)+lift,z]
function promenade(m,first,last,side,width) {
  const z=(x,d)=>edge(x,side,d)
  for(let x=first;x<last;x+=.58) {
    const b=Math.min(last,x+.58), u=(x-first)/(last-first)
    const stone=1-smooth(.67,1,u), wide=width*(.68+.32*stone)
    for(const [a,c,material,col] of [[.075,.24,'stone',coping],[.24,wide,'pave','#b0a28a'],[wide,wide+.16,'setts','#9e927c']]) {
      const p=[onLand(x,z(x,a),.095),onLand(b,z(b,a),.095),onLand(b,z(b,c),.095),onLand(x,z(x,c),.095)]
      if(side>0)p.reverse()
      m.quad(...p,col,material,p.map(v=>[v[0],v[2]]))
    }
    const front=z(x,-.055),end=z(b,-.055),y=ground(x,z(x,.08)),h=ground(b,z(b,.08))
    if(stone>.08) {
      const points=[[x,-.70,front],[b,-.70,end],[b,h+.08,end],[x,y+.08,front]]
      if(side>0)points.reverse()
      m.quad(...points,'#8f8874','stone',points.map(v=>[v[0],v[1]]))
      const q=[[x,y+.08,front],[b,h+.08,end],onLand(b,z(b,.105),.095),onLand(x,z(x,.105),.095)]
      if(side>0)q.reverse()
      m.quad(...q,coping,'stone')
    }
  }
}
function cleat(m,x,y,z,scale=1) {
  m.box(x,y+.014,z,.42*scale,.05,.15*scale,iron,'iron')
  for(const s of [-1,1])m.rod([x+s*.087*scale,y,z],[x+s*.21*scale,y+.11*scale,z],.045*scale,iron,'iron',8,.033*scale)
}
function rope(m,a,b,sag=.18,r=.014) {
  const p=t=>[mix(a[0],b[0],t),mix(a[1],b[1],t)-4*t*(1-t)*sag,mix(a[2],b[2],t)]
  for(let j=0;j<8;j++)m.rod(p(j/8),p((j+1)/8),r,'#8c8067','outsidewood',6)
}
function liftBridge(m,ledger) {
  const x=bridgeX, start=edge(x,-1,.85), end=edge(x,1,.85), len=end-start, width=1.73
  const north=ground(x,start)+.14,south=ground(x,end)+.14
  const deck=t=>mix(north,south,t)+.58*Math.sin(t*Math.PI), z=t=>start+t*len
  const count=Math.ceil(len/.20)
  for(let j=0;j<count;j++) {
    const a=j/count,b=(j+1)/count,mid=(a+b)/2
    const zz=z(mid),dy=deck(b)-deck(a),dz=z(b)-z(a)
    m.at(x,deck(mid)-.056,zz,0,s=>s.box(0,0,0,width+.03,.112,Math.hypot(dy,dz)-.010,j%7===2?'#9f8e71':'#aa987b','outsidewood'),-Math.atan2(dy,dz))
    if(j%5===0) m.box(x,deck(mid)-.16,zz,width+.20,.14,.16,oak,'outsidewood')
  }
  for(const side of [-1,1]) {
    const xx=x+side*(width/2-.052)
    for(let j=0;j<12;j++) {
      const a=j/12,b=(j+1)/12, spine=t=>[xx,deck(t)-.2,z(t)], rail=(t,lift)=>[xx,deck(t)+lift,z(t)]
      m.beam(spine(a),spine(b),.138,.24,oak,'outsidewood')
      m.beam(rail(a,.79),rail(b,.79),.058,.078,'#878675','outsidewood')
      m.rod(rail(a,.36),rail(b,.36),.017,iron,'iron',6)
      if(j%2===0||j===11) m.box(xx,deck(a)+.39,z(a),.07,.83,.08,iron,'iron')
    }
    m.box(xx,deck(1)+.39,z(1),.07,.83,.08,iron,'iron')
    for(const u of [.066,.253,.85,.963]) {
      const g=-1.27,h=deck(u)-.12
      m.box(xx,(h+g)/2,z(u),.20,h-g,.21,'#827560','outsidewood')
      m.box(xx,h-.28,z(u),.226,.09,.23,iron,'iron')
    }
  }
  // The old lifting leaf is balanced by a box of counterweights above the north toe.
  const pivotZ=z(.253), y=deck(.253), mastTop=y+3.42
  for(const s of [-1,1]) {
    const xx=x+s*(width/2+.16)
    m.box(xx,y+1.68,pivotZ,.22,3.56,.25,oak,'outsidewood')
    m.box(xx,y+.13,pivotZ,.275,.48,.30,iron,'iron')
    m.beam([xx,deck(.07)-.17,z(.07)],[xx,mastTop-.61,pivotZ],.122,.15,'#887b62','outsidewood')
    m.beam([xx,mastTop-.22,pivotZ-.14],[xx,mastTop-.02,pivotZ+1.06],.21,.23,oak,'outsidewood')
    m.beam([xx,mastTop+.25,pivotZ-1.52],[xx,mastTop-.25,pivotZ+3.63],.14,.21,'#657362','iron')
    m.rod([xx,mastTop-.22,pivotZ+3.46],[xx,deck(.615)+.03,z(.615)],.028,iron,'iron',8)
    m.beam([xx,mastTop+.17,pivotZ-.97],[xx,mastTop-.59,pivotZ-1.54],.086,.11,iron,'iron')
    for (const yy of [.50,2.47,3.07])m.box(xx,y+yy,pivotZ,.245,.075,.275,'#6c7262','iron')
    m.at(xx,mastTop,pivotZ,s*Math.PI/2,a=>a.ring(0,0,.12,.143,.047,.08,'#928368','brass',14))
  }
  m.box(x,mastTop+.035,pivotZ,width+.60,.19,.27,oak,'outsidewood')
  for(let j=0;j<4;j++) m.box(x,mastTop-.50+j*.106,pivotZ-1.53,1.76,.092,.54,'#777969','iron')
  const lx=x-1.37,lz=z(.96)
  lamp(m,lx,ground(lx,lz)+.12,lz,(...args)=>ledger.lamps.push(args),2.54)
}
function landing(m,ledger) {
  const x=65.8, border=edge(x,-1), yaw=tangent(t=>bank(t,-1),x)
  const c=Math.cos(yaw),s=Math.sin(yaw),world=(u,v)=>[x+c*u+s*v,border-s*u+c*v]
  const foot=.58, shore=ground(x,border-.40)+.095
  m.at(x,0,border,yaw,a=>{
    for(let j=0;j<30;j++) {
      const u=-3.0+(j+.5)*.20
      a.box(u,foot-.060,1.42,.192,.12,1.64,j%6?'#a29072':'#988467','outsidewood')
    }
    for(const v of [.68,2.12]) {
      a.box(0,foot-.16,v,6.12,.20,.15,oak,'outsidewood')
      for(const u of [-2.82,-.80,1.07,2.86]) {
        a.lathe(u,-1.14,v,[[0,.12],[1.89,.117],[1.94,.093],[1.95,0]],'#796c55','outsidewood',10)
        a.disk(u,.61,v,.122,.077,iron,'iron',10)
      }
    }
    for(let j=0;j<5;j++) {
      const top=mix(shore,foot,(j+1)/5),v=-.55+j*.285
      a.box(-.83,(top-.41)/2,v,2.84,top+.41,.32,'#a69a83','stone')
      a.box(-.83,top+.009,v+.097,2.88,.042,.11,coping,'stone')
    }
    for(const u of [-2.45,1.85])cleat(a,u,foot,1.94,.84)
    a.box(1.78,1.11,.79,.12,2.27,.13,oak,'outsidewood')
    a.box(1.78,1.07,.875,.159,2.13,.035,'#b9ad90','paint')
    for(let n=0;n<17;n++)a.box(1.73+(n%5===0?.018:0),.16+n*.113,.899,n%5===0?.13:.075,.022,.018,'#5e645b','iron')
    barrel(a,2.44,foot,1.0,.67);crate(a,2.02,foot,1.15,.59)
  })
  const [bx,bz]=world(-1.72,3.16),[cx,cz]=world(-2.45,1.94)
  ledger.berths.push({x:bx,z:bz,side:-1,yaw:yaw+.13,post:[cx,foot+.075,cz]})
}
function rushBed(m,x,side,span,seed) {
  const r=random(seed)
  for(let j=0;j<span*4;j++) {
    const xx=x+(r()-.5)*span, zz=edge(xx,side,-.20-r()*.53), water=.015
    const sway=(r()-.5)*.24, h=.44+r()*.40
    for(let k=0;k<5;k++) {
      const angle=r()*TAU, w=.023+r()*.03, dx=Math.cos(angle)*(.09+r()*.14), dz=Math.sin(angle)*(.1+r()*.1)
      const y=water+h*(.60+r()*.4), mid=[xx+dx*.52+sway*.59,y*.62,zz+dz*.45]
      const b=[xx+w,water-.11,zz], a=[xx-w,water-.11,zz],tip=[xx+dx+sway,y,zz+dz]
      m.quad(a,b,[mid[0]+w*.48,mid[1],mid[2]],[mid[0]-w*.48,mid[1],mid[2]],k%2?'#7e8360':'#88916c','leaf')
      m.tri([mid[0]-w*.48,mid[1],mid[2]],[mid[0]+w*.48,mid[1],mid[2]],tip,'#969b70','leaf')
    }
    if(j%4===0) {
      m.rod([xx,.01,zz],[xx+sway,h+.17,zz+.04],.012,'#8c8965','outsidewood',5)
      m.rod([xx+sway,h+.06,zz+.04],[xx+sway*1.15,h+.23,zz+.045],.029,'#866f50','wood',6,.016)
    }
  }
}
export function buildEastWharf(m,ledger) {
  promenade(m,46,75.7,-1,1.86); promenade(m,37,67,1,1.63)
  liftBridge(m,ledger); landing(m,ledger)
  for(const [x,side,h] of [[50,-1,2.39],[61.1,-1,2.6],[69.7,-1,2.35],[44.1,1,2.38],[52.3,1,2.45],[63.7,1,2.29]]) {
    const z=edge(x,side,.52)
    lamp(m,x,ground(x,z)+.109,z,(...args)=>ledger.lamps.push(args),h)
  }
  for(const [x,side] of [[49.1,-1],[61.8,-1],[46.3,1],[62.5,1]]) {
    const z=edge(x,side,1.37)
    bench(m,x,ground(x,z)+.115,z,tangent(t=>bank(t,side),x)+(side>0?Math.PI:0),1.43)
  }
  // Low mooring posts turn to reedbeds where the paved quay gives way to the towpath.
  for(const [lo,hi,side] of [[47,52,-1],[58.7,62,-1],[40,47,1],[59.5,65,1]]) {
    let previous
    for(let x=lo;x<=hi;x+=1.86) {
      const z=edge(x,side,.16), y=ground(x,z)+.10
      m.lathe(x,y,z,[[0,.085],[.08,.087],[.12,.052],[.63,.045],[.68,.071],[.72,0]],iron,'iron',8)
      const p=[x,y+.54,z]
      if(previous)rope(m,previous,p,.103,.016)
      previous=p
    }
  }
  for(const [x,s,w] of [[41.1,1,4.6],[50.1,1,2.8],[70.1,1,8.2],[75.6,-1,6.7],[81.2,-1,4.2]])rushBed(m,x,s,w,Math.floor(x*10))
}
