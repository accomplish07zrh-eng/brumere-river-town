import { ground, ridge, streetKerbPoint } from './geography.js'
import { mix, random } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { streetEdge, thresholds, trimStreetEdge } from './crest-court.js'
import { leaves, pot } from '#lythomere/objects/brumere-everyday-objects/objects.js'

const limestone = '#bbb9aa', rubble = '#979b8e', iron = '#677d76'

// Anchor posts below tread level. The continuous cap follows the nosing pitch.
export function stairHandrail(m, a, b, cap = '#99957f', timber = false, firstPost = true) {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / .84))
  for (let i = firstPost ? 0 : 1; i <= n; i++) {
    const t = i / n, x = mix(a[0],b[0],t), y = mix(a[1],b[1],t), z = mix(a[2],b[2],t)
    m.box(x,y+.37,z,.038,1.02,.038,iron,'iron')
  }
  const lifted = (p,h) => [p[0],p[1]+h,p[2]]
  m.rod(lifted(a,.88),lifted(b,.88),timber ? .039 : .030,cap,timber ? 'outsidewood' : 'iron',8)
  m.rod(lifted(a,.41),lifted(b,.41),.012,iron,'iron',6)
}

function stoneBlock(m, grade, x0, x1, z0, z1, top, cap = limestone) {
  const base = Math.min(top-.17, ...[x0,x1].flatMap(x=>[z0,z1].map(z=>grade(x,z)-.13)))
  const l=Math.min(x0,x1), r=Math.max(x0,x1), back=Math.min(z0,z1), front=Math.max(z0,z1)
  const corners=[[l,front],[r,front],[r,back],[l,back]]
  for(let i=0;i<4;i++) {
    const [x,z]=corners[i], [xx,zz]=corners[(i+1)%4]
    exposedFace(m,[x,top-.065,z],[xx,top-.065,zz],base,base,rubble)
  }
  m.box((l+r)/2,top-.0325,(front+back)/2,r-l+.004,.065,front-back+.004,cap,'pave')
}

function exposedFace(m, a, b, lowA, lowB, colour) {
  const points=[[a[0],lowA,a[2]],[b[0],lowB,b[2]],b,a]
  const axis=Math.abs(b[0]-a[0])>Math.abs(b[2]-a[2]) ? 0 : 2
  m.quad(...points,colour,'stone',points.map(p=>[p[axis],p[1]]))
}

// Turn the downhill flight towards the camber of the lane. The lowest flags meet its actual sampled edge.
function lowerFlight(m, grade, front, street, turningHeight, toe, count, finishCuts = [.28,.55,.82]) {
  const at=(p,j,height)=>[p[0],height,mix(front,p[2],j/count)]
  let previous=toe.map(()=>turningHeight), last
  for(let i=1;i<=count;i++) {
    const row=toe.map(p=>{
      const nominal=mix(turningHeight,p[1],i/count), a=at(p,i-1,nominal), b=at(p,i,nominal)
      const high=Math.max(nominal,grade(a[0],a[2])+.044,grade(b[0],b[2])+.044)
      return [at(p,i-1,high),at(p,i,high)]
    })
    for(let j=1;j<row.length;j++) {
      const [a,d]=row[j-1], [b,c]=row[j], points=[a,d,c,b]
      m.quad(...points,limestone,'pave',points.map(([x,,z])=>[x,z]))
      exposedFace(m,[a[0],previous[j-1],a[2]],[b[0],previous[j],b[2]],a[1],b[1],rubble)
    }
    const [lb,lf]=row[0], [rb,rf]=row.at(-1)
    for(const [a,b] of [[lb,lf],[rf,rb]]) exposedFace(m,a,b,Math.min(a[1],grade(a[0],a[2]))-.13,Math.min(b[1],grade(b[0],b[2]))-.13,rubble)
    last=row.map(pair=>pair[1]); previous=last.map(p=>p[1])
  }
  thresholds(m,last,street,grade,finishCuts)
  return last
}

