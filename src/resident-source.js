import { makePose } from '#lythomere/characters/whale-maid/pose.js'

// The host selects a collection work. The painting and the pose solver travel together.
export const firstResident = {
  directory: './assets/lythomere/collection/characters/whale-maid/runtime/',
  rig: 'rig.json', embeddedPrefix: 'resident-', makePose,
}

export const residentDirections = ['front', 'front-right', 'right', 'back-right', 'back', 'back-left', 'left', 'front-left']

export function residentAssetURL(path, base) {
  if (typeof path !== 'string' || !path.trim()) throw new Error('Expected a resident asset path')
  const url = new URL(path, base)
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== base.origin) {
    throw new Error(`Resident assets must use the page origin: ${url.href}`)
  }
  url.hash = ''
  return url
}

export async function fetchResidentAsset(url, signal) {
  const response = await fetch(url, { mode: 'same-origin', signal }).catch(error => {
    signal?.throwIfAborted()
    throw new Error(`${url.pathname}: ${error.message}`)
  })
  if (!response.ok) throw new Error(`${url.pathname} HTTP ${response.status}`)
  return response
}

export async function readResidentJSON(url, signal) {
  const response = await fetchResidentAsset(url, signal)
  try {
    return { data: await response.json(), url: new URL(response.url || url) }
  } catch (error) {
    signal?.throwIfAborted()
    throw new Error(`${url.pathname}: ${error.message}`)
  }
}

const isRecord = value => value && typeof value === 'object' && !Array.isArray(value)
const positive = value => Number.isFinite(value) && value > 0

export async function readSequenceSource({ id, manifest }, signal) {
  if (typeof id !== 'string' || !id.trim()) throw new Error('Expected a resident character id')
  const { data, url } = await readResidentJSON(residentAssetURL(manifest, new URL(document.baseURI)), signal)
  if (!isRecord(data?.characters) || !Object.hasOwn(data.characters, id) || !isRecord(data.characters[id])) {
    throw new Error(`${url.pathname}: no character named ${id}`)
  }
  const { pixelsPerMetre, projectionDegrees, clips, strideMetres = {}, speedMetresPerSecond } = data.characters[id]
  if (!positive(pixelsPerMetre)) throw new Error(`${id}: expected positive pixelsPerMetre`)
  if (projectionDegrees !== undefined && (!Number.isFinite(projectionDegrees) || projectionDegrees < 0 || projectionDegrees >= 90)) {
    throw new Error(`${id}: expected projectionDegrees between 0 and 90`)
  }
  if (!isRecord(clips) || !isRecord(strideMetres)) throw new Error(`${id}: expected clips and optional strideMetres objects`)
  for (const action of ['walk', 'run', 'stopping']) {
    if ((Object.hasOwn(strideMetres, action) || (action !== 'stopping' && Object.hasOwn(clips, action))) && !positive(strideMetres[action])) {
      throw new Error(`${id}: expected positive strideMetres.${action}`)
    }
  }
  if (Object.hasOwn(clips, 'stopping') && ![strideMetres.stopping, strideMetres.walk, strideMetres.run].some(positive)) {
    throw new Error(`${id}: expected strideMetres.stopping or a gait stride`)
  }
  if (speedMetresPerSecond && (!positive(speedMetresPerSecond.walk) || !(speedMetresPerSecond.run > speedMetresPerSecond.walk))) {
    throw new Error(`${id}: expected increasing positive reference speeds`)
  }
  const sources = []
  for (const [action, views] of Object.entries(clips)) {
    if (!action.trim() || !isRecord(views)) throw new Error(`${id}: expected directions for ${action}`)
    for (const [direction, entry] of Object.entries(views)) {
      if (!residentDirections.includes(direction)) throw new Error(`${id}: unknown resident direction ${direction}`)
      const { url: path, name = action } = typeof entry === 'string' ? { url: entry } : (entry ?? {})
      if (typeof name !== 'string' || !name.trim()) throw new Error(`${id}: invalid clip name for ${action}/${direction}`)
      sources.push({ action, direction, name, url: residentAssetURL(path, url) })
    }
  }
  if (!sources.length) throw new Error(`${id}: no directional clips listed`)
  return { id, pixelsPerMetre, projectionDegrees, strideMetres, pace: speedMetresPerSecond, sources }
}
