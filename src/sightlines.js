import { Vector3, FrontSide, BackSide } from 'three'

// A pan or a zoom does not change the direction of a sightline in this town.
// Distances are stored along that ray, independently of screen size, time and weather.
export const townDirection = new Vector3(.46,.72,1).normalize()
const side = new Vector3(townDirection.z,0,-townDirection.x).normalize()
const up = new Vector3().crossVectors(townDirection,side)
const spacing=.19, left=-123, bottom=-79, columns=1272, rows=850, empty=-32768
export function projectVertices(positions) {
  const result=new Float32Array(positions.length)
  for(let i=0;i<positions.length;i+=3){
    const x=positions[i], y=positions[i+1], z=positions[i+2]
    result[i]=(x*side.x+z*side.z-left)/spacing
    result[i+1]=(x*up.x+y*up.y+z*up.z-bottom)/spacing
    result[i+2]=(x*townDirection.x+y*townDirection.y+z*townDirection.z)*100
  }
  return result
}
const occluders = new Set(['ground','roof','clayTile','plaster','stone','brick','wood','outsidewood','iron','zinc','paint','pave','macadam','setts'])
export function measureSightlines(scene, rooms) {
  const field=new Int16Array(columns*rows).fill(empty), removable=new Set(rooms.map(r=>r.group))
  function visit(mesh){
    if(removable.has(mesh))return
    if(mesh.isMesh && !mesh.isInstancedMesh && occluders.has(mesh.name) && !mesh.material.transparent){
      const p=projectVertices(mesh.geometry.attributes.position.array), indices=mesh.geometry.index.array
      for(let i=0;i<indices.length;i+=3){
        const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3, ax=p[a],ay=p[a+1],az=p[a+2]
        const bx=p[b]-ax,by=p[b+1]-ay,cx=p[c]-ax,cy=p[c+1]-ay,det=bx*cy-by*cx
        if(det<.0001)continue
        const x0=Math.max(0,Math.floor(ax+Math.min(0,bx,cx))),x1=Math.min(columns-1,Math.floor(ax+Math.max(0,bx,cx)))
        const y0=Math.max(0,Math.floor(ay+Math.min(0,by,cy))),y1=Math.min(rows-1,Math.floor(ay+Math.max(0,by,cy)))
        const bz=p[b+2]-az,cz=p[c+2]-az, sx=(bz*cy-cz*by)/det, sy=(bx*cz-cx*bz)/det
        const edgeU=.5*(Math.abs(cy)+Math.abs(cx)),edgeV=.5*(Math.abs(by)+Math.abs(bx)),edgeW=.5*(Math.abs(cy-by)+Math.abs(cx-bx))
        for(let j=y0;j<=y1;j++)for(let k=x0;k<=x1;k++){
          const dx=k+.5-ax,dy=j+.5-ay,u=dx*cy-dy*cx,v=bx*dy-by*dx
          // The whole cell must lie inside one permanent, opaque face. Gaps remain open.
          if(u<edgeU || v<edgeV || det-u-v<edgeW)continue
          const d=Math.floor(az+sx*dx+sy*dy-.5*(Math.abs(sx)+Math.abs(sy)))
          const at=j*columns+k;if(d>field[at])field[at]=d
        }
      }
    }
    for(const child of mesh.children)visit(child)
  }
  visit(scene);return field
}
export function townPointVisible(field, x, y, z) {
  const i = Math.floor((x * side.x + z * side.z - left) / spacing)
  const j = Math.floor((x * up.x + y * up.y + z * up.z - bottom) / spacing)
  if (i < 0 || i >= columns || j < 0 || j >= rows) return true
  const depth = x * townDirection.x + y * townDirection.y + z * townDirection.z
  return field[j * columns + i] <= (depth + .26) * 100
}
export function visibleFromTown(field,p,a,b,c,sided){
  const ax=p[a],ay=p[a+1],bx=p[b],by=p[b+1],cx=p[c],cy=p[c+1]
  const facing=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay)
  if(sided===FrontSide && facing<-.0001 || sided===BackSide && facing>.0001)return false
  const x0=Math.floor(Math.min(ax,bx,cx)),x1=Math.floor(Math.max(ax,bx,cx)),y0=Math.floor(Math.min(ay,by,cy)),y1=Math.floor(Math.max(ay,by,cy))
  if(x0<0 || y0<0 || x1>=columns || y1>=rows || (x1-x0+1)*(y1-y0+1)>128)return true
  const closest=Math.max(p[a+2],p[b+2],p[c+2])+9
  for(let j=y0;j<=y1;j++)for(let k=x0;k<=x1;k++)if(field[j*columns+k]<=closest)return true
  return false
}
