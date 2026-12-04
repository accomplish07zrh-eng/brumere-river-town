import { ground } from './valley.js'
import { mix, random, TAU } from '#lythomere/objects/brumere-everyday-objects/model.js'

const goldenAngle = 2.39996323
const stone = '#b5b9ac', oak = '#97846e', bark = '#847772'
const soilAt = (x,z,h=0) => [x,ground(x,z)+h,z]
function tepals(m,p,a,size,bud,tone) {
  const [x,y,z]=p, petals=bud?4:7
  for(let j=0;j<petals;j++){
    const t=a+TAU*j/petals, dx=Math.cos(t), dz=Math.sin(t)
    const point=(forward,up,across)=>[x+(dx*forward-dz*across)*size,y+up*size,z+(dz*forward+dx*across)*size]
    const k=bud?.48:1, h=bud?1.18:1, width=bud?.205:.335
    const mid=point(.48*k,.49*h,0), rim=point(.93*k,.81*h,.018)
    const l=point(.41*k,.54*h,-width), r=point(.41*k,.54*h,width)
    const l2=point(.86*k,.88*h,-width*.81), r2=point(.86*k,.88*h,width*.76)
    const tip=point((bud?.32:1.095),(.96+.09*Math.cos(j))*h,-.025)
    m.tri(p,mid,l,tone,'petal');m.tri(p,r,mid,tone,'petal')
    m.quad(l,mid,rim,l2,tone,'petal');m.quad(mid,r,r2,rim,tone,'petal')
    m.tri(l2,rim,tip,tone,'petal');m.tri(rim,r2,tip,tone,'petal')
  }
}
function magnoliaLeaf(m, p, a, length, rise, tone) {
  const dx=Math.cos(a), dz=Math.sin(a)
  const at=(u,w,h)=>[p[0]+length*(dx*u-dz*w),p[1]+length*(h+rise*u),p[2]+length*(dz*u+dx*w)]
  const keel=at(.56,0,.098), tip=at(1,0,-.09), left=at(.53,-.185,.047),right=at(.53,.178,.05)
  m.quad(p,left,tip,keel,tone,'leaf');m.quad(p,keel,tip,right,tone,'leaf')
}
function magnolia(m,x,z,size,seed) {
  const r=random(seed), y=ground(x,z)+.089
  const root=[x,y-.10,z], limbs=[[-.62,.29,1.32],[.65,.08,1.58],[.14,-.81,1.89],[-.08,.55,2.05]]
  for(const [i,[dx,dz,lift]] of limbs.entries()) {
    const heel=[x+.29*dx*size,y+.56*size,z+.30*dz*size]
    const fork=[x+dx*.72*size,y+lift*size,z+dz*.72*size]
    m.rod(root,heel,(i===0?.15:.112)*size,bark,'bark',9,.085*size)
    m.rod(heel,fork,.088*size,bark,'bark',8,.068*size)
    for(let j=0;j<3;j++){
      const theta=Math.atan2(dz,dx)+(j-1)*.94+(r()-.5)*.37
      const elbow=[fork[0]+Math.cos(theta)*(.30+.40*r())*size,fork[1]+(.35+.55*r())*size,fork[2]+Math.sin(theta)*(.34+.42*r())*size]
      m.rod(fork,elbow,.065*size,bark,'bark',8,.037*size)
      for(let k=0;k<4;k++){
        const at=theta+(k-1.5)*.63, reach=(.53+r()*.61)*size
        const tip=[elbow[0]+Math.cos(at)*reach,elbow[1]+(.27+r()*.61)*size,elbow[2]+Math.sin(at)*reach]
        m.rod(elbow,tip,.034*size,bark,'bark',6,.012*size)
        for(let q=0;q<4;q++){
          const u=.24+.20*q, start=elbow.map((v,h)=>mix(v,tip[h],u)), bearing=at+(q%2?1:-1)*(.73+r()*.76)
          const run=(.13+r()*.22)*size, end=[start[0]+Math.cos(bearing)*run,start[1]+(.10+.16*r())*size,start[2]+Math.sin(bearing)*run]
          m.rod(start,end,.014*size,'#796e65','bark',5,.007*size)
          const bud=r()<.18, hue=['#dfb9c1','#efcfc4','#e5cbd3','#edddd2','#c89eac'][Math.floor(r()*5)]
          tepals(m,end,bearing,(bud?.075:.126)*size*(.89+.34*r()),bud,hue)
          const green=q%2?'#9da484':'#9da696'
          magnoliaLeaf(m,start,bearing+.7,(.19+.11*r())*size,.26,green)
          if((q+k)%3!==0) magnoliaLeaf(m,end,bearing-.95,.18*size,.12,'#b6ba8f')
          if(q===3 || (k+j)%3===1 && q===1){
            const b=bearing+.69, shoot=[end[0]+.15*size*Math.cos(b),end[1]+(.15+.13*r())*size,end[2]+.15*size*Math.sin(b)]
            m.rod(end,shoot,.009*size,bark,'bark',5,.004*size)
            tepals(m,shoot,b,(.085+.027*r())*size,q===1,hue)
          }
        }
      }
    }
  }
}
const walkPoint = (u,offset) => {
  const x=mix(57.26,66.85,u),z=-4.02+.58*Math.sin(Math.PI*u)+2.61*u*u+offset
  return soilAt(x,z,.122)
}
function iris(m,x,z,r) {
  const y=ground(x,z)+.082
  for(let k=0;k<6;k++){
    const a=k*goldenAngle+r(),dx=Math.cos(a),dz=Math.sin(a),h=.28+.24*r(),w=.029
    m.quad([x-w*dz,y,z+w*dx],[x+w*dz,y+.004,z-w*dx],[x+dx*.13+w*dz,y+h*.71,z+dz*.13-w*dx],[x+dx*.12-w*dz,y+h*.70,z+dz*.12+w*dx],'#789583','leaf')
    m.tri([x+dx*.12-w*dz,y+h*.70,z+dz*.12+w*dx],[x+dx*.20,y+h,z+dz*.20],[x+dx*.13+w*dz,y+h*.71,z+dz*.13-w*dx],'#99ad8d','leaf')
  }
  if(r()>.56)return
  const bloom=[x+.07,y+.55+r()*.20,z+.03];m.rod([x,y,z],bloom,.010,'#788c6e','grass',5)
  const hue=r()<.53?'#b4a1bc':'#c8bdc9'
  for(let i=0;i<3;i++){
    const a=TAU*i/3+z,dx=Math.cos(a),dz=Math.sin(a),p=(u,v,side)=>[bloom[0]+dx*u-dz*side,bloom[1]+v,bloom[2]+dz*u+dx*side]
    m.quad(bloom,p(.062,.037,-.034),p(.115,-.04,0),p(.062,.033,.034),hue,'petal')
    m.tri(bloom,p(.018,.014,-.013),p(.059,.034,.002),'#dfbd72','petal')
    m.quad(bloom,p(.013,.057,-.022),p(.043,.115,0),p(.018,.065,.025),hue,'petal')
  }
}

