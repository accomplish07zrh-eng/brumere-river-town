import { bakeSite } from './bake-site.mjs'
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
const embedded = '<script id="brumere-site" type="application/octet-stream">' + site.toString('base64') + '</script><script>' + result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') + '</script>'
await mkdir(new URL('dist/', root), { recursive: true })
await writeFile(
  new URL('dist/index.html', root),
  html
    .replace(/<!-- town-entry -->[\s\S]*?<!-- \/town-entry -->/, () => embedded)
    .replace('</html>', '<!-- Three.js\n' + license + '\n-->\n</html>'),
)
console.log('dist/index.html · standalone local edition')
