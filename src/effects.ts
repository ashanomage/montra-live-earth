import * as THREE from 'three'
import type { Activity } from './types'

// These are presentation thresholds. A HYPE threshold is used independently
// when no USD quote is available. No exchange rate is inferred.
export function level(event: Activity) {
  if (event.kind === 'launch') return 'launch'
  if (event.kind !== 'buy' && event.kind !== 'sell') return 'regular'
  const ratio = event.usd != null ? event.usd / 1000 : (event.hype ?? 0) / 25
  return ratio >= 10 ? 'whale' : ratio >= 1 ? 'large' : 'regular'
}

// Each instance contains a ribbon, three light sprites and a fan of sparks.
// Extrusion is done after projection to keep line weights consistent at zoom.
const vertexShader = /* glsl */ `
attribute vec3 originPoint, arcBend, destination, hue;
attribute vec4 timing;
uniform vec2 screenSize;
varying vec2 st;
varying float part, gain, arrival, force, launch;
varying vec3 pulse;

vec3 path(float t) {
  vec3 p = mix(mix(originPoint,arcBend,t),mix(arcBend,destination,t),t);
  float altitude = (.065 + .065*force)*min(1.,distance(originPoint,destination)*1.4);
  return normalize(p) * (1.003 + 4.*t*(1.-t)*altitude);
}
vec4 clip(vec3 p) {
  return projectionMatrix * modelViewMatrix * vec4(p,1.);
}
float hash(float i) { return fract(sin(i*42.59)*3124.235); }

void main() {
  float age = timing.x;
  float duration = timing.y;
  force = timing.z;
  launch = timing.w;
  pulse = hue;
  arrival = age-duration;
  part = position.z;
  st = position.xy;
  float t = clamp(age/duration,0.,1.);
  float head = t*(1.23-.23*t);
  float endTime = 9.5+force*2.2;
  gain = smoothstep(0.,.13,age)*(1.-smoothstep(1.35,endTime,arrival));
  gain *= 1.-.54*smoothstep(1.5,5.,arrival);

  if (part < .5) {
    // Estimate the screen tangent just before and after this point.
    vec4 p = clip(path(st.x));
    vec4 a = clip(path(max(0.,st.x-.003)));
    vec4 b = clip(path(min(1.,st.x+.003)));
    vec2 tangent = (b.xy/b.w-a.xy/a.w)*screenSize;
    vec2 normal = vec2(-tangent.y,tangent.x)/max(length(tangent),.0001);
    p.xy += normal*st.y*(5.8+force*3.6)*2.*p.w/screenSize;
    st.x = head-st.x;
    gl_Position = p;
    return;
  }

  vec4 point = clip(path(1.));
  vec2 offset = vec2(0.);
  float radius = 1.;
  if (part < 1.5) {
    point = clip(path(0.));
    radius = 13.+force*6.;
    gain *= .76-.38*t;
  } else if (part < 2.5) {
    point = clip(path(head));
    radius = 21.+force*14.;
    gain *= 1.-smoothstep(-.05,.24,arrival);
  } else if (part < 3.5) {
    radius = 32.+force*41.+launch*26.;
    gain *= smoothstep(-.06,.08,arrival);
  } else {
    float i = part-4.;
    float seed = i + 10.*destination.x;
    float u = (arrival - .14*hash(seed+7.))/(.46+hash(seed)*.67+force*.54);
    if (i >= 6.+force*26. || u <= 0. || u >= 1.) {
      gl_Position = vec4(2.,2.,2.,1.);
      return;
    }
    float angle = i*2.39996+destination.y;
    offset = vec2(cos(angle),sin(angle))*(13.+force*53.)*
             (.45+.6*hash(seed-4.))*(1.-pow(1.-u,3.));
    radius = (2.2+1.5*hash(seed+9.))*(1.-.45*u);
    gain *= pow(1.-u,1.4);
  }
  point.xy += (offset+radius*st)*2.*point.w/screenSize;
  gl_Position = point;
}`

