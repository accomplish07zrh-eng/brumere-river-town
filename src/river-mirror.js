import * as T from 'three'

const planes = [['x', 1], ['x', -1], ['y', 1], ['y', -1], ['z', 1], ['z', -1]]
const buffer = (length) => Array.from({ length }, () => new T.Vector3())

// Clip the rendered strip itself. A wide bounding box for the whole river would still
// touch the screen when the camera is looking at a hillside between two bends.
function riverFootprint(positions) {
  const points = new Float64Array(positions.count * 10),
    bounds = new T.Box2(),
    result = { points, bounds, count: 0 },
    viewProjection = new T.Matrix4(),
    previous = new T.Matrix4(),
    projected = buffer(positions.count),
    outside = new Uint8Array(positions.count),
    polygon = buffer(10),
    scratch = buffer(10)

  function include(point) {
    bounds.expandByPoint(point)
    points[result.count++] = point.x
    points[result.count++] = point.y
  }

  function includeQuad(a, b, c, d, edges) {
    let input = polygon, output = scratch, length = 4
    input[0].copy(projected[a])
    input[1].copy(projected[b])
    input[2].copy(projected[c])
    input[3].copy(projected[d])
    for (let i = 0; i < planes.length; i++) {
      if (!(edges & (1 << i))) continue
      const [axis, sign] = planes[i]
      let start = input[length - 1], distance = 1 - sign * start[axis], count = 0
      for (let j = 0; j < length; j++) {
        const end = input[j], nextDistance = 1 - sign * end[axis]
        if ((distance < 0) !== (nextDistance < 0)) {
          output[count++].lerpVectors(start, end, distance / (distance - nextDistance))
        }
        if (nextDistance >= 0) output[count++].copy(end)
        start = end
        distance = nextDistance
      }
      if (!count) return
      length = count
      const swap = input
      input = output
      output = swap
    }
    for (let j = 0; j < length; j++) include(input[j])
  }

  return (camera) => {
    camera.updateWorldMatrix(true, false)
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    if (viewProjection.equals(previous)) return result
    previous.copy(viewProjection)
    bounds.makeEmpty()
    result.count = 0
    for (let i = 0; i < positions.count; i++) {
      const p = projected[i].fromBufferAttribute(positions, i).applyMatrix4(viewProjection)
      outside[i] = (p.x > 1 ? 1 : p.x < -1 ? 2 : 0) |
        (p.y > 1 ? 4 : p.y < -1 ? 8 : 0) | (p.z > 1 ? 16 : p.z < -1 ? 32 : 0)
    }
    for (let a = 0; a + 3 < positions.count; a += 2) {
      const b = a + 1, c = a + 3, d = a + 2
      if (outside[a] & outside[b] & outside[c] & outside[d]) continue
      const edges = outside[a] | outside[b] | outside[c] | outside[d]
      if (edges) includeQuad(a, b, c, d, edges)
      else {
        include(projected[a])
        include(projected[b])
        include(projected[c])
        include(projected[d])
      }
    }
    return result
  }
}

function hasArea({ min, max }) {
  return max.x > min.x && max.y > min.y
}

function reflectionWindow({ points, count, bounds }, px, py, pad) {
  const { min, max } = bounds
  const straight = {
    x: -(max.x + min.x) / (2 * px), y: (max.y + min.y) / (2 * py),
    halfWidth: (max.x - min.x) / (2 * px) + pad, halfHeight: (max.y - min.y) / (2 * py) + pad,
    cos: 1, sin: 0,
  }
  // The river can run diagonally across the view. Fit a second box along its major
  // axis in camera-plane metres. Keep the straight box if the bend fits it better.
  let xSum = 0, ySum = 0, xx = 0, xy = 0, yy = 0
  for (let i = 0; i < count; i += 2) {
    const x = -points[i] / px - straight.x, y = points[i + 1] / py - straight.y
    xSum += x
    ySum += y
    xx += x * x
    xy += x * y
    yy += y * y
  }
  const scale = 2 / count
  const angle = .5 * Math.atan2(2 * (xy - xSum * ySum * scale), xx - yy - (xSum * xSum - ySum * ySum) * scale)
  const cos = Math.cos(angle), sin = Math.sin(angle)
  let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity
  for (let i = 0; i < count; i += 2) {
    const x = -points[i] / px, y = points[i + 1] / py
    const u = cos * x + sin * y, v = -sin * x + cos * y
    left = Math.min(left, u)
    right = Math.max(right, u)
    bottom = Math.min(bottom, v)
    top = Math.max(top, v)
  }
  const halfWidth = (right - left) / 2 + pad, halfHeight = (top - bottom) / 2 + pad
  return halfWidth * halfHeight < .97 * straight.halfWidth * straight.halfHeight
    ? { x: (right + left) / 2, y: (top + bottom) / 2, halfWidth, halfHeight, cos, sin }
    : straight
}