// A shortcut from the teahouse lane to the ferry. The clay-lined swale catches water on the
// uphill side; an opening at the end of the curving seat leads straight onto the public quay.
export function ferryGarden(m) {
  const r=random(9874),n=28,walk=.59
  for(let j=0;j<n;j++){
    const u=j/n,v=(j+1)/n, a=walkPoint(u,walk),b=walkPoint(v,walk),c=walkPoint(v,-walk),d=walkPoint(u,-walk)
    m.quad(a,b,c,d,'#c3bdad','pave',[a,b,c,d].map(p=>[p[0],p[2]]))
    if(j<4||j>23)continue
    const edge=k=>walkPoint(k,-walk-.16), near=edge(u),far=edge(v)
    m.beam(near,far,.12,.26,stone,'stone')
    const bankPoint=k=>walkPoint(k,-walk-.49-.41*Math.sin(k*Math.PI))
    const fa=bankPoint(u),fb=bankPoint(v),p=[near,far,fb,fa];p.forEach(q=>q[1]-=.048)
    m.quad(...p,'#6e766d','ground',p.map(q=>[q[0],q[2]]))
    if(j%6!==1){
      const x=mix(near[0],fb[0],r()), z=mix(near[2],fb[2],.30+r()*.62)
      const count=1+Math.floor(3*r())
      for(let shoot=0;shoot<count;shoot++) iris(m,x+(r()-.5)*.26,z+(r()-.5)*.20,r)
    }
    if(j>=8 && j<=16){
      // A gravel resting bay keeps the whole width of the through-path clear in front of the seat.
      const verge=[walkPoint(u,walk),walkPoint(u,walk+.90),walkPoint(v,walk+.90),walkPoint(v,walk)]
      m.quad(...verge,'#abac97','ground',verge.map(p=>[p[0],p[2]]))
    }
    if(j>=9 && j<=15){
      for(const off of [.40,.54,.68]){
        const q=walkPoint(u,walk+off),e=walkPoint(v,walk+off);q[1]+=.47;e[1]+=.47
        m.beam(q,e,.068,.127,oak,'outsidewood')
      }
      if(j%3===0){const q=walkPoint(u,walk+.54);m.box(q[0],q[1]+.20,q[2],.15,.43,.37,'#9ca699','stone')}
    }
  }
  magnolia(m,60.35,-5.87,1.19,567)
  // Petals near the drip line settle along its sheltered side, away from the main footfall.
  for(let k=0;k<42;k++){
    const a=r()*TAU,dist=1.72*Math.sqrt(r()),x=60.28+Math.cos(a)*dist,z=-5.63+Math.sin(a)*dist
    const y=ground(x,z)+.142,dx=.05*Math.cos(a),dz=.05*Math.sin(a)
    m.quad([x,y,z],[x+dx*.62-dz*.31,y+.012,z+dz*.62+dx*.31],[x+dx,y+.009,z+dz],[x+dx*.62+dz*.27,y+.005,z+dz*.62-dx*.27],'#cdb3ac','cloth')
  }
}
