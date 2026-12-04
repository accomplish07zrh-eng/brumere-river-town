import { fieldUV } from './world-domain.js'
import * as T from 'three'
import { coachLevels, coachVapour, saloonLampsGLSL } from './coach-light.js'

const vertex = `
varying vec2 paneUV;
varying vec3 carPoint,worldPoint,glassNormal;
void main(){
  paneUV=uv; carPoint=position;
  vec4 p=modelMatrix*vec4(position,1.);
  worldPoint=p.xyz; glassNormal=normalize(mat3(modelMatrix)*normal);
  gl_Position=projectionMatrix*viewMatrix*p;
}`

// Distances are measured on each individual pane. A thin cold seal collects moisture first.
// The wash is fixed to the glass while the view, lamps, train and humidity all move independently.
const film = `
varying vec2 paneUV; varying vec3 carPoint,worldPoint,glassNormal;
uniform float carNumber,moisture,rain;
float hashGlass(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float mistNoise(vec2 p){vec2 c=floor(p),u=fract(p);u=u*u*(3.-2.*u);
 return mix(mix(hashGlass(c),hashGlass(c+vec2(1,0)),u.x),mix(hashGlass(c+vec2(0,1)),hashGlass(c+1.),u.x),u.y);}
float paneNumber(){
  if(abs(carPoint.x)>3.05)return 16.+step(0.,carPoint.z);
  return 1.+floor(carPoint.x/.76+3.5)+7.*step(0.,carPoint.z);
}
// Density, the cold seal, and the part of the film that catches the saloon light.
vec3 condensate(float pane,float id){
  vec2 uv=paneUV;
  vec2 edge=min(uv,1.-uv)*vec2(.61,.93);
  float grain=mistNoise(uv*vec2(5.8,3.1)+vec2(id,3.8*id));
  float seal=1.-smoothstep(.008,.115+.048*grain,min(edge.x,edge.y));
  float variation=hashGlass(vec2(id,7.3));
  vec2 breathCoord=(uv-vec2(.27+.46*variation,.61+.16*hashGlass(vec2(id,2.))))*vec2(1.28,1.78);
  float breath=exp(-3.6*dot(breathCoord,breathCoord));
  float drainage=abs(fract(uv.x*13.4+.17*mistNoise(vec2(id,uv.y*2.4))+id*.37)-.5);
  float rivulet=(1.-smoothstep(.016,.105,drainage))*(1.-smoothstep(.22,.63,uv.y));
  float veil=.115+.085*grain+moisture*(.13+.15*breath)+seal*(.18+.24*moisture);
  float lampFilm=breath;
  // Warm, still air collects above the opening light and below a partly lowered blind.
  float dew=smoothstep(.21,.76,moisture);
  float header=smoothstep(.39+.13*grain,.98,uv.y);
  veil+=dew*(.046+.145*header)*(.59+.73*breath);
  if(abs(carPoint.x)>3.05){
    float radius=length((uv-vec2(.20,-.15))*vec2(.65,1.));
    veil*=1.-.64*smoothstep(.20,.30,radius)*(1.-smoothstep(.81,.96,radius));
  } else {
    // Offset the sequence on each side and car, so wet sashes never repeat in lockstep.
    float pattern=mod(pane+2.*carNumber+2.*step(0.,carPoint.z),7.);
    float damp=smoothstep(.18,.55,moisture);
    if(pattern==0. || pattern==3.){
      vec2 wipeCoord=(uv-vec2(.32+.36*variation,.36+.14*hashGlass(vec2(id,5.1))))*vec2(1.20,1.94);
      wipeCoord.y+=.27*(variation-.5)*wipeCoord.x+.58*wipeCoord.x*wipeCoord.x;
      float wipe=(1.-smoothstep(.14,.36+.06*grain,length(wipeCoord)))*damp*(1.-.82*seal);
      veil-=.24*wipe;
      lampFilm*=1.-.73*wipe;
    } else if(pattern==1. || pattern==5.){
      float across=mix(uv.x,1.-uv.x,step(.5,variation));
      float cover=(1.-smoothstep(.24,.61,across+.27*(uv.y-.5)+.14*(grain-.5)))*smoothstep(.10,.38,uv.y);
      veil+=cover*(.036+.17*damp);
      lampFilm*=1.-.65*cover;
    } else if(pattern==2.){
      veil+=.16*seal*damp;
      lampFilm*=.70;
    } else {
      lampFilm*=1.30;
    }
  }
  return vec3(clamp(veil-.065*moisture*rivulet,.07,.87),seal,lampFilm);
}
float rainBead(float id){
  if(rain<=0.)return 0.;
  vec2 filmUV=paneUV*vec2(14.,22.);vec2 cell=floor(filmUV);
  float dropId=hashGlass(cell+id);
  vec2 droplet=(fract(filmUV)-vec2(.19+.62*dropId,.20+.58*hashGlass(cell+id+7.)))*vec2(1.45,1.);
  return exp(-dot(droplet,droplet)*72.)*smoothstep(.70,.91,dropId)*rain;
}`
const appearance = `
${film}
${saloonLampsGLSL}
uniform vec3 levels,skyLight,groundLight,sunLight,sunDir,fogTone;
uniform sampler2D surroundings;
void main(){
  float pane=paneNumber(),id=pane+21.*carNumber;
  vec3 optics=condensate(pane,id);
  float density=optics.x,seal=optics.y;
  vec3 n=normalize(glassNormal);
  vec3 eye=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
  float fres=pow(1.-clamp(abs(dot(n,eye)),0.,1.),3.);
  vec3 r=reflect(-eye,n);float sky=smoothstep(-.04,.72,r.y);
  // A reflection crosses from open sky into the station canopy as the carriage arrives.
  vec2 samplePoint=worldPoint.xz+r.xz*2.15;
  vec4 roof=texture2D(surroundings,${fieldUV('samplePoint')});
  float overhead=roof.b*smoothstep(-.28,.51,roof.a*36.-2.-worldPoint.y-r.y*2.15);
  vec3 reflection=mix(groundLight*.16,skyLight*.56,sky)*(1.-.65*overhead);
  reflection+=sunLight*.22*pow(max(0.,dot(r,sunDir)),mix(170.,24.,density));
  float reach=1.-smoothstep(2.32,3.40,abs(carPoint.x));
  vec3 offsets=abs(carPoint.x-saloonLampX);
  float lampOffset=min(offsets.x,min(offsets.y,offsets.z))/.73;
  float lamps=exp(-lampOffset*lampOffset)*reach;
  int car=int(carNumber+.1);
  float level=levels[car];
  float warm=level*density*(.037+.62*lamps*optics.z)*(1.-.74*seal);
  vec3 coldRim=mix(groundLight,skyLight,.74)*vec3(.72,.88,1.12)*seal*(.12+.14*moisture)*(1.-.40*overhead);
  float bead=rainBead(id);
  vec3 sparkle=bead*(skyLight*.42+sunLight*.15+saloonTint[car]*level*.19*(.28+.72*lamps));
  vec3 haze=reflection*(.75+.25*density)+coldRim+saloonTint[car]*warm+sparkle;
  float distant=smoothstep(1.03,1.52,length((worldPoint.xz-vec2(3.,-5.))/vec2(90.,74.)));
  gl_FragColor=vec4(mix(haze,fogTone,distant),clamp(.078+.54*density+.19*fres+.20*bead,.10,.69));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
const coverage = `
${film}
uniform sampler2D townDepth;uniform vec2 bufferSize;uniform float depthTolerance;
void main(){
  float opaque=texture2D(townDepth,gl_FragCoord.xy/bufferSize).r;
  if(gl_FragCoord.z>opaque+depthTolerance) discard;
  float pane=paneNumber(),id=pane+21.*carNumber;
  float sharpBead=smoothstep(.025,.27,rainBead(id));
  gl_FragColor=vec4(condensate(pane,id).x,(1.+id)/80.,sharpBead,1.);
}`

// Only samples belonging to the same piece of glass can diffuse into one another.
// The depth mask keeps frames sharp. Its blue channel also preserves the highlights on the glass.
export const diffuseCoachWindows = `
uniform sampler2D windowMask;
uniform vec4 windowBounds;
uniform vec2 windowPixel;
uniform float windowScale;
vec3 throughCoachWindow(vec2 uv,vec3 centre){
  if(uv.x<windowBounds.x || uv.x>windowBounds.z || uv.y<windowBounds.y || uv.y>windowBounds.w)return centre;
  vec4 pane=textureLod(windowMask,uv,0.);if(pane.a<.5)return centre;
  vec2 sigma=windowPixel*min(9.,(.004+.129*pane.r)*windowScale);
  vec3 sum=centre;float weight=1.;
  for(int k=0;k<12;k++){
    float j=float(k),a=j*2.399963+.42,r=sqrt((j+.53)/12.)*1.80;
    vec2 tap=uv+vec2(cos(a),sin(a))*r*sigma;
    vec4 other=textureLod(windowMask,clamp(tap,windowBounds.xy,windowBounds.zw),0.);
    float w=exp(-.65*r*r)*other.a*(1.-step(.006,abs(other.g-pane.g)))*(1.-.90*other.b);
    sum+=textureLod(image,tap,0.).rgb*w;weight+=w;
  }
  return mix(centre,sum/weight,(.38+.60*pane.r)*(1.-.94*pane.b));
}`

export function glazingForTrain(materials,air) {
  const pass = new T.Scene(), windows = [], maskMaterials = []
  const target = new T.WebGLRenderTarget(1,1, {depthBuffer:false, minFilter:T.NearestFilter,magFilter:T.NearestFilter})
  const size = {value:new T.Vector2(1,1)}, townDepth={value:null}, depthTolerance={value:0}
  const uniforms = {windowMask:{value:target.texture},windowPixel:{value:new T.Vector2(1,1)},
    windowBounds:{value:new T.Vector4(2,2,2,2)},windowScale:{value:0}}
  for(let i=0;i<3;i++) {
    const common={carNumber:{value:i},moisture:coachVapour,rain:air.rainfall}
    const material=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:appearance,transparent:true,depthWrite:false,
      uniforms:{...common,levels:coachLevels,skyLight:air.skyLight,groundLight:air.horizonLight,
        sunLight:air.directLight,sunDir:air.sunVector,fogTone:air.fog,surroundings:air.landSurvey}})
    materials['coachPane'+i]=material
    maskMaterials.push(new T.ShaderMaterial({uniforms:{...common,townDepth,bufferSize:size,depthTolerance},
      toneMapped:false,depthWrite:false,depthTest:false,vertexShader:vertex,fragmentShader:coverage}))
  }
  const projected=new T.Vector3(),box=new T.Box2(),savedClear=new T.Color()
  return {
    uniforms,
    attach(cars) {
      for(const [i,car] of cars.entries()) {
        const pane=car.getObjectByName('coachPane'+i)
        pane.castShadow=false;pane.receiveShadow=false
        pane.geometry.computeBoundingBox()
        const copy=new T.Mesh(pane.geometry,maskMaterials[i]);copy.matrixAutoUpdate=false
        pass.add(copy);windows.push({pane,copy})
      }
    },
    prepare(renderer,camera) {
      // The close-up mask has its own shader and depth format, even when the train is off screen at entry.
      const previous = renderer.getRenderTarget()
      renderer.setRenderTarget(target)
      try { return renderer.compileAsync(pass,camera) }
      finally { renderer.setRenderTarget(previous) }
    },
    resize(w,h) {target.setSize(w,h);size.value.set(w,h);uniforms.windowPixel.value.set(1/w,1/h)},
    survey(renderer,camera,depth){
      const bounds=uniforms.windowBounds.value, {x:w,y:h}=size.value
      bounds.set(2,2,2,2)
      const scale=h/(camera.top-camera.bottom);uniforms.windowScale.value=scale
      if(scale<22)return
      box.makeEmpty()
      for(const {pane,copy} of windows) {
        copy.matrix.copy(pane.matrixWorld);copy.matrixWorldNeedsUpdate=true
        const {min,max}=pane.geometry.boundingBox
        for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z]){
          projected.set(x,y,z).applyMatrix4(pane.matrixWorld).project(camera)
          box.expandByPoint(projected)
        }
      }
      const left=Math.max(0,Math.floor((box.min.x*.5+.5)*w)-2),bottom=Math.max(0,Math.floor((box.min.y*.5+.5)*h)-2)
      const right=Math.min(w,Math.ceil((box.max.x*.5+.5)*w)+2),top=Math.min(h,Math.ceil((box.max.y*.5+.5)*h)+2)
      if(left>=right || bottom>=top)return
      bounds.set(left/w,bottom/h,right/w,top/h);townDepth.value=depth
      depthTolerance.value=.004/(camera.far-camera.near)
      const alpha=renderer.getClearAlpha();renderer.getClearColor(savedClear)
      target.scissor.set(left,bottom,right-left,top-bottom);target.scissorTest=true
      renderer.setRenderTarget(target);renderer.setClearColor(0,0)
      renderer.render(pass,camera);renderer.setClearColor(savedClear,alpha)
    },
    dispose(){target.dispose();for(const m of maskMaterials)m.dispose()}
  }
}
