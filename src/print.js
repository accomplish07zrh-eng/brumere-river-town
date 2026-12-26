import { diffuseCoachWindows } from './coach-glass.js'
import { valleyRim } from './world-domain.js'
import * as T from 'three'
import { air } from '#lythomere/atmosphere/brumere-surface-finishes/surfaces.js'
import { valleyLight } from './light.js'
import { pavementReflection } from './wet-optics.js'
import { airColumnShader } from './aerial-optics.js'

const fragmentShader = `
varying vec2 v;
uniform sampler2D image, depthMap;
uniform vec2 field, planes, bankA, bankB;
uniform mat4 eye;
uniform float night, t, haze, humidity, cloud, bankBlend, strength, focusDistance;
uniform vec3 fogTint, mistLight, mistShade, keyDirection;
${diffuseCoachWindows}
uniform sampler2D airColumns;
uniform vec2 airSize;
vec3 atPoint(vec2 uv) {
  return vec3((uv - .5) * field, -mix(planes.x, planes.y, texture2D(depthMap, uv).r));
}
${pavementReflection}
// Interpolate only along the same depth layer. Glass frames and chimneys keep their edges.
vec4 columnAt(vec2 uv, float depth) {
  vec2 grid=uv*airSize-.5, base=floor(grid), blend=fract(grid);
  vec4 result=vec4(0.);float weights=0.,nearest=1.e6;vec4 closest=vec4(0.,0.,0.,1.);
  for(int i=0;i<4;i++){
    vec2 stepUV=vec2(i%2,i/2),pos=(base+stepUV+.5)/airSize;
    float d=abs(texture2D(depthMap,pos).r-depth)*(planes.y-planes.x);
    vec4 optics=texture2D(airColumns,pos);
    float w=mix(1.-blend.x,blend.x,stepUV.x)*mix(1.-blend.y,blend.y,stepUV.y);
    w*=1./(1.+d*d*2.5); result+=optics*w; weights+=w;
    if(d<nearest){nearest=d;closest=optics;}
  }
  return weights>1.e-4?result/weights:closest;
}
float contact(vec3 p, vec3 normal) {
  vec2 resolution = vec2(textureSize(depthMap, 0));
  vec2 pixel = field / resolution;
  // At room scale, bring the innermost sample close to chair legs and door jambs.
  float inner = clamp(2. * pixel.y, .035, .11);
  float occlusion = 0.;
  for (int k = 0; k < 8; k++) {
    float f = float(k), angle = f * 2.39996 + .35;
    float radius = inner + (.91 - inner) * pow((f + .5) / 8., 1.21);
    // Use the actual depth texel's centre so a flat slope cannot shade itself.
    vec2 uv = v + round(vec2(cos(angle), sin(angle)) * radius / pixel) / resolution;
    if (any(lessThan(uv, vec2(0.))) || any(greaterThan(uv, vec2(1.)))) continue;
    vec3 diff = atPoint(uv) - p;
    float distance = max(.002, length(diff));
    occlusion += max(0., dot(normal, diff / distance) - .115) * clamp(1. - distance / (.72 + radius * 1.45), 0., 1.);
  }
  // A derivative across a silhouette can span several metres in a single pixel.
  return clamp(occlusion * .17, 0., .29) * smoothstep(.055, .20, normal.z);
}
vec3 finishScene(vec3 color) {
  vec3 p = atPoint(v);
  vec3 n = normalize(cross(dFdx(p), dFdy(p)));
  vec3 surface = (eye * vec4(p, 1.)).xyz;
  vec2 raySlope = eye[2].xz / eye[2].y;
  vec2 foot = surface.xz - raySlope * surface.y;
  bool solid = -p.z < planes.y - .01;
  vec2 ground = solid ? surface.xz : foot;
  float rim = ${valleyRim('ground')};
  if (solid && rim < 1.32) {
    color = wetStreet(color, p, surface, n);
    color *= 1. - contact(p, n * sign(n.z + .00001)) * (1. - smoothstep(.79, 1.32, rim));
  }
  vec4 optics=columnAt(v,(-p.z-planes.x)/(planes.y-planes.x));
  return color*optics.a+optics.rgb;
}
void main() {
  vec3 linear = throughCoachWindow(v,texture2D(image, v).rgb);
  if (strength > 0.) linear = mix(linear, finishScene(linear), strength);
  gl_FragColor = vec4(linear, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

// Match the PCF shadow pass. Only the shadow program changes when the near wall is sliced.
function roomShadowPrograms(rooms, materials) {
  const proxies = new T.Group(), sides = [T.BackSide, T.FrontSide, T.DoubleSide]
  for (const { group } of rooms) group.traverse(object => {
    if (!object.castShadow || !object.isMesh) return
    const skin = object.material
    if (materials.has(skin)) return
    const depth = new T.MeshDepthMaterial({
      depthPacking: T.RGBADepthPacking, side: skin.shadowSide ?? sides[skin.side],
      map: skin.map, alphaMap: skin.alphaMap, alphaTest: skin.alphaToCoverage ? .5 : skin.alphaTest,
      displacementMap: skin.displacementMap, displacementScale: skin.displacementScale, displacementBias: skin.displacementBias,
    })
    materials.set(skin, depth)
    proxies.add(new T.Mesh(object.geometry, depth))
  })
  return proxies
}

export function makePrint(renderer,glazing) {
  // Air has a much longer spatial wavelength than a window bar. Integrate it separately in HDR.
  const atmosphereTarget=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType, minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:false})
  const target = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    colorSpace: T.LinearSRGBColorSpace,
    depthBuffer: true,
    samples: Math.min(4, renderer.capabilities.maxSamples),
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
  })
  target.depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType)
  const uniforms = {
    ...glazing.uniforms,
    airColumns:{value:atmosphereTarget.texture}, airSize:{value:new T.Vector2(1,1)},
    focusDistance: { value: 0 },
    image: { value: target.texture },
    depthMap: { value: target.depthTexture },
    landSurvey: air.landSurvey,
    lowMist: air.lowMist,
    valleyWind: air.windDirection,
    streetRadiance: air.streetMap,
    streetShifts: air.streetShifts,
    shiftGains: air.shiftGains,
    lampPower: air.lamplight,
    pooledWater: air.puddles,
    snowOnGround: air.snow,
    field: { value: new T.Vector2() },
    planes: { value: new T.Vector2() },
    eye: { value: new T.Matrix4() },
    t: air.time,
    haze: air.haze,
    humidity: air.humidity,
    cloud: valleyLight.cloud,
    bankA: valleyLight.bankA,
    bankB: valleyLight.bankB,
    bankBlend: valleyLight.bankBlend,
    fogTint: air.fog,
    mistLight: valleyLight.mistLight,
    mistShade: valleyLight.mistShade,
    keyDirection: valleyLight.direction,
    night: { value: 0 },
    strength: { value: 1 },
  }
  const mat = new T.ShaderMaterial({
    uniforms,
    toneMapped: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: `varying vec2 v;void main(){v=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader,
  })
  const screen = new T.Scene(),
    cam = new T.Camera(),
    geom = new T.BufferGeometry()
  geom.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  const mesh = new T.Mesh(geom, mat)
  mesh.frustumCulled = false
  screen.add(mesh)
  const volume = new T.Scene(), airMat = new T.ShaderMaterial({uniforms,vertexShader:mat.vertexShader,
    fragmentShader:airColumnShader,toneMapped:false,depthWrite:false,depthTest:false})
  const columnQuad=new T.Mesh(geom,airMat);columnQuad.frustumCulled=false;volume.add(columnQuad)
  const roomDepths = new Map()
  return {
    samples: target.samples,
    async prepare(scene, camera, rooms) {
      // The render target selects the shader's output color space and tone mapping.
      const previous = renderer.getRenderTarget(),
        face = renderer.getActiveCubeFace(),
        mip = renderer.getActiveMipmapLevel()
      // r180 compileAsync inherits the active clipping count from the last draw.
      // Seed one plane offscreen, then queue the variants used when a room opens.
      const sections = new T.Group()
      sections.children = rooms.map(({ group }) => group)
      const sectionShadows = roomShadowPrograms(rooms,roomDepths)
      const seedScene = new T.Scene(), seedTarget = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
      const seedMaterial = new T.MeshBasicMaterial({ clippingPlanes: [new T.Plane(new T.Vector3(0, 0, 1), 2)] })
      const seed = new T.Mesh(geom, seedMaterial)
      seed.frustumCulled = false
      seedScene.add(seed)
      let townReady, airReady, screenReady, sectionsReady, shadowReady, windowsReady
      performance.mark('brumere:prepare-start')
      try {
        renderer.setRenderTarget(target)
        windowsReady = glazing.prepare(renderer,camera)
        townReady = renderer.compileAsync(scene, camera)
        performance.mark('brumere:compile-world-queued')
        renderer.setRenderTarget(atmosphereTarget)
        airReady = renderer.compileAsync(volume, cam)
        renderer.setRenderTarget(null)
        screenReady = renderer.compileAsync(screen, cam)
        renderer.setRenderTarget(seedTarget)
        renderer.render(seedScene, cam)
        renderer.setRenderTarget(target)
        sectionsReady = renderer.compileAsync(sections, camera, scene)
        shadowReady = renderer.compileAsync(sectionShadows, camera, scene)
        performance.mark('brumere:section-programs-queued')
      } finally {
        renderer.setRenderTarget(previous, face, mip)
        seedTarget.dispose()
        seedMaterial.dispose()
      }
      await Promise.all([townReady, airReady, screenReady, sectionsReady, shadowReady, windowsReady])
      performance.mark('brumere:compile-ready')
    },
    resize(w, h) {
      target.setSize(w, h)
      const aw=Math.ceil(w/2.5),ah=Math.ceil(h/2.5)
      atmosphereTarget.setSize(aw,ah);uniforms.airSize.value.set(aw,ah)
      glazing.resize(w,h)
    },
    // A zero-strength study reads the same HDR scene before wet streets, contact shadows and valley air.
    draw(scene, camera, night, options, focus) {
      uniforms.focusDistance.value = camera.position.distanceTo(focus)
      uniforms.strength.value = options?.study === true ? T.MathUtils.clamp(options.strength ?? 1, 0, 1) : 1
      uniforms.field.value.set(camera.right - camera.left, camera.top - camera.bottom)
      uniforms.planes.value.set(camera.near, camera.far)
      uniforms.night.value = night
      uniforms.eye.value.copy(camera.matrixWorld)
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      glazing.survey(renderer,camera,target.depthTexture)
      if(uniforms.strength.value>0){renderer.setRenderTarget(atmosphereTarget);renderer.render(volume,cam)}
      renderer.setRenderTarget(null)
      renderer.render(screen, cam)
    },
    dispose() {
      for (const material of roomDepths.values()) material.dispose()
      geom.dispose()
      mat.dispose()
      target.dispose()
      airMat.dispose();atmosphereTarget.dispose()
    },
  }
}
