import * as T from 'three'
import {gzipSync} from 'node:zlib'
import {measureSightlines} from '../src/sightlines.js'
import {layout, depositTerrain} from '../src/geography.js'
import {valleyCover} from '../src/landscape.js'
import {Model} from '#lythomere/objects/brumere-everyday-objects/model.js'
import {buildMasonry} from '../src/masonry.js'
import {makeMaterials} from '#lythomere/atmosphere/brumere-surface-finishes/surfaces.js'
import {surveyValley} from '../src/daylight-field.js'
import {bakeStreetLight} from '../src/street-light.js'
import {surfaceFinishes} from '#lythomere/atmosphere/brumere-surface-finishes/surface-textures.js'

export function bakeSite() {
  const parts={}, sections=[];let size=0
  function store(key, a){
    parts[key]=[a.constructor.name,size,a.length]
    sections.push(Buffer.from(a.buffer,a.byteOffset,a.byteLength)); size+=a.byteLength
    const pad=(4-size%4)%4; if (pad){sections.push(Buffer.alloc(pad));size+=pad}
  }
  const lots=layout(), mats=makeMaterials(null,true), terrainModel=new Model(mats)
  depositTerrain(terrainModel,valleyCover(lots))
  const land=terrainModel.finish('River valley'), terrain=[]
  for(const mesh of land.children){
    const {geometry,name,castShadow}=mesh;terrain.push({name,castShadow})
    for(const [key,attribute] of Object.entries(geometry.attributes))store(`terrain/${name}/${key}`,attribute.array)
    store(`terrain/${name}/indices`,geometry.index.array)
  }
  const scene=new T.Scene(), ledger={rooms:[],chimneys:[],lamps:[],shadows:[],berths:[]}
  buildMasonry(scene,mats,lots,ledger,land)
  store('sightlines',measureSightlines(scene,ledger.rooms))
  const daylight=surveyValley(lots,scene), streets=bakeStreetLight(lots,ledger.lamps)
  store('sky',daylight.access.image.data);store('shelter',daylight.surface.image.data)
  store('streets',streets.image.data);store('shifts',streets.userData.shifts.image.data)
  for(const [kind,finish] of Object.entries(surfaceFinishes()))
    for(const key of ['map','normalMap','roughnessMap']) store(`${kind}/${key}`,finish[key].image.data)
  const header=Buffer.from(JSON.stringify({parts,terrain,lanterns:streets.userData.lanterns,frontages:streets.userData.frontages}),'utf8')
  const prefix=Buffer.alloc(Math.ceil((4+header.length)/4)*4);prefix.writeUInt32LE(header.length); header.copy(prefix,4)
  return gzipSync(Buffer.concat([prefix,...sections]),{level:7})
}
