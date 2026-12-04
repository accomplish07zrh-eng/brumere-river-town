import { mix, noise, smooth } from '#lythomere/objects/brumere-everyday-objects/model.js'

const floodplain = x => smooth(40,59,x) * Math.exp(-(((x-65)/13) ** 2))
export const riverZ = (x) => 4.6 * floodplain(x) + 9 + 4.7 * Math.sin(0.049 * x + 0.45) + 1.85 * Math.sin(0.094 * x - 0.7)
export const halfRiver = (x) => 1.42 * Math.exp(-(((x-71)/10) ** 2)) + 5.1 + 0.8 * Math.sin(0.072 * x + 0.9) + 0.48 * Math.cos(0.14 * x)
export const bank = (x, side) => riverZ(x) + side * halfRiver(x)
export const quay = (x) => bank(x, -1) - 3.85 - 2.8 * Math.exp(-(((x + 44) / 4.5) ** 2))
export const upper = (x) => bank(x, -1) - 15.5 + 0.7 * Math.sin(x * 0.11)
export const lane = (x) => bank(x, 1) + 10.8 + 0.6 * Math.sin(x * 0.1)
export const ridge = (x) => -35.6 + 2.65 * Math.sin(x * 0.065 - 0.5)
export const railZ = (x) => 45.5 * smooth(34,97,x) + -23.7 + 3.6 * Math.sin(x * 0.058 + 0.65) + 1.4 * Math.sin(x * 0.11)
export const railY = (x) => 8.4 + 0.009 * x
export const tangent = (fn, x) => -Math.atan((fn(x + 0.08) - fn(x - 0.08)) / 0.16)
export function ground(x, z) {
  const delta = z - riverZ(x),
    side = delta < 0 ? -1 : 1,
    d = Math.abs(delta) - halfRiver(x),
    outer = smooth(42, 82, Math.abs(x))
  if (d < 0) {
    // The last submerged sample and the first land sample meet at exactly the same lip.
    const lipGrain = noise(x * 0.086, bank(x, side) * 0.09) - 0.5
    const lip = side < 0 ? 1.12 + 0.19 * Math.sin(x * 0.078) + 0.10 * lipGrain
                         : 1.0 + 0.19 * Math.sin(x * 0.091 + 0.45) + 0.14 * lipGrain
    return mix(-1.25, lip, smooth(-1.15, 0, d))
  }
  // Two folds in the far watershed break the long straight edge of the northern slope.
  // The rail cutting and settled valley lie below this rise.
  const far = smooth(46, 104, -z)
  const distantSlope =
    side < 0 && far > 0
      ? far *
        (11 * Math.exp(-(((x + 82) / 52) ** 2)) +
          18 * Math.exp(-(((x - 52) / 36) ** 2)) +
          5 * noise(x * 0.042, z * 0.058))
      : 0
  const wobble = noise(x * 0.086, z * 0.09) - 0.5
  const hill =
    side < 0
      ? smooth(42, 77, d) * (3.0 + 5.7 * noise(x * 0.041, z * 0.054)) +
        0.9 * smooth(24, 47, d) * noise(x * 0.083, z * 0.079)
      : 0
  if (side < 0)
    return (
      hill +
      distantSlope +
      1.12 +
      0.19 * Math.sin(x * 0.078) +
      1.35 * smooth(7, 17, d) +
      2.65 * smooth(18, 37, d) +
      3.2 * smooth(34, 62, d) +
      1.3 * smooth(22, 48, d) * Math.sin(x * 0.09 + 0.7) +
      outer * 1.6 * smooth(4, 47, d) +
      wobble * (0.1 + 0.96 * smooth(11, 40, d))
    )
  return (
    1.0 +
    0.19 * Math.sin(x * 0.091 + 0.45) +
    1.45 * smooth(7, 28, d) +
    1.95 * smooth(25, 60, d) +
    wobble * (0.14 + 0.7 * smooth(12, 40, d))
  )
}
