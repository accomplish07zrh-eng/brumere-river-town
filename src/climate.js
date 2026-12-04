import { clamp, mix, smooth } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { daySeconds, solarHeight } from './sky-clock.js'

const weather = {
  fair: [0.07, 0.06, 0, 0, 0.56],
  cloud: [0.82, 0.23, 0, 0, 0.85],
  mist: [0.48, 0.94, 0.025, 0, 0.47],
  rain: [0.96, 0.56, 1, 0, 1.53],
  snow: [0.83, 0.53, 0, 1, 0.82],
}
const sequence = ['fair', 'cloud', 'rain', 'mist', 'fair', 'snow', 'mist', 'cloud']

// Integrate recent weather in world time, so pausing or seeking to the same instant also
// reproduces its water film and snow cover. Reservoirs retain water after precipitation ends.
const step = 4,
  memory = 384
const wrap = (v, period) => ((v % period) + period) % period
// Fronts follow the valley, but their arrival, strength and wind vary across successive passages.
// Explicit weather names hold the sky forcing for a still or an inspection of a particular material.
function weatherAt(t, hour, forced) {
  if (Object.hasOwn(weather, forced)) return weather[forced]
  const passage = t / 86 + 0.2 + 0.13 * Math.sin(t * 0.0031) + 0.05 * Math.sin(t * 0.0087)
  const whole = Math.floor(passage),
    i = wrap(whole, sequence.length)
  const ratio = smooth(0.44, 1, passage - whole)
  const a = weather[sequence[i]],
    b = weather[sequence[(i + 1) % sequence.length]]
  const [cover, haze, rain, snow, wind] = a.map((v, j) => mix(v, b[j], ratio))
  const ridgeWind = 0.6 * Math.sin(t * 0.0147 + 0.37) + 0.4 * Math.sin(t * 0.0053 - 0.86)
  const moistBand = 0.5 + 0.5 * Math.sin(t * 0.0061 + 0.7 + 0.6 * Math.sin(t * 0.0027))
  const daybreak = (1 - smooth(0.05, 0.31, Math.abs(solarHeight(hour) - 0.075))) * (1 - smooth(8, 10, hour))
  return [
    clamp(cover + 0.27 * cover * (1 - cover) * ridgeWind, 0, 1),
    clamp(haze * (0.92 + 0.1 * moistBand) + daybreak * 0.09 * (0.45 + moistBand), 0, 1),
    clamp(rain * (0.86 + 0.22 * moistBand + 0.06 * ridgeWind), 0, 1),
    clamp(snow * (0.94 + 0.11 * moistBand - 0.06 * ridgeWind), 0, 1),
    wind * (1 + 0.18 * ridgeWind),
  ]
}
function history(t, hour, forced) {
  let water = 0,
    puddles = 0,
    snow = 0
  for (let ago = memory; ago >= 0; ago -= step) {
    const u = t - ago,
      h = wrap(hour - (ago * 24) / daySeconds, 24)
    const [cloud, mist, rain, snowfall, breeze] = weatherAt(u, h, forced)
    const sun = Math.max(0, solarHeight(h))
    const drying = 0.0054 + 0.02 * sun * (1 - 0.79 * cloud) + 0.0037 * breeze
    const thaw = (0.0028 + 0.021 * sun * (1 - 0.75 * cloud) + 0.016 * rain) * (1 - 0.93 * snowfall)
    const melt = snow * (1 - Math.exp(-step * thaw))
    snow = clamp(snow - melt + step * snowfall * 0.027 * (1 - snow), 0, 1)
    water = clamp(
      water + rain * 0.26 * (1 - water) + melt * 0.85 - water * (1 - Math.exp(-step * drying)),
      0,
      1,
    )
    puddles = clamp(
      puddles +
        rain * 0.13 * smooth(0.26, 0.84, water) * (1 - puddles) +
        melt * 0.23 -
        puddles * (1 - Math.exp(-step * (0.009 + drying * 0.85))),
      0,
      1,
    )
  }
  return { wet: water, snowpack: snow, puddles }
}
let past,
  future,
  previous = -Infinity,
  weatherChoice,
  hourOffset
export function groundClimate(t, hour, forced) {
  const at = Math.floor(t / step) * step,
    fraction = (t - at) / step,
    offset = wrap(hour - (t * 24) / daySeconds, 24)
  const offsetChange = Math.abs(wrap(offset - (hourOffset ?? offset) + 12, 24) - 12)
  if (at !== previous || forced !== weatherChoice || offsetChange > 0.025) {
    const startHour = hour - (fraction * step * 24) / daySeconds
    past =
      at === previous + step && forced === weatherChoice && offsetChange < 0.025
        ? future
        : history(at, startHour, forced)
    future = history(at + step, startHour + (step * 24) / daySeconds, forced)
    previous = at
    weatherChoice = forced
    hourOffset = offset
  }
  const [cloud, mist, rain, snow, breeze] = weatherAt(t, hour, forced)
  const windAngle =
    0.46 + 0.56 * Math.sin(t * 0.009 + 0.75) + 0.27 * Math.sin(t * 0.022 - 1.32) + 0.19 * cloud
  return {
    cloud,
    mist,
    rain,
    snow,
    wind: breeze,
    pressureHpa: 1026 - 12 * cloud - 15 * rain - 8 * snow - 2.6 * breeze + 1.4 * Math.sin(t * .008),
    wet: mix(past.wet, future.wet, fraction),
    snowpack: mix(past.snowpack, future.snowpack, fraction),
    puddles: mix(past.puddles, future.puddles, fraction),
    humidity: clamp(0.27 + 0.32 * mist + 0.2 * cloud + 0.12 * rain + 0.07 * snow, 0, 1),
    windX: Math.cos(windAngle) * breeze,
    windZ: Math.sin(windAngle) * breeze,
  }
}