const fragmentShader = /* glsl */ `
varying vec2 st;
varying float part, gain, arrival, force, launch;
varying vec3 pulse;
const vec3 amber = vec3(1.,.48,.095);
const vec3 gold = vec3(1.,.77,.385);
const vec3 whiteGold = vec3(1.,.91,.69);

float ring(float r, float u) {
  float phase = clamp(u,0.,1.);
  float d = (r-.065-.84*(1.-pow(1.-phase,3.)))/max(fwidth(r),.009);
  return (exp(-1.1*d*d)+.23*exp(-.05*d*d)) *
    smoothstep(0.,.075,phase)*pow(1.-phase,1.45);
}
void main() {
  if (gain <= .001) discard;
  vec3 c;
  if (part < .5) {
    float d = st.y*st.y;
    float tip = smoothstep(-.009,.003,st.x);
    float streak = exp(-max(0.,st.x)*7.)*(1.-smoothstep(0.,.6,arrival));
    c = (gold*exp(-82.*d) + amber*.34*exp(-13.*d) + amber*.093*exp(-3.6*d))
      * (.63+.42*force+streak*1.6) * tip;
  } else {
    float r = length(st);
    float s = r*r;
    if (part < 2.5) {
      c = whiteGold*1.65*exp(-115.*s)+gold*.82*exp(-29.*s)+amber*.33*exp(-5.*s);
      if (part > 1.5) c += gold*.57*exp(-abs(st.y)*44.-abs(st.x)*3.);
    } else if (part < 3.5) {
      float u = arrival/(1.25+.8*force);
      float wave = ring(r,u);
      if (force > .64) wave += .78*ring(r,u-.17);
      if (force > .88) wave += .53*ring(r,u-.34);
      float flash = 1.-smoothstep(.02,1.4,arrival);
      vec3 tint = mix(pulse,gold,smoothstep(.6,1.8,arrival));
      c = tint*(1.24*exp(-260.*s)+.42*exp(-64.*s)) +
          (force > .88 ? gold : pulse)*wave*1.2 +
          (amber+ .34*pulse)*flash*(.68*exp(-30.*s)+.19*exp(-4.*s));
      if (launch > .5) {
        c += gold * exp(-abs(st.x)*63.)*smoothstep(-.04,.02,st.y)
             *(1.-smoothstep(.04,.97,st.y))*(1.-smoothstep(1.,3.,arrival));
      }
    } else {
      c = whiteGold*exp(-8.*s)+amber*.45*exp(-3.*s);
    }
    c *= 1.-smoothstep(.85,1.,r);
  }
  gl_FragColor = vec4(c*gain,0.);
}`

type Flight = {
  event: Activity
  start: THREE.Vector3
  end: THREE.Vector3
  bend: THREE.Vector3
  hue: number[]
  age: number
  duration: number
  strength: number
}
type Label = { event: Activity; x: number; y: number; opacity: number }
const { clamp, smoothstep } = THREE.MathUtils

