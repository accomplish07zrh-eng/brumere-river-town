import { quayShoot, quayTree } from '#lythomere/nature/brumere-river-gardens/quay-trees.js'
import { touchesGaugeWalk } from '#lythomere/architecture/brumere-civic-buildings/gauge-steps.js'
import { extraPavingDistance, reservedCivicGround } from './town-plan.js'
import * as T from 'three'
import { TAU, random, hash, noise, mix, rgb, smooth } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { mouths, spurSurface } from './spur.js'
import { leafBough, leafTexture, meadowTuft } from '#lythomere/nature/brumere-river-gardens/leaf-sprays.js'
import { ground, bank, riverZ, halfRiver, roadDistance, crossings, linksX, upper, lane, ridge, railZ, railY, tangent } from './geography.js'
import { pot, leaves } from '#lythomere/objects/brumere-everyday-objects/objects.js'

const leafPal = {
  blossom: ['#687655', '#7f896a', '#869072', '#76755b'],
  sage: ['#708668', '#899975', '#a1a788', '#80947a'],
  willow: ['#788c62', '#9da879', '#b1b783', '#85996f'],
  gold: ['#8b895e', '#aaa16d', '#989469', '#b0a578'],
  dark: ['#536e62', '#627d6d', '#758971', '#5f7968'],
  pine: ['#4d695d', '#657d68', '#778770', '#5e7463'],
}
const crownRadius = { blossom: 0.50, sage: 0.55, willow: 0.60, gold: 0.50, dark: 0.62, pine: 0.45 }
const plantingReserves = [
  [9.1, 14.3, -45.1, -41.7], // Keep the vine-covered wash trough and its path open.
  [17.2, 26.6, -45.5, -35.5], // Orchard and its boundary.
  [-13.4, -.78, -52.95, -47.19], // Keep the spring runnels, trellis and its approach in daylight.
  [-59.15, -49.05, -12.69, -9.70], // Open drying yard behind the dye cooperative.
  [-29.2, -24.2, 11.55, 15.2], // Washhouse on the west side of the stone bridge.
]
const vegetableBeds = [-8.3, 1.0, 36.2], dryingLines = [-30, 7.9, 39.6]
const goldenAngle = Math.PI * (3 - Math.sqrt(5))
// Keep the established hedge and shrub clearance when their shared bough changes.
const understoreyReach = 1.30371, understoreyHeight = 1.384
const tubeSections = [4, 5, 6, 7, 8].map(sides => Array.from({ length: sides + 1 }, (_, j) => {
  const angle = (j % sides) * TAU / sides
  return [Math.cos(angle), Math.sin(angle)]
}))
function between(a, b, t) {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
}
function touches(x, z, radius, [left, right, back, front]) {
  const dx = Math.max(left - x, x - right, 0), dz = Math.max(back - z, z - front, 0)
  return dx * dx + dz * dz <= radius * radius
}

