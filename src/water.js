import { gravelShelfGLSL } from '#lythomere/nature/brumere-river-gardens/willow-bank.js'
import * as T from 'three'
import { halfRiver, riverZ } from './geography.js'
import { valleyLight } from './light.js'
import { valleyShadow } from './penumbra.js'
import { riverMirror } from './river-mirror.js'
import { air, perimeterGLSL } from '#lythomere/atmosphere/brumere-surface-finishes/surfaces.js'
import { fieldUV } from './world-domain.js'
import { bankLights, bankGlints } from './river-lamps.js'

const surfaceY = 0.015
const maxReflectionShift = 0.72, maxRainSpread = 0.11
const vertexShader = `
#include <common>
#include <shadowmap_pars_vertex>
uniform mat4 mirrorMatrix;
attribute vec2 bankProfile;
varying vec3 world;
varying vec4 channel, reflected;
void main() {
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vec3 transformedNormal = normalMatrix * vec3(0., 1., 0.);
  world = worldPosition.xyz;
  channel = vec4(uv, bankProfile);
  reflected = mirrorMatrix * worldPosition;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
  #include <shadowmap_vertex>
}`

const fragmentShader = `
#include <common>
#include <packing>
${valleyShadow}
uniform bool receiveShadow;
#include <shadowmask_pars_fragment>
uniform sampler2D reflection, mirrorDepth, skyAccess;
uniform mat4 mirrorMatrix;
uniform bool mirrorReady;
uniform float depthScale, t, rainfall, haze, lowMist;
uniform vec2 windVector, mirrorTexel, mirrorTextureScale;
uniform vec3 fogTone, mistLight, mistShade, waterTone, glint, keyDirection, otherRadiance, otherDirection, skyIrradiance;
varying vec3 world;
varying vec4 channel, reflected;
${perimeterGLSL}
${bankGlints}
${gravelShelfGLSL}
const float ior = 1.333;
float hash(vec2 p) {
  vec3 a = fract(p.xyx * .1031);
  a += dot(a, a.yzx + 33.33);
  return fract((a.x + a.y) * a.z);
}
float noise2(vec2 p) {
  vec2 cell = floor(p), u = fract(p);
  u = u * u * (3. - 2. * u);
  return mix(mix(hash(cell), hash(cell + vec2(1,0)), u.x),
             mix(hash(cell + vec2(0,1)), hash(cell + 1.), u.x), u.y);
}
vec2 rainSlope(vec2 p) {
  vec2 grid = p * 1.75, cell = floor(grid);
  vec2 delta = fract(grid) - .5 - (vec2(hash(cell), hash(cell + 5.3)) - .5) * .26;
  float radius = length(delta), age = fract(t * 1.15 + hash(cell + 9.4));
  float crest = radius - (.035 + age * .32);
  float envelope = smoothstep(0., .09, age) * (1. - smoothstep(.56, 1., age));
  float ring = sin(crest * 54.) * exp(-abs(crest) * 29.) * envelope;
  return delta / max(radius, .01) * ring * .052 * rainfall;
}
float refractedCos(float aboveWater) {
  return sqrt(1. - (1. - aboveWater * aboveWater) / (ior * ior));
}
float glintLobe(vec3 N, vec3 V, vec3 L, float exponent) {
  vec3 H = normalize(L + V);
  return pow(max(0., dot(N, H)), exponent) * max(0., dot(N, L));
}
float mirrorCoverage(vec2 uv) {
  vec2 edge = min(uv, 1. - uv) / mirrorTexel;
  return smoothstep(.5, 2.5, min(edge.x, edge.y));
}
vec3 mirrorSample(vec2 uv) {
  return texture2D(reflection, clamp(uv, .5 * mirrorTexel, 1. - .5 * mirrorTexel) * mirrorTextureScale).rgb;
}
vec3 reflectedRadiance(vec3 V, vec3 N, vec2 acrossFlow, float sheltered, float eddy) {
  vec3 horizon = mix(fogTone, mistLight, .21);
  if (!mirrorReady) return horizon;
  vec3 projected = reflected.xyz / reflected.w;
  float covered = mirrorCoverage(projected.xy);
  if (covered == 0.) return horizon;

  float hit = texture2D(mirrorDepth, projected.xy * mirrorTextureScale).r;
  float distanceToObject = max(0., (hit - projected.z) * depthScale);
  float travel = min(distanceToObject, 11.);
  vec3 flatRay = vec3(-V.x, V.y, -V.z);
  vec3 shift = (reflect(-V, N) - flatRay) * travel;
  shift *= min(1., ${maxReflectionShift} / max(length(shift), .0001));
  vec2 uv = projected.xy + (mirrorMatrix * vec4(shift, 0.)).xy;
  vec3 radiance = mirrorSample(uv);
  covered *= mirrorCoverage(uv);

  // Broaden the same lamps and windows across the running water in rain. Contact
  // reflections on a hull or pile still come from the undistorted centre of the sample.
  if (rainfall > .08 && travel > .7) {
    float spread = ${maxRainSpread} * smoothstep(.08, .85, rainfall) * smoothstep(.7, 8., travel);
    vec2 tap = (mirrorMatrix * vec4(acrossFlow.x * spread, 0., acrossFlow.y * spread, 0.)).xy;
    float weight = .24 * min(mirrorCoverage(uv - tap), mirrorCoverage(uv + tap));
    radiance = mix(radiance, .5 * (mirrorSample(uv - tap) + mirrorSample(uv + tap)), 2. * weight);
  }

  // The town's foreground mist handles the leg to the eye. This is the additional
  // leg from the reflected building to the river, through a shallow layer of valley air.
  float mistLength = mix(1.65, 2.55, sheltered) / max(flatRay.y, .12);
  float inLowAir = mistLength * (1. - exp(-distanceToObject / mistLength));
  float throughAir = exp(-lowMist * (.49 + .29 * sheltered) * inLowAir - .004 * haze * min(distanceToObject, 38.));
  vec3 airLight = mix(mistShade, mistLight, .49 + .20 * eddy);
  return mix(horizon, mix(airLight, radiance, throughAir), covered);
}
void main() {
  float across = channel.y, grade = channel.w;
  float alongScale = inversesqrt(1. + grade * grade);
  vec2 acrossFlow = vec2(-grade, 1.) * alongScale;
  float shore = max(0., (channel.x - abs(across)) * alongScale);
  float openWater = smoothstep(.22, 2.45, shore);
  vec2 current = vec2(world.x, across);
  float eddy = noise2(current * vec2(.20, .31) - vec2(t * .046, 0.));
  float longWave = across * 2.63 + world.x * .56 + eddy * 3.6 - t * 1.13;
  // Carry the small crosswind ripples downstream at the speed of the eddies.
  float shortWave = across * 7.5 - (world.x - t * .23) * 1.74 + eddy * 4.4;
  float fetch = dot(windVector, acrossFlow);
  float windSpeed = length(windVector);
  float chop = mix(sin(shortWave + t * 1.74), sin(shortWave - t * 1.74), smoothstep(-.36, .36, fetch));
  chop *= 1. - smoothstep(.75, 2.7, fwidth(shortWave));
  float swell = sin(longWave) * (1. - smoothstep(.95, 3.1, fwidth(longWave)));
  vec2 slope = vec2(.21, .98) * swell * (.013 + .010 * eddy) + vec2(-.72, .69) * chop * .013;
  slope = (slope.x * vec2(1., grade) * alongScale + slope.y * acrossFlow)
        * mix(.48, 1., openWater) * (.72 + .47 * windSpeed);
  vec2 footprint = fwidth(world.xz);
  float pixel = max(footprint.x, footprint.y);
  // The rain rings are only 6.6 cm apart. Let the broader rain reflection
  // take over as soon as the camera can no longer resolve individual crests.
  if (rainfall > .015 && pixel < .055) {
    slope += rainSlope(world.xz) * (1. - smoothstep(.017, .055, pixel));
  }
  vec3 N = normalize(vec3(-slope.x, 1., -slope.y));
  // Parallel sight lines from the town's orthographic camera.
  vec3 V = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  float cosI = clamp(dot(N, V), .01, 1.);
  float cosT = refractedCos(cosI);
  float rs = (cosI - ior * cosT) / (cosI + ior * cosT);
  float rp = (ior * cosI - cosT) / (ior * cosI + cosT);
  float fresnel = .5 * (rs * rs + rp * rp);
  vec3 reflectedLight = reflectedRadiance(V, N, acrossFlow, 1. - openWater, eddy);

  // Width and bend come from the actual strip. Its outer bank drops sooner, while
  // the inner shelf retains gravel. Sample that gravel at the refracted bed point.
  float turn = channel.z * clamp(across * .7, -1., 1.);
  float shelf = 1.10 + .42 * turn;
  float depth = .12 + .73 * smoothstep(.03, shelf, shore)
                    + 2.19 * smoothstep(.53, 3.67 + .62 * turn, shore);
  float waterline = shore;
  if (across > 0. && world.x > -2.12 && world.x < 4.82) {
    float exposed = gaugeShoal(world.x);
    waterline = max(0., shore - exposed * alongScale);
    float shallow = .025 + .35 * waterline + .35 * waterline * waterline;
    depth = mix(depth,min(depth,shallow),smoothstep(.02,.64,exposed));
  }
  vec3 bedRay = refract(-V, N, 1. / ior);
  vec2 bed = world.xz + bedRay.xz * depth / max(.35, -bedRay.y);
  float sediment = noise2(bed * vec2(.71, 1.08));
  float grain = .5;
  if (depth < 1.7 && pixel < .36) {
    float detail = (1. - smoothstep(.08, .36, pixel)) * (1. - smoothstep(1., 1.7, depth));
    float silt = noise2(bed * vec2(3.7, 5.2));
    float stones = .5;
    if (pixel < .08) {
      stones = mix(noise2(bed * vec2(14.7, 20.2) + silt * 1.6), .5, smoothstep(.02, .08, pixel));
    }
    grain = mix(.5, .66*silt + .48*stones, detail);
  }
  vec3 bedAlbedo = vec3(.33, .286, .222) * (.65 + .38 * sediment + .28 * grain);
  vec3 absorption = vec3(.98, .63, .53) + rainfall * vec3(.27, .24, .17);
  vec2 seenSky = texture2D(skyAccess, ${fieldUV('world.xz')}).rg;
  vec3 skylight = skyIrradiance * mix(.48, 1., mix(seenSky.x, seenSky.y, .38));
  float visibility = getShadowMask();
  vec3 keyLight = glint * max(0., keyDirection.y) * visibility;
  vec3 otherLight = otherRadiance * max(0., otherDirection.y);
  // Beer-Lambert on both legs, with the same town lights that illuminate the banks.
  float caustic=1.;
  if (depth < 1.46 && keyDirection.y > .1 && pixel < .11) {
    // Only direct light focuses on the shallow bed. Diffuse skylight still reaches it in rain.
    vec2 phase=bed*vec2(11.1,13.7)+vec2(eddy*4.3+t*.67,sediment*2.8-t*.53);
    float fold=sin(phase.x+.81*sin(phase.y*.62))+sin(phase.y-.72*cos(phase.x*.58));
    float ribbon=(1.-smoothstep(.04,.37,abs(fold)))*smoothstep(.20,.76,grain+.22*eddy);
    caustic+=(ribbon-.09)*.17*(1.-smoothstep(.40,1.46,depth))*(1.-smoothstep(.037,.11,pixel))*(1.-.87*rainfall);
  }
  vec3 atBed = skylight * exp(-absorption * depth / .85)
             + caustic * keyLight * exp(-absorption * depth / refractedCos(keyDirection.y))
             + otherLight * exp(-absorption * depth / refractedCos(otherDirection.y));
  vec3 toEye = exp(-absorption * depth / cosT);
  // Silt travels in broad ribbons along the channel. Its scattering is illuminated by
  // the current sky and key light; the gravel remains dominant where the bed is visible.
  float plume = noise2(current*vec2(.121,.61)+vec2(-t*.042,eddy*1.73));
  float suspension = smoothstep(.17,.86,.72*plume+.28*sediment+.10*rainfall);
  vec3 waterScatter = waterTone * mix(vec3(.76,.87,.95),vec3(1.26,1.095,.985),suspension);
  vec3 scatter = waterScatter * (.70 * skylight + .34 * (keyLight + otherLight));
  vec3 body = mix(scatter, bedAlbedo * atBed / PI, toEye);
  vec3 color = mix(body, reflectedLight, fresnel) + quaysideGlints(V, N, acrossFlow, fresnel, pixel);

  float lobe = mix(109., 66., rainfall);
  color += (.24 - .064 * rainfall) * (glint * glintLobe(N, V, keyDirection, lobe) * visibility
                                     + otherRadiance * glintLobe(N, V, otherDirection, lobe));
  // Foam follows the gravel shelf and drifts downstream. It scatters the same
  // light as the banks, including the shadows cast by bridges at night.
  if (waterline < .58 && pixel < .16) {
    float patches = noise2(vec2(world.x * 2.7 - t * .46, waterline * 5.4 + across * .5 + .19 * swell));
    float fringe = 1. - smoothstep(.14, .54, waterline + .04 * swell);
    float foam = fringe * smoothstep(.45, .81, patches + .10 * windSpeed + .06 * chop)
               * (.025 + .056 * smoothstep(.25, 1.4, windSpeed) + .035 * rainfall)
               * (1. - smoothstep(.05, .16, pixel));
    vec3 foamLight = vec3(.68, .78, .74) * (skylight + keyLight + otherLight) / PI;
    color = mix(color, foamLight, foam);
  }
  color = mix(color, fogTone, max(outskirts(world), haze * .018));
  gl_FragColor = vec4(color, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export function watercourse(scene, lanterns) {
  const p = [], uv = [], profiles = [], idx = []
  for (let x = -184; x <= 184; x += 0.8) {
    const i = p.length / 3, width = halfRiver(x), centre = riverZ(x)
    const curvature = (riverZ(x + 3) + riverZ(x - 3) - 2 * centre) / 0.24
    const grade = (riverZ(x + .8) - riverZ(x - .8)) / 1.6
    for (const side of [-1, 1]) {
      const across = side * (width + 0.18)
      p.push(x, surfaceY, centre + across)
      uv.push(width, across)
      profiles.push(T.MathUtils.clamp(curvature, -1, 1), grade)
    }
    if (i) idx.push(i - 2, i - 1, i, i, i - 1, i + 1)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setAttribute('bankProfile', new T.Float32BufferAttribute(profiles, 2))
  geometry.setIndex(idx)
  const uniforms = {
    ...T.UniformsUtils.clone(T.UniformsLib.lights),
    bankLamps: { value: bankLights(lanterns) },
    lampPower: air.lamplight, lampShifts: air.shiftGains,
    t: air.time,
    rainfall: air.rainfall,
    windVector: air.windDirection,
    haze: air.haze,
    lowMist: air.lowMist,
    fogTone: air.fog,
    mistLight: valleyLight.mistLight,
    mistShade: valleyLight.mistShade,
    skyAccess: air.skyAccess,
    waterTone: { value: new T.Color('#385954') },
    glint: { value: new T.Color('#ecd5b4') },
    keyDirection: { value: new T.Vector3() },
    otherDirection: { value: new T.Vector3() },
    otherRadiance: { value: new T.Color() },
    skyIrradiance: { value: new T.Color() },
  }
  const mat = new T.ShaderMaterial({ uniforms, lights: true, vertexShader, fragmentShader })
  const water = new T.Mesh(geometry, mat)
  water.receiveShadow = true
  water.name = 'Brumère · moving water'
  scene.add(water)
  const { uniforms: reflectionUniforms, ...mirror } = riverMirror(scene, water, surfaceY, maxReflectionShift + maxRainSpread)
  Object.assign(uniforms, reflectionUniforms)
  return { ...mirror, uniforms }
}
