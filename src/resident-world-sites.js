import { bank, crossings, ground, lane, linksX, pavementEdge, pedestrianBridge, quay, railY, railZ, ridge, upper } from './geography.js'
import { bridgeX, extraPavingDistance, routeDistance } from './town-plan.js'
import { springCourt } from './courtyards.js'
import { basinEdge, fountainSite } from '#lythomere/objects/brumere-orbital-fountain/orbital-fountain.js'
import { gaugeEntry, touchesGaugeWalk } from '#lythomere/architecture/brumere-civic-buildings/gauge-steps.js'

export const walkingBounds = { west: -68, east: 85, north: -74, south: 47 }
const { west, east, north, south } = walkingBounds
const streets = [['quay', quay], ['upper-street', upper], ['orchard-road', lane], ['ridge-lane', ridge]]
  .map(([id, centre]) => ({ id, centre, half: pavementEdge(centre) + .08 }))
const fountain = Array.from({ length: 16 }, (_, i) => basinEdge(i, 1.02))
const clamp = (x, min, max) => Math.max(min, Math.min(max, x))

function localTo(lot) {
  const c = Math.cos(lot.angle), s = Math.sin(lot.angle)
  return {
    local: (x, z) => [(x - lot.x) * c - (z - lot.z) * s, (x - lot.x) * s + (z - lot.z) * c],
    point: (u, v) => ({ x: lot.x + u * c + v * s, z: lot.z - u * s + v * c }),
  }
}

function inFountain(x, z) {
  x -= fountainSite.x
  z -= fountainSite.z
  if (Math.abs(x) > 2.4 || Math.abs(z) > 1.65) return false
  return fountain.every(([a, b], i) => {
    const [c, d] = fountain[(i + 1) % fountain.length]
    return (c - a) * (z - b) - (d - b) * (x - a) <= 0
  })
}

const bridges = crossings.map(pedestrianBridge)
const liftStart = bank(bridgeX, -1) - .85, liftEnd = bank(bridgeX, 1) + .85, liftLength = liftEnd - liftStart
const liftCentre = (liftStart + liftEnd) / 2, liftNorth = ground(bridgeX, liftStart) + .14, liftSouth = ground(bridgeX, liftEnd) + .14
bridges.push({
  id: 'balance-bridge', x: bridgeX, z: liftCentre, halfRun: liftLength / 2, halfWidth: .80,
  local: (x, z) => [z - liftCentre, x - bridgeX],
  deck(u) {
    const t = clamp(u / liftLength + .5, 0, 1)
    return liftNorth + (liftSouth - liftNorth) * t + .58 * Math.sin(t * Math.PI)
  },
})

const floor = (id, kind, min, max, layer = 'land', portal = false, room = null) => ({ id, kind, min, max, layer, portal, room })

