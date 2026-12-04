import * as T from 'three'
import { bank } from './valley.js'
import { fieldBounds } from './world-domain.js'
import { townDirection } from './sightlines.js'

// Each column indexes the two nearby lanterns on each bank. Their images are still
// drawn by the mirror camera. This is the wider, unresolved glint from tilted wavelets.
export function bankLights(lanterns) {
  const width = 192, data = new Float32Array(width * 4 * 4)
  for (const [sideIndex, side] of [-1, 1].entries()) {
    const bankLamps = lanterns.filter(l => Math.abs(l.z - bank(l.x, side)) < 2.9)
    const imageX = l => l.x + l.y * townDirection.x / townDirection.y
    for (let i = 0; i < width; i++) {
      const x = fieldBounds.west + (i + .5) * fieldBounds.width / width
      const nearest = bankLamps.slice().sort((a, b) => Math.abs(imageX(a) - x) - Math.abs(imageX(b) - x))
      nearest.slice(0, 2).forEach((lamp, j) => {
        if (Math.abs(imageX(lamp) - x) < 9) {
          const offset = ((sideIndex * 2 + j) * width + i) * 4
          data.set([lamp.x, lamp.y, lamp.z, lamp.level], offset)
        }
      })
    }
  }
  const texture = new T.DataTexture(data, width, 4, T.RGBAFormat, T.FloatType)
  texture.name = 'Quayside lantern positions and output'
  texture.needsUpdate = true
  return texture
}

export const bankGlints = `
uniform sampler2D bankLamps;
uniform float lampPower;
uniform vec4 lampShifts;
vec3 quaysideGlints(vec3 V, vec3 N, vec2 crossFlow, float fresnel, float pixel) {
  float circuit = lampPower * lampShifts.x;
  if (!mirrorReady || circuit < .04) return vec3(0.);
  vec3 mirrorPoint = reflected.xyz / reflected.w;
  float hit = texture2D(mirrorDepth, mirrorPoint.xy * mirrorTextureScale).r;
  float toBlocker = max(0., (hit - mirrorPoint.z) * depthScale);
  vec2 along = vec2(crossFlow.y, -crossFlow.x);
  float address = (world.x + ${-fieldBounds.west}.) / ${fieldBounds.width}.;
  float light = 0.;
  for (int i = 0; i < 4; i++) {
    vec4 source = texture2D(bankLamps, vec2(address,(float(i)+.5)*.25));
    if (source.w <= 0.) continue;
    vec3 delta = source.xyz - world;
    float d2 = dot(delta,delta), distance = sqrt(d2);
    if (d2 > 126.) continue;
    vec3 halfRay = normalize(V + delta / distance);
    vec2 tilt = halfRay.xz / max(.12,halfRay.y) - N.xz / max(.2,N.y);
    vec2 width = vec2(.031,.053) + vec2(.030,.046)*rainfall + (.082 + .21*pixel)/distance;
    vec2 slopes = vec2(dot(tilt,along),dot(tilt,crossFlow)) / width;
    float r2 = dot(slopes,slopes);
    float D = (1.-smoothstep(4.,17.,r2)) / ((1.+r2)*(1.+r2)*PI*width.x*width.y);
    float visibility = smoothstep(-1.5,-.08,toBlocker-distance);
    light += source.w * D * visibility / (d2 + .08);
  }
  return vec3(1.,.54,.215) * (light * circuit * fresnel * .43 / max(.25,V.y));
}`
