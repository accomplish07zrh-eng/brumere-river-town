import { bakeSite } from './bake-site.mjs'
import { firstResident } from '../src/resident-source.js'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
const root = new URL('../', import.meta.url)
const result = await build({
  entryPoints: [fileURLToPath(new URL('src/main.js', root))],
  bundle: true,
  minify: true,
  write: false,
  format: 'iife',
  target: 'es2022',
  legalComments: 'none',
})
const html = await readFile(new URL('index.html', root), 'utf8'),
  license = await readFile(new URL('node_modules/three/LICENSE', root), 'utf8')
const site = bakeSite()
// Keep the archive independent while preserving the standalone file: entry point.
const archive = new URL(firstResident.directory, root)
const rig = JSON.parse(await readFile(new URL(firstResident.rig, archive), 'utf8'))
const resident = (await Promise.all([firstResident.rig, rig.mesh, rig.texture, rig.motions].map(async name => {
  const data = await readFile(new URL(name, archive))
  const payload = name.endsWith('.json') ? data.toString().replaceAll('<', '\\u003c') : data.toString('base64')
  return '<script type="application/octet-stream" id="' + firstResident.embeddedPrefix + name + '">' + payload + '</script>'
}))).join('')
const embedded = resident + '<script id="brumere-site" type="application/octet-stream">' + site.toString('base64') + '</script><script>' + result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') + '</script>'
await mkdir(new URL('dist/', root), { recursive: true })
await writeFile(
  new URL('dist/index.html', root),
  html
    .replace(/<!-- town-entry -->[\s\S]*?<!-- \/town-entry -->/, () => embedded)
    .replace('</html>', '<!-- Three.js\n' + license + '\n-->\n</html>'),
)
console.log('dist/index.html · standalone local edition')
