import { fieldUV, fieldBounds } from './world-domain.js'
import * as T from 'three'
import { air } from '#lythomere/atmosphere/brumere-surface-finishes/surfaces.js'
import { ground, riverZ, halfRiver } from './geography.js'

// A flake or a drop sees the same roofs and the same changing window light as the street.
const fallLight = `
uniform sampler2D landSurvey, streetShifts;
uniform vec4 shiftGains;
uniform vec3 skyLight, directLight;
uniform float lampPower;
varying vec3 incident;
varying float fade;
float outside(vec3 q, float scatter) {
  vec2 uv = ${fieldUV('q.xz')};
  vec4 site = texture2D(landSurvey, uv);
  float above = q.y - (site.r * 36. - 2.);
  float outsideRoof = smoothstep(-.12, .23, q.y - (site.a * 36. - 2.));
  float street = dot(texture2D(streetShifts, uv), shiftGains) * lampPower;
  incident = skyLight * (.60 + .30 * scatter) + directLight * (.09 + .19 * scatter)
           + vec3(1., .66, .34) * street * exp(-.45 * abs(above - 1.6));
  return mix(1., outsideRoof, smoothstep(.54, .98, site.b));
}`
const output = `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`
const falling = `
attribute vec4 seed;
uniform float t, intensity, scale;
uniform vec2 windVector;
${fallLight}`
const litFragment = `varying vec3 incident; varying float fade;`

function snowFlakes(scene, positions, seeds, uniforms) {
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3))
  geometry.setAttribute('seed', new T.BufferAttribute(seeds, 4))
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `${falling}
    varying vec2 turn;
    void main() {
      float h = fract(seed.x - t * (.021 + seed.y * .039));
      float sway = t * (.72 + seed.z * .34) + seed.w * 29. + h * 3.;
      vec3 q = position;
      q.y += h * 15.;
      q.xz += (1. - h) * 2.3 * windVector + vec2(sin(sway), cos(sway * .79)) * (.16 + .34 * seed.y);
      float spin = sway * (.48 + seed.w * .65);
      turn = vec2(cos(spin), sin(spin));
      float exposure = outside(q, .45 + .45 * sin(spin));
      fade = intensity * exposure * smoothstep(.0, .07, h) * (1. - smoothstep(.90, 1., h))
           * (.35 + .52 * seed.y) * (.74 + .26 * abs(turn.y));
      gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.);
      gl_PointSize = clamp((.017 + .079 * seed.z * seed.z) * scale + .55, 1.15, 8.);
    }`,
    fragmentShader: `${litFragment}
    varying vec2 turn;
    void main() {
      vec2 p = gl_PointCoord - .5;
      float r = length(vec2(dot(p, turn), dot(p, vec2(-turn.y, turn.x)) * 1.30));
      gl_FragColor = vec4(incident * 1.28, fade * (1. - smoothstep(.17, .50, r)));
      ${output}
    }`,
  })
  const mesh = new T.Points(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 6
  scene.add(mesh)
  return mesh
}

function rainStreaks(scene, positions, seeds, uniforms) {
  // Project the short distance a drop travelled during the shutter interval, then feather
  // its sides in view space. The longer edge follows the actual fall velocity.
  const geometry = new T.InstancedBufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3))
  geometry.setIndex([0, 1, 2, 2, 1, 3])
  geometry.setAttribute('origin', new T.InstancedBufferAttribute(positions, 3))
  geometry.setAttribute('seed', new T.InstancedBufferAttribute(seeds, 4))
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `${falling}
    attribute vec3 origin;
    varying vec2 trace;
    void main() {
      float h = fract(seed.x - t * (.50 + seed.y * .48));
      vec2 slope = windVector * (.15 + seed.w * .12);
      slope += vec2(.045, -.035) * sin(origin.x * .17 + origin.z * .11 + t * .63);
      vec3 q = origin + vec3(slope.x * (1. - h), h, slope.y * (1. - h)) * 13.;
      float streak = .105 + .145 * seed.z + .10 * seed.y;
      vec3 tail = vec3(-slope.x, 1., -slope.y) * streak;
      vec2 trailVS = normalize((modelViewMatrix * vec4(tail, 0.)).xy);
      vec4 viewPos = modelViewMatrix * vec4(q + tail * position.y, 1.);
      float halfWidth = max(.70 / scale, .0035 + .008 * seed.y);
      viewPos.xy += vec2(trailVS.y, -trailVS.x) * position.x * halfWidth;
      float exposure = outside(q, seed.z);
      fade = intensity * exposure * (.20 + .33 * seed.y) * smoothstep(0., .04, h) * (1. - smoothstep(.95, 1., h));
      trace = position.xy;
      gl_Position = projectionMatrix * viewPos;
    }`,
    fragmentShader: `${litFragment}
    varying vec2 trace;
    void main() {
      float profile = (1. - smoothstep(.10, 1., abs(trace.x))) * smoothstep(0., .18, trace.y)
                    * (1. - smoothstep(.37, 1., trace.y));
      gl_FragColor = vec4(incident, fade * profile);
      ${output}
    }`,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 6
  scene.add(mesh)
  return mesh
}

