import * as T from 'three'

// Decode the same metre-based terrain vertices, optical surveys and material maps used by the authoring scene.
// The offline edition embeds its compressed data. The source entry builds directly from the generators.
export async function readSite() {
  const element = document.getElementById('brumere-site')
  if (!element) return null
  performance.mark('brumere:pack-decode-start')
  const text = element.textContent.trim()
  const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(text) : Uint8Array.from(atob(text), c => c.charCodeAt(0))
  performance.mark('brumere:pack-base64-done')
  element.remove()
  const buffer = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  performance.mark('brumere:pack-inflate-done')
  const headerLength = new DataView(buffer).getUint32(0, true)
  const { parts, ...meta } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headerLength)))
  const origin = Math.ceil((4 + headerLength) / 4) * 4
  const types = { Uint8Array, Uint16Array, Uint32Array, Float32Array, Int16Array }
  performance.mark('brumere:pack-ready')
  return {...meta, array(key) {
    const [type, offset, count] = parts[key]
    return new types[type](buffer, origin + offset, count)
  }}
}
export function terrainFromSite(site, materials) {
  const group = new T.Group()
  for (const {name,castShadow} of site.terrain) {
    const geometry = new T.BufferGeometry(), key = 'terrain/' + name + '/'
    for (const [attr,n] of [['position',3],['color',3],['normal',3],['uv',2]])
      geometry.setAttribute(attr, new T.BufferAttribute(site.array(key + attr), n))
    geometry.setIndex(new T.BufferAttribute(site.array(key + 'indices'), 1))
    const mesh = new T.Mesh(geometry, materials[name]);mesh.name=name
    mesh.castShadow=castShadow;mesh.receiveShadow=true;group.add(mesh)
  }
  return group
}