// The pear is tied into three horizontal tiers. Leaves and fruit project out towards the street.
function espalier(m, x, y, z) {
  const rng = random(29104), bark='#827568', greens=['#869a76','#9aaa7f','#758b73','#a7ad7d']
  for (const side of [-1,1]) m.box(x+side*.95,y+.72,z-.06,.056,1.53,.065,'#929385','outsidewood')
  const p = (u,h,v=0) => [x+u,y+h,z+v]
  for (const height of [.40,.84,1.26]) m.rod(p(-.96,height,-.062),p(.96,height,-.062),.009,iron,'iron',5)
  const spine = [p(-.08,-.05,.09),p(-.03,.41,.063),p(.01,.84,.025),p(-.006,1.26,.038),p(.05,1.54,.05)]
  for (let i=1;i<spine.length;i++) m.rod(spine[i-1],spine[i],.057-i*.009,bark,'bark',7,.052-i*.01)
  function blade(root,a,size) {
    const dx=Math.cos(a),dz=Math.sin(a),lift=(rng()-.19)*.065
    const at=(u,side,h)=>[root[0]+dx*size*u-dz*side,root[1]+lift*u+h,root[2]+dz*size*u+dx*side]
    const colour=greens[Math.floor(rng()*greens.length)],mid=at(.46,0,.016),tip=at(1,0,-.009)
    for(const sign of [-1,1]) {
      const outer=at(.41,sign*size*.22,.006), lip=at(.73,sign*size*.16,.003)
      m.tri(root,outer,mid,colour,'leaf');m.quad(outer,lip,tip,mid,colour,'leaf')
    }
  }
  for (let k=0;k<3;k++) for (const side of [-1,1]) {
    const base=spine[k+1], height=base[1]-y, extent=1.0-.105*k+(rng()-.5)*.10
    const arm=t=>p(side*t*extent,height+.085*Math.sin(t*Math.PI)-.035*t,.053+.024*Math.sin(t*6+side))
    let last=base
    for(let i=1;i<=5;i++) {
      const t=i/5, joint=arm(t), shoot=p(joint[0]-x+side*(.055+.035*rng()),joint[1]-y+.095+rng()*.16,.11+rng()*.10)
      m.rod(last,joint,.036-.022*t,bark,'bark',6,.031-.018*t)
      m.rod(joint,shoot,.014,bark,'bark',5,.006)
      for(let j=0;j<5;j++) {
        const u=(j+.5)/5, root=joint.map((v,axis)=>mix(v,shoot[axis],u))
        blade(root,(i+j)*2.39+side*.6+.44*rng(),.102+.061*rng())
      }
      if((i+2*k+(side>0 ? 1:0))%5===0) {
        const f=[joint[0]+side*.042,joint[1]-.13,joint[2]+.086]
        m.rod(joint,[f[0],f[1]+.086,f[2]],.008,bark,'bark',5)
        m.lathe(...f,[[0,.017],[.027,.051],[.06,.055],[.094,.027],[.122,.012]],'#b4a664','leaf',8)
      }
      last=joint
    }
  }
}

function pearGarden(m, grade, front) {
  const near=front+1.21, far=front+2.10
  for (const [left,right] of [[-2.72,-.47],[-.46,1.18]]) {
    const height=Math.max(grade(right,near),grade(left,near))+.22
    stoneBlock(m,grade,left,right,near,far,height,'#aaa799')
    m.box((left+right)/2,height+.014,(near+far)/2,right-left-.14,.028,far-near-.14,'#7d7360','ground')
    for (const z of [near+.043,far-.043]) m.box((left+right)/2,height+.054,z,right-left,.105,.086,limestone,'stone')
    for (const x of [left+.04,right-.04]) m.box(x,height+.05,(near+far)/2,.08,.10,far-near-.12,limestone,'stone')
    if(left < -1) espalier(m,(left+right)/2,height+.022,near+.27)
    else for(let j=0;j<4;j++) leaves(m,left+.23+j*.38,height+.024,near+.44+.077*Math.sin(j*2),.56+j%2*.13,279+j,j===2)
  }
}

