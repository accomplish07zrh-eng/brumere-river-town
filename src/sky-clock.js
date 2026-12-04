import { TAU } from '#lythomere/objects/brumere-everyday-objects/model.js'

export const daySeconds = 1080
const degree = TAU / 360,
  latitude = 47 * degree,
  bearing = 46 * degree,
  sinLat = Math.sin(latitude),
  cosLat = Math.cos(latitude),
  sinBearing = Math.sin(bearing),
  cosBearing = Math.cos(bearing)

// The meridian is turned towards the river. Positive y is above the local horizon.
function skyDirection(out, hourAngle, declination) {
  const meridian = Math.cos(declination) * Math.cos(hourAngle),
    pole = Math.sin(declination),
    east = -Math.cos(declination) * Math.sin(hourAngle),
    south = sinLat * meridian - cosLat * pole
  return out.set(
    east * cosBearing + south * sinBearing,
    sinLat * pole + cosLat * meridian,
    south * cosBearing - east * sinBearing,
  )
}

const sunDeclination = 18.5 * degree
const solarAngle = (hour) => ((hour - 12.45) * TAU) / 24

export function solarHeight(hour) {
  return sinLat * Math.sin(sunDeclination) + cosLat * Math.cos(sunDeclination) * Math.cos(solarAngle(hour))
}

export function positionBodies(t, hour, sun, moon) {
  const orbit = (TAU * t) / (daySeconds * 29.5306),
    moonPhase = (1 + Math.cos(orbit - 0.15)) * 0.5
  skyDirection(sun, solarAngle(hour), sunDeclination)
  skyDirection(
    moon,
    ((hour - 0.65) * TAU) / 24 - orbit,
    (-18.5 * Math.cos(orbit) + 3.4 * Math.sin(orbit + 0.36)) * degree,
  )

  return moonPhase
}
