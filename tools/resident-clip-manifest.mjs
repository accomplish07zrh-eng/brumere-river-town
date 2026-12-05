import assert from 'node:assert/strict'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { residentDirections } from '../src/resident-source.js'

// Both existing layouts are supported: character/direction/action and character/action/direction.
// The per-clip motion record is authoritative for scale, reference speed and distance per cycle.
export async function collectResidents(root, target) {
  const characters = Object.create(null)
  const readJSON = async path => JSON.parse(await readFile(path, 'utf8'))
  const folders = async path => (await readdir(path, { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name).sort()
  for (const id of await folders(root)) {
    const files = []
    const home = join(root, id)
    for (const first of await folders(home)) {
      if (first === 'verification' || first.startsWith('.')) continue
      for (const second of await folders(join(home, first))) {
        if (!residentDirections.includes(first) && !residentDirections.includes(second)) continue
        const folder = join(home, first, second)
        if ((await readdir(folder)).includes('clip.json')) files.push(join(folder, 'clip.json'))
      }
    }
    if (!files.length) continue
    const entry = { clips: {}, strideMetres: {}, speedMetresPerSecond: {} }
    for (const file of files) {
      const clip = await readJSON(file), motion = await readJSON(join(dirname(file), 'locomotion.json'))
      assert.ok(residentDirections.includes(clip.direction) && clip.direction === motion.direction && clip.name === motion.action && clip.frames.length, file)
      assert.equal(clip.format, 'lythomere.motion.clip', file)
      const { sourcePixelsPerMetre, projectionDegrees, strideMetres, speedMetresPerSecond } = motion
      assert.ok(sourcePixelsPerMetre > 0 && projectionDegrees >= 0 && projectionDegrees < 90, file)
      entry.pixelsPerMetre ??= sourcePixelsPerMetre
      entry.projectionDegrees ??= projectionDegrees
      assert.equal(entry.pixelsPerMetre, sourcePixelsPerMetre, `Inconsistent scale in ${file}`)
      assert.equal(entry.projectionDegrees, projectionDegrees, `Inconsistent camera pitch in ${file}`)
      if (['walk', 'run'].includes(clip.name)) {
        assert.ok(strideMetres > 0 && speedMetresPerSecond > 0, file)
        entry.strideMetres[clip.name] ??= strideMetres
        entry.speedMetresPerSecond[clip.name] ??= speedMetresPerSecond
        assert.equal(entry.strideMetres[clip.name], strideMetres, `Inconsistent stride in ${file}`)
        assert.equal(entry.speedMetresPerSecond[clip.name], speedMetresPerSecond, `Inconsistent pace in ${file}`)
      }
      const directions = entry.clips[clip.name] ??= {}
      assert.ok(!Object.hasOwn(directions, clip.direction), `Duplicate clip at ${file}`)
      directions[clip.direction] = relative(dirname(target), file).split(sep).map(encodeURIComponent).join('/')
    }
    for (const gait of ['idle', 'walk', 'run']) {
      for (const side of residentDirections) assert.ok(entry.clips[gait]?.[side], `${id} is missing ${gait}/${side}`)
    }
    characters[id] = entry
  }
  assert.ok(Object.keys(characters).length, `No directional clips under ${root}`)
  return { characters }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw Error('Usage: node tools/resident-clip-manifest.mjs <delivery-folder> [characters.json]')
  const root = resolve(process.argv[2]), target = resolve(process.argv[3] ?? join(root, 'characters.json'))
  const manifest = await collectResidents(root, target)
  await writeFile(target, JSON.stringify(manifest, null, 2) + '\n')
  console.log(`Registered ${Object.keys(manifest.characters).length} residents in ${target}`)
}