function viewEffect(object) {
  const { geometry, material } = object
  if (object.castShadow || !material?.transparent || material.depthWrite) return false
  // Atmosphere points are main-view sprites (lamplight, chimney vapour, snow and drips).
  // The instanced origin/seed quads are the camera-facing rain streaks.
  if (object.isPoints || (geometry?.isInstancedBufferGeometry && geometry.hasAttribute('origin') && geometry.hasAttribute('seed'))) return true
  // The contact decals all face up and are already back-facing from underneath the water.
  return object.isInstancedMesh && geometry.type === 'PlaneGeometry' && material.isMeshBasicMaterial &&
    material.polygonOffset && material.side === T.FrontSide
}

function targetSize(current, wanted) {
  // Leave a bucket of slack so a slow pan along an edge does not reallocate every frame.
  const step = 32
  return current >= wanted && current <= wanted + 2 * step ? current : Math.ceil(wanted / step) * step
}

export function riverMirror(scene, water, surfaceY, ripplePadding) {
  const footprint = riverFootprint(water.geometry.getAttribute('position'))
  const target = new T.WebGLRenderTarget(32, 32, {
    type: T.HalfFloatType,
    colorSpace: T.LinearSRGBColorSpace,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    depthTexture: new T.DepthTexture(32, 32, T.UnsignedIntType),
  })
  target.scissorTest = true
  const uniforms = {
    reflection: { value: target.texture },
    mirrorDepth: { value: target.depthTexture },
    mirrorMatrix: { value: new T.Matrix4() },
    mirrorTexel: { value: new T.Vector2() },
    mirrorTextureScale: { value: new T.Vector2() },
    mirrorReady: { value: false },
    depthScale: { value: 1 },
  }
  const mirror = new T.OrthographicCamera(),
    normal = new T.Vector3(0, 1, 0),
    direction = new T.Vector3(),
    rolledAxis = new T.Vector3(),
    plane = new T.Plane(),
    clip = new T.Vector4(),
    farCorner = new T.Vector4(),
    skyWindow = new T.Matrix3(),
    bias = new T.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1),
    sky = scene.getObjectByName('Distant valley sky'),
    skySource = sky?.material
  let skyMaterial
  // This full-screen triangle bypasses camera projection. Keep its clouds in the original
  // mirror's coordinates while the rest of the scene is rendered with the cropped camera.
  const skyCoordinates = /\bv\s*=\s*position\.xy\s*;/
  if (skySource?.vertexShader && skyCoordinates.test(skySource.vertexShader)) {
    skyMaterial = skySource.clone()
    skyMaterial.uniforms = { ...skySource.uniforms, reflectionSkyWindow: { value: skyWindow } }
    skyMaterial.vertexShader = 'uniform mat3 reflectionSkyWindow;\n' + skySource.vertexShader.replace(
      skyCoordinates, 'v = (reflectionSkyWindow * vec3(position.xy, 1.)).xy;',
    )
  }
  let fullWidth = 600, fullHeight = 360

  return {
    uniforms,
    inView(camera) {
      return water.visible && hasArea(footprint(camera).bounds)
    },
    resize(w, h) {
      fullWidth = T.MathUtils.clamp(Math.ceil(w * 0.56), 320, 1050)
      fullHeight = T.MathUtils.clamp(Math.ceil(h * 0.56), 220, 720)
    },
    reflect(renderer, camera) {
      if (!water.visible) return false
      const visible = footprint(camera)
      if (!hasArea(visible.bounds)) return false
      const source = camera.projectionMatrix.elements, px = source[0], py = source[5],
        texelsX = 0.5 * fullWidth * px, texelsY = 0.5 * fullHeight * py,
        // Include the largest wave/blur lookup, pan/zoom between scheduled renders,
        // and room for the filter to sample beyond the visible water at screen edges.
        pad = ripplePadding + 0.032 * (2 / py) + 3 / Math.min(texelsX, texelsY),
        { x, y, halfWidth, halfHeight, cos, sin } = reflectionWindow(visible, px, py, pad)
      const nativeWidth = 2 * halfWidth * Math.hypot(texelsX * cos, texelsY * sin)
      const nativeHeight = 2 * halfHeight * Math.hypot(texelsX * sin, texelsY * cos)
      const area = halfWidth * halfHeight * px * py
      const budget = fullWidth * fullHeight * (0.78 + 0.22 * T.MathUtils.smoothstep(area, .75, 1.0))
      const density = Math.min(1.22, Math.sqrt(budget / (nativeWidth * nativeHeight)))
      const width = Math.max(8, Math.floor(nativeWidth * density))
      const height = Math.max(8, Math.floor(nativeHeight * density))
      const allocatedWidth = targetSize(target.width, width), allocatedHeight = targetSize(target.height, height)
      if (allocatedWidth !== target.width || allocatedHeight !== target.height) target.setSize(allocatedWidth, allocatedHeight)
      target.viewport.set(0, 0, width, height)
      target.scissor.copy(target.viewport)

      mirror.position.setFromMatrixPosition(camera.matrixWorld).reflect(normal)
      mirror.position.y += 2 * surfaceY
      // A mirror reverses screen X; roll the reflected camera into the fitted box.
      rolledAxis.setFromMatrixColumn(camera.matrixWorld, 0).reflect(normal)
      mirror.up.setFromMatrixColumn(camera.matrixWorld, 1).reflect(normal).multiplyScalar(cos).addScaledVector(rolledAxis, sin)
      camera.getWorldDirection(direction).reflect(normal).add(mirror.position)
      mirror.lookAt(direction)
      mirror.updateMatrixWorld()
      mirror.layers.mask = camera.layers.mask
      mirror.near = camera.near
      mirror.far = camera.far
      const offsetX = -source[12] / px, offsetY = source[13] / py
      const centreX = x - (cos * offsetX + sin * offsetY), centreY = y - (-sin * offsetX + cos * offsetY)
      mirror.projectionMatrix.makeOrthographic(centreX - halfWidth, centreX + halfWidth,
        centreY + halfHeight, centreY - halfHeight, mirror.near, mirror.far)
      skyWindow.set(px * cos * halfWidth, -px * sin * halfHeight, px * (cos * x - sin * y),
        py * sin * halfWidth, py * cos * halfHeight, py * (sin * x + cos * y), 0, 0, 1)

      // Clip anything below the waterline, leaving a little overlap for piles and hulls.
      // Rebuild the oblique depth row after cropping so depth deltas remain in metres.
      const e = mirror.projectionMatrix.elements
      plane.set(normal, 0.03 - surfaceY).applyMatrix4(mirror.matrixWorldInverse)
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant)
      mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert()
      farCorner.set(Math.sign(clip.x), Math.sign(clip.y), 1, 1).applyMatrix4(mirror.projectionMatrixInverse)
      clip.multiplyScalar(2 / clip.dot(farCorner))
      e[2] = clip.x
      e[6] = clip.y
      e[10] = clip.z
      e[14] = clip.w - 1
      mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert()

      const previousTarget = renderer.getRenderTarget(),
        previousFace = renderer.getActiveCubeFace(),
        previousMip = renderer.getActiveMipmapLevel(),
        originalSkyMaterial = sky?.material,
        hidden = scene.children.filter((object) => object.visible && viewEffect(object))
      water.visible = false
      for (const effect of hidden) effect.visible = false
      if (skyMaterial) sky.material = skyMaterial
      uniforms.mirrorReady.value = false
      try {
        renderer.setRenderTarget(target)
        renderer.render(scene, mirror)
      } finally {
        if (skyMaterial) sky.material = originalSkyMaterial
        for (const effect of hidden) effect.visible = true
        water.visible = true
        renderer.setRenderTarget(previousTarget, previousFace, previousMip)
      }
      uniforms.mirrorMatrix.value.copy(bias).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse)
      uniforms.depthScale.value = -2 / e[10]
      uniforms.mirrorTexel.value.set(1 / width, 1 / height)
      uniforms.mirrorTextureScale.value.set(width / target.width, height / target.height)
      uniforms.mirrorReady.value = true
      return true
    },
    dispose() {
      skyMaterial?.dispose()
      target.dispose()
    },
  }
}