function eaveDrops(scene, lots, random, uniforms) {
  const positions = [],
    cycles = []
  for (const lot of lots) {
    for (const side of [-1, 1]) {
      const dx = side * (lot.w / 2 - 0.13),
        dz = lot.d / 2 + 0.23
      const x = lot.x + dx * Math.cos(lot.angle) + dz * Math.sin(lot.angle)
      const z = lot.z - dx * Math.sin(lot.angle) + dz * Math.cos(lot.angle)
      for (let j = 0; j < 4; j++) {
        positions.push(x, lot.y, z)
        cycles.push(random(), lot.n * 1.98 + 0.54)
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('cycle', new T.Float32BufferAttribute(cycles, 2))
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `attribute vec2 cycle; uniform float t, intensity, scale; uniform vec2 windVector; ${fallLight}
    void main() {
      float phase = fract(cycle.x + t * (.87 + cycle.x * .28));
      vec3 q = position; q.y += (1. - phase * phase) * cycle.y; q.xz += .06 * phase * windVector;
      outside(q, .65);
      fade = intensity * .41 * smoothstep(0., .14, phase) * (1. - smoothstep(.93, 1., phase));
      gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.);
      gl_PointSize = clamp(.021 * scale + .7, 1.25, 3.4);
    }`,
    fragmentShader: `${litFragment}
    void main(){float r = length((gl_PointCoord - .5) * vec2(1.21, .9));
      gl_FragColor = vec4(incident, fade * (1. - smoothstep(.18, .5, r))); ${output}
    }`,
  })
  const mesh = new T.Points(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 6
  scene.add(mesh)
  return mesh
}

export function precipitation(scene, lots, random) {
  const count = 4690,
    positions = new Float32Array(count * 3),
    seeds = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const x = fieldBounds.west + random() * fieldBounds.width,
      z = fieldBounds.north + random() * fieldBounds.depth
    const floor = Math.abs(z - riverZ(x)) < halfRiver(x) ? 0 : ground(x, z)
    positions.set([x, floor, z], i * 3)
    seeds.set([random(), random(), random(), random()], i * 4)
  }
  const common = {
    t: air.time,
    windVector: air.windDirection,
    scale: { value: 10 },
    landSurvey: air.landSurvey,
    streetShifts: air.streetShifts,
    shiftGains: air.shiftGains,
    lampPower: air.lamplight,
    skyLight: air.skyLight,
    directLight: air.directLight,
  }
  const snowLight = { ...common, intensity: { value: 0 } },
    rainLight = { ...common, intensity: { value: 0 } }
  const snow = snowFlakes(scene, positions, seeds, snowLight),
    rain = rainStreaks(scene, positions, seeds, rainLight)
  const drips = eaveDrops(scene, lots, random, rainLight)
  return (env, scale) => {
    common.scale.value = scale
    snowLight.intensity.value = env.snow
    rainLight.intensity.value = env.rain
    snow.visible = env.snow > 0.001
    rain.visible = drips.visible = env.rain > 0.001
  }
}
