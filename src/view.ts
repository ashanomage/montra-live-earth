import * as T from 'three'
import { createEarth } from './earth'
import { createEffects, level } from './effects'
import type { Activity } from './types'

const world = document.querySelector('main')!,
  labels = document.querySelector('#labels')!
const clamp = T.MathUtils.clamp
function stars() {
  const c = document.querySelector('canvas')!,
    g = c.getContext('2d')!
  const w = (c.width = innerWidth * 1.5),
    h = (c.height = innerHeight * 1.5)
  let seed = 832
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  g.clearRect(0, 0, w, h)
  for (let i = 0; i < (w * h) / 970; i++) {
    const x = w * rnd(),
      y = h * rnd(),
      r = rnd() ** 5,
      a = 0.09 + rnd() ** 2 * 0.65
    g.fillStyle = rnd() < 0.8 ? 'rgba(200,221,255,' + a + ')' : 'rgba(255,225,181,' + a + ')'
    g.beginPath()
    g.arc(x, y, 0.35 + 0.94 * r, 0, 7)
    g.fill()
    if (r > 0.92) {
      g.globalAlpha = 0.12
      g.beginPath()
      g.arc(x, y, 3.3, 0, 7)
      g.fill()
      g.globalAlpha = 1
    }
  }
}
export function viewer(label: (a: Activity) => HTMLElement, ready: () => void) {
  stars()
  let chainWallet = false,
    rotate = true,
    cinema = false,
    focus = false,
    kick = 0,
    zoom = 1,
    scale = 0.82
  let lat = 0.58,
    lon = -Math.PI / 2 - 0.61,
    velocity = 0,
    suspend = 0,
    last = performance.now()
  const group = new T.Group(),
    scene = new T.Scene(),
    camera = new T.PerspectiveCamera(35, 1, 0.01, 50)
  group.rotation.set(lat, lon, -0.12, 'ZXY')
  scene.add(group)
  let fx: ReturnType<typeof createEffects> | undefined
  const tags = new Map<string, HTMLElement>()
  function clear() {
    fx?.clear()
    tags.clear()
    labels.replaceChildren()
  }
  function emit(a: Activity, age = 0) {
    if (!fx) return
    fx.emit(a, camera, age, chainWallet)
    if (level(a) !== 'regular' && !age) kick = level(a) === 'large' ? 0.018 : 0.045
  }
  const change = (r: number) => (zoom = clamp(zoom * r, 0.57, 3.4))
  const pointers = new Map<number, PointerEvent>()
  const dist = () => {
    const [a, b] = [...pointers.values()]
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
  }
  world.onpointerdown = (e) => {
    world.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, e)
    velocity = 0
  }
  world.onpointermove = (e) => {
    const old = pointers.get(e.pointerId)
    if (!old) return
    if (pointers.size === 2) {
      let d = dist()
      pointers.set(e.pointerId, e)
      if (d) change(dist() / d)
      return
    }
    const k = 2.75 / Math.min(innerWidth, innerHeight) / scale
    const dx = k * (e.clientX - old.clientX)
    lon += dx
    lat = clamp(lat + k * (e.clientY - old.clientY), -1.52, 1.52)
    velocity = clamp((dx * 600) / Math.max(10, e.timeStamp - old.timeStamp), -2, 2)
    suspend = performance.now() + 3000
    pointers.set(e.pointerId, e)
  }
  world.onlostpointercapture = (e) => pointers.delete(e.pointerId)
  world.onwheel = (e) => {
    e.preventDefault()
    change(Math.exp(-clamp(e.deltaY, -140, 140) * 0.0016))
  }
  world.ondblclick = () => change(1.35)
  function failed() {
    clear()
    world.className = 'fallback'
    world.textContent = '3D unavailable · Still view'
    document.querySelector('aside')!.hidden = true
    document.body.classList.add('loaded')
  }
  async function start() {
    const target = document.createElement('canvas')
    const context = target.getContext('webgl2', {
      alpha: true,
      antialias: false,
      powerPreference: 'high-performance',
    })
    if (!context) {
      failed()
      return
    }
    const renderer = new T.WebGLRenderer({
      canvas: target,
      context,
      alpha: true,
      antialias: false,
      powerPreference: 'high-performance',
    })
    const canvas = renderer.domElement
    canvas.addEventListener('webglcontextlost', failed)
    world.append(canvas)
    const earth = await createEarth(group, renderer.capabilities.maxTextureSize)
    fx = createEffects(group)
    let pixel = Math.min(
      devicePixelRatio,
      navigator.hardwareConcurrency <= 4 ? 1 : 1.6,
      Math.sqrt(2400000 / (innerWidth * innerHeight)),
    )
    function size() {
      stars()
      renderer.setPixelRatio(pixel)
      renderer.setSize(innerWidth, innerHeight)
      camera.aspect = innerWidth / innerHeight
      camera.updateProjectionMatrix()
    }
    size()
    window.addEventListener('resize', size)
    let slow = 0,
      elapsed = 0,
      first = true
    function frame(now: number) {
      if (world.className === 'fallback') return
      requestAnimationFrame(frame)
      if (document.hidden || now - last < 12) return
      let dt = Math.min(0.1, (now - last) / 1000)
      last = now
      elapsed += dt
      if (dt > 0.041) slow++
      else slow = Math.max(0, slow - 1)
      if (slow > 28 && pixel > 0.89) {
        pixel = Math.max(0.88, pixel * 0.8)
        size()
        slow = 0
      }
      const w = innerWidth,
        h = innerHeight,
        m = w <= 760 && h > w
      const orbit = cinema ? 1 : 0
      if (!pointers.size) {
        if ((rotate || cinema) && now > suspend) lon += dt * (cinema ? 0.047 : 0.009)
        lon += velocity * dt
        velocity *= Math.exp(-dt * 5)
      }
      group.rotation.y = T.MathUtils.damp(group.rotation.y, lon, 18, dt)
      group.rotation.x = T.MathUtils.damp(
        group.rotation.x,
        lat + orbit * 0.18 * Math.sin(elapsed * 0.125),
        16,
        dt,
      )
      const target = zoom * (cinema ? 1.08 + 0.07 * Math.sin(elapsed * 0.2) : focus ? 1.04 : 1) + kick
      kick *= Math.exp(-dt * 1.6)
      scale = T.MathUtils.damp(scale, target, 3.7, dt)
      const diameter = Math.min(h * (m ? 0.6 : 0.837), w * (m ? 1.06 : 0.76)) * scale
      camera.position.z = Math.hypot(1, h / diameter / Math.tan((camera.fov * Math.PI) / 360))
      const offset = cinema ? 0 : m ? 0 : Math.min(0.05, Math.max(0, 0.36 - (w / h) * 0.16))
      const offY = m && !cinema ? (document.body.classList.contains('exploring') ? -0.165 : -0.095) : 0
      camera.setViewOffset(w, h, -w * offset, -h * offY, w, h)
      camera.updateMatrixWorld()
      group.updateMatrixWorld()
      const result = fx!.update(dt, camera, w, h)
      const positions: { x: number; y: number; r: number }[] = []
      const used = new Set<string>()
      for (const a of result.labels) {
        if (used.size >= (m ? 2 : 5)) break
        let tag = tags.get(a.event.id)
        if (!tag) {
          tag = label(a.event)
          tags.set(a.event.id, tag)
          labels.append(tag)
        }
        const r = tag.offsetWidth / 2 + 10
        const x = clamp(a.x, r, w - r),
          y = clamp(a.y - 18, m ? 145 : 122, h - 35)
        if (positions.some((p) => Math.abs(p.x - x) < p.r + r && Math.abs(p.y - y) < 50)) continue
        positions.push({ x, y, r })
        used.add(a.event.id)
        tag.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-100%)'
        tag.style.opacity = String(a.opacity)
      }
      tags.forEach((tag, id) => {
        if (!used.has(id)) {
          tag.remove()
          tags.delete(id)
        }
      })
      earth.update(elapsed, result.intensity)
      renderer.render(scene, camera)
      if (first) {
        first = false
        document.body.classList.add('loaded')
        ready()
      }
    }
    requestAnimationFrame(frame)
  }
  start().catch((e) => {
    console.error(e)
    failed()
  })
  return {
    emit,
    clear,
    change,
    reset() {
      lat = 0.58
      lon = -Math.PI / 2 - 0.61
      group.rotation.y = Math.atan2(Math.sin(group.rotation.y), Math.cos(group.rotation.y))
      zoom = 1
      velocity = 0
    },
    rotate() {
      return (rotate = !rotate)
    },
    cinema(on: boolean) {
      cinema = on
    },
    focus(on: boolean, wallet = false) {
      chainWallet = wallet
      focus = on
      zoom = 1
    },
  }
}