// A small projecting sample cupboard on the end wall has its own back, shelves and operable glass lights.
function pigmentWindow(m,lot) {
  const trim='#657b76', oak='#98836a', glass='#b1beb6'
  m.at(-lot.w/2,0,-.11,-Math.PI/2,a=>{
    const half=.86, sill=1.03, head=2.03, depth=.41
    for(const s of [-1,1]) {
      a.box(s*(half-.036),(head+sill)/2,depth/2,.072,head-sill,depth,oak,'outsidewood')
      a.beam([s*.64,.70,.027],[s*.64,sill-.04,.34],.061,.072,trim,'iron')
    }
    a.box(0,(head+sill)/2,.057,1.64,.95,.06,'#b4ad91','plaster')
    a.box(0,sill,depth/2,1.79,.085,depth+.053,oak,'outsidewood')
    a.box(0,sill+.46,depth*.43,1.64,.032,depth*.65,oak,'wood')
    a.at(0,head+.036,depth/2,0,b=>b.box(0,0,0,1.86,.059,depth+.15,'#879693','zinc'),.105)
    const pigments=['#b28c68','#778e80','#9d766d','#7d858e','#b4a073','#8e8f73']
    const jars=[[-.63,0,.10],[-.43,0,.14],[-.18,0,.095],[.20,0,.12],[.44,0,.093],[.66,0,.14],[-.57,.44,.072],[-.35,.44,.095],[.29,.44,.080]]
    for (const [i,[x,h,r]] of jars.entries()) {
      const y=sill+.047+h
      a.lathe(x,y,.245,[[0,r*.73],[.018,r],[r*1.48,r],[r*1.75,r*.81],[r*1.86,r*.74]],pigments[i%pigments.length],'ceramic',12)
      a.disk(x,y+r*1.88,.245,r*.85,.028,'#a59d88','zinc',12)
      a.box(x,y+r*.80,.245+r*.99,r*.86,r*.49,.011,'#d0c7aa','paper')
    }
    for(let j=0;j<3;j++) {
      const bay=(half*2-.105)/3, x=(j-1)*bay
      // One top-hinged light stays slightly open over the pigment jars.
      a.at(x,head-.038,depth,0,b=>{
        const h=head-sill-.095
        for(const s of [-1,1]) b.box(s*(bay/2-.022),-h/2,.0,.033,h,.045,trim,'iron')
        for(const yy of [-h+.021,-.021]) b.box(0,yy,0,bay-.036,.040,.050,trim,'iron')
        b.quad([-bay/2+.039,-h+.04,0],[bay/2-.039,-h+.04,0],[bay/2-.039,-.04,0],[-bay/2+.039,-.04,0],glass,'greenGlass')
      },j===1 ? -.16 : 0)
    }
  })
}

export function buildHillEntry(world, lot) {
  const studio=lot.hillEntry==='pearCourt', sign=studio ? 1 : -1
  const c=Math.cos(lot.angle),s=Math.sin(lot.angle)
  const grade=(x,z)=>ground(lot.x+c*x+s*z,lot.z-s*x+c*z)-lot.y
  const front=lot.d/2,door=lot.w*(studio ? -.27 : -.12),top=studio ? .105 : .069
  const startX=door+sign*.58,turnX=studio ? 2.04 : -3.19,width=studio ? 1.06 : .96
  const outerX=turnX+sign*width, lo=Math.min(outerX,turnX),hi=Math.max(outerX,turnX)
  const backZ=front+.076, frontZ=backZ+width
  const street=streetEdge(lot,studio ? 'Printers ascent' : 'Crest passage',-1,lo,hi)
  const setback=studio ? .76 : .65
  const toe=street.map(([x,y,z])=>[x,Math.max(y+.045,grade(x,z-setback-.37)+.057),z-setback])
  const highToe=Math.max(...toe.map(p=>p[1]))
  for(const p of toe) p[1]=Math.max(p[1],highToe-.09)
  const bottom=toe.reduce((h,p)=>h+p[1],0)/toe.length
  const across=Math.abs(turnX-startX), outward=toe.reduce((z,p)=>z+p[2]-frontZ,0)/toe.length, rise=top-bottom
  const count=Math.ceil(rise/.154), upper=Math.round(count*across/(across+outward)),lower=count-upper
  const landingGrade=Math.max(...[lo,hi].flatMap(x=>[backZ,frontZ].map(z=>grade(x,z))))
  const mid=Math.max(top-rise*upper/count,landingGrade+.075),pitch=(top-mid)/upper
  const edgeInset=.062,cap=studio ? '#91836b' : '#82938a'
  world.at(lot.x,lot.y,lot.z,lot.angle,m=>{
    stoneBlock(m,grade,door-sign*.62,startX,front+.02,frontZ,top)
    for(let i=0;i<upper;i++) {
      stoneBlock(m,grade,mix(startX,turnX,i/upper),mix(startX,turnX,(i+1)/upper),backZ,frontZ,top-(i+1)*pitch)
    }
    stoneBlock(m,grade,lo,hi,backZ,frontZ,mid)
    const foot=lowerFlight(m,grade,frontZ,street,mid,toe,lower)
    const rail=(a,b,firstPost=true)=>stairHandrail(m,a,b,cap,studio,firstPost)
    const startBack=door-sign*.56, railZ=frontZ-edgeInset
    rail([startBack,top,front+.12],[startBack,top,railZ])
    rail([startBack,top,railZ],[startX,top,railZ],false)
    rail([startX,top,railZ],[turnX,mid,railZ],false)
    const outside=outerX-sign*edgeInset, railToe=studio ? foot.at(-1) : foot[0]
    if(!studio) {
      const wallEnd=-lot.w/2, level=mix(top,mid,(wallEnd-startX)/(turnX-startX))
      rail([wallEnd,level,backZ+edgeInset],[turnX,mid,backZ+edgeInset])
      rail([turnX,mid,backZ+edgeInset],[outside,mid,backZ+edgeInset],false)
    }
    rail([outside,mid,backZ+edgeInset],[outside,mid,railZ],studio)
    rail([outside,mid,railZ],[outside,railToe[1],railToe[2]-.04],false)
    if(studio) pearGarden(m,grade,front)
    else pigmentWindow(m,lot)
  })
}

