import { Data3DTexture, LinearFilter, Material, RepeatWrapping, Scene, type BufferGeometry, type Object3D } from "three";

export const glslNoise = `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + 1.0), f.x), f.y);
}
float fbm(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  mat2 rotation = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    value += amplitude * noise2(p);
    p = rotation * p * 2.03 + 13.7;
    amplitude *= 0.5;
  }
  return value;
}
`;

let sharedNoiseVolume: Data3DTexture | null = null;

function createNoiseVolume() {
  const N = 64;
  const P = 16;
  let state = 20261226;
  const rand = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const lattices = Array.from({ length: 4 }, () => {
    const arr = new Float32Array(P * P * P);
    for (let i = 0; i < arr.length; i += 1) arr[i] = rand();
    return arr;
  });
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const sample = (l: Float32Array, x: number, y: number, z: number) => {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const fx = fade(x - ix), fy = fade(y - iy), fz = fade(z - iz);
    const wx = ((ix % P) + P) % P, wy = ((iy % P) + P) % P, wz = ((iz % P) + P) % P;
    const x0 = wx, x1 = (wx + 1) % P, y0 = wy, y1 = (wy + 1) % P, z0 = wz, z1 = (wz + 1) % P, s = P * P;
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    return lerp(
      lerp(lerp(l[z0 * s + y0 * P + x0], l[z0 * s + y0 * P + x1], fx), lerp(l[z0 * s + y1 * P + x0], l[z0 * s + y1 * P + x1], fx), fy),
      lerp(lerp(l[z1 * s + y0 * P + x0], l[z1 * s + y0 * P + x1], fx), lerp(l[z1 * s + y1 * P + x0], l[z1 * s + y1 * P + x1], fx), fy),
      fz,
    );
  };
  const data = new Uint8Array(N * N * N * 4);
  for (let z = 0; z < N; z += 1) {
    for (let y = 0; y < N; y += 1) {
      for (let x = 0; x < N; x += 1) {
        const idx = ((z * N + y) * N + x) * 4;
        for (let c = 0; c < 4; c += 1) {
          data[idx + c] = Math.round(sample(lattices[c], (x / N) * P, (y / N) * P, (z / N) * P) * 255);
        }
      }
    }
  }
  const tex = new Data3DTexture(data, N, N, N);
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = RepeatWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function getSharedNoiseVolume() {
  if (!sharedNoiseVolume) sharedNoiseVolume = createNoiseVolume();
  return sharedNoiseVolume;
}

export const skyNoiseGLSL = `
uniform sampler3D uNoise;
float sq(float x) { return x * x; }
float nR(vec3 q) { return texture(uNoise, q * 0.0625).r; }
`;

export function disposeScene(scene: Scene) {
  scene.traverse((object: Object3D) => {
    if ("geometry" in object) (object.geometry as BufferGeometry).dispose();
    if ("material" in object) {
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material: Material) => material.dispose());
    }
  });
}
