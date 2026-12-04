import { ShaderChunk } from 'three'

// The light uses an orthographic map. A gap in its stored depth is proportional to the
// distance between the foot of a shadow and its caster, including when the sun is low.
const filter = `
vec2 receiverSlope(vec3 coord) {
  vec3 dx = dFdx(coord), dy = dFdy(coord);
  float area = dx.x * dy.y - dx.y * dy.x;
  return abs(area) > 1.e-12 ? vec2(dx.z * dy.y - dx.y * dy.z, dx.x * dy.z - dx.z * dy.x) / area : vec2(0.);
}
float blockerGap(sampler2D map, vec3 at, vec2 delta, vec2 slope) {
  float depth = unpackRGBAToDepth(texture2D(map, at.xy + delta));
  return max(0., at.z + clamp(dot(slope, delta), -.0015, .0015) - depth);
}
float softTap(sampler2D map, vec3 at, vec2 uv, vec2 size, vec2 slope) {
  vec2 pixel = uv * size - .5;
  vec2 base = (floor(pixel) + .5) / size, f = fract(pixel), stepUV = 1. / size;
  float z = at.z + clamp(dot(base - at.xy, slope), -.0015, .0015);
  vec2 dz = clamp(stepUV * slope, -.0009, .0009);
  float a = texture2DCompare(map, base, z);
  float b = texture2DCompare(map, base + vec2(stepUV.x, 0.), z + dz.x);
  float c = texture2DCompare(map, base + vec2(0., stepUV.y), z + dz.y);
  float d = texture2DCompare(map, base + stepUV, z + dz.x + dz.y);
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
}
float penumbra(sampler2D map, vec3 at, vec2 size, float spread) {
  vec2 slope = receiverSlope(at);
  vec2 probe = (.85 + spread) / size;
  vec4 gaps = vec4(blockerGap(map, at, probe * vec2(-.75,.54), slope),
                   blockerGap(map, at, probe * vec2(.51,.81), slope),
                   blockerGap(map, at, probe * vec2(.75,-.54), slope),
                   blockerGap(map, at, probe * vec2(-.51,-.81), slope));
  float centre = blockerGap(map, at, vec2(0.), slope);
  float blockers = dot(step(vec4(.00015), gaps), vec4(1.)) + step(.00015, centre);
  float gap = (dot(gaps, vec4(1.)) + centre) / max(1., blockers);
  vec2 radius = (.74 + min(5.8, gap * spread * 103.)) / size;
  float value = softTap(map, at, at.xy, size, slope);
  // Keep a narrow caster sharp at its feet. Around the outside of a long shadow the
  // four probes can miss a railing, so retain the centre tap even in an open patch.
  if (blockers < .5) return value;
  value += softTap(map, at, at.xy + radius * vec2(.88,.16), size, slope);
  value += softTap(map, at, at.xy + radius * vec2(.30,.81), size, slope);
  value += softTap(map, at, at.xy + radius * vec2(-.63,.64), size, slope);
  value += softTap(map, at, at.xy + radius * vec2(-.91,-.14), size, slope);
  value += softTap(map, at, at.xy + radius * vec2(-.23,-.84), size, slope);
  value += softTap(map, at, at.xy + radius * vec2(.68,-.61), size, slope);
  return value / 7.;
}`

// Work on our materials' copy of the pinned r180 shader. The renderer retains its normal
// light collection, clipping, shadow bias and per-light blend at sunrise and sunset.
export const valleyShadow = ShaderChunk.shadowmap_pars_fragment
  .replace('float getShadow(', filter + '\nfloat getShadow(')
  .replace(
    /#elif defined\( SHADOWMAP_TYPE_PCF_SOFT \)[\s\S]*?(?=#elif defined\( SHADOWMAP_TYPE_VSM \))/,
    `#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
    if ( shadowIntensity > 0.0 ) shadow = penumbra(shadowMap, shadowCoord.xyz, shadowMapSize, shadowRadius);
  `,
  )