export function planting(scene, m, mats, lots, ledger) {
  const broadleaf = leafBough(), willow = leafBough('willow'), pine = leafBough('pine')
  function dimensions(geometry) {
    const vertices = geometry.attributes.position
    let reach = 0, height = 0, drop = 0
    for (let i = 0; i < vertices.count; i++) {
      reach = Math.max(reach, Math.hypot(vertices.getX(i), vertices.getZ(i)))
      height = Math.max(height, vertices.getY(i))
      drop = Math.max(drop, -vertices.getY(i))
    }
    return { reach, height, drop }
  }
  const extent = { leaves: dimensions(broadleaf), willow: dimensions(willow), pine: dimensions(pine) }
  const understoreySpread = understoreyReach / extent.leaves.reach,
    understoreyLift = understoreyHeight / extent.leaves.height
  // Orchard sprays and other ordinary model quads use one shoot across the full
  // UV square. Only the instanced boughs use all four panels of the atlas.
  function canopyMaterial(base, blossom) {
    const material = base.clone()
    material.map = leafTexture(blossom, true)
    material.onBeforeCompile = (shader, renderer) => {
      base.onBeforeCompile(shader, renderer)
      // Snow sits on the upward shoots. Keep the smaller petals from filling the crown in white.
      if (blossom) shader.uniforms.snowRetention.value = 0.58
    }
    material.customProgramCacheKey = base.customProgramCacheKey
    return material
  }
  const leaf = canopyMaterial(mats.leafCard, false), flower = canopyMaterial(mats.flowerCard, true)
  const batches = {
    leaves: { geometry: broadleaf, material: leaf },
    flowers: { geometry: broadleaf, material: flower },
    willow: { geometry: willow, material: leaf },
    pine: { geometry: pine, material: leaf },
    meadow: { geometry: meadowTuft(), material: mats.grass },
    quayLeaf: { geometry: quayShoot(false), material: mats.leaf },
    plumSpur: { geometry: quayShoot(true), material: mats.leaf },
  }
  for (const batch of Object.values(batches)) batch.cells = new Map()
  const matrix = new T.Matrix4(), scale = new T.Vector3(), occupied = []
  const up = new T.Vector3(0, 1, 0), normal = new T.Vector3(), tilt = new T.Quaternion(), slope = new T.Matrix4()
  function instance(kind, x, y, z, sx, sy, sz, yaw, tint) {
    matrix.makeRotationY(yaw).scale(scale.set(sx, sy, sz))
    if (kind === 'meadow') {
      // Match the slope across the root cluster once, including on the railway hill.
      const r = .16 * sx
      normal.set(spurSurface(x - r, z) - spurSurface(x + r, z), 2 * r,
        spurSurface(x, z - r) - spurSurface(x, z + r)).normalize()
      matrix.premultiply(slope.makeRotationFromQuaternion(tilt.setFromUnitVectors(up, normal)))
      y -= .009
    }
    matrix.setPosition(x, y, z)
    const cells = batches[kind].cells, cell = Math.floor(x / 24) + ',' + Math.floor(z / 24)
    let items = cells.get(cell)
    if (!items) cells.set(cell, items = { matrices: [], colors: [] })
    items.matrices.push(...matrix.elements)
    items.colors.push(...rgb(tint))
  }

  const wood = m.batch('bark'), axis = new T.Vector3(),
    sideways = new T.Vector3(), radial = new T.Vector3(), across = new T.Vector3()
  // Shared rings taper through bends and stay in Model's weathered wood batch.
  function barkTube(points, radii, tone, sides) {
    const section = tubeSections[sides - 4], first = points[0], last = points.at(-1),
      stride = sides + 1, barkColor = rgb(tone)
    sideways.set(first[2] - last[2], 0, last[0] - first[0])
    if (!sideways.lengthSq()) sideways.set(1, 0, 0)
    sideways.normalize()
    let length = 0
    for (let j = 0; j < points.length; j++) {
      const p = points[j], low = Math.max(0, j - 1), high = Math.min(points.length - 1, j + 1),
        a = points[low], b = points[high], r = radii[j], firstVertex = wood.p.length / 3
      axis.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
      const span = axis.length(), slope = (radii[low] - radii[high]) / span,
        normalScale = 1 / Math.hypot(1, slope), uvStep = r * TAU / sides
      axis.multiplyScalar(1 / span)
      radial.copy(sideways).addScaledVector(axis, -sideways.dot(axis)).normalize()
      across.crossVectors(axis, radial)
      if (j > 0) length += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2])
      for (let k = 0; k <= sides; k++) {
        const [c, s] = section[k], nx = radial.x * c + across.x * s,
          ny = radial.y * c + across.y * s, nz = radial.z * c + across.z * s
        m.vertex(wood, [p[0] + nx * r, p[1] + ny * r, p[2] + nz * r],
          [(nx + slope * axis.x) * normalScale, (ny + slope * axis.y) * normalScale,
            (nz + slope * axis.z) * normalScale], [k * uvStep, length], barkColor)
        if (j > 0 && k < sides) {
          const upper = firstVertex + k, lower = upper - stride
          wood.i.push(lower, lower + 1, upper + 1, lower, upper + 1, upper)
        }
      }
    }
  }
  const buildings = lots.map(l => ({ ...l, cos: Math.cos(l.angle), sin: Math.sin(l.angle) })),
    workshops = buildings.filter(l => l.hero)
  const gaugeLot = buildings.find(l => l.style === 'gaugehouse')
  function onSurveyWalk(x, z, radius) {
    if (!gaugeLot) return false
    const dx = x - gaugeLot.x, dz = z - gaugeLot.z
    return touchesGaugeWalk(dx * gaugeLot.cos - dz * gaugeLot.sin, dx * gaugeLot.sin + dz * gaugeLot.cos, radius)
  }
  const station = [-7.35, 14.2, -3.54, -0.66], stationAngle = tangent(railZ, 14),
    stationCos = Math.cos(stationAngle), stationSin = Math.sin(stationAngle)
  const gardenFeatures = [
    ...vegetableBeds.map(x => [x - 2.4, x + 2.4, lane(x) + 1.8, lane(x) + 5.5]),
    ...dryingLines.map(x => [x - 1.5, x + 1.5, lane(x) + 2.4, lane(x) + 3.2]),
    [-4, 3.3, lane(-0.28) - 7.1, lane(-0.28) - 1.7], // Fountain court and paths.
    [19, 24, -13, -7.5], [20, 23, -22.9, -12.5], // Market pavilion and its stairway.
  ]
  function atCrossing(x, z, radius) {
    return crossings.some(cx => z > ridge(cx) - 1 - radius && z < lane(cx) + 2.2 + radius &&
      Math.abs(x - linksX(cx, z)) < (cx < 0 ? 1.55 : 1.14) + radius)
  }
  function freeGround(x, z, radius, spacing = 1) {
    const overBore = x > mouths[0] + radius + 1 && x < mouths[1] - radius - 1 &&
      spurSurface(x, z) > railY(x) + 3.8
    // Soil above the bore connects both sides of the ridge; the mouths stay clear.
    const roadGap = overBore ? Math.min(Math.abs(z - upper(x)) - 1.43, Math.abs(z - ridge(x)) - 1.35) : roadDistance(x, z)
    if (Math.abs(z - riverZ(x)) < halfRiver(x) + 0.38 + radius || roadGap < radius + 0.32 ||
      atCrossing(x, z, radius) || reservedCivicGround(x, z, radius) || plantingReserves.some(b => touches(x, z, radius, b)) ||
      gardenFeatures.some(b => touches(x, z, radius, b))) return false
    // The station roof and the approach steps follow the local rail tangent.
    const sx = x - 14, sz = z - railZ(14), u = sx * stationCos - sz * stationSin, v = sx * stationSin + sz * stationCos
    if (touches(u, v, radius, station)) return false
    for (const l of buildings) {
      const dx = x - l.x, dz = z - l.z, u = dx * l.cos - dz * l.sin, v = dx * l.sin + dz * l.cos
      if (Math.abs(u) < l.w * 0.5 + 0.39 + radius && v > -l.d * 0.5 - 1.68 - radius &&
        v < l.d * 0.5 + 1.15 + radius) return false
    }
    return occupied.every(([px, pz, pr]) => (px - x) ** 2 + (pz - z) ** 2 > ((pr + radius) * spacing) ** 2)
  }
  // Project the full crown height onto each open room along the fixed camera ray.
  function screensWorkshop(x, y, z, h, radius) {
    return workshops.some(l => {
      const near = Math.max(0, (y + h * 0.26 - l.y - 3.0) / 0.72),
        far = Math.max(0, (y + h * 1.05 - l.y - 0.50) / 0.72),
        dx = x - l.x, dz = z - l.z, u = dx * l.cos - dz * l.sin, v = dx * l.sin + dz * l.cos,
        du = 0.46 * l.cos - l.sin, dv = 0.46 * l.sin + l.cos,
        w = l.w * 0.5 + radius, d = l.d * 0.5 + radius
      const mid = (near + far) / 2, half = (far - near) / 2
      // Separating axes of the projected crown segment and the rectangular room.
      return Math.abs(u - du * mid) <= w + half * Math.abs(du) &&
        Math.abs(v - dv * mid) <= d + half * Math.abs(dv) &&
        Math.abs(u * dv - v * du) <= w * Math.abs(dv) + d * Math.abs(du)
    })
  }
  function tree(x, z, h, kind, spacing = 1, avenue = false) {
    const y = spurSurface(x, z) + 0.035, radius = crownRadius[kind] * h
    if (onSurveyWalk(x, z, h * .09)) return
    if (avenue) {
      if (plantingReserves.some(b => touches(x, z, radius, b)) || atCrossing(x, z, radius)) return
    } else if (!freeGround(x, z, radius, spacing)) return
    if (screensWorkshop(x, y, z, h, radius)) return
    occupied.push([x, z, radius])
    const r = random(Math.floor(hash(x + 0.7, z - 2.2) * 0xffffffff)), pal = leafPal[kind],
      phase = r() * TAU, family = Math.floor(r() * pal.length), form = r(),
      tone = () => r() < 0.60 ? pal[family] : pal[Math.floor(r() * pal.length)],
      damp = Math.abs(z - riverZ(x)) < halfRiver(x) + 5.8,
      roof = buildings.find(l => {
        const dx = x - l.x, dz = z - l.z, buffer = radius + 2.4
        return Math.abs(dx * l.cos - dz * l.sin) < l.w * 0.5 + buffer &&
          Math.abs(dx * l.sin + dz * l.cos) < l.d * 0.5 + buffer
      }),
      roofEdge = avenue || !!roof, roofBearing = roof ? Math.atan2(roof.z - z, roof.x - x) : phase - Math.PI * 0.5,
      exposed = !roofEdge && !damp && z < ridge(x),
      outer = !roofEdge && !damp && (z < -67 || z > 65 || Math.abs(x) > 86),
      weeping = kind === 'willow', waterward = Math.sign(riverZ(x) - z),
      leanX = (r() - 0.5) * h * (exposed ? 0.22 : 0.12),
      leanZ = (r() - 0.5) * h * 0.16 + (weeping && damp ? waterward * h * 0.073 : 0),
      root = [x, y - 0.14, z], flare = [x, y + h * 0.047, z],
      bark = kind === 'blossom' ? '#80685d' : kind === 'pine' ? '#776b58' : '#726c58',
      trunk = h * (kind === 'pine' ? 0.026 : 0.032) * (0.89 + r() * 0.21), trunkSides = outer ? 6 : roofEdge || weeping ? 8 : 7
    if (Math.abs(x) < 86 && z > -72 && z < 57) {
      const contact = radius * (roofEdge || weeping ? 0.67 : 0.88)
      ledger.shadows.push([x, y + 0.014, z, contact * 1.16, contact])
    }
    if (avenue && [-35, -18, -1, 9.4, 29].includes(x)) {
      const riverward = Math.sign(riverZ(x) - z)
      quayTree({m,x,y,z,h,riverward,kind,r,barkTube,instance,ground,lamps:ledger.lamps,alongBank:tangent(v=>bank(v,-riverward),x)})
      return
    }
    if (kind === 'pine') {
      const terraced = h > 4.1 && form < (exposed ? 0.57 : 0.32),
        skirt = terraced ? 0.34 + r() * 0.12 : 0.17 + r() * 0.12,
        tiers = terraced ? [4, 3, 4, 3, 2] : [5, 5, 4, 4, 3],
        knee = [x + leanX * 0.22, y + h * 0.12, z + leanZ * 0.24],
        peak = [x + leanX, y + h, z + leanZ], shape = extent.pine
      barkTube([root, flare, knee, peak], [trunk * 1.25, trunk, trunk * 0.82, h * 0.002], bark, trunkSides)
      for (let k = 0; k < tiers.length; k++) {
        const t = k / (tiers.length - 1), count = tiers[k] - (outer && k < 3 ? 1 : 0),
          tierY = mix(skirt, 0.895, t ** (terraced ? 1.13 : 0.92)), azimuth = phase + k * goldenAngle
        for (let j = 0; j < count; j++) {
          const a = azimuth + j * TAU / count + (r() - 0.5) * 0.78, dx = Math.cos(a), dz = Math.sin(a),
            level = tierY + (r() - 0.5) * (terraced ? 0.058 : 0.098),
            base = between(knee, peak, (level - 0.12) / 0.88),
            remaining = radius - Math.hypot(base[0] - x, base[2] - z) - h * 0.02,
            taper = 0.19 + 0.81 * (1 - t) ** (terraced ? 0.57 : 0.92),
            reach = remaining / shape.reach * taper * (0.71 + r() * 0.29) * (terraced ? 1 : 0.78 + 0.21 * form),
            lift = Math.min(h * (0.32 - 0.07 * t) * (0.77 + r() * 0.35), (y + 1.025 * h - base[1]) / shape.height),
            bend = [base[0] + dx * reach * 0.47, base[1] - Math.min(lift * 0.12, reach * 0.11), base[2] + dz * reach * 0.47],
            end = [base[0] + dx * reach * 0.94, base[1] + Math.min(lift * 0.17, reach * 0.26), base[2] + dz * reach * 0.94]
          barkTube([base, bend, end], [h * (0.010 - 0.006 * t), h * (0.006 - 0.003 * t), h * 0.0017], bark, 4)
          instance('pine', ...base, reach, lift, reach * (0.78 + r() * 0.22), -a, tone())
        }
      }
      const tip = between(knee, peak, 0.86), lift = (y + 1.021 * h - tip[1]) / shape.height
      instance('pine', ...tip, h * 0.091, lift, h * 0.085, -phase, pal[1])
      instance('pine', ...tip, h * 0.073, lift * 0.90, h * 0.069, -phase + 2.4, pal[family])
      return
    }

    const slender = !weeping && !roofEdge && form < (kind === 'sage' ? 0.48 : 0.23),
      spreading = !weeping && !roofEdge && !slender && (kind === 'gold' || form > 0.70),
      clear = weeping ? 0.32 : roofEdge ? 0.38 : slender ? 0.37 : spreading ? 0.26 : 0.30,
      bole = [x + leanX * 0.22, y + h * clear, z + leanZ * 0.27],
      leader = [x + leanX, y + h * (weeping ? 0.86 : spreading ? 0.91 : 0.97), z + leanZ],
      split = h * (slender ? 0.086 : spreading ? 0.205 : 0.15),
      fork = [x + leanX * 0.54 - Math.cos(phase) * split,
        y + h * (weeping || spreading ? 0.72 : slender ? 0.83 : 0.77), z + leanZ * 0.52 - Math.sin(phase) * split],
      elbow = between(bole, fork, 0.46), shape = weeping ? extent.willow : extent.leaves,
      count = weeping ? (damp ? 13 : 11) : outer ? 10 : roofEdge || slender ? 12 : 14,
      bloom = avenue && (x === -18 || x === 29) ? 0.68 : 0.17
    elbow[0] += Math.sin(phase) * 0.028 * h
    elbow[2] -= Math.cos(phase) * 0.028 * h
    barkTube([root, flare, bole, leader], [trunk * 1.28, trunk, trunk * 0.70, h * 0.003], bark, trunkSides)
    barkTube([bole, elbow, fork], [trunk * 0.64, trunk * 0.48, h * 0.004], bark, outer ? 5 : 6)
    for (let j = 0; j < count; j++) {
      const t = j / (count - 1), a = phase + j * goldenAngle + (r() - 0.5) * 1.06,
        dx = Math.cos(a), dz = Math.sin(a), sector = Math.cos(a - phase),
        along = 0.09 + t * 0.60 + (r() - 0.5) * 0.12,
        origin = sector < 0 && j < count - 1
          ? along < 0.46 ? between(bole, elbow, along / 0.46) : between(elbow, fork, (along - 0.46) / 0.54)
          : between(bole, leader, along),
        offset = h * (weeping ? 0.116 : 0.073) * (1 - 0.50 * t),
        base = [origin[0] + dx * offset, origin[1] + h * (0.041 + r() * 0.038), origin[2] + dz * offset],
        remaining = radius - Math.hypot(base[0] - x, base[2] - z) - h * 0.024,
        // Shorter shoots on one flank leave a break between the two main lobes.
        opening = weeping ? (damp ? 0.91 + 0.09 * dz * waterward : 0.90 + 0.10 * sector)
          : roofEdge ? 0.86 - 0.14 * Math.cos(a - roofBearing) : spreading ? 0.87 + 0.13 * sector : 0.94 + 0.06 * sector,
        reach = remaining / shape.reach * (0.84 + r() * 0.16) * opening *
          (1 - (slender ? 0.57 : spreading ? 0.34 : 0.43) * t * t) * (slender ? 0.81 : 1),
        top = (weeping ? 0.77 + 0.23 * t : spreading ? 0.74 + 0.24 * t : 0.76 + 0.25 * t) + (r() - 0.5) * 0.075,
        lift = Math.min((y + top * h - base[1]) / shape.height,
          weeping ? (base[1] - y - h * 0.26) / shape.drop : Infinity),
        width = reach * (0.80 + r() * 0.20),
        end = [base[0] + dx * reach * 0.86, base[1] + lift * 0.47, base[2] + dz * reach * 0.86]
      barkTube([origin, base, end], [h * (0.018 - 0.008 * t), h * 0.009, h * 0.0027], bark, outer ? 4 : 5)
      if (!outer && j % 3 !== 1) {
        const side = j % 2 ? 1 : -1,
          tip = [end[0] - dz * side * width * 0.35, end[1] + lift * 0.18, end[2] + dx * side * width * 0.35]
        barkTube([between(base, end, 0.41), tip], [h * 0.0045, h * 0.0013], bark, 4)
      }
      const flowering = kind === 'blossom' && r() < bloom,
        foliage = weeping ? 'willow' : flowering ? 'flowers' : 'leaves',
        tint = flowering ? (r() > 0.5 ? '#d1b7ad' : '#c5aea4') : tone()
      instance(foliage, ...base, reach, lift, width, -a, tint)
    }
  }

  // A few planted trees mark the two quays. Keep the bays between them open.
  for (const [x, side, kind, h] of [
    [-46, -1, 'willow', 4.4], [-35, -1, 'blossom', 3.8], [-18, -1, 'blossom', 3.7],
    [-1, -1, 'sage', 3.1], [9.4, -1, 'blossom', 3.6], [22, -1, 'willow', 3.7],
    [34, -1, 'blossom', 3.5], [-33, 1, 'sage', 4.0], [-19, 1, 'blossom', 3.9],
    [-2, 1, 'willow', 4.35], [11, 1, 'sage', 3.7], [29, 1, 'blossom', 3.9], [40, 1, 'sage', 4.4],
  ]) tree(x, bank(x, side) + side * 1.25, h, kind, 1, true)

  // Stands follow the shoulder of the valley. A mature tree or two lift the
  // skyline, their smaller neighbours trail off across an irregular field edge.
  function grove(cx, cz, length, h, count, dominant, companion) {
    const rng = random(Math.floor(hash(cx, cz) * 0xffffffff)),
      axis = (rng() - 0.5) * 1.10, dx = Math.cos(axis), dz = Math.sin(axis),
      start = rng() * TAU, depth = length * (0.46 + rng() * 0.23)
    for (let i = 0; i < count; i++) {
      const t = Math.sqrt(i / count), a = start + i * goldenAngle + (rng() - 0.5) * 0.56,
        u = Math.cos(a) * length * t, v = Math.sin(a) * depth * t + 0.14 * length * Math.sin(u / length * 2.6),
        x = cx + dx * u - dz * v, z = cz + dz * u + dx * v,
        sapling = i > count * 0.7 && rng() < 0.52,
        height = h * (0.83 + rng() * 0.30) * (1 - 0.29 * t) * (sapling ? 0.57 : 1)
      tree(x, z, height, rng() < 0.74 ? dominant : companion, 0.53)
    }
    if (count < 10) return
    // Hazel stools knit the bases of the larger trees on one flank of the stand.
    for (let j = 0; j < Math.ceil(count * 0.42); j++) {
      const u = (rng() - 0.5) * length * 1.6, v = depth * (rng() - 0.64),
        x = cx + dx * u - dz * v, z = cz + dz * u + dx * v, w = 0.42 + 0.57 * rng()
      if (!freeGround(x, z, w * understoreyReach + 0.05, 0.17)) continue
      const y = spurSurface(x, z) + 0.04, turn = rng() * TAU
      for (let k = 0; k < 4; k++)
        instance('leaves', x, y, z, w * understoreySpread, w * understoreyLift * (0.7 + 0.65 * rng()),
          w * 0.9 * understoreySpread,
          turn + k * goldenAngle, k % 2 ? '#738261' : '#64775c')
    }
  }
  for (const args of [
    [-33.4,-52.8,6.6,4.4,9,'sage','blossom'], [-10.8,-66.2,5.5,5.8,10,'dark','sage'],
    [4.7,-66.4,6.4,6.0,12,'pine','sage'], [17.1,-52.1,6.0,4.7,10,'gold','sage'],
    [-39.4,45.7,5.2,3.8,7,'blossom','sage'], [3,52.5,4,3.3,7,'blossom','gold'],
    [19.2,51.8,6.1,3.7,8,'sage','blossom'], [-53.8,10.5,3.1,3.8,5,'willow','sage'],
    [-48, -19, 6.2, 5.1, 10, 'dark', 'sage'], [-23, -32, 4.9, 4.2, 8, 'sage', 'gold'],
    [-2, -28, 5, 4.3, 7, 'dark', 'sage'], [31.5, -16, 5, 4.1, 8, 'sage', 'gold'],
    [-19, 18.5, 4.6, 3.5, 6, 'sage', 'blossom'], [25, 36.8, 5.1, 3.9, 8, 'sage', 'gold'],
    [47.4, 1, 4.0, 4.3, 6, 'willow', 'sage'], [-10.9, 30.7, 6.1, 4.4, 10, 'dark', 'gold'],
    [-70, -24.2, 11.5, 7.3, 28, 'pine', 'dark'], [-60.9, -25.1, 7.1, 6.4, 17, 'dark', 'pine'],
    [-60, -19.3, 4.4, 4.7, 11, 'pine', 'sage'], [-40.9, -45.8, 7.1, 6.5, 15, 'dark', 'sage'],
    [-52, -46, 9.6, 6.8, 18, 'dark', 'pine'], [-29, -51, 9.3, 7.4, 19, 'pine', 'dark'],
    [-13, -58, 7.4, 6.8, 13, 'sage', 'pine'], [2, -51, 8.4, 6.2, 17, 'dark', 'sage'],
    [20, -59, 10.1, 7.2, 19, 'pine', 'dark'], [40, -49, 9.2, 6.4, 17, 'sage', 'pine'],
    [55, -37.5, 7.6, 5.8, 13, 'pine', 'dark'], [56, -15.8, 7.8, 5.2, 13, 'dark', 'pine'],
    [62.3, 4.2, 7.9, 5.4, 12, 'willow', 'sage'], [50, 30, 7.2, 5.5, 12, 'sage', 'dark'],
    [34, 45, 9.4, 6.1, 15, 'dark', 'sage'], [10, 48, 8.1, 5.1, 12, 'sage', 'pine'],
    [-16, 42.5, 7.5, 6.1, 16, 'pine', 'dark'], [-22.6, 39.4, 5.8, 5.7, 12, 'dark', 'pine'],
    [-40, 34, 8.9, 5.3, 15, 'sage', 'dark'],
    [-58, 22, 8.0, 5.6, 14, 'dark', 'pine'], [-63, 5, 7.1, 5.3, 10, 'willow', 'sage'],
    [-70, -58, 12, 7.8, 21, 'pine', 'dark'], [83, -13, 11.5, 6.6, 20, 'dark', 'sage'], [80, 27, 10, 6.0, 15, 'willow', 'gold'],
    [6, 63, 12.1, 5.9, 19, 'sage', 'dark'], [-32, 57, 11.8, 5.5, 17, 'dark', 'sage'],
    [-80, 15, 9.7, 5.6, 17, 'sage', 'willow'], [-40, -67, 13, 7.4, 21, 'dark', 'pine'],
    [-4, -71, 12, 7.6, 19, 'pine', 'sage'], [37, -70, 13, 7.5, 20, 'pine', 'dark'],
  ]) grove(...args)

  const rand = random(10072)
  for (let i = 0; i < 226; i++) {
    const x = (rand() - 0.5) * 111, z = -48 + rand() * 86, h = 2.7 + rand() * 2.9
    if (noise(x * 0.092, z * 0.10) < 0.42) continue
    const upland = z < ridge(x) || spurSurface(x, z) > ground(x, z) + 1.1,
      wet = Math.abs(z - riverZ(x)) < halfRiver(x) + 5,
      options = upland ? ['pine', 'dark', 'sage'] : wet ? ['willow', 'sage'] : ['sage', 'dark', 'gold', 'blossom']
    tree(x, z, h, options[Math.floor(rand() * options.length)], 1.29)
  }

  // Old field divisions survive as hedgerows. Gaps mark gates and paths through the parcels.
  for (const [ax, az, bx, bz] of [
    [-44,41.8,-35.8,45.3], [-37,38.4,-35.8,43.8], [-17.7,50.3,-10.2,51.5], [-14.5,33,-7.5,32.3],
    [17.1,53,27.2,53.6], [34.2,49.1,40,46.9], [-3.5,52,4.5,50.7], [-47.6,31.2,-46.4,26.1],
    [-25.6,-54,-29.1,-56.7],[-13.1,-48,-16.5,-47], [10.3,-54.8,15.7,-53.9],
    [-48, -20, -42, -22], [-35, -22, -28, -21], [-19, -32, -12, -33], [-12, -35, -7, -34.2],
    [-3, -29, 2, -27], [28, -30, 32, -29], [32, -16, 38, -17], [-36, 13, -29, 12.2],
    [-16, 12, -10, 13], [9, 20, 13, 22], [31, 21, 37, 19.9], [-42, 24, -35, 23.4],
    [-13, 28, -8, 30], [1, 36, 6, 36.4], [27, 37, 33, 36.5], [17, -34, 21, -33.7],
  ]) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.58), yaw = -Math.atan2(bz - az, bx - ax)
    for (let j = 0; j <= n; j++) {
      const t = j / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t + 0.19 * Math.sin(t * 4.1),
        size = 0.46 + 0.19 * Math.sin(t * Math.PI) + 0.16 * rand(), y = ground(x, z) + 0.035
      if (!freeGround(x, z, size * understoreyReach + 0.04, 0.18)) continue
      for (const turn of [0, Math.PI]) {
        const tone = ['#788b68', '#899970', '#a2a17c', '#71866b'][Math.floor(rand() * 4)]
        instance('leaves', x, y, z, size * understoreySpread, size * understoreyLift * (0.64 + rand() * 0.34),
          size * 0.78 * understoreySpread, yaw + turn + rand() - 0.5, tone)
      }
    }
  }
  for (let i = 0; i < 2420; i++) {
    const cx = 3 + (rand() - 0.5) * 165, cz = (rand() - 0.45) * 108,
      cover = noise(cx * 0.21, cz * 0.27), count = 1 + Math.floor(5 * cover), a = rand() * TAU
    if (cover < 0.47) continue
    for (let j = 0; j < count; j++) {
      const x = cx + (rand() - 0.5) * 1.72, z = cz + (rand() - 0.5) * 0.76,
        size = 0.30 + 0.50 * rand(), y = spurSurface(x, z)
      if (!freeGround(x, z, size * 0.76, 0.12)) continue
      const damp = Math.abs(z - riverZ(x)) < halfRiver(x) + 3.4,
        tone = damp ? '#879276' : cover > .72 ? '#819268' : j % 3 ? '#92956f' : '#a39d76'
      const height = size * (0.44 + 0.40 * rand()), heading = a + rand()
      if (onSurveyWalk(x, z, size * .76)) continue
      // Short turf along worn verges, taller blades in the middle of dense patches.
      const verge = Math.min(roadDistance(x, z), extraPavingDistance(x, z)) - size * .76
      const growth = (.72 + .28 * smooth(.23, 1.6, verge)) * mix(.94, 1.18, smooth(.47, .84, cover))
      instance('meadow', x, y, z, size, height * growth, size, heading, tone)
      if (i % 15 === 0 && j === 1)
        instance('flowers', x, y + .019, z, size * 0.40 * understoreySpread, size * 0.61 * understoreyLift,
          size * 0.38 * understoreySpread, a, '#b5ac8d')
    }
  }
  riverReeds(m, instance)
  // The grass normals point up on both sides of a blade, like the leaf cards.
  const grass = mats.grass.clone()
  grass.onBeforeCompile = (shader, renderer) => {
    mats.grass.onBeforeCompile(shader, renderer)
    // Project the valley wind onto each tuft's rotated axes. Weight by local
    // height so roots stay still and neighbouring tips bend in the same gust.
    shader.vertexShader = shader.vertexShader.replace(
      'transformed.xz+=sway*townWindVector;',
      `float bladeLift=smoothstep(0.,.4,position.y);
       vColor.rgb*=mix(vec3(.80,.84,.84),vec3(1.07,1.045,.97),bladeLift);
       vec3 breeze=vec3(townWindVector.x,0.,townWindVector.y);
       vec2 localWind=vec2(dot(breeze,normalize(instanceMatrix[0].xyz)),dot(breeze,normalize(instanceMatrix[2].xyz)));
       transformed.xz+=sway*localWind*bladeLift;`,
    )
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\n normal *= faceDirection;')
  }
  grass.customProgramCacheKey = () => mats.grass.customProgramCacheKey() + '/grass-blades'
  batches.meadow.material = grass
  for (const [name, { cells, geometry, material }] of Object.entries(batches)) {
    for (const { matrices, colors } of cells.values()) {
      const mesh = new T.InstancedMesh(geometry, material, matrices.length / 16)
      mesh.instanceMatrix.array.set(matrices)
      mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(colors), 3)
      mesh.computeBoundingSphere()
      mesh.castShadow = name !== 'meadow'
      mesh.receiveShadow = true
      mesh.name = 'Canopy · ' + name
      scene.add(mesh)
    }
  }
}

