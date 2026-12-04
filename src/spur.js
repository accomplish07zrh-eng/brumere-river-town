import { ground, railY, railZ, ridge, upper } from './geography.js'
import { mix, smooth, noise } from '#lythomere/objects/brumere-everyday-objects/model.js'
export const mouths = [-81, -52]
export function spurSurface(x, z, cut = x < mouths[0] || x > mouths[1]) {
  const g = ground(x, z),
    off = z - railZ(x)
  if (x < -105 || x > -40 || Math.abs(off) > 20) return g
  const envelope = smooth(-103, -71, x) * (1 - smooth(-67, -41, x))
  const width = 13.8 + 2.2 * Math.sin(x * 0.18) + 1.5 * Math.cos(x * 0.29)
  const cross = (off + 1.4 + 1.3 * Math.sin(x * 0.15)) / width
  const radial = Math.max(0, 1 - cross * cross)
  const top = g + envelope * radial * radial * (13.6 + 1.7 * noise(x * 0.18, z * 0.22))
  const portal = Math.max(
    1 - smooth(0, 5.2, Math.abs(x - mouths[1])),
    1 - smooth(0, 5.2, Math.abs(x - mouths[0])),
  )
  const centre = 1 - smooth(2.1, 5.9, Math.abs(off))
  const shell = mix(top, railY(x) + 4.16, portal * centre)
  const surface = cut ? mix(shell, Math.min(shell, railY(x) - 0.57), centre) : shell
  const verge = Math.min(Math.abs(z - upper(x)) - 1.9, Math.abs(z - ridge(x)) - 1.9)
  return mix(g, surface, smooth(0, 3.05, verge))
}
