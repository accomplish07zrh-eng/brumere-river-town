import { mix } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { railY, railZ } from './geography.js'

export { trainCar } from '#lythomere/infrastructure/brumere-river-line/carriage.js'
export { railway } from '#lythomere/infrastructure/brumere-river-line/railway.js'
export { skiff } from '#lythomere/objects/brumere-everyday-objects/skiffs.js'
export { millWheel, waterfrontLife } from '#lythomere/infrastructure/brumere-river-line/waterfront.js'

// Both bogies follow the rails. Measure coupling distances along the curved centreline.
export function railMotion(cars) {
  const start = -165,
    step = 0.2,
    distances = [0]
  for (let i = 1; i <= 1700; i++) {
    const x = start + i * step
    distances.push(
      distances[i - 1] + Math.hypot(step, railZ(x) - railZ(x - step), railY(x) - railY(x - step)),
    )
  }
  function sample(distance) {
    let lo = 0,
      hi = distances.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >>> 1
      if (distances[mid] < distance) lo = mid
      else hi = mid
    }
    return start + step * (lo + (distance - distances[lo]) / (distances[hi] - distances[lo]))
  }
  return (head) => {
    const k = (head - start) / step,
      i = Math.floor(k),
      mark = mix(distances[i], distances[i + 1], k - i)
    cars.forEach((car, index) => {
      const centre = mark - index * 6.6,
        a = sample(centre - 2.03),
        b = sample(centre + 2.03),
        dz = railZ(b) - railZ(a),
        dx = b - a
      car.position.set((a + b) / 2, (railY(a) + railY(b)) / 2 + 0.13, (railZ(a) + railZ(b)) / 2)
      car.rotation.set(0, -Math.atan2(dz, dx), Math.atan2(railY(b) - railY(a), Math.hypot(dx, dz)), 'YXZ')
    })
  }
}
export function trainPosition(t) {
  const u = (t + 43) % 124
  if (u < 54) return -127 + 2.55 * u
  if (u < 60) {
    const v = (u - 54) / 6
    return 10.7 + 15.3 * (v - 0.5 * v * v)
  }
  if (u < 68) return 18.35
  if (u < 75) {
    const v = (u - 68) / 7
    return 18.35 + 8.925 * v * v
  }
  return 27.275 + 2.55 * (u - 75)
}
