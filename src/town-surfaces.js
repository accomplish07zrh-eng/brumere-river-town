import * as T from 'three'
import { projectVertices, townDirection, visibleFromTown } from './sightlines.js'

const views = new WeakMap()
const viewProjection = new T.Matrix4(), sight = new T.Vector3()

// A still camera sees the same tiles while the light, smoke, leaves and train keep moving.
// The shadow and river cameras own their own selection, so neither invalidates the town view.
function viewOf(camera) {
  let view = views.get(camera)
  if (!view) {
    view = { projection: new T.Matrix4(), inverse: new T.Matrix4(), frustum: new T.Frustum(), revision: 0 }
    views.set(camera, view)
  }
  if (view.revision === 0 || !view.projection.equals(camera.projectionMatrix) || !view.inverse.equals(camera.matrixWorldInverse)) {
    view.projection.copy(camera.projectionMatrix)
    view.inverse.copy(camera.matrixWorldInverse)
    viewProjection.multiplyMatrices(view.projection, view.inverse)
    view.frustum.setFromProjectionMatrix(viewProjection, camera.coordinateSystem, camera.reversedDepth)
    view.streetFacing = camera.getWorldDirection(sight).dot(townDirection) < -.9999999
    view.revision++
  }
  return view
}

class TownSurface extends T.BatchedMesh {
  constructor(geometry, material, tiles) {
    super(tiles.length, geometry.attributes.position.count, geometry.index.count, material)
    this.addInstance(this.addGeometry(geometry))
    this._indirectTexture.needsUpdate = true
    this.boundingSphere = geometry.boundingSphere.clone()
    this.tiles = tiles
    this.indexBytes = this.geometry.index.array.BYTES_PER_ELEMENT
    this.selections = new WeakMap()
    this.matrixAutoUpdate = false
    this.receiveShadow = true
  }
  select(camera, colour) {
    const view = viewOf(camera), culledFaces = colour && view.streetFacing
    let selection = this.selections.get(camera)
    if (!selection) {
      selection = { starts: new Int32Array(this.tiles.length), counts: new Int32Array(this.tiles.length), revision: -1 }
      this.selections.set(camera, selection)
    }
    if (selection.revision !== view.revision || selection.culledFaces !== culledFaces) {
      let written = 0, end = -1
      for (const tile of this.tiles) {
        const count = culledFaces ? tile.cameraCount : tile.fullCount
        if (!count || !view.frustum.intersectsBox(tile.box)) continue
        const first = culledFaces ? tile.cameraFirst : tile.fullFirst
        if (first === end) selection.counts[written - 1] += count
        else {
          selection.starts[written] = first * this.indexBytes
          selection.counts[written++] = count
        }
        end = first + count
      }
      selection.draws = written
      selection.revision = view.revision
      selection.culledFaces = culledFaces
    }
    this._multiDrawStarts = selection.starts
    this._multiDrawCounts = selection.counts
    this._multiDrawCount = selection.draws
  }
  onBeforeRender(renderer, scene, camera) { this.select(camera, true) }
  onBeforeShadow(renderer, object, camera, lightCamera) { this.select(lightCamera, false) }
}
function combine(meshes, field) {
  const material=meshes[0].material,geo=new T.BufferGeometry()
  const total=meshes.reduce((n,m)=>n+m.geometry.attributes.position.count,0)
  const pos=new Float32Array(total*3),uv=new Float32Array(total*2),norm=new Int16Array(total*3)
  const hdrColour=meshes.some(m=>m.geometry.attributes.color.array.some(v=>v>1 || v<0))
  const colors=hdrColour?new Float32Array(total*3):new Uint16Array(total*3)
  const tiles=new Map();let offset=0
  for(const mesh of meshes){
    const attrs=mesh.geometry.attributes, p=attrs.position.array, indices=mesh.geometry.index.array
    const projected=projectVertices(p)
    pos.set(p,offset*3);uv.set(attrs.uv.array,offset*2)
    for(let j=0;j<p.length;j++){
      norm[offset*3+j]=Math.round(Math.max(-1,Math.min(1,attrs.normal.array[j]))*32767)
      colors[offset*3+j]=hdrColour?attrs.color.array[j]:Math.round(attrs.color.array[j]*65535)
    }
    for(let j=0;j<indices.length;j+=3){
      const a=indices[j]*3,b=indices[j+1]*3,c=indices[j+2]*3
      const x=Math.floor((p[a]+p[b]+p[c])/27),z=Math.floor((p[a+2]+p[b+2]+p[c+2])/27)
      const key=z*2048+x;let tile=tiles.get(key)
      if(!tile){tile={key,box:new T.Box3(),full:[],visible:[]};tiles.set(key,tile)}
      const {min,max}=tile.box
      min.x=Math.min(min.x,p[a],p[b],p[c]);max.x=Math.max(max.x,p[a],p[b],p[c]);min.y=Math.min(min.y,p[a+1],p[b+1],p[c+1]);max.y=Math.max(max.y,p[a+1],p[b+1],p[c+1]);min.z=Math.min(min.z,p[a+2],p[b+2],p[c+2]);max.z=Math.max(max.z,p[a+2],p[b+2],p[c+2])
      const i0=offset+indices[j],i1=offset+indices[j+1],i2=offset+indices[j+2]
      tile.full.push(i0,i1,i2)
      if(visibleFromTown(field,projected,a,b,c,material.side))tile.visible.push(i0,i1,i2)
    }
    offset+=attrs.position.count
  }
  geo.setAttribute('position',new T.BufferAttribute(pos,3));geo.setAttribute('uv',new T.BufferAttribute(uv,2))
  geo.setAttribute('normal',new T.BufferAttribute(norm,3,true));geo.setAttribute('color',new T.BufferAttribute(colors,3,!hdrColour))
  const ordered=[...tiles.values()].sort((a,b)=>a.key-b.key)
  const size=ordered.reduce((n,t)=>n+t.full.length+t.visible.length,0)
  const indices=total>65535?new Uint32Array(size):new Uint16Array(size)
  let first=0
  for(const [property,list,count] of [['fullFirst','full','fullCount'],['cameraFirst','visible','cameraCount']]){
    for(const t of ordered){t[property]=first;t[count]=t[list].length;indices.set(t[list],first);first+=t[count];delete t[list]}
  }
  for(const t of ordered)t.box.expandByScalar(.075)
  geo.setIndex(new T.BufferAttribute(indices,1));geo.computeBoundingSphere()
  const batch=new TownSurface(geo,material,ordered);geo.dispose();batch.name='Town · '+meshes[0].name
  batch.castShadow=meshes[0].castShadow;return batch
}
export function groupTownSurfaces(scene, rooms, field, materials) {
  const removable=new Set(rooms.map(r=>r.group)),buckets=new Map(),identity=new T.Matrix4()
  scene.updateMatrixWorld(true)
  function collect(o) {
    if(removable.has(o))return
    if(o.isMesh && !o.isInstancedMesh && o.material===materials[o.name] && !o.material.transparent && o.geometry.index && o.matrixWorld.equals(identity)) {
      const key=o.name+'|'+o.castShadow
      if(!buckets.has(key))buckets.set(key,[])
      buckets.get(key).push(o)
    }
    for(const child of o.children)collect(child)
  }
  collect(scene)
  for(const meshes of buckets.values()){
    const small=meshes.length===1 && meshes[0].geometry.index.count<3000
    if(small)continue
    const batch=combine(meshes,field)
    for(const mesh of meshes){mesh.removeFromParent();mesh.geometry.dispose()}
    scene.add(batch)
  }
}
