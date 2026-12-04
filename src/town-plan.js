import { CatmullRomCurve3, Vector3 } from 'three'
import { bank, lane, quay, railZ, ridge, tangent, upper } from './valley.js'

// The south lane follows the old orchard boundary. The narrower walks cut downhill
// to the stone bridge and the boatyard; the east stair passes through a viaduct arch.
function route(name, points, half, material, colour, kerb) {
  const curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)))
  const length = curve.getLength()
  const samples = curve.getSpacedPoints(Math.ceil(length / 0.48)).map(p => [p.x, p.z])
  return { name, samples, half, material, colour, kerb, length }
}
export const orchardRoad = route('Orchard lane', [
  [-55.6, lane(-55.6)], [-51, 25.6], [-45, 32.4], [-36.4, 35.7], [-28, 36.5], [-22, 39.5],
  [-13.6, 42.35], [-4, 41.9], [7.5, 42], [17.6, 44.65], [25.3, 43.9], [33, 40.5],
  [43.3, 36.35], [51.4, 28.7], [55.9, lane(55.9)],
], 1.12, 'macadam', '#958670', true)
function orchardAt(x) {
  const pts = orchardRoad.samples
  const i = pts.findIndex((v, k) => k > 0 && v[0] >= x)
  const a = pts[Math.max(0, i - 1)], b = pts[i < 1 ? pts.length - 1 : i]
  return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])
}
export const bridgeX = 57
export const routes = [
  orchardRoad,
  route('Printers ascent', [[-22.75,upper(-22.75)],[-23.35,-18.6],[-25,railZ(-25)],[-24.65,-28.1],[-21.7,-33.4],[-21.9,-37.6],[-23.15,-41.5],[-22.84,-45.3],[-19.7,-48.9],[-15.8,-51.25],[-11.65,-52.68],[-4,-54.6],[2.25,-52.45],[7.8,-47.55],[8.2,-41.65],[7.35,ridge(7.35)]], .91, 'setts', '#9da399', true),
  route('Wheel shop alley', [[-27.0,-25.06],[-26.55,-25.17],[-25.94,-25.34],[-24.98,-25.42]], .57, 'setts', '#a5ab9f', false),
  route('Crest passage', [[-11.65,-52.68],[-12.55,-55.6],[-13.92,-58.5],[-15.55,-62.1],[-16.35,-64.8],[-15.7,-69.4],[-13.1,-73.25],[-11,-78.5]], .69, 'macadam', '#a3a394', false),
  route('Bell court stairs', [[-25,railZ(-25)],[-20.95,-26.9],[-17.2,-30],[-12.4,-33],[-7.5,-34.6],[.5,ridge(.5)]], .60, 'pave','#b3b4a4', false),
  route('Library walk', [[-22.45, lane(-22.45)], [-22.75, 23.1], [-24.45, 25.9], [-26.65, 28.7], [-26.85, 31.4], [-25.55, 34.3], [-23.4, orchardAt(-23.4)]], .77, 'setts', '#ac9d86', false),
  route('Garden cut', [[24.9, lane(24.9)], [24.45, 34.6], [23.25, 36.9], [24.15, 39.45], [28.25, orchardAt(28.25)]], .61, 'pave', '#a99a80', false),
  route('Mill passage', [[-59.15, quay(-59.15)], [-58.3, -6.1], [-58.75, -9.5], [-60.65, -11.95], [-61.2, upper(-61.2)]], .8, 'setts', '#938473', false),
  route('Quay to the ridge', [[57, bank(57,-1)-.04], [57, quay(57)], [57.5,-5.7], [57.5,upper(57.5)], [55.45,-13.4], [53.15,railZ(53.15)], [52.7,-23.0], [53.5,-28.8], [50.5, ridge(50.5)]], .83, 'setts', '#a29781', false),
  route('Ferry garden approach', [[57,bank(57,1)+.04], [57.25,bank(57,1)+2.35], [55.9,lane(55.9)-3.1], [55.9,lane(55.9)]], .84, 'pave', '#ada088', false),
]