export function createEffects(group: THREE.Group) {
  const compact = matchMedia('(pointer: coarse)').matches || navigator.hardwareConcurrency <= 4
  const limit = compact ? 14 : 32
  const geometry = new THREE.InstancedBufferGeometry()
  const vertices: number[] = []
  const indices: number[] = []
  function quad(x: number, right: number, id: number) {
    const i = vertices.length / 3
    vertices.push(x, -1, id, x, 1, id, right, -1, id, right, 1, id)
    indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3)
  }
  const steps = compact ? 48 : 80
  for (let i = 0; i < steps; i++) quad(i / steps, (i + 1) / steps, 0)
  for (let i = 1; i <= 3 + (compact ? 16 : 32); i++) quad(-1, 1, i)
  geometry.setIndex(indices)
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  function attribute(key: string, size = 3) {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(limit * size), size)
    a.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute(key, a)
    return a
  }
  const startAttr = attribute('originPoint'),
    endAttr = attribute('destination')
  const bendAttr = attribute('arcBend'),
    hueAttr = attribute('hue'),
    timing = attribute('timing', 4)
  const screenSize = new THREE.Vector2()
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { screenSize: { value: screenSize } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  })
  material.forceSinglePass = true
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  mesh.visible = false
  group.add(mesh)

  let intensity = 0
  const flights: Flight[] = []
  function emit(event: Activity, camera: THREE.Camera, ageSeconds = 0, chainWallet = false) {
    // Hash a record identifier into an abstract composition on the visible
    // hemisphere. No wallet or location information is used for the route.
    let seed = 2166136261
    for (const ch of event.id) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619)
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    const eye = group.worldToLocal(camera.getWorldPosition(new THREE.Vector3()))
    const d = eye.length()
    const forward = eye.normalize()
    const right = new THREE.Vector3(1, 0, 0)
      .transformDirection(camera.matrixWorld)
      .transformDirection(group.matrixWorld.clone().invert())
    const up = forward.clone().cross(right)
    const tangentDistance = Math.sqrt(Math.max(0.001, d * d - 1))
    const projection = camera.projectionMatrix.elements
    const scale = Math.min(1, tangentDistance / Math.max(projection[0], projection[5]))
    function point(angle: number, radius: number) {
      const q = (radius * scale) / tangentDistance
      const theta = Math.asin(clamp((q * d) / Math.hypot(1, q), 0, 1)) - Math.atan(q)
      return forward
        .clone()
        .multiplyScalar(Math.cos(theta))
        .addScaledVector(right, Math.sin(theta) * Math.cos(angle))
        .addScaledVector(up, Math.sin(theta) * Math.sin(angle))
    }
    const previous = flights.at(-1)
    const angle = random() * Math.PI * 2
    const start =
      chainWallet &&
      previous &&
      previous.event.wallet === event.wallet &&
      previous.event.time <= event.time &&
      previous.end.dot(forward) > 1 / d
        ? previous.end.clone()
        : point(angle, 0.52 + random() * 0.445)
    let end = point(angle + 1.7 + random() * 2.9, 0.33 + random() * 0.53)
    // Spread landing sites for bursts and for the opening backfill.
    for (let i = 0; i < 6; i++) {
      if (
        start.distanceTo(end) > (0.52 * scale) / d &&
        !flights.some((f) => f.end.distanceTo(end) < (0.43 * scale) / d)
      )
        break
      end = point(random() * Math.PI * 2, 0.35 + random() * 0.5)
    }
    const normal = start.clone().cross(end).normalize()
    const bend = start
      .clone()
      .lerp(end, 0.5)
      .normalize()
      .addScaledVector(normal, (random() < 0.5 ? -1 : 1) * start.distanceTo(end) * (0.17 + 0.19 * random()))
    const rank = level(event)
    const size = Math.log10(1 + Math.max(0, event.usd ?? event.hype ?? 0))
    const strength =
      rank === 'launch' || rank === 'whale'
        ? 1
        : rank === 'large'
          ? 0.75
          : event.kind === 'milestone'
            ? 0.67
            : clamp(0.08 + size * 0.16, 0.08, 0.59)
    const hue =
      event.kind === 'buy' ? [0.14, 1, 0.63] : event.kind === 'sell' ? [1, 0.22, 0.19] : [1, 0.72, 0.3]
    if (flights.length >= limit) flights.shift()
    flights.push({
      event,
      start,
      end,
      bend,
      hue,
      strength,
      age: ageSeconds,
      duration: 2.12 - strength * 0.89,
    })
  }

  const eye = new THREE.Vector3(),
    projected = new THREE.Vector3()
  function update(dt: number, camera: THREE.Camera, w: number, h: number) {
    screenSize.set(w, h)
    const labels: Label[] = []
    group.worldToLocal(camera.getWorldPosition(eye))
    let energy = 0
    for (let i = flights.length - 1; i >= 0; i--) {
      const f = flights[i]
      f.age += dt
      const arrival = f.age - f.duration
      if (arrival >= 9.5 + f.strength * 2.2) {
        flights.splice(i, 1)
        continue
      }
      energy += (0.1 + 0.28 * f.strength) * Math.exp(-Math.abs(arrival) * 0.65)
      const fade =
        smoothstep(arrival, -0.06, 0.25) * (1 - smoothstep(arrival, 1.36 + f.strength, 1.94 + f.strength))
      if (fade < 0.01 || f.end.dot(eye) < 1.012 || labels.length >= (w <= 760 ? 2 : 4)) continue
      projected.copy(f.end).applyMatrix4(group.matrixWorld).project(camera)
      const x = ((1 + projected.x) * w) / 2,
        y = ((1 - projected.y) * h) / 2
      if (x < 40 || x > w - 40 || y < 90 || y > h - 46) continue
      if (!labels.some((l) => Math.abs(l.x - x) < 205 && Math.abs(l.y - y) < 56)) {
        labels.push({ event: f.event, x, y, opacity: fade })
      }
    }
    flights.forEach((f, i) => {
      startAttr.setXYZ(i, f.start.x, f.start.y, f.start.z)
      endAttr.setXYZ(i, f.end.x, f.end.y, f.end.z)
      bendAttr.setXYZ(i, f.bend.x, f.bend.y, f.bend.z)
      hueAttr.setXYZ(i, f.hue[0], f.hue[1], f.hue[2])
      timing.setXYZW(i, f.age, f.duration, f.strength, f.event.kind === 'launch' ? 1 : 0)
    })
    geometry.instanceCount = flights.length
    mesh.visible = !!flights.length
    if (mesh.visible) {
      for (const a of [startAttr, endAttr, bendAttr, hueAttr, timing]) a.needsUpdate = true
    }
    intensity = THREE.MathUtils.damp(intensity, Math.min(1, energy), 3, dt)
    return { labels, intensity }
  }
  return {
    emit,
    update,
    clear() {
      flights.length = 0
      mesh.visible = false
      intensity = 0
    },
    dispose() {
      group.remove(mesh)
      geometry.dispose()
      material.dispose()
    },
  }
}
