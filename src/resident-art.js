import * as T from 'three'
import { firstResident, readSequenceSource } from './resident-source.js'
import { fieldUV } from './world-domain.js'
import { townDirection } from './sightlines.js'
import { roomLightingGLSL } from './room-lighting.js'
import { perimeterGLSL } from '#lythomere/atmosphere/brumere-surface-finishes/surfaces.js'

const shared = new WeakMap()
async function readResource(source, name, type) {
  const embedded = source.embeddedPrefix && document.getElementById(source.embeddedPrefix + name)
  if (embedded) {
    if (type === 'json') return JSON.parse(embedded.textContent)
    if (type === 'texture') return new T.TextureLoader().loadAsync('data:image/webp;base64,' + embedded.textContent)
    const bytes = Uint8Array.from(atob(embedded.textContent), c => c.charCodeAt(0))
    return bytes.buffer
  }
  const url = new URL(name, new URL(source.directory, document.baseURI))
  if (type === 'texture') return new T.TextureLoader().loadAsync(url.href)
  const response = await fetch(url)
  if (!response.ok) throw new Error(name + ' HTTP ' + response.status)
  return type === 'json' ? response.json() : response.arrayBuffer()
}

function readGeometry(rig, view, bytes) {
  const [offset,count] = view.vertices, [indexOffset,indexCount] = view.indices, data = new DataView(bytes)
  const pos = new Float32Array(count*3), uv = new Float32Array(count*2), paper = new Float32Array(count*2)
  const joints = new Uint8Array(count*4), weights = new Uint8Array(count*4), face = new Uint8Array(count)
  const [width,height] = rig.atlasSize, [ax,ay] = rig.anchor, ppm = rig.pixelsPerMetre
  const vertical = ppm*Math.cos(T.MathUtils.degToRad(rig.projectionDegrees))
  for (let i=0;i<count;i++) {
    const at=offset+i*rig.vertexStride, x=data.getInt16(at,true)/4, y=data.getInt16(at+2,true)/4
    pos.set([(x-ax)/ppm,(ay-y)/vertical,data.getUint8(at+16)*.00067],i*3)
    paper.set([x,y],i*2); uv.set([data.getUint16(at+4,true)/(8*width),1-data.getUint16(at+6,true)/(8*height)],i*2)
    for(let j=0;j<4;j++){joints[i*4+j]=data.getUint8(at+8+j);weights[i*4+j]=data.getUint8(at+12+j)}
    face[i]=data.getUint8(at+17)
  }
  const g=new T.BufferGeometry()
  for(const [key,array,n,normal] of [['position',pos,3,false],['uv',uv,2,false],['paper',paper,2,false],['inkJoints',joints,4,false],['inkWeight',weights,4,true],['faceSlot',face,1,false]])g.setAttribute(key,new T.BufferAttribute(array,n,normal))
  g.setIndex(new T.BufferAttribute(new Uint16Array(bytes,indexOffset,indexCount),1))
  g.computeBoundingBox();g.boundingBox.expandByScalar(.16);g.boundingSphere=g.boundingBox.getBoundingSphere(new T.Sphere())
  return g
}
async function loadLibrary(renderer,source) {
  const rig=await readResource(source,source.rig,'json')
  if(rig.format!=='lythomere.painted-rig/1')throw new Error('Unsupported painted resident rig')
  const [bytes,motions,texture]=await Promise.all([readResource(source,rig.mesh,'buffer'),readResource(source,rig.motions,'json'),readResource(source,rig.texture,'texture')])
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy())
  const views=Object.values(rig.views).map(view=>({...view,geometry:readGeometry(rig,view,bytes)}))
  return {rig,motions,texture,views,dispose(){for(const v of views)v.geometry.dispose();texture.dispose()}}
}

