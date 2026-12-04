import * as T from 'three'
import { mix, smooth } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { positionBodies } from './sky-clock.js'
import { air } from '#lythomere/atmosphere/brumere-surface-finishes/surfaces.js'

// Hour, sunlight, sky, ground bounce, distant air, sun and hemisphere strengths.
const keys = [
  [0, '#b5ccef', '#95abcd', '#606674', '#38485f', 0.5, 0.64],
  [4.4, '#bfcbdf', '#9caec9', '#676b79', '#464e65', 0.47, 0.62],
  [5.6, '#f1b49c', '#adbfdb', '#838594', '#9099b0', 1.12, 0.81],
  [6.7, '#ffd1a0', '#bcd3e8', '#999796', '#b1bec7', 2.24, 1.02],
  [9, '#fff0dd', '#b9d5eb', '#8e9995', '#a8bdc3', 2.86, 0.97],
  [12.8, '#fff9ed', '#b6d1ea', '#89938e', '#a5bdcb', 3.1, 0.94],
  [15.5, '#ffe8ce', '#bed3e6', '#a09b94', '#aebdc5', 2.93, 0.99],
  [17.1, '#ffdfbc', '#b5cde8', '#97949a', '#b3bace', 2.84, 1.05],
  [18.15, '#ffcdae', '#acc2e2', '#959aab', '#a3afc0', 2.36, 0.99],
  [19.15, '#e6ac9c', '#a3b9dc', '#777c91', '#7c7f98', 0.91, 0.82],
  [20.4, '#b5c7e9', '#9cafd0', '#697083', '#52647e', 0.62, 0.7],
  [24, '#b5ccef', '#95abcd', '#606674', '#38485f', 0.5, 0.64],
]
const frames = keys.map((k) => [k[0], ...k.slice(1, 5).map((c) => new T.Color(c)), k[5], k[6]])
const neutral = new T.Color('#b0bdc8'),
  overcast = new T.Color('#c7cfd3'),
  clearWater = new T.Color('#385954'),
  siltyWater = new T.Color('#6f7058'),
  nightCloud = new T.Color('#79889e'),
  nightFog = new T.Color('#4a566b'),
  moonHorizon = new T.Color('#d4c8b5'),
  moonHigh = new T.Color('#acc5ec'),
  skyOver = new T.Color(),
  sunTone = new T.Color(),
  moonTone = new T.Color()
const palette = Array.from({ length: 4 }, () => new T.Color())
const sun = new T.Vector3(),
  moon = new T.Vector3()
export const valleyLight = {
  direction: { value: new T.Vector3() },
  mistLight: { value: new T.Color() },
  mistShade: { value: new T.Color() },
  cloud: { value: 0 },
  bankA: { value: new T.Vector2() },
  bankB: { value: new T.Vector2() },
  bankBlend: { value: 0 },
}

