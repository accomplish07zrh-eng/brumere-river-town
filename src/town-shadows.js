import {
  AlwaysDepth, Box3, BufferGeometry, DirectionalLight, DoubleSide, Float32BufferAttribute,
  FramebufferTexture, Group, Matrix4, Mesh, NoBlending, ShaderMaterial, Vector3, Vector4,
} from 'three'

const motionTexels = 3
const directionTexels = 5
const sectionTexels = 0.75
const border = motionTexels + 2 // Covers sub-threshold motion and raster edges.
const mergePixels = 64 * 128
const noSections = []

function trackCaster(mesh) {
  const { geometry } = mesh
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  const box = geometry.boundingBox
  return {
    mesh, box,
    centre: box.getCenter(new Vector3()),
    halfSize: box.getSize(new Vector3()).multiplyScalar(0.5),
    current: new Matrix4(), rendered: new Matrix4(), projected: new Box3(),
    active: false, wasActive: false,
    sections: noSections, drawnSections: noSections, drawnPose: undefined,
  }
}

function castsShadow(mesh, town, camera) {
  if (!mesh.castShadow || !mesh.layers.test(camera.layers)) return false
  const { material } = mesh
  if (!(Array.isArray(material) ? material.some((m) => m?.visible) : material.visible)) return false
  for (let object = mesh; object; object = object.parent) {
    if (!object.visible) return false
    if (object === town) return true
  }
  return false
}

// An affine map reaches its greatest displacement at a corner of the box.
function maxBoxShift({ centre, halfSize }, x, y, z, offset) {
  const mid = x * centre.x + y * centre.y + z * centre.z + offset
  const extent = Math.abs(x) * halfSize.x + Math.abs(y) * halfSize.y + Math.abs(z) * halfSize.z
  return Math.abs(mid) + extent
}

function moved(caster, scale, limit) {
  const { current, rendered } = caster
  if (current.equals(rendered)) return false
  const a = current.elements, b = rendered.elements
  for (let row = 0; row < 3; row++) {
    const x = a[row] - b[row], y = a[row + 4] - b[row + 4], z = a[row + 8] - b[row + 8]
    const offset = a[row + 12] - b[row + 12]
    if (maxBoxShift(caster, x, y, z, offset) * scale.getComponent(row) >= limit) return true
  }
  return false
}

function hasShadowPlanes(material) {
  return material?.visible && material.clipShadows && material.clippingPlanes?.length
}

function shadowSections(material, enabled) {
  if (!enabled) return noSections
  if (!Array.isArray(material)) {
    if (!hasShadowPlanes(material)) return noSections
    return [{ slot: 0, intersection: material.clipIntersection, planes: material.clippingPlanes }]
  }
  const sections = []
  material.forEach((m, slot) => {
    if (hasShadowPlanes(m)) sections.push({ slot, intersection: m.clipIntersection, planes: m.clippingPlanes })
  })
  return sections
}

function sectionMoved(caster, step) {
  const { sections, drawnSections, mesh } = caster
  if (sections.length !== drawnSections.length) return true
  for (let i = 0; i < sections.length; i++) {
    const { slot, intersection, planes } = sections[i], drawn = drawnSections[i]
    if (slot !== drawn.slot || intersection !== drawn.intersection || planes.length !== drawn.planes.length) return true
    for (let j = 0; j < planes.length; j++) {
      const plane = planes[j], last = drawn.planes[j]
      const x = plane.normal.x - last.normal.x, y = plane.normal.y - last.normal.y, z = plane.normal.z - last.normal.z
      const offset = plane.constant - last.constant
      if (x === 0 && y === 0 && z === 0) {
        if (Math.abs(offset) >= step) return true
      } else {
        // Compare world-space section planes over the caster's local bounds, including tilt.
        const m = mesh.matrixWorld.elements
        if (maxBoxShift(caster, x * m[0] + y * m[1] + z * m[2], x * m[4] + y * m[5] + z * m[6],
          x * m[8] + y * m[9] + z * m[10], x * m[12] + y * m[13] + z * m[14] + offset) >= step) return true
      }
    }
  }
  return false
}