// Two affine rows per joint implement linear blend skinning of the painted plane.
function skinShader(bones) {
  return `attribute vec2 paper; attribute vec4 inkJoints, inkWeight; attribute float faceSlot;
  uniform vec4 poseBasis[${bones}]; uniform vec2 bindAnchor; uniform vec2 toMetres;
  vec2 transformInk(int joint, vec2 p) {
    vec4 b=poseBasis[joint];return vec2(b.x*p.x-b.y*p.y+b.z,b.y*p.x+b.x*p.y+b.w);
  }
  vec3 paintedPosition(){ ivec4 j=ivec4(inkJoints+.5); vec2 q=inkWeight.x*transformInk(j.x,paper)+inkWeight.y*transformInk(j.y,paper)+inkWeight.z*transformInk(j.z,paper)+inkWeight.w*transformInk(j.w,paper);
    return vec3((q-bindAnchor)*toMetres,position.z); }`
}
function inkMaterial(lib, basis, air) {
  const {rig,texture}=lib, uniforms=T.UniformsUtils.merge([T.UniformsLib.lights])
  // Give the painted layers a curved surface along the town's fixed sightline.
  // Moving parallel to that ray preserves the drawing and its registered soles.
  const slope=townDirection.y/Math.hypot(townDirection.x,townDirection.z)
  const shape=`${rig ? skinShader(rig.boneNames.length) : ''}
    vec3 residentPosition() {
      vec3 p=${rig ? 'paintedPosition()' : 'position'};
      float head=smoothstep(.76,1.02,p.y)*(1.-smoothstep(1.23,1.49,p.y));
      float body=smoothstep(.05,.32,p.y)*(1.-smoothstep(.62,.92,p.y));
      float width=.24+.12*head+.055*body;
      float roundness=max(0.,1.-p.x*p.x/(width*width));
      float relief=(.095*body+.125*head)*roundness*roundness;
      return p+vec3(0.,${slope},1.)*relief;
    }`
  if(rig)Object.assign(uniforms,{poseBasis:basis,bindAnchor:{value:new T.Vector2(...rig.anchor)},toMetres:{value:new T.Vector2(1/rig.pixelsPerMetre,-1/(rig.pixelsPerMetre*Math.cos(T.MathUtils.degToRad(rig.projectionDegrees))))}})
  Object.assign(uniforms,{paint:{value:texture},expr:{value:new T.Vector2()},exprMix:{value:0},exprNext:{value:new T.Vector2()},exprNextMix:{value:0},sky:air.skyLight,soil:air.horizonLight,beam:air.directLight,sun:air.sunVector,street:air.streetMap,shifts:air.streetShifts,shiftGains:air.shiftGains,lamplight:air.lamplight,skyAccess:air.skyAccess,land:air.landSurvey,haze:air.haze,townFog:air.fog})
  uniforms.insideRoom={value:0}
  const m=new T.ShaderMaterial({uniforms,lights:true,side:T.DoubleSide,depthWrite:true,alphaToCoverage:true,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:`#include <common>
    #include <shadowmap_pars_vertex>
    ${shape}
    varying vec3 inkWorld; varying vec3 inkShape; varying vec3 inkNormal; varying vec2 paintUV; varying float hasExpression;
    void main(){vec3 p=residentPosition();vec4 worldPosition=modelMatrix*vec4(p,1.);
      vec3 lobe=normalize(vec3(${rig ? 'clamp((paper.x-bindAnchor.x)/225.,-.78,.78),.35+.44*(1.-clamp((paper.y-130.)/620.,0.,1.))' : 'clamp(p.x/.44,-.78,.78),.35+.44*clamp(p.y/1.45,0.,1.)'},.83));
      inkNormal=normalize(mat3(modelMatrix)*lobe);vec3 transformedNormal=mat3(viewMatrix)*inkNormal;
      #include <shadowmap_vertex>
      inkWorld=worldPosition.xyz;inkShape=p;paintUV=uv;hasExpression=${rig ? 'faceSlot' : '0.'};gl_Position=projectionMatrix*viewMatrix*worldPosition;
    }`,
    fragmentShader:`#include <common>
    #include <packing>
    #include <bsdfs>
    #include <lights_pars_begin>
    #include <shadowmap_pars_fragment>
    #include <shadowmask_pars_fragment>
    uniform sampler2D paint,street,shifts,skyAccess,land;uniform vec2 expr,exprNext;uniform float exprMix,exprNextMix,lamplight,haze,insideRoom;
    uniform vec3 sky,soil,beam,sun,townFog;uniform vec4 shiftGains;
    varying vec3 inkWorld; varying vec3 inkShape; varying vec3 inkNormal; varying vec2 paintUV; varying float hasExpression;
    ${roomLightingGLSL}
    ${perimeterGLSL}
    void main(){vec4 ink=texture2D(paint,paintUV);if(hasExpression>.5 && exprMix+exprNextMix>.002){vec4 neutralInk=ink;if(exprMix>.001)ink+=(texture2D(paint,paintUV+expr)-neutralInk)*exprMix;if(exprNextMix>.001)ink+=(texture2D(paint,paintUV+exprNext)-neutralInk)*exprNextMix;}
      float alpha=smoothstep(.12,.78,ink.a);if(alpha<.025)discard;
      vec2 fieldCoord=${fieldUV('inkWorld.xz')};vec4 shelter=texture2D(land,fieldCoord);vec4 access=texture2D(skyAccess,fieldCoord);
      float lift=inkWorld.y-(shelter.r*36.-2.);float openSky=mix(access.r,access.g,clamp(lift/2.,0.,1.));openSky=mix(openSky,access.b,smoothstep(2.,5.,lift));
      vec3 n=normalize(inkNormal);float key=(.25+.75*max(0.,dot(sun,n)))*getShadowMask();
      vec4 lampData=texture2D(street,fieldCoord);float pool=dot(texture2D(shifts,fieldCoord),shiftGains)*lamplight*exp(-.47*max(0.,lift-.35));
      vec3 lamps=mix(vec3(.99,.78,.52),vec3(1.,.52,.25),lampData.a)*pool;
      vec3 illumination=(sky*.64+soil*.22)*(.30+.70*openSky)*(1.-.29*insideRoom)+beam*key*.36*(1.-.80*insideRoom)+lamps*.70+workingLight(inkWorld,n)*.72;
      illumination*=mix(.84,1.,smoothstep(.0,.24,inkShape.y));
      vec3 col=ink.rgb*illumination;float fog=clamp(max(outskirts(inkWorld)*.998,smoothstep(18.,126.,-inkWorld.z)*(.055+haze*.31))+haze*.037,0.,1.);
      gl_FragColor=vec4(mix(col,townFog,fog),alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`})
  // The town's shadow cache reuses this same texture and deforming outline.
  m.map=texture;m.alphaTest=.37;m.shadowSide=T.DoubleSide
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,map:texture,alphaTest:.37,side:T.DoubleSide})
  depth.onBeforeCompile=s=>{
    if(rig) for(const k of ['poseBasis','bindAnchor','toMetres'])s.uniforms[k]=uniforms[k]
    s.vertexShader=shape+'\n'+s.vertexShader.replace('#include <begin_vertex>','vec3 transformed=residentPosition();')
  }
  depth.customProgramCacheKey=()=>'painted-depth-'+(rig?.boneNames.length ?? 0)
  return {m,depth,uniforms}
}
function footShade() {
  const g=new T.PlaneGeometry(.98,.58);g.rotateX(-Math.PI/2)
  const m=new T.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,
    vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 st;void main(){vec2 q=(st-.5)*2.;float a=max(0.,exp(-dot(q,q)*3.7)-.029);gl_FragColor=vec4(.035,.040,.057,.29*a);}'})
  const mesh=new T.Mesh(g,m);mesh.position.y=.012;mesh.name='Shadow beneath the soles';return mesh
}
export function residentStage(camera, name) {
  const group=new T.Group(), actor=new T.Group(), shadow=footShade(); group.name=name;group.add(actor,shadow)
  const gaze=camera.getWorldDirection(new T.Vector3()).multiplyScalar(-1).setY(0).normalize(),right=new T.Vector3(gaze.z,0,-gaze.x)
  actor.rotation.y=Math.atan2(gaze.x,gaze.z);shadow.rotation.y=actor.rotation.y
  const up=new T.Vector3(0,1,0)
  let actorScale=1, shadowWidth=1, shadowDepth=1, indoor=0, doorway=0
  function adapt(dt,state) {
    const kind=state.ground?.kind, room=Boolean(state.ground?.room)
    const targetScale=room ? .97 : kind==='steps' ? .985 : kind==='bridge' ? .99 : 1
    const targetWidth=room ? .82 : kind==='steps' ? .78 : kind==='bridge' ? .92 : 1
    const targetDepth=room ? .72 : kind==='steps' ? .68 : kind==='bridge' ? .82 : 1
    const k=1-Math.exp(-Math.min(.12,Math.max(0,dt))*12)
    actorScale += (targetScale-actorScale)*k
    shadowWidth += (targetWidth-shadowWidth)*k
    shadowDepth += (targetDepth-shadowDepth)*k
    indoor += (Number(room)-indoor)*k
    doorway += (Number(state.ground?.id==='gauge-threshold')-doorway)*k
    actor.scale.set(actorScale*(1-.08*doorway),actorScale,actorScale)
    // footShade rotates the geometry itself onto the XZ plane.
    shadow.scale.set(shadowWidth,1,shadowDepth)
    shadow.quaternion.setFromUnitVectors(up,state.floorNormal ?? up).multiply(actor.quaternion)
    return indoor
  }
  return {group,actor,shadow,gaze,right,adapt}
}
export async function createResidentArt({camera,renderer,air,roomGrid,roomEmitters,source=firstResident,character,signal,changed}) {
  if(character){
    const {createSequenceArt}=await import('./resident-sequence.js')
    const sequence=await readSequenceSource(character,signal)
    signal?.throwIfAborted()
    const materials=inkMaterial({texture:null},null,air)
    Object.assign(materials.uniforms,{roomGrid,roomEmitters})
    return createSequenceArt({camera,renderer,source:sequence,materials,stage:residentStage(camera,sequence.id),changed})
  }
  let libraries=shared.get(renderer)
  if(!libraries){libraries=new Map();shared.set(renderer,libraries)}
  let entry=libraries.get(source)
  if(!entry){entry={loading:loadLibrary(renderer,source),users:0};libraries.set(source,entry)}
  entry.users++
  let lib
  try{lib=await entry.loading}catch(e){if(--entry.users===0)libraries.delete(source);throw e}
  const {rig,views}=lib, player=source.makePose(rig,lib.motions), basis={value:new Float32Array(rig.boneNames.length*4)}
  const {m,depth,uniforms}=inkMaterial(lib,basis,air);Object.assign(uniforms,{roomGrid,roomEmitters})
  const {group,actor,shadow,gaze,right,adapt}=residentStage(camera,'First resident')
  const meshes=views.map(v=>{const mesh=new T.Mesh(v.geometry,m);mesh.receiveShadow=true;mesh.castShadow=true;mesh.customDepthMaterial=depth;mesh.visible=false;mesh.name='Paint / '+v.angle;actor.add(mesh);return mesh})
  const ndc=new T.Vector3();let selected=-1,elapsed=0,closed=false,artFrame=0,shadowTime=0
  function update(dt,state){
    uniforms.insideRoom.value=adapt(dt,state)
    const x=state.facingX,z=state.facingZ,theta=Math.atan2(x*right.x+z*right.z,x*gaze.x+z*gaze.z)
    const angle=T.MathUtils.radToDeg(theta),error=v=>Math.abs(T.MathUtils.euclideanModulo(angle-v.angle+180,360)-180)
    let nearest=selected<0?0:selected
    for(let i=0;i<views.length;i++)if(error(views[i])+2.4<error(views[nearest]))nearest=i
    const changed=nearest!==selected
    if(changed){if(selected>=0)meshes[selected].visible=false;meshes[nearest].visible=true;selected=nearest}
    const hpx=renderer.domElement.height*rig.height/(camera.top-camera.bottom),w=state.env,wind=w?(w.windX*right.x+w.windZ*right.z)*w.wind:0
    elapsed+=dt
    ndc.copy(state.position).project(camera)
    const interval=(Math.abs(ndc.x)>1.2||Math.abs(ndc.y)>1.3)?.14:hpx<18?1/16:hpx<55?1/30:0
    if(!changed&&elapsed<interval)return
    const elapsedForShadow=elapsed
    let remaining=elapsed;do{const step=Math.min(.1,remaining);player.advance(step,state,wind);remaining-=step}while(remaining>.00001)
    elapsed=0;const v=views[selected],pose=player.solve(v,angle);artFrame++
    for(let i=0;i<rig.boneNames.length;i++){
      const c=Math.cos(pose.angle[i]),s=Math.sin(pose.angle[i]),[bx,by]=v.rest[i],j=i*4
      basis.value[j]=c;basis.value[j+1]=s;basis.value[j+2]=pose.x[i]-c*bx+s*by;basis.value[j+3]=pose.y[i]-s*bx-c*by
    }
    const offset=v.expressionOffsets[pose.expression];uniforms.exprMix.value=offset?pose.expressionMix:0
    if(offset)uniforms.expr.value.set(offset[0]/rig.atlasSize[0],-offset[1]/rig.atlasSize[1])
    const next=v.expressionOffsets[pose.expression2];uniforms.exprNextMix.value=next?pose.mix2:0
    if(next)uniforms.exprNext.value.set(next[0]/rig.atlasSize[0],-next[1]/rig.atlasSize[1])
    // A stationary resident still moves her arm, hair and tail. Invalidate only
    // her footprint in the cached shadow map at the screen-space animation rate.
    shadowTime+=elapsedForShadow
    if(changed || shadowTime>=1/12){meshes[selected].userData.shadowPose=artFrame;shadowTime=0}
    group.userData.paint={view:v.angle,expression:pose.expression,frame:artFrame}
  }
  const {walk,run}=lib.motions.locomotion
  const pace=walk.speed>0 && run.speed>walk.speed ? {walk:walk.speed,run:run.speed} : undefined
  return {group,update,pace,actions:Object.fromEntries(Object.entries(lib.motions.clips).map(([k,v])=>[k,{duration:v.duration,loop:!!v.loop}])),dispose(){
    if(closed)return;closed=true;group.removeFromParent();shadow.geometry.dispose();shadow.material.dispose();depth.dispose();m.dispose()
    if(--entry.users===0){lib.dispose();libraries.delete(source)}
  }}
}
