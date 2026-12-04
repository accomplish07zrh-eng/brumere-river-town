// The soil survey, lamp atlas and airborne water read the same metres on the ground.
export const fieldBounds = { west: -84, north: -83, width: 178, depth: 150 }
export const fieldSizeGLSL = `vec2(${fieldBounds.width.toFixed(1)},${fieldBounds.depth.toFixed(1)})`
export function fieldUV(position) {
  return `((${position}+vec2(${(-fieldBounds.west).toFixed(1)},${(-fieldBounds.north).toFixed(1)}))/${fieldSizeGLSL})`
}
export const valleyRim = (position) => `length((${position}-vec2(3.,-5.))/vec2(90.,74.))`
