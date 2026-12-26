import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, OrthographicCamera, Vector3 } from 'three'
import { residentStage } from './resident-art.js'
import { residentAssetURL } from './resident-source.js'
import { sequenceFrame, sequenceMotion } from './resident-sequence.js'

const closeTo = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`)

test('the foot shadow contracts along both ground axes and recovers on level ground', () => {
  const { shadow, adapt } = residentStage(new OrthographicCamera(), 'Test resident')
  const footprint = () => new Box3().setFromObject(shadow).getSize(new Vector3())
  const original = footprint()
  for (const [ground, width, depth] of [
    [{ kind: 'bridge' }, .92, .82],
    [{ kind: 'steps' }, .78, .68],
    [{ kind: 'room', room: 'gaugehouse' }, .82, .72],
    [{ kind: 'ground' }, 1, 1],
  ]) {
    for (let i = 0; i < 20; i++) adapt(.1, { ground })
    const size = footprint()
    closeTo(size.x / original.x, width)
    closeTo(size.z / original.z, depth)
  }
})

test('resident asset paths resolve from the referring JSON on the same origin', () => {
  const file = new URL('http://localhost:4173/study/characters.json')
  assert.equal(residentAssetURL('./cast/clip.json', file).pathname, '/study/cast/clip.json')
  assert.throws(() => residentAssetURL('http://localhost:4174/clip.json', file), /page origin/)
})

test('sequence sampling respects unequal frame durations and holds the final frame', () => {
  const clip = { durationMs: 100, ends: [20, 90, 100], frames: [0, 1, 2] }
  assert.equal(sequenceFrame(clip, .19), 0)
  assert.equal(sequenceFrame(clip, .2), 1)
  assert.equal(sequenceFrame(clip, .899), 1)
  assert.equal(sequenceFrame(clip, .9), 2)
  assert.equal(sequenceFrame(clip, 1), 2)
})

test('walking, running and braking share a phase advanced by actual distance', () => {
  const motion = sequenceMotion({ walk: .8, run: 1.6, stopping: 1.2 })
  const step = (locomotion, distance, stopping = false) =>
    motion.advance(.1, { locomotion, action: locomotion, distance, stopping })

  motion.reset(10)
  closeTo(step('walk', 10.2).phase, .25)
  closeTo(step('run', 10.6).phase, .5)
  closeTo(step('run', 10.6).phase, .5)
  const braking = step('walk', 10.72, true)
  assert.equal(braking.stop.gait, 'run')
  closeTo(braking.phase, .6)
  closeTo(braking.stop.progress, .6)
  const parked = step('idle', 10.72, true)
  closeTo(parked.phase, .6)
  closeTo(parked.stop.rest, .1)
  assert.equal(step('walk', 10.8).stop, null)

  const unconfigured = sequenceMotion({ walk: .8, run: 1.6 })
  unconfigured.reset(0)
  unconfigured.advance(.1, { locomotion: 'run', action: 'run', distance: .4 })
  const brakingRun = unconfigured.advance(.1, { locomotion: 'walk', action: 'walk', distance: .8, stopping: true })
  assert.equal(brakingRun.stop.gait, 'run')
  closeTo(brakingRun.phase, .5)
})