function riverReeds(m, instance) {
  const r = random(1759)
  // Short, discontinuous stands outside the masonry quays, rooted below water level.
  for (const [cx, side, length, stems] of [[-51.4, -1, 2.8, 15], [47.6, 1, 3.1, 20], [53.8, 1, 1.8, 9]]) {
    for (let j = 0; j < stems; j++) {
      const t = r(), x = cx + (t - 0.5) * length, z = bank(x, side) - side * (0.33 + r() * 0.37),
        h = 0.43 + (0.34 + 0.42 * Math.sin(t * Math.PI)) * r(), lean = 0.10 + r() * 0.18
      if (j % 2 === 0) {
        const dryZ = bank(x, side) + side * (0.09 + r() * 0.55), y = ground(x, dryZ),
          s = 0.57 + 0.45 * Math.sin(t * Math.PI)
        instance('meadow', x, y, dryZ, s, s * 0.72, s * 0.86, r() * TAU, j % 4 ? '#7e8666' : '#97946c')
      }
      m.at(x, 0, z, r() * TAU, a => {
        a.rod([0, -0.64, 0], [lean, h, 0.05], 0.012, '#999763', 'grass', 4, 0.007)
        for (let k = 0; k < 4; k++) {
          const az = k * goldenAngle, dx = Math.cos(az), dz = Math.sin(az), y = h * (0.03 + k * 0.15),
            w = 0.022 + r() * 0.019, len = 0.18 + 0.22 * r(), mx = lean * 0.4 + dx * len * 0.47,
            mz = dz * len * 0.47, my = y + len * (0.68 + 0.3 * r()),
            left = [mx - dz * w, my, mz + dx * w], right = [mx + dz * w, my, mz - dx * w],
            tone = k % 2 ? '#74815a' : '#929161'
          a.tri([lean * 0.4, y, 0.02], left, right, tone, 'grass')
          a.tri(left, [lean * 0.4 + dx * len, my + len * 0.19, dz * len], right, tone, 'grass')
        }
        if (j % 3 === 0) {
          for (let k = 0; k < 5; k++) {
            const spread = (1 - k / 5) * 0.074, signed = k % 2 ? -spread : spread, y = h - 0.17 + k * 0.034
            a.tri([lean, y, 0.045], [lean + signed, y + 0.075, 0.04 + spread * 0.3],
              [lean + 0.008, y + 0.15, 0.055], '#a79973', 'grass')
          }
        }
      })
    }
  }
}