// Two successive cloud banks have finite travel. Their positions can be reconstructed at
// any study moment without integrating frames or multiplying a turning wind by elapsed time.
function placeBank(offset, index, age, wind) {
  offset.set(134 * Math.sin(index * 2.4), 117 * Math.sin(index * 1.67)).addScaledVector(wind, -age * 19)
}
function luminance(color) {
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b
}
function cloudBand(direction, bank) {
  const reach = 38 / (0.46 + Math.max(0, direction.y)),
    x = direction.x * reach + bank.x,
    z = direction.z * reach + bank.y
  return 0.62 * Math.sin(x * 0.042 + z * 0.021) + 0.38 * Math.sin(z * 0.055 - x * 0.017)
}
function cloudAt(direction, cloud) {
  const band = mix(
    cloudBand(direction, valleyLight.bankA.value),
    cloudBand(direction, valleyLight.bankB.value),
    valleyLight.bankBlend.value,
  )
  return cloud + 0.72 * cloud * (1 - cloud) * band
}
export function makeLight(scene) {
  const hemi = new T.HemisphereLight(0xffffff, 0x887969, 1.45)
  scene.add(hemi)
  const key = new T.DirectionalLight(0xffddb4, 2.0)
  key.castShadow = true
  key.shadow.mapSize.set(3072, 3072)
  Object.assign(key.shadow.camera, { left: -89, right: 89, top: 78, bottom: -78, near: 1, far: 224 })
  key.shadow.normalBias = 0.028
  key.shadow.bias = -0.00014
  key.shadow.radius = 1
  key.target.position.set(3, 4, 0)
  scene.add(key, key.target)
  const fill = new T.DirectionalLight(0xc6d9ee, 0.29)
  fill.target = key.target
  scene.add(fill)
  return { hemi, key, fill }
}
export function illuminate(t, hour, conditions, lights, materials, roomSets, river) {
  hour = T.MathUtils.euclideanModulo(hour, 24)
  let i = 0
  while (i < frames.length - 2 && frames[i + 1][0] < hour) i++
  const a = frames[i],
    b = frames[i + 1],
    f = smooth(a[0], b[0], hour)
  for (let k = 0; k < 4; k++) palette[k].copy(a[k + 1]).lerp(b[k + 1], f)
  const { cloud, mist, rain, wind } = conditions,
    night = Math.max(1 - smooth(4.8, 7.45, hour), smooth(16.6, 20.7, hour))
  // One world day lasts 1080 seconds. The moon has its own transit, inclination and phase.
  const moonPhase = positionBodies(t, hour, sun, moon)

  const epoch = Math.floor(t / 118),
    age = t / 118 - epoch
  placeBank(valleyLight.bankA.value, epoch, age, air.windDirection.value)
  placeBank(valleyLight.bankB.value, epoch + 1, age - 1, air.windDirection.value)
  valleyLight.bankBlend.value = smooth(0.08, 0.92, age)
  valleyLight.cloud.value = cloud
  const sunCover = cloudAt(sun, cloud),
    moonCover = cloudAt(moon, cloud),
    humidity = conditions.humidity,
    extinction = 0.07 * humidity + 0.12 * mist,
    sunHeight = smooth(0.008, 0.195, sun.y),
    moonHeight = smooth(0.008, 0.22, moon.y),
    sunStrength =
      mix(a[5], b[5], f) * sunHeight * (1 - 0.84 * sunCover) * (1 - extinction * (1 - sunHeight * 0.7)),
    moonStrength =
      (0.19 + 0.45 * smooth(0, 0.46, moon.y)) * moonHeight * moonPhase ** 1.65 * (1 - 0.89 * moonCover),
    lunarSky = 1 - smooth(-0.18, 0.16, sun.y)
  skyOver.copy(overcast).lerp(nightCloud, lunarSky)
  sunTone.copy(palette[0]).lerp(skyOver, sunCover * 0.71)
  moonTone
    .copy(moonHorizon)
    .lerp(moonHigh, smooth(0.02, 0.36, moon.y))
    .lerp(nightCloud, moonCover * 0.39)

  // Keep both incident beams. Hand the existing shadow map to the brighter source only
  // after fading its shadow contrast through zero, including when both are above the ridge.
  const sunFlux = sunStrength * luminance(sunTone),
    moonFlux = moonStrength * luminance(moonTone),
    solarKey = sunFlux >= moonFlux,
    keyDirection = solarKey ? sun : moon,
    otherDirection = solarKey ? moon : sun,
    key = lights.key,
    other = lights.fill
  key.position.copy(key.target.position).addScaledVector(keyDirection, 106)
  other.position.copy(key.target.position).addScaledVector(otherDirection, 92)
  key.color.copy(solarKey ? sunTone : moonTone)
  other.color.copy(solarKey ? moonTone : sunTone)
  key.intensity = solarKey ? sunStrength : moonStrength
  other.intensity = solarKey ? moonStrength : sunStrength
  const dominance = Math.abs(sunFlux - moonFlux) / (sunFlux + moonFlux + 0.024)
  key.shadow.radius = 0.78 + 2.5 * cloud * cloud + 0.6 * (1 - smooth(0.12, 0.67, keyDirection.y))
  key.shadow.intensity =
    (0.85 + 0.11 * smooth(0.24, 0.8, keyDirection.y) - 0.31 * cloud - 0.09 * lunarSky) *
    smooth(0.1, 0.7, dominance)
  lights.hemi.color.copy(palette[1]).lerp(skyOver, cloud * 0.57)
  lights.hemi.groundColor.copy(palette[2]).lerp(skyOver, cloud * 0.12)
  lights.hemi.intensity =
    mix(a[6], b[6], f) *
    (1 + cloud * (0.56 - 0.84 * lunarSky)) *
    (1 - lunarSky * (0.11 + 0.26 * (1 - moonHeight * moonPhase)))
  const westernLight = 1 - smooth(.035,.31,Math.abs(sun.y + .024))
  air.glowBearing.value.set(sun.x,sun.z).normalize()
  air.skyGlow.value.copy(sunTone).lerp(palette[1],.40+.37*lunarSky)
    .multiplyScalar(.40*westernLight*(1-.65*cloud)*(1-.22*mist))
  air.lamplight.value = 0.1 + night * 1.15 + 0.12 * cloud
  air.time.value = t
  air.haze.value = mist
  air.wind.value = wind
  air.fog.value.copy(palette[3]).lerp(skyOver.copy(neutral).lerp(nightFog, lunarSky), cloud * 0.29)
  const lowSun = (1 - smooth(0.16, 0.69, sun.y)) * smooth(-0.14, 0.15, sun.y) * (1 - 0.72 * sunCover)
  const moonlit = moonHeight * moonPhase * (1 - 0.7 * moonCover)
  air.fog.value.multiplyScalar(1 - 0.18 * lunarSky * (1 - moonlit))
  valleyLight.direction.value
    .copy(sun)
    .multiplyScalar(1 - lunarSky)
    .addScaledVector(moon, lunarSky * moonlit)
  valleyLight.mistLight.value
    .copy(air.fog.value)
    .lerp(sunTone, 0.36 * lowSun)
    .lerp(moonTone, 0.068 * moonStrength * lunarSky)
    .multiplyScalar(1.16 + 0.09 * humidity)
  valleyLight.mistShade.value
    .copy(air.fog.value)
    .lerp(lights.hemi.color, 0.68 - 0.39 * lunarSky)
    .multiplyScalar(0.4 + 0.055 * cloud)
  river.uniforms.waterTone.value.copy(clearWater).lerp(siltyWater, 0.32 * rain)
  river.uniforms.glint.value.copy(key.color).multiplyScalar(key.intensity)
  river.uniforms.keyDirection.value.copy(keyDirection)
  river.uniforms.otherRadiance.value.copy(other.color).multiplyScalar(other.intensity)
  river.uniforms.otherDirection.value.copy(otherDirection)
  river.uniforms.skyIrradiance.value.copy(lights.hemi.color).multiplyScalar(lights.hemi.intensity)
  const glow = []
  const late = hour < 5 ? 1 - smooth(4, 5, hour) : smooth(21.4, 23.7, hour)
  for (let k = 0; k < 4; k++) {
    const delayed = smooth(0.07 + k * 0.07, 0.78 + k * 0.04, night + 0.19 * cloud)
    glow[k] =
      0.015 +
      delayed *
        (k === 2 ? 0.35 : k === 3 ? 0.68 : 0.57) *
        (k === 1 ? 1 - late * 0.78 : k === 2 ? 1 - late * 0.5 : 1)
  }
  for (const set of [materials, ...roomSets]) {
    for (let k = 0; k < 4; k++) {
      set['lit' + k].emissiveIntensity = glow[k]
      set['pane' + k].emissiveIntensity = 0.1 + glow[k] * (1.78 + 0.78 * night) + (k === 0 ? 0.09 : 0)
    }
    set.lamp.emissiveIntensity = 0.13 + night * 3.5 + cloud * 0.1
  }
  return {
    night,
    hour,
    sun: sun.toArray(),
    moon: moon.toArray(),
    sunStrength,
    moonStrength,
  }
}
