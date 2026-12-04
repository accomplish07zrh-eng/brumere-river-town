import { fieldBounds } from './world-domain.js'
import { extraPavingDistance } from './town-plan.js'
import * as T from 'three'
import { bank, ground, railY, railZ, quay, lane, ridge, upper, crossings, linksX } from './geography.js'
import { clamp, smooth } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { spurSurface } from './spur.js'

// Fractions of visible sky at four heights. Only fixed masonry, earth and the elevated line
// enter this survey. Sky colour and the dominant light direction remain free to change.
const cell = 0.5, width = fieldBounds.width / cell, height = fieldBounds.depth / cell,
  { west, north } = fieldBounds
function field(bytes) {
  const tex = new T.DataTexture(bytes, width, height)
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}
// Project the finished masonry, tiles, cloth awnings and panes onto the weather field.
// A courtyard stays open, and a glazed vault stops rain while still admitting skylight.
const roofMaterials = new Set(['roof','clayTile','zinc','iron','brass','stone','brick','wood','outsidewood',
  'paint','plaster','glass','greenGlass','cloth','linen','pave','setts'])
function measureShelter(scene, topo, canopy, opaque, surface) {
  scene.updateMatrixWorld(true)
  const identity = new T.Matrix4()
  scene.traverse(mesh => {
    if (!mesh.isMesh || mesh.isInstancedMesh || !roofMaterials.has(mesh.name)) return
    const geometry = mesh.geometry, indices = geometry.index?.array
    if (!indices) return
    const vertices = geometry.getAttribute('position')
    const pos = (mesh.matrixWorld.equals(identity) ? vertices : vertices.clone().applyMatrix4(mesh.matrixWorld)).array
    const glass = mesh.name === 'greenGlass' || mesh.name === 'glass'
    for (let k=0; k<indices.length; k+=3) {
      const a=3*indices[k], b=3*indices[k+1], c=3*indices[k+2]
      const ax=pos[a], az=pos[a+2], dx=pos[b]-ax, dz=pos[b+2]-az, ex=pos[c]-ax, ez=pos[c+2]-az
      const area=dx*ez-dz*ex
      if (Math.abs(area)<.003) continue
      const i0=Math.max(0,Math.ceil((ax+Math.min(0,dx,ex)-west)/cell-.5))
      const i1=Math.min(width-1,Math.floor((ax+Math.max(0,dx,ex)-west)/cell-.5))
      const j0=Math.max(0,Math.ceil((az+Math.min(0,dz,ez)-north)/cell-.5))
      const j1=Math.min(height-1,Math.floor((az+Math.max(0,dz,ez)-north)/cell-.5))
      for (let j=j0;j<=j1;j++) for (let i=i0;i<=i1;i++) {
        const x=west+(i+.5)*cell-ax, z=north+(j+.5)*cell-az
        const u=(x*ez-z*ex)/area, v=(dx*z-dz*x)/area
        if (u<-.00001 || v<-.00001 || u+v>1.00001) continue
        const id=j*width+i, y=pos[a+1]+u*(pos[b+1]-pos[a+1])+v*(pos[c+1]-pos[a+1])
        if (y<topo[id]+.81) continue
        canopy[id]=Math.max(canopy[id],y)
        if (!glass) opaque[id]=Math.max(opaque[id],y)
        surface[id*4+2]=255
      }
    }
  })
}
export function surveyValley(lots, scene) {
  const count = width * height,
    topo = new Float32Array(count),
    canopy = new Float32Array(count),
    roofId = new Int16Array(count),
    opaque = new Float32Array(count)
  const access = new Uint8Array(count * 4),
    surface = new Uint8Array(count * 4)
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const x = west + (i + 0.5) * cell,
        z = north + (j + 0.5) * cell,
        id = j * width + i,
        g = x > -105 && x < -40 ? spurSurface(x,z) : ground(x,z)
      topo[id] = g
      canopy[id] = opaque[id] = g
      const trainway = Math.abs(z - railZ(x)),
        river = z > bank(x, -1) && z < bank(x, 1)
      let cover = 0,
        pavement = 0
      if (!river) {
        const edge = Math.min(
          Math.abs(z - quay(x)) - 2.13,
          Math.abs(z - upper(x)) - 1.7,
          Math.abs(z - lane(x)) - 1.75,
          Math.abs(z - ridge(x)) - 1.62,
          Math.abs(z - bank(x, -1) + 1) - 0.91,
          Math.abs(z - bank(x, 1) - 1) - 0.89,
        )
        const cross =
          z > ridge(x) - 1 && z < lane(x) + 1
            ? Math.min(...crossings.map((cx) => Math.abs(x - linksX(cx, z)) - (cx < 0 ? 1.35 : 0.91)))
            : 6
        pavement = 1 - smooth(-0.12, 0.38, Math.min(cross, edge, extraPavingDistance(x, z)))
      }
      if (trainway < 1.09) {
        canopy[id] = opaque[id] = Math.max(g, railY(x) - 0.1)
        cover = 1 - smooth(0.78, 1.1, trainway)
      }
      surface[id * 4] = clamp((g + 2) / 36, 0, 1) * 255
      surface[id * 4 + 1] = pavement * 255
      surface[id * 4 + 2] = cover * 255
    }
  for (const b of lots) {
    const s = Math.sin(b.angle),
      c = Math.cos(b.angle),
      bound = (b.w + b.d) * 0.5 + 2
    const x0 = Math.max(0, Math.floor((b.x - bound - west) / cell)),
      x1 = Math.min(width - 1, Math.ceil((b.x + bound - west) / cell))
    const z0 = Math.max(0, Math.floor((b.z - bound - north) / cell)),
      z1 = Math.min(height - 1, Math.ceil((b.z + bound - north) / cell))
    for (let j = z0; j <= z1; j++)
      for (let i = x0; i <= x1; i++) {
        const dx = west + (i + 0.5) * cell - b.x,
          dz = north + (j + 0.5) * cell - b.z,
          lx = c * dx - s * dz,
          lz = s * dx + c * dz
        const edge = Math.max(Math.abs(lx) - b.w / 2, Math.abs(lz) - b.d / 2),
          id = j * width + i
        if (edge < 0.18) roofId[id] = b.id + 1
        if (lz > b.d / 2 + 0.08 && lz < b.d / 2 + 1.76 && Math.abs(lx) < b.w / 2 + 0.36) {
          surface[id * 4 + 1] = Math.max(surface[id * 4 + 1], 196)
        }
      }
  }
  measureShelter(scene,topo,canopy,opaque,surface)
  const directions = Array.from({ length: 10 }, (_, i) => {
    const a = ((i + 0.35) * Math.PI) / 5
    return [1, 2, 4, 7, 11, 17, 25, 38].map((r) => [
      Math.round(r * Math.cos(a)),
      Math.round(r * Math.sin(a)),
      1 / (r * cell),
    ])
  })
  const levels = [0.16, 2.1, 4.7, 8.2]
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const id = j * width + i,
        y = topo[id],
        district = canopy[id] > y+.81 ? roofId[id] : 0,
        blocked = [0, 0, 0, 0]
      for (const ray of directions) {
        const slope = [0, 0, 0, 0]
        for (const [di, dj, inv] of ray) {
          const u = i + di,
            v = j + dj
          if (u < 0 || u >= width || v < 0 || v >= height) continue
          const other = v * width + u
          if (district && roofId[other] === district) continue
          const dy = Math.max(opaque[other],topo[other]+(canopy[other]-topo[other])*.51) - y
          for (let h = 0; h < 4; h++) slope[h] = Math.max(slope[h], (dy - levels[h]) * inv)
        }
        for (let h = 0; h < 4; h++) blocked[h] += (slope[h] * slope[h]) / (1 + slope[h] * slope[h])
      }
      const covered = canopy[id] > y+.81
      let neighbours = 0
      if (covered && i>3 && j>3 && i<width-4 && j<height-4) {
        for (const delta of [-3,3,-3*width,3*width]) if (canopy[id+delta]>y+1.0) neighbours++
      }
      for (let h=0;h<4;h++) {
        const altitude=y+levels[h], under=covered ? smooth(.15,.65,canopy[id]-altitude) : 0
        const absorption=.18+.45*smooth(.15,.65,opaque[id]-altitude)
        const ceiling=under*absorption*(.39+.115*neighbours)
        access[id*4+h]=255*(1-blocked[h]/directions.length)*(1-ceiling)
      }
      surface[id * 4 + 3] = clamp((canopy[id] + 2) / 36, 0, 1) * 255
    }
  return daylightFromBytes(access, surface)
}
export function daylightFromBytes(access, surface) {
  return {
    access: field(access), surface: field(surface),
    sample(x,z) {
      const i=Math.floor((x-west)/cell), j=Math.floor((z-north)/cell)
      if(i<0 || j<0 || i>=width || j>=height) return null
      const k=(j*width+i)*4
      return { ground:surface[k]*36/255-2, cover:surface[k+2]/255, top:surface[k+3]*36/255-2,
        sky:[...access.subarray(k,k+4)].map(v=>v/255) }
    },
  }
}
