import { coachLampX } from '#lythomere/infrastructure/brumere-river-line/coach-fittings.js'
import { Color, Vector3, Vector4 } from 'three'
import { smooth } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { mouths } from './spur.js'

// The saloon lamps belong to the cars. Their coordinates move with each chassis;
// the same apertures illuminate the interior trim and admit the light onto the platform.
export const coachFrames = { value: Array.from({length:3},()=>new Vector4()) }
export const coachVapour = { value: .17 }
export const coachHeight = { value: new Vector3() }, coachPitch = { value: new Vector3() }
export const coachLevels = { value: new Vector3() }
export { coachLampX }
const colours = ['#ffe5bf','#ffeccd','#ffdfb2'].map(colour=>new Color(colour))

export const saloonLampsGLSL=`
const vec3 saloonLampX=vec3(${coachLampX.join(',')});
const vec3 saloonTint[3]=vec3[3](
  ${colours.map(colour=>`vec3(${colour.toArray().map(channel=>channel.toFixed(4)).join(',')})`).join(',')}
);`

export function fitCoachLamps(materials) {
  const diffusers = colours.map((colour,i)=>{
    const m=materials.lamp.clone()
    m.onBeforeCompile=materials.lamp.onBeforeCompile
    m.customProgramCacheKey=materials.lamp.customProgramCacheKey
    m.emissive.copy(colour);m.roughness=.34
    materials['coachLamp'+i]=m
    return m
  })
  return (cars,env)=>{
    coachVapour.value = .10 + .29*env.humidity + .18*env.wet + .19*env.snow + .08*env.rain + .13*env.night
    for(const [i,car] of cars.entries()) {
      const p=car.position, yaw=-car.rotation.y
      coachHeight.value.setComponent(i,p.y)
      coachPitch.value.setComponent(i,Math.sin(car.rotation.z))
      coachFrames.value[i].set(p.x,p.z,Math.cos(yaw),Math.sin(yaw))
      const tunnel=smooth(mouths[0]-2,mouths[0]+4,p.x)*(1-smooth(mouths[1]-4,mouths[1]+2,p.x))
      const dark=1-smooth(.035+i*.032,1.36+i*.11,env.sunStrength*(1-.22*env.cloud))
      const level=(.08+1.55*Math.max(tunnel,dark)) * [1.02,.83,.95][i]
      coachLevels.value.setComponent(i,level)
      diffusers[i].emissiveIntensity=.075+level*1.85
    }
  }
}
export const coachLightGLSL=`
${saloonLampsGLSL}
uniform vec4 coachFrames[3]; uniform vec3 coachLevels,coachHeight,coachPitch;
vec3 saloonLight(vec3 P,vec3 N){
  vec3 power=vec3(0.);
  if(abs(P.x-trainHead.x)>27. || abs(P.y-trainHead.y)>4.25 || abs(P.z-trainHead.z)>23.) return power;
  for(int i=0;i<3;i++){
    vec4 car=coachFrames[i];vec2 delta=P.xz-car.xy;vec2 side=vec2(-car.w,car.z);
    float along=dot(delta,car.zw),lift=P.y-coachHeight[i];
    vec3 pos=vec3(along+lift*coachPitch[i],lift-along*coachPitch[i],dot(delta,side));
    if(abs(pos.x)>6.3 || abs(pos.z)>4.9)continue;
    vec3 n=vec3(dot(N.xz,car.zw),N.y,dot(N.xz,side));
    bool inside=abs(pos.z)<.77 && abs(pos.x)<3.08 && pos.y>.48 && pos.y<2.19;
    if(!inside && (abs(pos.z)<.77 || pos.y>2.18)) continue;
    float energy=0.;
    for(int k=0;k<3;k++){
      vec3 bulb=vec3(saloonLampX[k],2.105,.02);
      vec3 ray=bulb-pos;float d2=dot(ray,ray);float incidence=max(0.,dot(n,ray*inversesqrt(.004+d2)));
      float transmission=1.;
      if(!inside){
        float frac=(.775-sign(pos.z)*bulb.z)/max(.01,abs(pos.z-bulb.z));
        vec3 aperture=mix(bulb,pos,clamp(frac,0.,1.));
        float reveal=.026+max(0.,abs(pos.z)-.8)*.038;
        float slit=abs(mod(aperture.x+.38,.76)-.38);
        transmission=(1.-smoothstep(.258-reveal,.284+reveal,slit))*(1.-smoothstep(2.55,2.62,abs(aperture.x)))
          *smoothstep(1.04-reveal,1.09+reveal,aperture.y)*(1.-smoothstep(1.95-reveal,2.01+reveal,aperture.y));
      }
      float distanceFade=1.-(inside?smoothstep(10.,24.,d2):smoothstep(4.5,12.,d2));
      energy+=transmission*distanceFade*(inside?.16+.84*incidence:incidence)/(.36+d2);
    }
    power+=saloonTint[i]*energy*coachLevels[i]*(inside?1.20:.75);
  }
  return power;
}`