// A small spatial index is shared by land wear, optical surveys and tree planting.
// The baked draws and the distances both use the actual curved carriageway centreline.
const routeBins = new Map(), binSize = 6, binKey = (x,z) => (x + 96) * 256 + z + 96
for (const r of routes) {
  for (let i = 1; i < r.samples.length; i++) {
    const [x,z] = r.samples[i-1], [bx,bz] = r.samples[i], dx=bx-x, dz=bz-z
    const width = r.half + (r.kerb ? .32 : .07), rim = width + 3.6
    const part = { x,z,dx,dz, inv:1/(dx*dx+dz*dz), width }
    for (let ix=Math.floor((Math.min(x,bx)-rim)/binSize);ix<=Math.floor((Math.max(x,bx)+rim)/binSize);ix++)
      for (let iz=Math.floor((Math.min(z,bz)-rim)/binSize);iz<=Math.floor((Math.max(z,bz)+rim)/binSize);iz++) {
        const key=binKey(ix,iz)
        if (!routeBins.has(key)) routeBins.set(key,[])
        routeBins.get(key).push(part)
      }
  }
}
export function routeDistance(x,z) {
  const parts = routeBins.get(binKey(Math.floor(x/binSize),Math.floor(z/binSize)))
  let best=12
  if (parts) for (const p of parts) {
    const u=Math.min(1,Math.max(0,((x-p.x)*p.dx+(z-p.z)*p.dz)*p.inv))
    best=Math.min(best,Math.hypot(x-p.x-u*p.dx,z-p.z-u*p.dz)-p.width)
  }
  return best
}
function boxDistance(x,z,l,r,b,f) { return Math.max(l-x,x-r,b-z,z-f) }
export function extraPavingDistance(x,z) {
  let d=routeDistance(x,z)
  if (x>-25 && x<-6) d=Math.min(d,boxDistance(x,z,-22.1,-8.55,upper(x)+1.65,quay(x)-1.65))
  if (x>2 && x<28) d=Math.min(d,boxDistance(x,z,5.6,24,ridge(x)+2.1,railZ(x)-2.0))
  if (x>42 && x<78) d=Math.min(d,boxDistance(x,z,45,73.5,bank(x,-1)-2.05,bank(x,-1)+.14))
  if (x>35 && x<68) d=Math.min(d,boxDistance(x,z,37,65,bank(x,1)-.08,bank(x,1)+1.65))
  if (x>-31 && x<-16) d=Math.min(d,(Math.hypot((x+23.8)/3.4,(z-30.7)/2.9)-1)*2.9)
  return d
}
export function reservedCivicGround(x,z,r) {
  return extraPavingDistance(x,z) < r+.23 ||
    boxDistance(x,z,-29.15,-18.9,25,34.9) < r ||
    (x>41-r && x<77+r && Math.abs(z-bank(x,-1)) < 2.35+r) ||
    (x>37-r && x<67+r && Math.abs(z-bank(x,1)) < 1.8+r)
}

function beside(street, x, offset, dimensions, style, zone, sign = -1, skew = 0) {
  const [w,d,n] = dimensions
  const axis = tangent(street,x), nx = Math.sin(axis), nz = Math.cos(axis)
  return { x:x+nx*offset, z:street(x)+nz*offset, w,d,n, style,zone,sign,
    wall: '#c6baa1', angle:axis + (offset>0 ? Math.PI : 0) + skew,
    frontGate:[x,street(x)], bespokeCourt:true }
}
function facing([x,z], gate, [w,d,n], style, zone='crest', sign=-1) {
  return { x,z,w,d,n,angle:Math.atan2(gate[0]-x,gate[1]-z),frontGate:gate,zone,style,sign,wall:'#c1beb0',bespokeCourt:true }
}
const cottageSizes={ courtHouse:[6.65,4.8,2], weaversRow:[7.85,4.55,2], gableLodge:[5.35,5.1,2] }

