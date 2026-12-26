import { MathUtils, Vector3 } from 'three'
import { buildResidentNavigation } from './resident-world-navigation.js'
import { residentRadius } from './resident-world-survey.js'

const horizontalKeys = ['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight']
const verticalKeys = ['KeyW', 'KeyS', 'ArrowUp', 'ArrowDown']
const movementKeys = new Set([...horizontalKeys, ...verticalKeys, 'ShiftLeft', 'ShiftRight'])
const legacyPace = { walk: 1.36, run: 2.95 }
const acceleration = 5.4, braking = 7.2
const turn = (from, to) => MathUtils.euclideanModulo(to - from + Math.PI, Math.PI * 2) - Math.PI
const floorInfo = ({ y, hint }) => ({ id: hint.id, kind: hint.kind, layer: hint.layer, y, room: hint.room })
const placeInfo = pose => pose ? { x: pose.x, y: pose.y, z: pose.z, ground: floorInfo(pose) } : null

export async function createResidentWorld({ roots, lots, world, view, visibleFloor, loadArt, trackShadow, changed }) {
  const nav = await buildResidentNavigation(roots, lots)
  const spawn = nav.destinations.square
  let pose = nav.nearby(spawn.x, spawn.z, 2)
  if (!pose) throw new Error('Resident spawn has no walkable surface')
  const position = new Vector3(pose.x, pose.y, pose.z), state = {
    floorNormal: new Vector3(0, 1, 0),
    position, speed: 0, distance: 0, facingX: 0, facingZ: 1, locomotion: 'idle', action: 'idle',
    actionTime: 0, actionDuration: 0, actionWeight: 0, env: null, ground: floorInfo(pose), stopping: false,
  }
  const camera = view.camera
  const forward = camera.getWorldDirection(new Vector3()).setY(0).normalize()
  const right = new Vector3(-forward.z, 0, forward.x)
  const velocity = new Vector3(), desired = new Vector3(), intent = new Vector3()
  const keys = new Set(), abort = new AbortController()
  let path = [], running = false, control = false, tracking = false, heading = 0, lastFloor
  let art = null, character = null, untrack, loading, artStatus = loadArt ? 'pending' : 'disabled', artError
  let pace = legacyPace
  let actionRequest = 0, actionError, clip = null, queuedClip = null
  const blendSeconds = .18

  function releasing() {
    if (clip && !clip.release) clip.release = { elapsed: 0, weight: state.actionWeight }
  }
  function canPlay() {
    return control && art && state.speed <= .045 && !hasWalkInput()
  }
  function play(semantic) {
    if (!canPlay() || typeof semantic !== 'string') return false
    const current = art
    function start(action) {
      if (!action || action.loop || !Number.isFinite(action.duration) || action.duration <= 0) return false
      if (clip?.name === semantic && !clip.release) return true
      const next = { name: semantic, duration: action.duration, time: 0, release: null }
      if (clip) { queuedClip = next; releasing() }
      else { clip = next; updateAction(0) }
      return true
    }
    if (!current.prepareAction) {
      const library = current.actions
      return Boolean(library && Object.hasOwn(library, semantic) && start(library[semantic]))
    }
    const pending = current.prepareAction(semantic, state)
    if (!pending) return false
    const request = ++actionRequest
    actionError = undefined
    pending.then(action => {
      if (request === actionRequest && art === current && canPlay()) start(action)
    }, error => {
      if (request === actionRequest && art === current) actionError = String(error?.message ?? error)
    })
    return true
  }
  function hasWalkInput() {
    return path.length || intent.lengthSq() || horizontalKeys.some(k => keys.has(k)) || verticalKeys.some(k => keys.has(k))
  }
  function updateAction(dt) {
    state.locomotion = state.speed < .045 ? 'idle' : state.speed >= pace.walk + (pace.run-pace.walk)*.42 ? 'run' : 'walk'
    if (clip) {
      if (state.locomotion !== 'idle' || hasWalkInput()) { queuedClip = null; releasing() }
      clip.time = Math.min(clip.duration, clip.time + dt)
      const edge = Math.min(blendSeconds, clip.duration / 3)
      let weight = MathUtils.smoothstep(clip.time, 0, edge) * MathUtils.smoothstep(clip.duration - clip.time, 0, edge)
      if (clip.release) {
        clip.release.elapsed += dt
        weight = Math.min(weight, clip.release.weight * (1 - MathUtils.smoothstep(clip.release.elapsed, 0, edge)))
      }
      if (clip.time < clip.duration && (!clip.release || clip.release.elapsed < edge)) {
        state.action = clip.name
        state.actionTime = clip.time
        state.actionDuration = clip.duration
        state.actionWeight = weight
        return
      }
      clip = queuedClip
      queuedClip = null
      if (clip) { updateAction(0); return }
    }
    state.action = state.locomotion
    state.actionTime = state.actionDuration = state.actionWeight = 0
  }
  function goalAt(x, z, options = {}) {
    return nav.sample(x, z, options)
  }
  function travel(to, { run = false, follow = tracking } = {}) {
    if (!control || !to) return false
    const next = nav.route(pose, to)
    if (!next) return false
    path = next
    running = Boolean(run)
    tracking = Boolean(follow)
    intent.set(0, 0, 0)
    return true
  }
  function onTap(ray) {
    travel(nav.pick(ray, visibleFloor), { follow: true })
  }
  function stop() {
    keys.clear()
    path = []
    intent.set(0, 0, 0)
    running = false
    queuedClip = null
    actionRequest++
    releasing()
  }
  function resetMotion() {
    stop()
    velocity.set(0, 0, 0)
    state.speed = 0
    state.stopping = false
    clip = null
    art?.resetMotion?.(state.distance)
    updateAction(0)
  }
  function releaseArt() {
    if (!art) return
    const current = art
    art = null
    current.group.removeFromParent()
    untrack?.()
    untrack = null
    try { current.dispose() }
    catch (error) {
      artError ??= String(error?.message ?? error)
      artStatus = 'error'
    }
  }
  function artFailed(error) {
    artError = String(error?.message ?? error)
    artStatus = 'error'
    releaseArt()
    changed()
  }
  function discardArt() {
    loading?.abort()
    loading = null
    artStatus = loadArt ? 'pending' : 'disabled'
    artError = actionError = undefined
    releaseArt()
  }
  function showArt() {
    if (!loadArt || art || loading) return
    const attempt = new AbortController(), { signal } = attempt, requested = character
    loading = attempt
    artStatus = 'loading'
    artError = undefined
    Promise.resolve().then(() => {
      signal.throwIfAborted()
      return loadArt(requested, signal, changed)
    }).then(result => {
      if (!result?.group?.isObject3D || typeof result.update !== 'function' || typeof result.dispose !== 'function') {
        throw new TypeError('createResidentArt must return a Three.js group, update and dispose')
      }
      if (signal.aborted) { result.dispose(); return }
      art = result
      pace = art.pace ?? legacyPace
      art.resetMotion?.(state.distance)
      art.group.position.copy(position)
      art.group.visible = control
      world.add(art.group)
      untrack = trackShadow(art.group)
      artStatus = 'ready'
      changed()
    }).catch(error => {
      if (!signal.aborted) artFailed(error)
    }).finally(() => { if (loading === attempt) loading = null })
  }
  function setCharacter(next) {
    if (!loadArt || abort.signal.aborted) return false
    if (next?.id === character?.id && next?.manifest === character?.manifest && artStatus !== 'error' &&
        art?.group.userData.paint?.status !== 'error' && !actionError) return true
    character = next
    discardArt()
    actionRequest++
    clip = queuedClip = null
    updateAction(0)
    if (control) showArt()
    changed()
    return true
  }
  function setMode(mode, { follow = true, focus = follow } = {}) {
    if (abort.signal.aborted || (mode !== 'resident' && mode !== 'observe')) return false
    const next = mode === 'resident'
    if (next === control) return true
    control = next
    resetMotion()
    tracking = control && follow
    view.residentInput(control ? { tap: onTap, gesture: () => { tracking = false } } : null)
    if (tracking && focus) view.trackResident(position, true)
    if (control) showArt()
    else if (character) discardArt()
    if (art) art.group.visible = control
    changed()
    return true
  }

  function onKeyDown(event) {
    if (event.metaKey || event.ctrlKey || event.altKey || event.target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName)) return
    if (!control) return
    if (event.code === 'KeyH' && !event.repeat) {
      if (play('wave')) event.preventDefault()
    } else if (event.code === 'KeyF' && !event.repeat) {
      event.preventDefault()
      tracking = !tracking
      if (tracking) view.trackResident(position, true)
    } else if (movementKeys.has(event.code)) {
      event.preventDefault()
      keys.add(event.code)
      if (!event.code.startsWith('Shift')) {
        path = []
        intent.set(0, 0, 0)
        if (!event.repeat) tracking = true
      }
    }
  }
  window.addEventListener('keydown', onKeyDown, { signal: abort.signal })
  window.addEventListener('keyup', e => keys.delete(e.code), { signal: abort.signal })
  window.addEventListener('blur', () => { keys.clear(); intent.set(0, 0, 0) }, { signal: abort.signal })

  const key = (a,b) => Number(keys.has(a) || keys.has(b))
  function motion(dt) {
    const before = pose
    const waypoint = path[0]
    if (waypoint) {
      const remaining = Math.hypot(waypoint.x - pose.x, waypoint.z - pose.z)
      const maximum = running ? pace.run : pace.walk
      const previous = velocity.length()
      const target = path.length === 1 ? Math.min(maximum, Math.sqrt(2 * braking * remaining)) : maximum
      if (character && target < maximum && target <= previous) state.stopping = true
      const speed = Math.max(0, previous + MathUtils.clamp(target - previous, -braking * dt, acceleration * dt))
      const length = Math.min(remaining, speed * dt), t = remaining > 0 ? length / remaining : 1
      const x = MathUtils.lerp(pose.x, waypoint.x, t), z = MathUtils.lerp(pose.z, waypoint.z, t)
      const next = nav.advance(pose, x, z, t >= .999999 ? waypoint : null)
      if (next) {
        pose = next
        velocity.set((pose.x - before.x) / dt, 0, (pose.z - before.z) / dt)
        if (t >= .999999) {
          path.shift()
          if (!path.length) velocity.set(0, 0, 0)
        }
      } else {
        path = []
        velocity.set(0, 0, 0)
      }
    } else {
      const lateral = key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft')
      const onward = key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown')
      const keyboard = lateral || onward
      desired.copy(keyboard ? right : intent)
      if (keyboard) desired.multiplyScalar(lateral).addScaledVector(forward, onward)
      const maximum = (keyboard ? key('ShiftLeft', 'ShiftRight') : running) ? pace.run : pace.walk
      if (desired.lengthSq() > 1) desired.normalize()
      desired.multiplyScalar(maximum)
      const change = desired.sub(velocity), cap = (keyboard || intent.lengthSq() ? acceleration : braking) * dt
      if (change.lengthSq() > cap * cap) change.setLength(cap)
      velocity.add(change)
      const dx = velocity.x * dt, dz = velocity.z * dt
      if (dx || dz) {
        const next = nav.advance(pose, pose.x + dx, pose.z + dz) ||
          (Math.abs(dx) >= Math.abs(dz)
            ? (dx && nav.advance(pose, pose.x + dx, pose.z)) || (dz && nav.advance(pose, pose.x, pose.z + dz))
            : (dz && nav.advance(pose, pose.x, pose.z + dz)) || (dx && nav.advance(pose, pose.x + dx, pose.z)))
        if (next) pose = next
        velocity.set((pose.x - before.x) / dt, 0, (pose.z - before.z) / dt)
      }
    }
    const distance = Math.hypot(pose.x - before.x, pose.z - before.z)
    if (distance > .000001) {
      state.distance += distance
      const target = Math.atan2(pose.x - before.x, pose.z - before.z)
      heading += MathUtils.clamp(turn(heading, target), -dt * 13.5, dt * 13.5)
      state.facingX = Math.sin(heading)
      state.facingZ = Math.cos(heading)
    }
    return distance
  }

  return {
    setMode, setCharacter,
    follow(enabled = true) {
      if (!control) return false
      tracking = Boolean(enabled)
      if (tracking) view.trackResident(position, true)
      return tracking
    },
    moveTo(x, z, options) { return travel(goalAt(x, z, options), options) },
    go(name, options) {
      const point = nav.destinations[name]
      return point ? travel(nav.nearby(point.x, point.z, .8, options), options) : false
    },
    steer(x, z, { run = false, follow = tracking } = {}) {
      if (!control || !Number.isFinite(x) || !Number.isFinite(z)) return false
      intent.set(x, 0, z).clampLength(0, 1)
      path = []
      running = Boolean(run)
      tracking = Boolean(follow)
      return true
    },
    play, stop,
    actions: () => Object.fromEntries(Object.entries(art?.actions ?? {}).map(([name, v]) => [name, { duration: v.duration, loop: v.loop }])),
    face(x, z) {
      const length = Math.hypot(x, z)
      if (!control || !Number.isFinite(length) || length < .000001 || state.speed > .045 || hasWalkInput()) return false
      heading = Math.atan2(x, z)
      state.facingX = x / length
      state.facingZ = z / length
      return true
    },
    place(x, z, options) {
      const target = goalAt(x, z, options)
      if (!target) return false
      resetMotion()
      pose = target
      position.set(target.x, target.y, target.z)
      state.ground = floorInfo(pose)
      changed()
      return true
    },
    probe(x, z, options) { return placeInfo(goalAt(x, z, options)) },
    route(from, to) {
      const first = goalAt(from.x, from.z, from)
      const last = goalAt(to.x, to.z, to)
      return nav.route(first, last)?.map(placeInfo) ?? null
    },
    destinations() {
      return Object.fromEntries(Object.entries(nav.destinations).map(([name, p]) => [name, placeInfo(nav.nearby(p.x, p.z, .8))]))
    },
    read() {
      const { env, position: foot, ground, stopping, floorNormal, ...moving } = state
      return { pace: { ...pace }, mode: control ? 'resident' : 'observe', following: tracking, ...moving,
        position: foot.toArray(), ground: { ...ground }, path: path.map(placeInfo), art: artStatus, artError,
        ...(character && { character: character.id, coverage: art?.coverage ?? {}, actionError }),
        visible: Boolean(art?.group.visible && (art.visible ?? true)), paint: art?.group.userData.paint ?? null,
        radius: residentRadius, survey: nav.measure }
    },
    get room() { return control ? pose.hint.room : null },
    advance(dt) {
      if (!control) return
      if (dt > 0) {
        const pieces = Math.ceil(dt / .036), h = dt / pieces
        let length = 0
        state.stopping = false
        for (let i = 0; i < pieces; i++) length += motion(h)
        if (character) {
          const walking = hasWalkInput()
          state.stopping ||= !walking
          if (walking) actionRequest++
        }
        state.speed = length / dt
        updateAction(dt)
        position.set(pose.x, pose.y, pose.z)
        const { id, kind, layer, room } = pose.hint
        Object.assign(state.ground, { id, kind, layer, room, y: pose.y })
      }
      if (tracking) view.trackResident(position)
    },
    render(dt, env) {
      if (!control || !art) return
      if (pose !== lastFloor) {
        nav.floorNormal(pose, state.floorNormal)
        lastFloor = pose
      }
      state.env = env
      art.group.position.copy(position)
      try { art.update(dt, state) }
      catch (error) { artFailed(error) }
    },
    dispose() {
      abort.abort()
      view.residentInput(null)
      discardArt()
    },
  }
}