const area = ({ x, y, right, top }) => (right - x) * (top - y)

function addRegion(regions, box, { width, height }) {
  if (box.isEmpty()) return
  let region = {
    x: Math.max(0, Math.floor(box.min.x * width) - border),
    y: Math.max(0, Math.floor(box.min.y * height) - border),
    right: Math.min(width, Math.ceil(box.max.x * width) + border),
    top: Math.min(height, Math.ceil(box.max.y * height) + border),
  }
  if (region.right <= region.x || region.top <= region.y) return
  for (let i = regions.length - 1; i >= 0; i--) {
    const other = regions[i]
    const joined = {
      x: Math.min(region.x, other.x), y: Math.min(region.y, other.y),
      right: Math.max(region.right, other.right), top: Math.max(region.top, other.top),
    }
    // Combine nearby footprints, including connected carriages. Keep opposite ends of
    // the line separate when a train leaves or loops back to the other side of the valley.
    if (area(joined) > area(region) + area(other) + mergePixels) continue
    region = joined
    regions.splice(i, 1)
    i = regions.length
  }
  regions.push(region)
}

// Refill both the packed colour the receivers sample and the depth the live casters test.
function makeDepthRestore() {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  const material = new ShaderMaterial({
    uniforms: { fixedDepth: { value: null } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      uniform sampler2D fixedDepth;
      #include <packing>
      void main() {
        vec4 packedDepth = texelFetch(fixedDepth, ivec2(gl_FragCoord.xy), 0);
        gl_FragColor = packedDepth;
        gl_FragDepth = unpackRGBAToDepth(packedDepth);
      }
    `,
    depthFunc: AlwaysDepth,
    side: DoubleSide,
    blending: NoBlending,
    toneMapped: false,
  })
  const mesh = new Mesh(geometry, material)
  mesh.castShadow = true
  mesh.frustumCulled = false
  mesh.customDepthMaterial = material
  return mesh
}

// The output map stays in place for the town and the mirror. The fixed casters are
// snapshotted at a new light pose. Moving casters only replace affected texels.
export function cacheTownShadows(renderer, town, key, movingRoots) {
  const shadow = key.shadow
  // Keep animated meshes out of the static depth texture, including roots loaded on demand.
  const groups = [], moving = new Set(), fixed = new Group(), live = new Group()
  for (const root of movingRoots) register(root)
  const restore = makeDepthRestore()
  // These roots provide lists for WebGLShadowMap. The real casters stay parented to town.
  live.children = [restore]
  const patchLight = new DirectionalLight(), patch = patchLight.shadow
  const patchCameras = [], regions = [], activeCasters = []
  const target = new Vector3(), position = new Vector3(), direction = new Vector3()
  const drawnTarget = new Vector3(), drawnDirection = new Vector3(), scale = new Vector3()
  const savedScissor = new Vector4()
  const stats = { fullUpdates: 0, regionUpdates: 0, framePixels: 0, frameTriangles: 0 }
  let metresPerPixel = .08
  let stage, nativeRender, fixedDepth, reference = false, pending = false, valid = false, drawnLayers, drawnDistance, worldTexel

  function register(root) {
    const casters = []
    root.traverse(object => {
      if (object.isMesh) casters.push(trackCaster(object))
    })
    const group = { casters, current: new Box3(), rendered: new Box3(), changed: false }
    groups.push(group)
    moving.add(root)
    return group
  }

  // r180 multiplies each viewport component by mapSize. The existing target supplies
  // the actual size, so a unit scale here lets the repair use integer pixel coordinates.
  patch.mapSize.set(1, 1)
  patch.autoUpdate = false
  shadow.autoUpdate = false

  function draw(light, scene, camera) {
    const before = renderer.info.render.triangles
    stage.needsUpdate = true
    light.shadow.needsUpdate = true
    nativeRender.call(stage, [light], scene, camera)
    stats.frameTriangles += renderer.info.render.triangles - before
  }

  function drawFixed(scene, camera) {
    fixed.children = scene.children.filter((object) => !moving.has(object))
    draw(key, fixed, camera)
    const map = shadow.map
    if (!fixedDepth || fixedDepth.image.width !== map.width || fixedDepth.image.height !== map.height) {
      fixedDepth?.dispose()
      fixedDepth = new FramebufferTexture(map.width, map.height)
      restore.material.uniforms.fixedDepth.value = fixedDepth
    }
    const previous = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel()
    renderer.setRenderTarget(map)
    try {
      renderer.copyFramebufferToTexture(fixedDepth)
    } finally {
      renderer.setRenderTarget(previous, face, mip)
    }
  }

  function repair(camera) {
    const map = shadow.map, { width, height } = map
    const savedScissorTest = map.scissorTest
    savedScissor.copy(map.scissor)
    map.scissorTest = true
    patch.map = map
    restore.layers.mask = camera.layers.mask
    try {
      for (let i = 0; i < regions.length; i++) {
        const { x, y, right, top } = regions[i], w = right - x, h = top - y
        // r180 caches projection uniforms by camera identity inside one renderer.render.
        patch.camera = patchCameras[i] ?? (patchCameras[i] = shadow.camera.clone())
        patch.camera.copy(shadow.camera, false)
        patch.camera.setViewOffset(width, height, x, height - top, w, h)
        map.scissor.set(x, y, w, h)
        patch.getViewport(0).copy(map.scissor)
        live.children.length = 1
        for (const { mesh, projected: { min, max } } of activeCasters) {
          if (max.x * width >= x && min.x * width <= right && max.y * height >= y && min.y * height <= top) {
            live.children.push(mesh)
          }
        }
        draw(patchLight, live, camera)
        stats.regionUpdates++
        stats.framePixels += w * h
      }
    } finally {
      map.scissor.copy(savedScissor)
      map.scissorTest = savedScissorTest
      patch.map = null
    }
  }

  function updateMap(scene, camera) {
    target.setFromMatrixPosition(key.target.matrixWorld)
    position.setFromMatrixPosition(key.matrixWorld)
    direction.subVectors(position, target)
    const distance = direction.length()
    direction.divideScalar(distance)
    // Limit angular drift by the projected motion of a tall caster. Low sun gets a
    // tighter limit because the same angular change moves a long shadow further.
    const reach = Math.max(40, 22 / Math.max(0.32, Math.min(direction.y, drawnDirection.y)))
    // Use the main picture for all passes. A shadow crossing a workbench must move in
    // much finer increments than its counterpart in the view of the entire valley.
    const pixelTexels = metresPerPixel / worldTexel
    // At a doorway or a narrow riverbank even a quarter of a map texel can cross a visible edge.
    // Gradually relax the threshold once a picture pixel covers several centimetres of ground.
    const overview = Math.max(0, Math.min(1, (metresPerPixel - .030) / .055))
    const lightStep = Math.min(directionTexels, Math.max(.10, (.43 + 4 * overview) * pixelTexels))
    const motionStep = Math.min(motionTexels, Math.max(.32, 1.60 * pixelTexels))
    const cutStep = Math.min(sectionTexels, Math.max(.21, 1.85 * pixelTexels))
    const full = !valid || shadow.map === null || drawnLayers !== camera.layers.mask ||
      !target.equals(drawnTarget) || Math.abs(distance - drawnDistance) > 1e-6 ||
      direction.distanceTo(drawnDirection) * reach >= lightStep * worldTexel
    if (full) {
      drawFixed(scene, camera)
      const { width, height } = shadow.map, c = shadow.camera
      worldTexel = Math.min((c.right - c.left) / width, (c.top - c.bottom) / height) / c.zoom
      scale.set(width, height, (c.far - c.near) / worldTexel)
      drawnTarget.copy(target)
      drawnDirection.copy(direction)
      drawnDistance = distance
      drawnLayers = camera.layers.mask
      patchLight.matrixWorld.copy(key.matrixWorld)
      patchLight.target.matrixWorld.copy(key.target.matrixWorld)
      stats.fullUpdates++
      stats.framePixels += width * height
    }

    regions.length = 0
    activeCasters.length = 0
    for (const group of groups) {
      group.current.makeEmpty()
      group.changed = full
      for (const caster of group.casters) {
        const { mesh, box, current, projected } = caster
        caster.active = false
        caster.sections = noSections
        if (castsShadow(mesh, scene, camera)) {
          current.multiplyMatrices(shadow.matrix, mesh.matrixWorld)
          projected.copy(box).applyMatrix4(current)
          if (projected.max.z >= 0 && projected.min.z <= 1) {
            caster.active = true
            caster.sections = shadowSections(mesh.material, renderer.localClippingEnabled)
            activeCasters.push(caster)
            group.current.union(projected)
          }
        }
        group.changed ||= caster.active !== caster.wasActive ||
          (caster.active && (caster.drawnPose !== mesh.userData.shadowPose || moved(caster, scale, motionStep) || sectionMoved(caster, cutStep * worldTexel)))
      }
      if (group.changed) {
        if (!full) addRegion(regions, group.rendered, shadow.map)
        addRegion(regions, group.current, shadow.map)
      }
    }
    if (regions.length) repair(camera)
    for (const group of groups) {
      if (!group.changed) continue
      group.rendered.copy(group.current)
      for (const caster of group.casters) {
        caster.wasActive = caster.active
        caster.drawnPose = caster.mesh.userData.shadowPose
        if (caster.active) caster.rendered.copy(caster.current)
        caster.drawnSections = caster.sections.length ? caster.sections.map((section) => ({
          ...section, planes: section.planes.map((plane) => plane.clone()),
        })) : noSections
      }
    }
    valid = true
  }

  function render(lights, scene, camera) {
    if (scene !== town || !lights.includes(key)) return nativeRender.call(stage, lights, scene, camera)
    if (lights.length > 1 && (stage.autoUpdate || stage.needsUpdate)) {
      nativeRender.call(stage, lights.filter((light) => light !== key), scene, camera)
    }
    if (!pending || !stage.enabled) return
    pending = false
    if (shadow.intensity <= 0) return
    if (reference) draw(key, town, camera)
    else updateMap(scene, camera)
  }

  function install() {
    // r180 creates a fresh WebGLShadowMap when the context is restored.
    if (stage?.render === render) stage.render = nativeRender
    stage = renderer.shadowMap
    nativeRender = stage.render
    stage.render = render
    valid = false
  }
  install()
  renderer.domElement.addEventListener('webglcontextrestored', install)
  return {
    stats,
    addMovingRoot(root) {
      const group = register(root)
      valid = false
      return () => {
        const index = groups.indexOf(group)
        if (index < 0) return
        moving.delete(root)
        groups.splice(index, 1)
        valid = false
      }
    },
    // Studio comparisons can render the identical instant with every caster redrawn.
    useReference(enabled) {
      if (reference !== Boolean(enabled)) valid = false
      reference = Boolean(enabled)
    },
    beginFrame(viewHeight, bufferHeight) {
      metresPerPixel = viewHeight / bufferHeight
      // This runs at the first town render, with fresh world matrices, before either
      // the mirror or the town samples the shared texture. Their layer masks match.
      pending = true
      stats.framePixels = stats.frameTriangles = 0
    },
    dispose() {
      renderer.domElement.removeEventListener('webglcontextrestored', install)
      if (stage.render === render) stage.render = nativeRender
      fixedDepth?.dispose()
      restore.geometry.dispose()
      restore.material.dispose()
    },
  }
}
