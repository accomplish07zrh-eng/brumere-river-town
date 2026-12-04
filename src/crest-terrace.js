import { ground } from './valley.js'
import { bench, lamp, leaves, pot } from '#lythomere/objects/brumere-everyday-objects/objects.js'
import { mix } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { buildCrestCourt, buildGalleryFoot } from './crest-court.js'

// Two levels share a wall on the outside of the printer's bend. The studio doors open onto
// the upper pavement, and the long crosswise flight keeps its risers short on this hillside.
export function buildImpressionTerrace(m,l,ledger) {
  const c=Math.cos(l.angle),s=Math.sin(l.angle),front=l.d/2
  const world=(x,z)=>[l.x+c*x+s*z,l.z-s*x+c*z], terrain=(u,v)=>ground(...world(u,v))-l.y
  const reg=(x,y,z,h)=>{const [xx,zz]=world(x,z);ledger.lamps.push([xx,l.y+y,zz,h])}
  const chalk='#bdbdae', dressed='#a1a79c', stone='#949b91', bronze='#7d8173'
  m.at(l.x,l.y,l.z,l.angle,a=>{
    function block(x,z,w,d,top,colour=stone,finish='stone') {
      const low=Math.min(...[-1,1].flatMap(i=>[-1,1].map(j=>terrain(x+i*w/2,z+j*d/2))))-.20
      a.box(x,(low+top)/2,z,w,top-low,d,colour,finish)
    }
    // Raised court includes the deep footing under the glazed studio on the downhill side.
    block(0,0,l.w+.13,l.d+.13,.03)
    const courtY=.1865, left=-4.33, right=2.37
    block((left+right)/2,front+.41,right-left,.99,.13)
    a.box((left+right)/2,.145,front+.42,right-left+.07,.083,1.04,chalk,'pave')
    // The two flights tuck into the inside of the road bend. The lower landing opens
    // at street level, and the turning landing joins both flights at exactly the same height.
    const topX=.25, turn=-3.49, toe=-.69, firstZ=front+1.41, lowerZ=front+2.49, width=1.06
    const bottom=terrain(toe,lowerZ-width/2)+.059, rise=courtY-bottom
    const risers=Math.ceil(rise/.163), upperCount=Math.round(risers*.53), turnY=courtY-rise*upperCount/risers
    function rail(x0,z0,y0,x1,z1,y1,startPost=true,postFooting=0) {
      const n=Math.max(1,Math.ceil(Math.hypot(x1-x0,z1-z0)/.74))
      for(let j=startPost?0:1;j<=n;j++){
        const t=j/n, x=mix(x0,x1,t),z=mix(z0,z1,t),y=mix(y0,y1,t)
        a.box(x,y+.46-postFooting/2,z,.042,.90+postFooting,.046,bronze,'iron')
      }
      a.rod([x0,y0+.91,z0],[x1,y1+.91,z1],.031,'#9b947e','brass',8)
      a.rod([x0,y0+.45,z0],[x1,y1+.45,z1],.014,bronze,'iron',6)
    }
    function flight(from,to,z,high,low,n,side) {
      const tread=(to-from)/n
      for(let j=0;j<n;j++) {
        const x=from+tread*(j+.5), level=mix(high,low,(j+1)/n)
        block(x,z,Math.abs(tread)+.002,width,level,dressed)
        a.box(x+tread*.40,level+.004,z,Math.abs(tread)*.21,.027,width+.018,chalk,'stone')
      }
      rail(from,z+side*(width/2-.032),high,to,z+side*(width/2-.032),low)
    }
    block(topX+.435,firstZ+.03,.87,width-.06,courtY)
    flight(topX,turn,firstZ,courtY,turnY,upperCount,1)
    block(turn-.42,(firstZ+lowerZ)/2,.84,lowerZ-firstZ+width,turnY)
    const landingX=turn-.84, gateBack=firstZ+.12, gateFront=lowerZ+.17
    rail(turn-.80,firstZ-width/2+.026,turnY,turn-.80,gateBack,turnY)
    rail(turn-.80,gateFront,turnY,turn-.80,lowerZ+width/2-.026,turnY)
    rail(turn-.80,lowerZ+width/2-.026,turnY,turn,lowerZ+width/2-.026,turnY,false)
    flight(turn,toe,lowerZ,turnY,bottom,risers-upperCount,1)
    rail(left,front+.915,courtY,topX-.025,front+.915,courtY)
    rail(topX+.91,front+.915,courtY,right-.03,front+.915,courtY)
    rail(right-.03,front+.915,courtY,right-.03,front,courtY)
    rail(topX+.84,firstZ-width/2+.03,courtY,topX+.84,firstZ+width/2-.03,courtY)
    buildGalleryFoot(a,l,terrain,{toe,lowerZ,width,bottom})
    buildCrestCourt(a,l,terrain,{turnY,landingX,gateBack,gateFront},rail)
    // Two terraced herb beds follow the flank instead of obstructing the through-flight.
    for(const [x,z0,w,d] of [[-4.91,front-.51,.84,1.59],[-4.94,front+.90,.78,.99]]) {
      const h=terrain(x,z0)+.51;block(x,z0,w,d,h,stone)
      a.box(x,h+.055,z0,w+.11,.10,d+.11,chalk,'stone');a.box(x,h+.12,z0,w-.13,.05,d-.15,'#877e68','ground')
      for(let j=0;j<5;j++)leaves(a,x+.15*Math.sin(j*3),h+.13,z0+(j/4-.5)*(d-.36),.69,j+9,j%3===0)
    }
    bench(a,-1.62,courtY,front+.51,Math.PI,1.37)
    pot(a,-3.01,.189,front+.57,.69,71,true)
    lamp(a,2.18,courtY,front+.66,reg,2.28)
    lamp(a,turn-.61,turnY,lowerZ+.35,reg,2.10)
  })
}