// Along the station lane the street runs close to the front walls. The longer flight follows
// the house. A level turning stone and a shorter splayed flight take up the crossfall at the kerb.
export function buildRidgeStoop(world, lot) {
  const c = Math.cos(lot.angle), s = Math.sin(lot.angle)
  const grade = (u,v) => ground(lot.x+c*u+s*v,lot.z-s*u+c*v)-lot.y
  const centre = lot.ridgePorch, hand = Math.sign(centre), door = -lot.w*.12
  const top = .054, half = .465, inner = centre-hand*half, outer = centre+hand*half
  const start = door+hand*.60, closed = door-hand*.68
  const back = lot.d/2+.048, front = back+(hand < 0 ? .83 : .90)
  const edge = []
  for (let x = Math.floor(lot.x)-12; x <= lot.x+12; x+=.5) {
    const [xx,y,z] = streetKerbPoint(ridge,x,-1)
    edge.push([(xx-lot.x)*c-(z-lot.z)*s, y-lot.y, (xx-lot.x)*s+(z-lot.z)*c])
  }
  const kerb = trimStreetEdge(edge,centre-half,centre+half)
  const toe = kerb.map(([x,y,z])=>[x,y+.021,z-.035])
  const upperRun = Math.abs(inner-start)
  const lowerRun = toe.reduce((v,p)=>v+p[2]-front,0)/toe.length
  const bottom = toe.reduce((v,p)=>v+p[1],0)/toe.length
  const turn = Math.max(mix(top,bottom,upperRun/(upperRun+lowerRun)),
    ...[inner,outer].flatMap(x=>[back,front].map(z=>grade(x,z)+.068)))
  const upper = Math.ceil((top-turn)/.175), lower = Math.ceil((turn-Math.min(...toe.map(p=>p[1])))/.179)
  const tone = lot.style==='dutch' ? '#b2b2a4' : '#bab7a8'
  const cap = lot.style==='bay' ? '#907d63' : '#708077'
  world.at(lot.x,lot.y,lot.z,lot.angle,m=>{
    stoneBlock(m,grade,closed,start,back,front,top,tone)
    for (let i=1;i<=upper;i++) stoneBlock(m,grade,mix(start,inner,(i-1)/upper),mix(start,inner,i/upper),
      back,front,mix(top,turn,i/upper),tone)
    stoneBlock(m,grade,inner,outer,back,front,turn,tone)
    const last = lowerFlight(m,(u,v)=>grade(u,v)+.076,front,kerb,turn,toe,lower,[])
    const rail = (a,b,first=true) => stairHandrail(m,a,b,cap,lot.style==='bay',first)
    const railZ=front-.054, railX=outer-hand*.046, end=hand>0 ? last.at(-1) : last[0]
    rail([closed+hand*.045,top,back+.035],[closed+hand*.045,top,railZ])
    rail([closed+hand*.045,top,railZ],[start,top,railZ],false)
    rail([start,top,railZ],[inner,turn,railZ],false)
    rail([inner,turn,back+.046],[railX,turn,back+.046])
    rail([railX,turn,back+.046],[railX,turn,railZ],false)
    rail([railX,turn,railZ],[railX,end[1],end[2]-.024],false)
    // The high end of the foundation has room for an outside cellar vent beneath the sill.
    const grilleX=door-hand*1.12, grilleZ=lot.d/2+.104, grilleY=-.43
    m.box(grilleX,grilleY,grilleZ,.50,.32,.079,'#a29e8b','stone')
    m.box(grilleX,grilleY,grilleZ+.046,.405,.235,.025,'#505c59','iron')
    for (let j=0;j<5;j++) m.box(grilleX-.154+j*.077,grilleY,grilleZ+.066,.017,.22,.016,'#858880','iron')
    if (lot.style==='bay'||lot.style==='inn') pot(m,closed+hand*.17,top,back+.22,.42,lot.id+63,lot.style==='bay')
    else {
      const x=closed+hand*.12, z=back+.26
      for(const v of [-.12,.12]) m.box(x,top+.064,z+v,.029,.13,.035,'#6e756b','iron')
      m.box(x,top+.115,z,.046,.064,.28,'#838a7e','iron')
    }
  })
  return { risers:upper+lower, maximumRise:Math.max((top-turn)/upper,...toe.map(p=>(turn-p[1])/lower)),
    minimumGoing:Math.min(upperRun/upper,...toe.map(p=>(p[2]-front)/lower)), kerb }
}
