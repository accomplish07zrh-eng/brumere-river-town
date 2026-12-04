import { fieldUV } from './world-domain.js'
// March a reflected ray through the rendered street only where the town survey finds exposed
// paving and the recent weather has filled its depressions. Work in orthographic view metres.
export const pavementReflection = `
uniform sampler2D landSurvey;
uniform float pooledWater, snowOnGround;
float rainHash(vec2 x){vec3 q=fract(x.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float rainNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(rainHash(i),rainHash(i+vec2(1,0)),f.x),mix(rainHash(i+vec2(0,1)),rainHash(i+1.),f.x),f.y);}
vec3 wetStreet(vec3 base, vec3 viewPosition, vec3 worldPosition, vec3 normalVS) {
  if(pooledWater<.07 || snowOnGround>.82) return base;
  vec4 site=texture2D(landSurvey,${fieldUV('worldPosition.xz')});
  float surfaceHeight=site.r*36.-2.;
  vec3 n=normalVS*sign(normalVS.z+.00001);
  float up=(eye*vec4(n,0.)).y;
  float pavement=site.g*(1.-site.b*.87)*smoothstep(.79,.96,up)*(1.-smoothstep(.14,.44,abs(worldPosition.y-surfaceHeight)));
  if(pavement<.04) return base;
  vec2 at=worldPosition.xz;
  float dent=.69*rainNoise(at*vec2(.64,1.07))+.31*rainNoise(at*2.9);
  float film=pavement*pooledWater*smoothstep(.40,.68,dent)*(1.-smoothstep(.27,.85,snowOnGround));
  if(film<.035)return base;
  vec3 ray=reflect(vec3(0.,0.,-1.),n);
  vec3 start=viewPosition+n*.055;
  float travel=.12;
  for(int k=0;k<16;k++) {
    float stride=.17+.074*float(k);
    travel+=stride;
    vec3 q=start+ray*travel;
    vec2 uv=q.xy/field+.5;
    if(any(lessThan(uv,vec2(.004))) || any(greaterThan(uv,vec2(.996)))) break;
    float hitZ=atPoint(uv).z, crossing=hitZ-q.z;
    if(crossing<0.)continue;
    if(crossing>1.35*stride+.15)break;
    float low=travel-stride,high=travel;
    for(int j=0;j<3;j++) {float mid=(low+high)*.5;vec3 test=start+ray*mid;
      if(atPoint(test.xy/field+.5).z>test.z)high=mid;else low=mid;}
    uv=(start+ray*high).xy/field+.5;
    vec2 spread=vec2(.023+.008*travel,.038+.012*travel)/field;
    vec3 reflected=texture2D(image,uv).rgb*.50+texture2D(image,uv+spread).rgb*.25+texture2D(image,uv-spread).rgb*.25;
    float margin=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
    float strength=film*(.23+.17*smoothstep(.29,.68,dent))*smoothstep(.005,.055,margin)*(1.-smoothstep(7.,12.,travel));
    return mix(base,reflected,strength);
  }
  return base;
}`