export function gardens(m, ledger) {
  for (const xx of vegetableBeds) {
    const z = lane(xx) + 3.65,
      y = ground(xx, z)
    m.at(xx, y + 0.09, z, -0.09, (a) => {
      const w = 4.1,
        d = 2.9
      a.box(0, -0.13, 0, w + 0.35, 0.29, d + 0.42, '#a39b7e', 'stone')
      a.box(0, 0.034, 0, w, 0.065, d, '#96866c', 'ground')
      for (let r = 0; r < 3; r++) {
        const zz = (r - 1) * 0.86
        a.box(0, 0.12, zz, 3.73, 0.105, 0.61, '#86765a', 'ground')
        for (const s of [-1, 1]) a.box(0, 0.14, zz + s * 0.34, 3.83, 0.11, 0.065, '#9a8767', 'outsidewood')
        for (let k = 0; k < 9; k++)
          leaves(a, -1.61 + k * 0.404, 0.17, zz, 0.43 + (k % 3) * 0.053, r * 20 + k, r === 1)
      }
      const side = -w / 2 - 0.04
      for (let j = 0; j < 5; j++) a.box(side, 0.39, -d / 2 + (j * d) / 4, 0.085, 0.83, 0.1, '#9b8d6c', 'wood')
      for (const h of [0.28, 0.63]) a.box(side, h, 0, 0.064, 0.077, d + 0.12, '#b3a17b', 'wood')
      pot(a, w / 2 - 0.16, 0.06, d / 2 - 0.12, 0.55, 5)
      if (xx < 0) {
        a.rod([1.4, 0.1, -0.88], [1.4, 1.32, -0.88], 0.021, '#978569', 'wood')
        a.rod([0.1, 0.1, -0.88], [0.1, 1.32, -0.88], 0.021, '#978569', 'wood')
        a.rod([0.1, 1.28, -0.88], [1.4, 1.28, -0.88], 0.019, '#9d9271', 'wood')
      }
    })
  }
  for (const x of dryingLines) {
    const z = lane(x) + 2.8,
      y = ground(x, z) + 0.08
    m.at(x, y, z, 0.16, (a) => {
      const p = [
        [-1.23, 1.59, 0],
        [0, 1.48, 0.025],
        [1.23, 1.59, 0],
      ]
      for (const s of [-1, 1])
        a.rod([s * 1.23, -0.07, 0], [s * 1.23, 1.67, 0], 0.041, '#9d896b', 'outsidewood', 6)
      a.rod(p[0], p[1], 0.011, '#8f876c', 'iron', 4)
      a.rod(p[1], p[2], 0.011, '#8f876c', 'iron', 4)
      for (let j = 0; j < 4; j++) {
        const xx = -0.85 + j * 0.47,
          h = 1.52 + Math.abs(xx) * 0.04,
          col = ['#dcd4b8', '#acae9c', '#cbafa4', '#a8b6ae'][j]
        for (let k = 0; k < 4; k++) {
          const l = xx - 0.174 + k * 0.087,
            r = l + 0.088,
            down = (zz) => h - 0.44 - 0.07 * Math.sin(zz * 12 + j)
          a.quad(
            [l, down(l), 0.06 * Math.cos(k * 2)],
            [r, down(r), 0.06 * Math.cos((k + 1) * 2)],
            [r, h, 0],
            [l, h, 0],
            col,
            'linen',
            [[k / 4, 0], [(k + 1) / 4, 0], [(k + 1) / 4, 1], [k / 4, 1]],
          )
        }
        a.box(xx - 0.11, h + 0.016, 0, 0.024, 0.062, 0.025, '#ad916c', 'wood')
      }
    })
  }
}
