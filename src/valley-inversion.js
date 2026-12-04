import { fieldUV } from './world-domain.js'
// Low air is integrated from each visible surface toward the eye. A roof above the inversion
// has no low mist on that sightline. Water, steps and quay lamps share the same moving pockets.
export const inversionUniforms = `uniform sampler2D streetRadiance, streetShifts;
uniform vec4 shiftGains;
uniform float lowMist, lampPower; uniform vec2 valleyWind;`
export const valleyInversion = `
vec4 lowValleyAir(vec4 inputLight,vec3 world,vec3 ray,float rim) {
  if(lowMist < .002 || world.y>36. || rim>1.46) return inputLight;
  vec3 result=vec3(0.); float transmittance=1.;
  for(int j=0;j<6;j++) {
    // Integrate from the eye side towards the surface; foreground air occludes distant light.
    float k=float(5-j), width=.82+.24*k, travelled=(k*.82+.12*k*(k-1.)+.5*width);
    vec3 q=world+ray*travelled;
    vec2 uv=${fieldUV('q.xz')};
    vec4 site=texture2D(landSurvey,uv);
    float floorY=max(0.,site.r*36.-2.);
    float altitude=q.y-floorY;
    if(altitude<-.06 || altitude>8.8)continue;
    float bend=(q.x-65.)/13.;
    float river=4.6*smoothstep(40.,59.,q.x)*exp(-bend*bend)+9.+4.7*sin(.049*q.x+.45)+1.85*sin(.094*q.x-.7);
    float across=(q.z-river)/12.;float waterside=exp(-.5*across*across);
    vec2 p=q.xz+vec2(-t*.046,-t*.012);
    float broad=fogNoise(p*vec2(.065,.108)+vec2(q.y*.042,-q.y*.071));
    float veil=.73*broad+.27*fogNoise(p*vec2(.128,.198)-t*.003+q.y*.073);
    // The open channel is swept by wind while the recessed quays hold a deeper ribbon of air.
    float channelWidth=5.1+.8*sin(.072*q.x+.9)+.48*cos(.14*q.x)+1.42*exp(-.01*(q.x-71.)*(q.x-71.));
    float waterLane=(q.z-river)/channelWidth;
    float fetch=smoothstep(.12,1.1,length(valleyWind));
    // Pools form behind the low banks, spill diagonally over the channel, then shear
    // into open water. A wind-bent filament separates neighbouring pools in depth.
    float drift=sin(q.x*.081+p.y*.053+t*.009)*.29+.28*(broad-.5);
    float breezeLane=exp(-2.45*pow(abs(waterLane-drift),2.));
    float wake=(.51+.48*fetch)*breezeLane;
    float seam=fogNoise(vec2(p.x*.10+p.y*.045,p.y*.31+veil*1.78-q.y*.20));
    float pool=smoothstep(.23,.82,.53*veil+.47*seam);
    float thickness=(.53+1.12*waterside+1.19*veil)*mix(.91,1.18,pool)*(1.-.47*wake);
    float stratified=exp(-max(0.,altitude)/thickness)*smoothstep(-.13,.39,altitude);
    float pockets=(.24+.69*waterside)*(.13+.87*pool)*(1.-.73*wake);
    float delta=1.-exp(-lowMist*stratified*pockets*width);
    if(delta<.0001)continue;
    float lightLevel = dot(texture2D(streetShifts, uv), shiftGains);
    float warmth = texture2D(streetRadiance, uv).a;
    float casing=1.-.35*site.b*(1.-smoothstep(site.a*36.-2.-.8,site.a*36.-2.+.3,q.y));
    float shade=clamp(.38+.40*veil+.10*dot(ray,keyDirection),.15,.95);
    // On a low sun the warm side of a ribbon ends where a real building cuts off the light.
    vec2 towards=keyDirection.xz;float inSun=1.;
    for(int k=0;k<2;k++){
      float dist=k==0?3.1:8.3;vec4 roof=texture2D(landSurvey,${fieldUV('q.xz+towards*dist')});
      float obstruction=roof.a*36.-2.-q.y-keyDirection.y*dist;
      inSun*=1.-.62*roof.b*smoothstep(-.65,1.32,obstruction);
    }
    float shaft=(1.-cloud)*smoothstep(.015,.30,keyDirection.y)*(.43+.57*waterside);
    shade=clamp(shade+shaft*(inSun-.43)*.55,0.,1.);
    vec3 scattered=mix(mistShade,mistLight,shade)*casing;
    scattered+=mix(vec3(.98,.72,.44),vec3(1.,.51,.25),warmth)*lightLevel*lampPower*exp(-max(0.,altitude)*.62)*.35;
    result+=transmittance*delta*scattered;transmittance*=1.-delta;
  }
  return vec4(result,0.)+inputLight*transmittance;
}`