// Land is admitted only where the town already puts a street, pavement or public route.
// The height ranges identify which floors are eligible. The rendered triangles supply the heights.
export function surveyWalkingSites(lots) {
  const gauge = lots.find(l => l.style === 'gaugehouse')
  const gallery = lots.find(l => l.style === 'hillgallery')
  const gaugeSpace = localTo(gauge), gallerySpace = localTo(gallery)
  const parcelBins = new Map()
  for (const lot of lots) {
    const l = { ...lot, ...localTo(lot) }, reach = (l.w + l.d) * .52
    for (let i = Math.floor((l.x - reach) / 8); i <= Math.floor((l.x + reach) / 8); i++) {
      const bin = parcelBins.get(i) ?? []
      bin.push(l)
      parcelBins.set(i, bin)
    }
  }
  const destinations = {
    square: { x: -19.4, z: -7.9 },
    quay: { x: -14, z: quay(-14) },
    northBank: { x: -12.9, z: bank(-12.9, -1) - 1.14 },
    southBank: { x: 22.7, z: bank(22.7, 1) + 1.11 },
    underViaduct: { x: -25, z: railZ(-25) },
    crestLane: { x: -11.72, z: -52.66 },
    libraryWalk: { x: -24.5, z: 25.8 },
    gaugehouse: gaugeSpace.point(-1.32, .46),
    gaugeDoor: gaugeSpace.point(gaugeEntry.doorX, 1.54),
    gallerySteps: gallerySpace.point(-2.15, 5.59),
    riverSteps: { x: -7.8, z: bank(-7.8, -1) + .77 },
  }
  for (const bridge of bridges) destinations[bridge.id] = { x: bridge.x, z: bridge.z }

  function longitude(x) {
    return { northBank: bank(x, -1), southBank: bank(x, 1), rail: railZ(x), railHeight: railY(x),
      centres: streets.map(s => s.centre(x)), parcels: parcelBins.get(Math.floor(x / 8)) ?? [] }
  }
  const crossingRoads = crossings.map(x => ({ x, low: ridge(x) - 1.05, high: lane(x) + 2.28, width: x < 0 ? 1.4 : .98 }))
  function permits(x, z, section = longitude(x)) {
    if (x < west || x >= east || z < north || z >= south || inFountain(x, z)) return []
    const surfaces = []
    const { northBank, southBank, rail, railHeight, centres, parcels } = section
    const land = z < northBank - .04 || z > southBank + .04
    for (const bridge of bridges) {
      const extent = bridge.landingEnd ?? bridge.halfRun
      if (Math.abs(x - bridge.x) > 1.85 || Math.abs(z - bridge.z) > extent + .15) continue
      const [u, v] = bridge.local(x, z)
      const landing = bridge.landingY && u >= bridge.landingStart && Math.abs(v) <= bridge.landingHalf
      if (u < -bridge.halfRun - .025 || u > (landing ? extent : bridge.halfRun) + .025 || Math.abs(v) > bridge.halfWidth) continue
      const top = landing ? bridge.landingY(u, v) : bridge.deck(u)
      const portal = u < -bridge.halfRun + .50 || u > extent - .65
      surfaces.push(floor(bridge.id, 'bridge', top - .12, top + .09, bridge.id, portal))
    }

    if (Math.abs(gauge.x - x) < 8.1 && Math.abs(gauge.z - z) < 5.6) {
      const [u, v] = gaugeSpace.local(x, z)
      const deck = u >= -2.35 && u <= 2.37 && v >= -1.73 && v <= gaugeEntry.deckFront + .025
      const tread = Math.abs(u - gaugeEntry.doorX) <= .55 && v >= gaugeEntry.deckFront - .09 && v <= gaugeEntry.deckFront + .405
      if (deck || tread) {
        const room = deck && v <= 1.11 ? 'gaugehouse' : null
        const top = gauge.y + .12
        surfaces.push(floor(room || 'gauge-threshold', room ? 'room' : 'steps', tread ? ground(x, z) - .05 : top - .04,
          top + .052, 'gaugehouse', tread || v >= 1.31, room))
        return surfaces
      }
      if (touchesGaugeWalk(u, v, .11)) {
        const base = ground(x, z)
        surfaces.push(floor('gauge-walk', 'path', base - .09, base + .25))
      }
    }

    // The water-gauge staircase is supported by dressed stone even below the bank lip.
    if (x > -11.84 && x < -6.35 && z >= northBank - .24 && z < northBank + 1.34) {
      const first = -10.66, length = 2.56, top = ground(-11.83, bank(-11.83, -1)) + .20
      const tread = Math.max(0, Math.min(8, 1 + Math.floor((x - first) * 8 / length)))
      const y = top - (top - .235) * tread / 8
      surfaces.push(floor('river-steps', 'steps', y - .13, y + .13, 'river-steps', x < first && z < northBank + .10))
    }
    if (!land) return surfaces

    if (Math.abs(gallery.x - x) < 7.4 && Math.abs(gallery.z - z) < 7.2) {
      const [u, v] = gallerySpace.local(x, z)
      const staircase = u > -4.34 && u < 2.45 && v > gallery.d / 2 + .04 && v < gallery.d / 2 + 3.18
      if (staircase) {
        const base = ground(x, z)
        surfaces.push(floor('gallery-steps', 'steps', base - .10, Math.max(base + .25, gallery.y + .215)))
        return surfaces
      }
    }

    let id = '', kind = 'path'
    if (x >= -22.45 && x <= -8.30 && z >= centres[1] + 1.45 && z <= centres[0] - 1.45) {
      id = 'square'
      kind = 'square'
    }
    for (let i = 0; i < streets.length; i++) {
      if (Math.abs(z - centres[i]) <= streets[i].half) { id = streets[i].id; kind = 'street'; break }
    }
    for (const road of crossingRoads) {
      if (Math.abs(x - road.x) > 2.5 || Math.abs(x - linksX(road.x, z)) > road.width) continue
      if (z >= road.low && z < northBank || z > southBank && z <= road.high) id ||= 'crossing-road'
    }
    if (!id && x >= -48.15 && x <= 76 && z < northBank && z > northBank - (x > 45.9 ? 2.03 : 2.00)) id = 'north-bank'
    const southPaving = (x >= -33.14 && x < -10.34) || (x > 4.86 && x <= 67.14)
    if (!id && southPaving && z > southBank && z < southBank + (x > 37 ? 1.84 : 2)) id = 'south-bank'
    if (!id && x > -5 && x < 4 && z > southBank && z < centres[2]) {
      if (Math.hypot((x - springCourt.x) / springCourt.rx, (z - springCourt.z) / springCourt.rz) <= 1.04 ||
        springCourt.walks.some(({ points, width }) => points.slice(1).some(([bx, bz], i) => {
          const [ax, az] = points[i], dx = bx - ax, dz = bz - az
          const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1)
          return Math.hypot(x - ax - t * dx, z - az - t * dz) <= width / 2 + .28
        }))) id = 'spring-garden'
    }
    if (!id && routeDistance(x, z) <= .24) id = 'lane-path'
    if (!id && extraPavingDistance(x, z) <= .055) id = 'public-court'
    if (!id && surfaces.length && surfaces.some(s => s.id.endsWith('-bridge') && s.portal)) id = 'bridge-approach'
    if (!id && ((x > -8.9 && x < -7.15 && z > southBank && z < southBank + 2.2) ||
      (x >= -12.35 && x <= -10.55 && z <= northBank && z >= northBank - 1.50))) id = 'bank-path'
    if (!id || surfaces.some(s => s.layer === 'land')) return surfaces
    for (const l of parcels) {
      if (Math.abs(x - l.x) >= (l.w + l.d) * .57 || Math.abs(z - l.z) >= (l.w + l.d) * .57) continue
      const [u, v] = l.local(x, z)
      if (Math.abs(u) < l.w / 2 - .07 && Math.abs(v) < l.d / 2 - .07) return surfaces
    }
    const base = ground(x, z)
    if (Math.abs(z - rail) < 1.43 && railHeight - base < 2.0) return surfaces
    const ceiling = kind === 'square' ? Math.max(base + .27, fountainSite.floor + .125) : base + .27
    surfaces.push(floor(id, kind, base - .10, ceiling))
    return surfaces
  }
  return { permits, destinations, longitude }
}
