import { instrumentLamp } from '#lythomere/architecture/brumere-houses-and-shops/station-homes.js'
import { studioLamp } from '#lythomere/architecture/brumere-houses-and-shops/drawing-room.js'
import { bindingLamp } from '#lythomere/architecture/brumere-houses-and-shops/binding-loft.js'
import * as T from 'three'
import { fieldBounds, fieldUV } from './world-domain.js'
import { civicAnchors } from '#lythomere/architecture/brumere-civic-buildings/civic/fixtures.js'
import { fountainLightAnchors } from '#lythomere/objects/brumere-orbital-fountain/orbital-fountain.js'
import { railY,railZ,tangent } from './valley.js'

export const roomGrid={value:null}, roomEmitters={value:null}
const shifts={wheelshop:1,gaugehouse:3,markethall:2,cornerinn:1,tearoom:1,florist:2,sailworks:2,readingroom:1,hillgallery:1}
// Each opening keeps its own room-space source and beam. Tile indices only cull lights;
// incident direction, distance, surface normal, wet sheen and the town's clock remain live.
export function surveyRoomLights(lots) {
  const emitters=[]
  function add(p,q,reach,power,shift,amber,floor=-1000) {
    const axis=new T.Vector3(q[0]-p[0],q[1]-p[1],q[2]-p[2]).normalize().toArray()
    emitters.push({p,axis,reach,power,shift,amber,floor})
  }
  for(const l of lots) {
    const c=Math.cos(l.angle),s=Math.sin(l.angle),world=([x,y,z])=>[l.x+x*c+z*s,l.y+y,l.z-x*s+z*c]
    for(const light of civicAnchors(l).lights){
      const duty=/door|porch|entry|bedroom/.test(light.name), trading=l.style==='markethall', reach=duty?3.55:trading?4.45:3.25
      // The timber floor of the observation room screens the riverbank below its lamp.
      const lightFloor = l.style === 'gaugehouse' ? l.y + .12 : -1000
      add(world(light.position),world(light.target),reach,trading?3.85:duty?2.35:2.90,duty?3:shifts[l.style],trading?.67:.52,lightFloor)
    }
    if(l.style==='bindery'){const [x,y,z]=bindingLamp(l);add(world([x,y,z]),world([x+.12,y-.173,z-.17]),1.75,2.1,1,.31)}
    if (l.style==='atelierLoft') {
      const [x,y,z]=studioLamp(l)
      add(world([x,y,z]),world([x+.08,2.54,z-.14]),1.85,1.95,1,.32,l.y+2.095)
    }
    if(l.ridgePorch && l.style==='bay') {
      const [x,y,z]=instrumentLamp(l)
      add(world([x,y,z]),world([x+.39,1.1,z-.09]),2.2,2.35,1,.32,l.y+.80)
    }
    if(l.style==='dyehouse')add(world([.26,2.12,.14]),world([.23,.64,.49]),3.65,3.25,1,.44)
    if(l.style==='stationhouse')for(const z of [-1,1])add(world([0,4.77,z]),world([.3,2.4,z+.5]),4.85,4.3,3,.53)
  }
  for(const u of [-4.10,.2,4.35]) {
    const x=14+u, z=railZ(14)-2.15-u*Math.tan(tangent(railZ,14)), y=railY(14)+2.10
    add([x,y,z],[x-.1,y-1.65,z+.4],4.2,4.0,3,.47)
  }
  const bulb = fountainLightAnchors.core
  add(bulb, [bulb[0] - .21, bulb[1] - 1.85, bulb[2] + .50], 2.9, .94, 0, .40)
  const poolPower = { 'high-band': [4.6, 3.9, .24], 'pool-bed': [2.15, .65, .12], 'jet-graze': [2.1, 1.45, .20] }
  for (const lamp of fountainLightAnchors.pool) {
    const [reach, power, amber] = poolPower[lamp.id]
    add(lamp.position, lamp.target, reach, power, 0, amber)
  }
  const cols=fieldBounds.width,rows=fieldBounds.depth,grid=new Uint8Array(cols*rows*4),data=new Float32Array((emitters.length+1)*12)
  for(const [i,e] of emitters.entries()) {
    const at=(i+1)*12
    data.set([...e.p,e.reach,...e.axis,e.power,e.shift,e.amber,e.floor,0],at)
  }
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++) {
    const x=fieldBounds.west+i+.5,z=fieldBounds.north+j+.5
    const nearby=[]
    for(let k=0;k<emitters.length;k++) {
      const e=emitters[k],d=Math.hypot(x-e.p[0],z-e.p[2]);if(d<e.reach+.72)nearby.push([k+1,d/e.reach])
    }
    nearby.sort((a,b)=>a[1]-b[1]);for(let k=0;k<Math.min(4,nearby.length);k++)grid[(j*cols+i)*4+k]=nearby[k][0]
  }
  roomGrid.value=new T.DataTexture(grid,cols,rows)
  roomEmitters.value=new T.DataTexture(data,3,emitters.length+1,T.RGBAFormat,T.FloatType)
  for(const texture of [roomGrid.value,roomEmitters.value]){texture.minFilter=texture.magFilter=T.NearestFilter;texture.needsUpdate=true}
  return ()=>{roomGrid.value.dispose();roomEmitters.value.dispose()}
}
export const roomLightingGLSL=`
uniform sampler2D roomGrid, roomEmitters;
vec3 workingLight(vec3 P,vec3 N){
  ivec4 ids=ivec4(texture2D(roomGrid,${fieldUV('P.xz')})*255.+.5);
  vec3 radiance=vec3(0.);
  for(int i=0;i<4;i++){
    int id=ids[i]; if(id==0)break;
    vec4 source=texelFetch(roomEmitters,ivec2(0,id),0),beam=texelFetch(roomEmitters,ivec2(1,id),0);
    vec4 schedule=texelFetch(roomEmitters,ivec2(2,id),0);
    vec3 towards=source.xyz-P;float d2=dot(towards,towards),r2=source.w*source.w;
    vec3 L=towards*inversesqrt(.015+d2);
    float facing=max(0.,dot(N,L)),aperture=.055+.945*smoothstep(-.20,.77,dot(-L,beam.xyz));
    float gain=shiftGains[int(schedule.x+.1)];
    float aboveFloor=smoothstep(schedule.z-.065,schedule.z-.004,P.y);
    float power=aboveFloor*(.05+lamplight*(.21+.79*gain))*beam.w*(1.-smoothstep(.47*r2,r2,d2));
    radiance+=mix(vec3(1.,.75,.54),vec3(1.,.53,.29),schedule.y)*power*aperture*(.055+.945*facing)/(.48+d2);
  }
  return radiance;
}`
