import { Plane, Vector3 } from 'three'

// Use the same plane for the town, river reflection and cast shadows when a room opens.
export function cutawaySection(room) {
  // A closed room shares the regular color and shadow programs.
  let plane, front, back, materials
  let open = false
  return fraction => {
    const next = fraction > 0
    if (!next && !open) return
    if (!plane) {
      const normal = new Vector3(-.23,-1,-.56).normalize()
      plane = new Plane(normal)
      materials = new Set()
      back = Infinity
      front = -Infinity
      room.group.traverse(object => {
        if (!object.isMesh) return
        const positions = object.geometry.attributes.position
        for (let i = 0; i < positions.count; i++) {
          const offset = -(normal.x * positions.getX(i) + normal.y * positions.getY(i) + normal.z * positions.getZ(i))
          back = Math.min(back, offset)
          front = Math.max(front, offset)
        }
        materials.add(object.material)
      })
      front += .07
      back -= .07
    }
    if (next !== open) {
      const planes = next ? [plane] : null
      for (const material of materials) {
        material.clippingPlanes = planes
        material.clipShadows = next
      }
      open = next
    }
    if (open) plane.constant = front + (back - front) * fraction
  }
}
