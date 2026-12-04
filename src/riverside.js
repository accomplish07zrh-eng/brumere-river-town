import * as T from 'three'
import { mouths, spurSurface } from './spur.js'
import { Model, TAU, random, blend, noise, smooth } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { ground, bank, railZ, railY, tangent } from './geography.js'
import { crate, barrel } from '#lythomere/objects/brumere-everyday-objects/objects.js'

export function hillsideBore(m, sampleCover) {
  const [west, east] = mouths
  const profile = [
    -20, -17, -15, -13, -11, -9, -7, -5.9, -4.8, -3.6, -2.35, -1.6, 0, 1.6, 2.35, 3.6, 4.8, 5.9, 7, 9, 11, 13,
    15, 17, 20,
  ]
  function point(x, off, cut) {
    const z = railZ(x) + off
    return [x, spurSurface(x, z, cut) + 0.016, z]
  }
  for (const [start, end, cut] of [
    [-105, west, true],
    [west, east, false],
    [east, -40, true],
  ]) {
    const steps = Math.ceil((end - start) / 0.8)
    for (let i = 0; i < steps; i++)
      for (let j = 1; j < profile.length; j++) {
        const x = start + ((end - start) * i) / steps,
          e = start + ((end - start) * (i + 1)) / steps,
          hi = profile[j],
          lo = profile[j - 1]
        const pts = [point(x, hi, cut), point(e, hi, cut), point(e, lo, cut), point(x, lo, cut)]
        const ns = pts.map(([px, , pz]) => {
          const dx = (spurSurface(px - 0.12, pz, cut) - spurSurface(px + 0.12, pz, cut)) / 0.24,
            dz = (spurSurface(px, pz - 0.12, cut) - spurSurface(px, pz + 0.12, cut)) / 0.24,
            L = Math.hypot(dx, 1, dz)
          return [dx / L, 1 / L, dz / L]
        })
        const colors = pts.map(([px, , pz], k) => sampleCover(px, pz, -1, 22, Math.hypot(ns[k][0], ns[k][2])))
        m.quad(
          ...pts,
          '#92a080',
          'ground',
          pts.map((q) => [q[0], q[2]]),
          colors,
          ns,
        )
      }
  }
  for (const [xx, sign] of [
    [east, 1],
    [west, -1],
  ]) {
    const y = railY(xx),
      z = railZ(xx),
      bottom = ground(xx, z) - 0.35
    const p = (ang, extra) => [Math.cos(ang) * (1.66 + extra), 1.5 + Math.sin(ang) * (1.77 + extra)]
    m.at(xx, y, z, (sign * Math.PI) / 2, (a) => {
      const half = 2.34,
        pts = [
          [-half, 4.19],
          [half, 4.19],
          [half, bottom - y],
          [1.66, bottom - y],
        ]
      for (let j = 0; j <= 18; j++) pts.push(p((j * Math.PI) / 18, 0))
      pts.push([-1.66, bottom - y], [-half, bottom - y])
      a.extrusion(pts, -0.46, 0.13, '#98927c', 'stone')
      for (let i = 0; i < 15; i++) {
        const t = (i * Math.PI) / 15 + 0.009,
          u = ((i + 1) * Math.PI) / 15 - 0.009,
          r = i === 7 ? 0.34 : 0.24
        a.extrusion([p(t, 0), p(t, r), p(u, r), p(u, 0)], 0.12, 0.23, i % 4 ? '#b6aa90' : '#c5b79b', 'stone')
      }
      for (const s of [-1, 1]) {
        a.box(s * 1.78, 0.77, 0.17, 0.23, 1.54, 0.2, '#bcae91', 'stone')
        a.box(s * 1.79, 1.54, 0.18, 0.38, 0.146, 0.31, '#c8b99b', 'stone')
      }
      a.box(0, 4.19, 0.04, 4.92, 0.18, 0.44, '#b9ab8f', 'stone')
      a.box(0, 3.8, 0.16, 0.93, 0.27, 0.12, '#a39677', 'stone')
    })
    for (const side of [-1, 1])
      for (let j = 0; j < 6; j++) {
        const d0 = side * (2.29 + j * 0.61),
          d1 = side * (2.29 + (j + 1) * 0.61),
          v = [point(xx, d0, false), point(xx, d1, false), point(xx, d1, true), point(xx, d0, true)]
        if (side * sign < 0) v.reverse()
        m.quad(...v, '#a39e89', 'stone')
        m.quad(...v.reverse(), '#a39e89', 'stone')
      }
  }
  for (let i = 0; i < 13; i++) {
    const x = west + ((east - west) * i) / 13,
      e = west + ((east - west) * (i + 1)) / 13
    for (let j = 0; j < 12; j++) {
      const P = (xx, j) => [
        xx,
        railY(xx) + 1.5 + 1.78 * Math.sin((j * Math.PI) / 12),
        railZ(xx) + 1.69 * Math.cos((j * Math.PI) / 12),
      ]
      m.quad(P(x, j), P(e, j), P(e, j + 1), P(x, j + 1), '#5b6157', 'stone')
    }
  }
}
export function boatyard(m, lots) {
  const l = lots.find((l) => l.style === 'boatshop'),
    x = l.x + 0.34,
    start = l.z - l.d / 2 + 0.15,
    stop = bank(x, 1) - 1.42
  const y = l.y + 0.025
  const pos = (t, dx) => [x + dx, y + (0.03 - y) * t, start + (stop - start) * t]
  for (const dx of [-0.51, 0.51]) {
    m.beam(pos(0, dx), pos(1, dx), 0.14, 0.15, '#897c63', 'outsidewood')
    for (let j = 0; j < 15; j++) {
      const q = pos(j / 14, 0)
      if (dx < 0) m.box(q[0], q[1] - 0.082, q[2], 1.4, 0.13, 0.14, '#8d8168', 'outsidewood')
    }
  }
  for (const dx of [-0.8, 0.8])
    m.beam(pos(0.07, dx), [x + dx, y + 2.18, start - 0.12], 0.13, 0.14, '#8e785b', 'outsidewood')
  m.box(x, y + 2.17, start - 0.12, 1.91, 0.16, 0.16, '#9d8867', 'outsidewood')
  m.ring(x, y + 1.95, start - 0.11, 0.16, 0.085, 0.106, '#7e806d', 'iron', 15)
  m.rod([x - 0.09, y + 1.98, start - 0.1], [x - 0.09, y + 0.69, start - 0.33], 0.018, '#a28f6d', 'wood', 6)
  m.ring(x - 0.09, y + 0.64, start - 0.32, 0.089, 0.055, 0.043, '#777d6a', 'iron', 12)
  barrel(m, x + 1.4, ground(x + 1.4, start - 0.52), start - 0.52, 0.85)
  crate(m, x + 1.48, ground(x + 1.48, start + 0.12), start + 0.12, 0.79)
}
export function workingClock(scene, mats, L) {
  const wheels = []
  const base = new T.Group()
  base.position.set(L.x, L.y, L.z)
  base.rotation.y = L.angle
  scene.add(base)
  for (const side of [0, 1]) {
    const mount = new T.Group()
    mount.position.set(-L.w * 0.32 + (side ? 1.2 : 0), 5.12, L.d * 0.18 + (side ? 0 : 1.2))
    mount.rotation.y = (side * Math.PI) / 2
    base.add(mount)
    for (let k = 0; k < 2; k++) {
      const m = new Model(mats),
        length = k ? 0.47 : 0.32,
        w = k ? 0.027 : 0.042
      m.extrusion(
        [
          [-w * 0.58, -0.084],
          [w * 0.58, -0.084],
          [w, 0.1],
          [w * 0.46, length * 0.83],
          [0, length],
          [-w * 0.46, length * 0.83],
          [-w, 0.1],
        ],
        0.121 + k * 0.017,
        0.15 + k * 0.017,
        '#48534d',
        'iron',
      )
      const hand = m.finish(k ? 'Minute hand' : 'Hour hand')
      mount.add(hand)
      wheels.push([hand, k])
    }
  }
  return (hour) => {
    for (const [hand, minute] of wheels) hand.rotation.z = -TAU * (minute ? hour % 1 : hour / 12)
  }
}
export function swallows(scene, materials) {
  const birds = []
  for (let i = 0; i < 3; i++) {
    const m = new Model(materials)
    m.rod([-0.1, 0, 0], [0.17, 0.021, 0], 0.04, '#43555a', 'iron', 7, 0.02)
    for (const side of [-1, 1])
      m.tri([-0.07, 0.008, 0], [-0.19, 0.04, side * 0.066], [-0.12, 0.033, side * 0.009], '#536066', 'cloth')
    const bird = m.finish('River swallow'),
      wings = []
    for (const s of [-1, 1]) {
      const w = new Model(materials)
      w.quad(
        [-0.059, 0, 0],
        [0.09, 0.016, 0],
        [0.06, 0.065, s * 0.12],
        [-0.06, 0.055, s * 0.14],
        '#606b6b',
        'cloth',
      )
      w.tri([0.06, 0.065, s * 0.12], [-0.12, 0.062, s * 0.3], [-0.06, 0.055, s * 0.14], '#526369', 'cloth')
      const wing = w.finish('Flight feathers')
      bird.add(wing)
      wings.push(wing)
    }
    scene.add(bird)
    birds.push([bird, wings])
  }
  return (t, env) => {
    for (let i = 0; i < birds.length; i++) {
      const [bird, wings] = birds[i],
        a = t * 0.065 + i * 0.2 + 2.2,
        q = t * 0.03 + i * 0.07
      const x = 1 + 19 * Math.sin(a) + 6 * Math.sin(q),
        z = 7.6 + 7.4 * Math.cos(a) + 3.8 * Math.sin(q)
      const roost = Math.max(
        smooth(0.49, 0.89, env.night),
        smooth(0.24, 0.88, env.rain),
        smooth(0.3, 0.84, env.snow),
      )
      bird.position.set(
        x - 128 * roost,
        13.0 + i * 0.46 + 1.23 * Math.sin(a * 1.4 + i * 0.3) - 3 * roost,
        z - 38 * roost,
      )
      bird.rotation.y = -Math.atan2(
        -0.48 * Math.sin(a) + 0.11 * Math.cos(q),
        1.24 * Math.cos(a) + 0.19 * Math.cos(q),
      )
      bird.rotation.z = 0.08 * Math.cos(a)
      const beat =
        Math.sin(t * (8.1 + i * 0.39) + i) * Math.max(0, Math.sin(t * 0.74 + i * 0.89)) * 0.63 + 0.048
      wings[0].rotation.x = beat
      wings[1].rotation.x = -beat
      bird.visible = roost < 0.999
    }
  }
}
