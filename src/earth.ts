import * as THREE from 'three'

const vertexShader = /* glsl */ `
varying vec2 st;
varying vec3 viewNormal;
varying vec3 eye;
void main(){
  st = uv;
  vec4 p = modelViewMatrix * vec4(position, 1.);
  eye = -p.xyz;
  viewNormal = normalMatrix * normal;
  gl_Position = projectionMatrix * p;
}`

const air = /* glsl */ `
varying vec2 st;
varying vec3 viewNormal;
varying vec3 eye;
uniform float time;
uniform float activity;

// A thin, cool crescent on the moonlit limb. The two exponentials model
// a dense lower atmosphere and a much more diffuse outer scattering layer.
float exposureAt(vec3 n){
  float moon = max(0., dot(n.xy,vec2(-.58,.815)));
  return (.31 + .82 * pow(moon, 1.7) + .18 * activity) *
         (1. + .026 * sin(time * .47 + n.y * 8.));
}
vec3 atmosphere(float altitude, float outer, vec3 n) {
  float h = altitude * mix(1.,1.65,outer);
  vec3 c = vec3(.55,.79,.86)*exp(-h * 470.)
         + vec3(.114,.276,.505)*exp(-h * 86.)
         + vec3(.045,.133,.255)*exp(-h * 17.);
  return c * exposureAt(n);
}
// Interleaved gradient noise avoids quantized rings in the faint blue falloff.
float dither(){
  return (fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711,.005838)))) - .5) / 255.;
}`

const surface =
  air +
  /* glsl */ `
uniform sampler2D night;
uniform sampler2D relief;
uniform float stepSize;

float radiance(vec3 s) {
  // Separate warm VIIRS emission from cool terrain even on snow and deserts.
  return max(0., s.r - .66*s.b - .010);
}

void main() {
  vec3 n = normalize(viewNormal);
  float facing = clamp(dot(n,normalize(eye)),0.,1.);
  vec3 map = texture2D(night, st, -.57).rgb;
  vec3 terrain = texture2D(relief, st).rgb;
  float land = smoothstep(.15,.83,terrain.g);
  float slope = terrain.r - texture2D(relief, st + vec2(stepSize,-stepSize*1.45)).r;
  float moon = smoothstep(-.64,1., dot(n,vec3(-.58,.815,.12)));
  float shine = pow(max(0.,dot(n,vec3(-.68,.46,.57))),13.);
  float albedo = clamp(.46 + .92 * min(map.b,.31) + 4.1*slope, .25, 1.35);
  vec3 ocean = vec3(.013,.027,.053) + vec3(.038,.091,.159)*shine;
  vec3 ground = vec3(.077,.14,.21)*albedo;
  vec3 color = mix(ocean,ground,land) * (.81 + .74*moon);

  // Drift the cloud layer separately, with gentler movement near the poles.
  float drift = time * .00014;
  vec2 wind = vec2(drift + .0007*sin(st.y*34.+drift*65.),0.);
  float clouds = texture2D(relief, st + wind, -.45).b;
  float wisps = pow(max(0.,clouds-.038),1.25);
  color += wisps * vec3(.142,.178,.23) * (.65+moon);

  // Sample progressively coarser emission mip levels to spread light into
  // adjacent regions without blurring the bright centers or the interface.
  float core = radiance(map);
  float halo = radiance(texture2D(night,st,1.4).rgb);
  float mist = radiance(texture2D(night,st,3.3).rgb);
  vec3 glow = vec3(1.,.48,.12)*(2.1*halo + 2.18*mist);
  vec3 lights = vec3(1.,.665,.25)*(2.78*pow(core, .8)) + vec3(.03,.13,.215)*core*core*2.;
  color += (glow + lights) * (1.-.28*wisps) * smoothstep(.025,.36,facing);
  color += atmosphere(facing*facing*.5,0.,n);
  gl_FragColor = vec4(color + dither(),1.);
}`

const halo =
  air +
  /* glsl */ `
uniform float radius;
void main(){
  vec3 n = normalize(viewNormal);
  // Distance from the planet center to the camera ray, in Earth radii.
  float h = max(0., radius * length(cross(n,normalize(eye))) - 1.);
  vec3 color = atmosphere(h,1.,n) * (1. - smoothstep(.095,.16,h));
  gl_FragColor = vec4(color + dither(),0.);
}`

async function loadMaps(small: boolean) {
  const loader = new THREE.TextureLoader()
  // WebP first: about 0.7 MB for the pair instead of 5 MB of JPEG.
  // The JPEGs stay as a fallback for old browsers.
  const load = (name: string) =>
    loader
      .loadAsync(`/textures/${name}.webp`)
      .catch(() => loader.loadAsync(`/textures/${name}.jpg`))
  const maps = await Promise.all([
    load(small ? 'black-marble-small' : 'black-marble'),
    load('relief-clouds-small'),
  ])
  for (const map of maps) {
    map.wrapS = THREE.RepeatWrapping
    // Both images contain data channels. The shader emits display-referred RGB.
    map.colorSpace = THREE.NoColorSpace
  }
  return maps
}

export async function createEarth(group: THREE.Group, maxTextureSize = 8192) {
  const small =
    maxTextureSize < 8192 ||
    matchMedia('(pointer: coarse)').matches ||
    Math.min(innerWidth, innerHeight) < 530
  const [night, relief] = await loadMaps(small).catch((reason) => {
    if (small) throw reason
    return loadMaps(true)
  })
  const uniforms = {
    night: { value: night },
    relief: { value: relief },
    stepSize: { value: 1 / relief.image.width },
    time: { value: 0 },
    activity: { value: 0 },
    radius: { value: 1.16 },
  }
  const geometry = new THREE.SphereGeometry(1, small ? 144 : 224, small ? 96 : 144)
  const earth = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader: surface,
    }),
  )
  const sky = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader: halo,
      side: THREE.BackSide,
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  sky.scale.setScalar(uniforms.radius.value)
  sky.renderOrder = -1
  group.add(earth, sky)
  return {
    update(timeSeconds: number, intensity: number) {
      uniforms.time.value = timeSeconds
      uniforms.activity.value = THREE.MathUtils.clamp(intensity, 0, 1)
    },
    dispose() {
      group.remove(earth, sky)
      geometry.dispose()
      night.dispose()
      relief.dispose()
      sky.material.dispose()
      earth.material.dispose()
    },
  }
}
