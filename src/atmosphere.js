import * as T from 'three'
import { TAU, random } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { air, mistDisc } from '#lythomere/atmosphere/brumere-surface-finishes/surfaces.js'
import { precipitation } from './precipitation.js'
const output = `\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n`
const rng = random(47232)
function groundMarks(scene, points, map) {
  const mat = new T.MeshBasicMaterial({
    map,
    color: '#343931',
    transparent: true,
    depthWrite: false,
    opacity: 0.13,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(1, 1), mat, points.length),
    o = new T.Object3D()
  points.forEach(([x, y, z, w, d, rot = 0], i) => {
    o.position.set(x, y, z)
    o.rotation.set(-Math.PI / 2, 0, rot, 'XYZ')
    o.scale.set(w, d, 1)
    o.updateMatrix()
    mesh.setMatrixAt(i, o.matrix)
  })
  mesh.computeBoundingSphere()
  mesh.renderOrder = 1
  scene.add(mesh)
  return mat
}
function chimneyVapour(scene, origins, map) {
  const count = origins.length * 11,
    p = new Float32Array(count * 3),
    a = new Float32Array(count),
    s = new Float32Array(count),
    item = []
  for (let i = 0; i < count; i++) {
    item.push({
      source: origins[Math.floor(i / 11)],
      phase: ((i % 11) + rng() * 0.31) / 11,
      speed: 0.76 + rng() * 0.36,
      angle: rng() * TAU,
    })
  }
  const rotations = new Float32Array(item.map((v) => v.angle))
  const geom = new T.BufferGeometry()
  geom.setAttribute('turn', new T.BufferAttribute(rotations, 1))
  geom.setAttribute('position', new T.BufferAttribute(p, 3).setUsage(T.DynamicDrawUsage))
  geom.setAttribute('alpha', new T.BufferAttribute(a, 1).setUsage(T.DynamicDrawUsage))
  geom.setAttribute('size', new T.BufferAttribute(s, 1).setUsage(T.DynamicDrawUsage))
  const uniforms = {
    scale: { value: 12 },
    tone: { value: new T.Color() },
    map: { value: map },
    t: air.time,
  }
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `attribute float alpha, size, turn; uniform float scale; varying float opacity, curl;
    void main() { opacity = alpha; curl = turn; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      gl_PointSize = clamp(size * scale, 1., 124.); }`,
    fragmentShader: `uniform vec3 tone; uniform float t; uniform sampler2D map; varying float opacity, curl;
    void main() {
      vec2 p = gl_PointCoord - .5;
      vec2 eddy = vec2(sin(p.y*8. + curl + t*.31), cos(p.x*10. - curl - t*.19));
      float core = texture2D(map, p + .5 + .056*eddy).a;
      float thread = .80 + .20*sin(8.2*p.x + 4.6*p.y + curl + eddy.x*1.7);
      gl_FragColor = vec4(tone, opacity * core * thread);
      ${output}
    }`,
  })
  const mesh = new T.Points(geom, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  scene.add(mesh)
  return (t, env, scale) => {
    uniforms.scale.value = scale
    uniforms.tone.value
      .copy(air.fog.value)
      .lerp(air.skyLight.value, 0.39)
      .multiplyScalar(0.85 + 0.12 * (1 - env.night))
    let i = 0
    for (const v of item) {
      const [x, y, z, id] = v.source
      // Slots at one flue share the emission period. Different speeds per slot used to
      // bunch the entire stream into a detached puff as their phases crossed.
      const life = (v.phase + id * .317 + t * (.101 + .019 * Math.sin(id))) % 1,
        lift = life * (2.38 + .25 * Math.sin(id * 2.3)), drift = life * life,
        curl = Math.sin(t * .58 - life * 4.9 + id) * life
      p.set(
        [
          x + drift * env.windX * 1.29 + .13 * curl + .039 * life * Math.sin(v.angle),
          y + lift,
          z + drift * env.windZ * 1.17 - .11 * curl,
        ],
        i * 3,
      )
      const firing = 0.77 + 0.2 * Math.sin(t * 0.079 + id * 2.11) + 0.06 * Math.sin(t * 0.29 + id)
      a[i] = Math.min(1, life * 19) * (1 - life) ** 1.28 * (.109 + .043 * env.humidity) * firing
      s[i] = .18 + life * (.69 + .18 * v.speed)
      i++
    }
    geom.attributes.position.needsUpdate =
      geom.attributes.alpha.needsUpdate =
      geom.attributes.size.needsUpdate =
        true
  }
}
export function atmosphere(scene, ledger, lots, lanterns) {
  const map = mistDisc()
  groundMarks(scene, ledger.shadows, map)
  const hazeGeo = new T.BufferGeometry()
  hazeGeo.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      lanterns.flatMap((l) => [l.x, l.y, l.z]),
      3,
    ),
  )
  hazeGeo.setAttribute(
    'power',
    new T.Float32BufferAttribute(
      lanterns.map((l) => l.level),
      1,
    ),
  )
  hazeGeo.setAttribute(
    'amber',
    new T.Float32BufferAttribute(
      lanterns.map((l) => l.warmth),
      1,
    ),
  )
  const hu = { map: { value: map }, scale: { value: 10 }, amount: { value: 0 }, scatter: { value: 0 } }
  const lamps = new T.Points(
    hazeGeo,
    new T.ShaderMaterial({
      uniforms: hu,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `attribute float power,amber;varying float level,warmth;uniform float scale;void main(){level=power;warmth=amber;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=clamp((.57+.45*power)*scale,3.,98.);}`,
      fragmentShader: `varying float level,warmth;
        uniform float amount,scatter;
        uniform sampler2D map;
        void main(){
          float a=texture2D(map,gl_PointCoord).a;
          vec3 hue=mix(vec3(.94,.78,.54),vec3(1.,.49,.18),warmth);
          // Mist spreads the glow beyond the core without brightening the bulb itself.
          gl_FragColor=vec4(hue,mix(a*a,a,scatter)*amount*level);
          ${output}
        }`,
    }),
  )
  lamps.renderOrder = 4
  scene.add(lamps)
  const smoke = chimneyVapour(scene, ledger.chimneys, map),
    rainSnow = precipitation(scene, lots, rng)
  return (t, env, scale) => {
    hu.scale.value = scale
    hu.scatter.value = .27 * env.mist + .12 * env.rain
    hu.amount.value = (0.015 + 0.29 * env.night) * (0.67 + env.humidity * 0.81) * air.shiftGains.value.x
    smoke(t, env, scale)
    rainSnow(env, scale)
  }
}
