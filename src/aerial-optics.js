import { valleyRim } from './world-domain.js'
import { inversionUniforms, valleyInversion } from './valley-inversion.js'

// Intersect each parallel sight line with two sloping banks of valley air.
// Uncovered pixels use the same world coordinates as the outermost terrain.
const valleyMist = `
float fogHash(vec2 p) {
  vec3 q = fract(p.xyx * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// Return value and spatial gradient from the same four corners. The lit face moves with the fog.
vec3 fogField(vec2 p) {
  vec2 cell = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
  float a = fogHash(cell), b = fogHash(cell + vec2(1,0));
  float c = fogHash(cell + vec2(0,1)), d = fogHash(cell + 1.);
  float v = mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  vec2 gradient = vec2(mix(b-a, d-c, u.y), mix(c-a, d-b, u.x)) * 6. * f * (1.-f);
  return vec3(v, gradient);
}
// The inversion samples this scalar field at two scales. Nearby vapour follows the same
// bank and wind as the distant air, with a shorter fetch between the houses.
float fogNoise(vec2 p) {
  vec2 scale = vec2(.032, .047);
  if (bankBlend >= 1.) return fogField(p + bankB * scale).x;
  float a = fogField(p + bankA * scale).x;
  if (bankBlend <= 0.) return a;
  return mix(a, fogField(p + bankB * scale).x, bankBlend);
}
vec4 bankField(vec2 upper, vec2 lower, vec2 drift) {
  upper += drift;
  lower += drift * .64;
  vec2 highUV = vec2(upper.x, upper.y + upper.x * .22) * vec2(.019, .034);
  vec2 lowUV = vec2(lower.x, lower.y - lower.x * .23) * vec2(.024, .042) + 8.7;
  float billow = .72 * fogField(highUV).x + .28 * fogField(highUV * 2.13 + 4.1).x;
  vec3 hollow = fogField(lowUV);
  float curl = fogField(lowUV * 2.07).x;
  vec2 towards = vec2(keyDirection.x, keyDirection.z - .23 * keyDirection.x) * vec2(.34, .49);
  return vec4(billow, hollow.x, curl, dot(-hollow.yz, towards));
}
vec4 valleyAir(vec4 color, vec2 foot, float height, float rim, vec2 raySlope) {
  vec2 upper = foot + raySlope * 23., lower = foot + raySlope * 6.;
  vec4 bank = bankField(upper, lower, bankA);
  if (bankBlend > 0.) bank = mix(bank, bankField(upper, lower, bankB), bankBlend);
  float billow = bank.x, hollow = bank.y, curl = bank.z;
  float ridge = (upper.y + .23 * upper.x + 42. * (billow - .5) + 111.) / 28.;
  float highBank = exp(-ridge * ridge);
  float inlet = (lower.y - .26 * lower.x + 43. * (hollow - .5) - 109.) / 30.;
  float lowBank = exp(-inlet * inlet);
  float sunward = .5 + .5 * clamp(dot(foot, keyDirection.xz) / 112., -1., 1.);
  float damp = smoothstep(.28, .84, humidity);
  float clearDay = smoothstep(.50, .81, keyDirection.y) * (1. - haze) * (1. - cloud) * (1. - night);
  float openAir = smoothstep(1.05 + .13 * clearDay, 1.72, rim);
  vec3 distanceColor = mix(mistShade, mistLight, .09 + .18 * sunward + .20 * billow);
  color = mix(color, vec4(distanceColor,0.), openAir);

  float overview = .34 + .66 * smoothstep(17., 59., field.y);
  float column = overview * smoothstep(.76 - .06 * haze, 1.32, rim) * (.83 + .44 * haze + .39 * damp - .36 * clearDay);
  float highDepth = (.10 + 2.7 * highBank) * (.35 + .91 * billow) * (1. - smoothstep(14., 32., height));
  float lowDepth = (.12 + 3.1 * lowBank) * (.34 + .76 * smoothstep(.18, .84, .7 * hollow + .3 * curl))
                 * (1. - smoothstep(2., 13., height));
  float sunFace = clamp(.55 + 1.35 * bank.w * (1. - .56 * cloud), .06, 1.);
  vec3 lowLight = mix(mistShade, mistLight, .26 + .60 * sunFace + .13 * curl);
  vec3 highLight = mix(fogTint, mistLight, .54 + .41 * billow);
  color = mix(vec4(lowLight,0.), color, exp(-column * lowDepth));
  return mix(vec4(highLight,0.), color, exp(-column * highDepth));
}`

export const airColumnShader = `
varying vec2 v;
uniform sampler2D depthMap, landSurvey;
uniform vec2 field, planes, bankA, bankB;
uniform mat4 eye;
uniform float night, t, haze, humidity, cloud, bankBlend, focusDistance;
uniform vec3 fogTint, mistLight, mistShade, keyDirection;
${inversionUniforms}
${valleyMist}
${valleyInversion}
void main(){
  float depth=texture2D(depthMap,v).r;
  vec3 p=vec3((v-.5)*field,-mix(planes.x,planes.y,depth));
  vec3 surface=(eye*vec4(p,1.)).xyz;
  vec2 raySlope=eye[2].xz/eye[2].y, foot=surface.xz-raySlope*surface.y;
  bool solid=-p.z < planes.y-.01;
  vec2 ground=solid?surface.xz:foot;
  float rim=${valleyRim('ground')};
  vec4 color=vec4(0.,0.,0.,1.);
  if (solid) {
    // An orthographic view has parallel rays. Reconstruct their visible length from the
    // camera's focus plane and framing, then integrate an exponential clear-air column.
    // This layer also reaches roof height. The ground mist below still follows the watercourse.
    float travel = max(0., -p.z - focusDistance + field.y*1.18);
    float vertical = max(.08, eye[2].y);
    float column = exp(-max(0.,surface.y)/46.) * (1.-exp(-travel*vertical/46.)) * (46./vertical);
    float opticalDepth = column*(.00048+.00075*humidity+.0011*haze) + travel*.00009;
    float facingLight = .5-.5*dot(eye[2].xyz,keyDirection);
    vec3 suspendedLight = mix(mistShade,mistLight,.31+.30*facingLight);
    color = mix(vec4(suspendedLight,0.),color,exp(-opticalDepth));
  }
  if (rim > .68) {
    float floorHeight = mix(3., 13., 1. - smoothstep(-89., -36., foot.y));
    float height = solid ? mix(surface.y, floorHeight, smoothstep(1.25, 1.7, rim)) : floorHeight;
    color = valleyAir(color, foot, height, rim, raySlope);
  }
  if (solid) color = lowValleyAir(color, surface, normalize(eye[2].xyz), rim);
  gl_FragColor=color;
}`
