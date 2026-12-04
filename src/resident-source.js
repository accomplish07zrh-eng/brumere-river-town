import { makePose } from '#lythomere/characters/whale-maid/pose.js'

// The host selects a collection work. The painting and the pose solver travel together.
export const firstResident = {
  directory: './assets/lythomere/collection/characters/whale-maid/runtime/',
  rig: 'rig.json', embeddedPrefix: 'resident-', makePose,
}