export function extendParcels(lots) {
  // Keep the identities of the trades that moved, including the three furnished workshops.
  function replace(id, plot) { Object.assign(lots[id],plot) }
  function add(plot) { lots.push({id:lots.length,...plot}) }
  replace(2,beside(quay,-29.35,-4.95,[6.45,4.9,3],'cornerinn','quay',3,.025))
  replace(3,beside(quay,-53.2,-4.7,[5,4.3,2],'dutch','quay',9,.04))
  replace(4,beside(quay,-64.1,-4.98,[4.9,4.65,3],'mansard','quay',11,-.055))
  replace(12,beside(quay,45.28,-4.83,[5.05,4.48,2],'workshop','quay',7,.018))
  replace(15,beside(upper,-16.9,-4.38,[9.1,4.95,2],'markethall','upper',10,-.012))
  // These four older houses open onto a steep, narrow north verge. The turn of each stair
  // was surveyed in local coordinates so the foot meets the stone kerb clear of the orchard.
  for (const [id, turn] of [[23,2.9],[28,3.04],[29,-5.10],[30,2.62]]) replace(id,{ ridgePorch:turn })
  replace(22,beside(ridge,-42.8,-4.83,cottageSizes.gableLodge,'gableLodge','hill',-1,-.06))
  replace(24, facing([-28.85,-43.7],[-23.05,-42.6],[5.25,4.1,2],'terraceFlat'))
  replace(25, facing([-16.1,-44.2],[-22.8,-44.3],[5.55,4.5,2],'gableLodge'))
  replace(26,beside(ridge,-9.25,-6.35,cottageSizes.courtHouse,'courtHouse','hill',-1,.13))
  replace(27,beside(ridge,1.25,-5.1,cottageSizes.weaversRow,'weaversRow','hill',-1,-.045))
  replace(38,beside(lane,43.95,-4.55,[7.2,4.25,2],'weaversRow','fore',-1,.09))
  replace(42,{x:41.2,z:railZ(41.2)-5.25,angle:tangent(railZ,41.2),zone:'railward',style:'signal',w:4.7,d:3.05,n:1,sign:8})
  replace(43,{x:13.1,z:-25.35,angle:0,zone:'station',style:'stationhouse',w:10.4,d:4.25,n:2,sign:8,external:true,bespokeCourt:true})
  add(beside(quay,52.20,-4.75,[6.25,4.42,1],'tearoom','wharf',11,.035))
  add(beside(quay,73.45,-5.24,[7.9,4.95,2],'sailworks','wharf',7,-.05))
  add(beside(quay,82.4,-4.63,[4.9,4.1,1],'workshop','wharf',-1,.11))
  add(facing([48.2,-26.5],[53.0,-25.1],[5.85,4.38,2],'florist','upper',9))
  add(beside(upper,68.05,-4.85,[5.25,4.45,2],'bay','upper',-1,.10))
  add(beside(ridge,46.45,-5.1,cottageSizes.courtHouse,'courtHouse','hill',-1,-.16))
  add(beside(ridge,-53.1,-7.75,[5.1,4.5,1],'cottage','hill',-1,.21))
  add(beside(lane,-55.4,-4.7,[7.0,4.5,1],'workshop','fore',-1,.13))
  add(beside(lane,-64,-3.7,[4.85,3.7,1],'cottage','fore',-1,-.15))
  add(beside(lane,64.9,-4,[5,3.95,1],'cottage','fore',-1,.14))
  for (const [centre,gate,dimensions,style,sign,hillEntry] of [
    [[-5.45,-60.5],[-8.35,-54.05],[9.0,6.2,2],'hillgallery',10],
    [[-28.0,-50.5],[-22.05,-46.8],[5.65,4.35,2],'terraceFlat',-1],
    [[-20.8,-55.4],[-17.05,-50.7],[5.9,4.0,2],'atelierLoft',-1,'pearCourt'],
    [[-19.65,-63.25],[-15.8,-62.6],[5.35,3.65,1],'workshop',-1,'colourShop'],
    [[3.25,-61.0],[.2,-53.5],[4.4,3.95,2],'gableLodge',-1],
    [[7.85,-54.4],[4.6,-50.8],[5.35,3.9,2],'atelierLoft',-1],
    [[12.7,-48.65],[7.8,-47.65],[5.9,4.5,2],'terraceFlat',-1],
    [[-9.65,-68.25],[-15.7,-69.4],[4.4,3.6,1],'courtHouse',-1],
    [[-16.8,-35.1],[-16.05,-30.8],[4.85,3.45,1],'atelierLoft',-1],
  ]) add({...facing(centre,gate,dimensions,style,'crest',sign),hillEntry})
  for (const [x,offset,style,skew] of [
    [-45,-4.8,'gableLodge',.09], [-40.5,5.15,'courtHouse',-.11],
    [-32.35,-4.72,'readingroom',-.03], [-14.9,4.85,'weaversRow',.055],
    [-10.35,-5.25,'courtHouse',-.095], [.2,5.35,'gableLodge',.15],
    [12.25,-4.95,'weaversRow',.035], [20.65,5.8,'courtHouse',-.15],
    [35.95,5.1,'gableLodge',.115], [43.6,-4.45,'glasshouse',.055],
  ]) add(beside(orchardAt,x,offset,cottageSizes[style] || (style==='readingroom'?[7.3,5,2]:[4.65,3.85,1]),style,'orchardlane',style==='readingroom'?0:-1,skew))
  add({...facing([-47.6,-8.43],[-47.28,quay(-47.28)],[5.05,4.8,1],'dyehouse','quay'),external:true})
  const gaugeX = -4.63
  add({ x:gaugeX, z:bank(gaugeX,1)-.48, angle:tangent(x=>bank(x,1),gaugeX), w:4.72, d:3.55, n:1, style:'gaugehouse', zone:'watergarden', sign:-1, wall:'#d2d2bb', bespokeCourt:true })
  // The shop occupies the existing railway vault, with its threshold facing the printers’ ascent.
  const wheelX = -31
  add({ x:wheelX, z:railZ(wheelX), angle:tangent(railZ,wheelX), w:5.00, d:2.93, n:1, style:'wheelshop', zone:'viaduct', sign:-1, wall:'#c2c3b0', bespokeCourt:true })
}

