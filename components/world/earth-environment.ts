import { BackSide, BufferGeometry, Data3DTexture, DataUtils, Float32BufferAttribute, HalfFloatType, LinearFilter, Mesh, RGBAFormat, ShaderMaterial, SphereGeometry, Vector2, Vector3, type Scene } from "three";
import { glslNoise } from "./utils";

const LUT_SIZE = 64;
const LUT_MAX = 0.975;

function srgbToLinearChannel(c: number) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

const invAcesRoot = (v: number) => {
  const A = v * 0.983729 - 1, B = v * 0.432951 - 0.0245786, C = v * 0.238081 + 0.000090537;
  return (-B - Math.sqrt(Math.max(B * B - 4 * A * C, 0))) / (2 * A);
};

let animeLut: Data3DTexture | null = null;
export function getAnimeLut() {
  if (animeLut) return animeLut;
  const N = LUT_SIZE;
  const lin = new Float64Array(N);
  for (let i = 0; i < N; i += 1) lin[i] = srgbToLinearChannel((i / (N - 1)) * LUT_MAX);
  const data = new Uint16Array(N * N * N * 4);
  const scale = 0.6 / 1.05;
  let idx = 0;
  for (let z = 0; z < N; z += 1) {
    const b = lin[z];
    for (let y = 0; y < N; y += 1) {
      const g = lin[y];
      for (let x = 0; x < N; x += 1) {
        const r = lin[x];
        const rr = 0.64303825 * r + 0.31118675 * g + 0.04577546 * b;
        const rg = 0.05926869 * r + 0.93143649 * g + 0.06392902 * b;
        const rb = 0.0059619 * r + 0.00929492 * g + 0.93011838 * b;
        const xr = invAcesRoot(rr), xg = invAcesRoot(rg), xb = invAcesRoot(rb);
        data[idx] = DataUtils.toHalfFloat(Math.max((1.76474097 * xr - 0.67577768 * xg - 0.08896329 * xb) * scale, 0));
        data[idx + 1] = DataUtils.toHalfFloat(Math.max((-0.14702785 * xr + 1.16025151 * xg - 0.01322366 * xb) * scale, 0));
        data[idx + 2] = DataUtils.toHalfFloat(Math.max((-0.03633683 * xr - 0.16243644 * xg + 1.19877327 * xb) * scale, 0));
        data[idx + 3] = DataUtils.toHalfFloat(1);
        idx += 4;
      }
    }
  }
  const tex = new Data3DTexture(data, N, N, N);
  tex.format = RGBAFormat;
  tex.type = HalfFloatType;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  animeLut = tex;
  return tex;
}

export function glslHex(hex: string): string {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return `vec3(${r.toFixed(5)}, ${g.toFixed(5)}, ${b.toFixed(5)})`;
}

export const shoreZValue = (x: number) =>
  -0.5 + x * 0.28 + x * x * 0.012 + Math.sin(x * 0.45) * 0.2 + Math.sin(x * 1.1) * 0.05;

export function bedHeightValue(x: number, z: number) {
  const d = z - shoreZValue(x);
  const t = Math.min(Math.max((d + 1.5) / 3, 0), 1);
  const bermT = Math.min(Math.max((d - 3.0) / 15, 0), 1);
  const slope = 0.085 + (0.05 - 0.085) * t * t * (3 - 2 * t);
  return -0.04 + d * slope + Math.sin(x * 0.17 + z * 0.11) * 0.05 * bermT * bermT * (3 - 2 * bermT);
}

export function waveHeightValue(x: number, z: number, time: number) {
  const t = Math.min(Math.max((shoreZValue(x) - z + 0.2) / 3.2, 0), 1);
  return (
    Math.sin(x * 0.21 + z * 0.48 + time * 1.05) * 0.13 +
    Math.sin(-x * 0.33 + z * 0.39 + time * 1.42) * 0.085 +
    Math.sin(x * 0.52 - z * 0.31 + time * 1.85) * 0.05
  ) * t * t * (3 - 2 * t);
}

function rgbToHsvJs(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d > 1e-6) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
  }
  return [h, max === 0 ? 0 : d / max, max];
}

function hsvToHexJs(h: number, s: number, v: number): string {
  const i = Math.floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const idx = ((i % 6) + 6) % 6;
  const rgb = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][idx];
  return "#" + rgb.map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("");
}

function hsvLerpHex(a: string, b: string, t: number) {
  const ca = parseInt(a.slice(1), 16), cb = parseInt(b.slice(1), 16);
  const ha = rgbToHsvJs(((ca >> 16) & 255) / 255, ((ca >> 8) & 255) / 255, (ca & 255) / 255);
  const hb = rgbToHsvJs(((cb >> 16) & 255) / 255, ((cb >> 8) & 255) / 255, (cb & 255) / 255);
  let dh = hb[0] - ha[0];
  if (dh > 0.5) dh -= 1;
  if (dh < -0.5) dh += 1;
  return hsvToHexJs((ha[0] + dh * t + 1) % 1, ha[1] + (hb[1] - ha[1]) * t, ha[2] + (hb[2] - ha[2]) * t);
}

function sampleHsvPalette(stops: string[], t: number) {
  const pos = Math.min(Math.max(t, 0), 1) * (stops.length - 1);
  const i = Math.min(Math.floor(pos), stops.length - 2);
  return hsvLerpHex(stops[i], stops[i + 1], pos - i);
}

const dayWaterStops = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => sampleHsvPalette(["#A8F0E4", "#5AD8CA", "#32B4CE", "#2B89C6"], t));

export function swashReachValue(x: number, time: number) {
  const runup = 1.2 + 0.55 * Math.sin(time * 0.72 + x * 0.06) + 0.25 * Math.sin(time * 0.45 - x * 0.11);
  const raw = (time * 0.18 + Math.sin(x * 0.05) * 0.25) % 1;
  const phase = raw < 0 ? raw + 1 : raw;
  return runup * (0.65 + 0.55 * Math.sin(phase * Math.PI * 2));
}

export type AnimeSharedUniforms = {
  uTime: { value: number };
  uNight: { value: number };
  uSunDir: { value: Vector3 };
  uMoonDir: { value: Vector3 };
  uCloudOffset: { value: Vector2 };
  uAnimeLut: { value: Data3DTexture };
};

export const animeCommonGLSL = `
${glslNoise}
uniform float uTime;
uniform float uNight;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec2 uCloudOffset;

float fbm3(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  mat2 rotation = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    value += amplitude * noise2(p);
    p = rotation * p * 2.03 + 13.7;
    amplitude *= 0.5;
  }
  return value;
}

float shoreZ(float x) {
  return -0.5 + x * 0.28 + x * x * 0.012 + sin(x * 0.45) * 0.2 + sin(x * 1.1) * 0.05;
}
float bedHeight(vec2 p) {
  float d = p.y - shoreZ(p.x);
  float slope = mix(0.085, 0.05, smoothstep(-1.5, 1.5, d));
  float berm = sin(p.x * 0.17 + p.y * 0.11) * 0.05 * smoothstep(3.0, 18.0, d);
  return -0.04 + d * slope + berm;
}
float waveHeightAt(vec2 p, float t) {
  float shoreDist = shoreZ(p.x) - p.y;
  float damp = smoothstep(-0.2, 3.0, shoreDist);
  float w = sin(p.x * 0.21 + p.y * 0.48 + t * 1.05) * 0.13
          + sin(-p.x * 0.33 + p.y * 0.39 + t * 1.42) * 0.085
          + sin(p.x * 0.52 - p.y * 0.31 + t * 1.85) * 0.05;
  return w * damp;
}



float cloudShadowAt(vec2 xz) {
  return smoothstep(0.46, 0.82, noise2(xz * 0.016 + uCloudOffset * 3.8));
}

float paperGrain(vec2 fragCoord) {
  return (hash21(fragCoord) - 0.5) * 0.016;
}
`;

export const animeOutputGLSL = `
uniform sampler3D uAnimeLut;
vec3 toScreen(vec3 srgbColor) {
  vec3 c = clamp(srgbColor, vec3(0.0), vec3(${LUT_MAX}));
  return texture(uAnimeLut, c * (${(LUT_SIZE - 1) / LUT_SIZE / LUT_MAX}) + ${0.5 / LUT_SIZE}).rgb;
}
`;

function createGrid(nx: number, nz: number, xHalf: number, xPower: number, zAt: (row: number) => number) {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row <= nz; row += 1) {
    const z = zAt(row);
    for (let col = 0; col <= nx; col += 1) {
      const u = (col / nx) * 2 - 1;
      positions.push(Math.sign(u) * Math.pow(Math.abs(u), xPower) * xHalf, 0, z);
    }
  }
  for (let row = 0; row < nz; row += 1) {
    for (let col = 0; col < nx; col += 1) {
      const a = row * (nx + 1) + col, b = a + 1, c = a + nx + 1;
      indices.push(a, b, c, b, c + 1, c);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

const skyGradientGLSL = `
vec3 skyGradientSrgb(vec3 direction) {
  vec3 dir = normalize(direction);
  float h = clamp(max(dir.y, 0.0) / 0.26, 0.0, 1.0);
  vec3 day = mix(${glslHex("#FFD8C2")}, ${glslHex("#E7DCEE")}, smoothstep(0.0, 0.28, h));
  day = mix(day, ${glslHex("#9BCEF4")}, smoothstep(0.2, 0.58, h));
  day = mix(day, ${glslHex("#3F92E4")}, smoothstep(0.55, 1.0, h));

  float sunCos = max(dot(dir, uSunDir), 0.0);
  day = mix(day, ${glslHex("#FFF0D4")}, pow(sunCos, 14.0) * 0.42);
  day = mix(day, ${glslHex("#FFF9EA")}, pow(sunCos, 90.0) * 0.32);

  vec3 night = mix(${glslHex("#46588F")}, ${glslHex("#25376B")}, smoothstep(0.0, 0.22, h));
  night = mix(night, ${glslHex("#131F4A")}, smoothstep(0.18, 0.58, h));
  night = mix(night, ${glslHex("#0A1230")}, smoothstep(0.52, 1.0, h));
  float mh = (h - 0.06) / 0.07;
  night = mix(night, ${glslHex("#6D5E92")}, exp(-mh * mh) * 0.18);
  return mix(day, night, uNight);
}
`;

const skyDetailGLSL = `
float cloudDensity(vec2 p, float warp) {
  float d = fbm(p * 1.12 + vec2(warp * 1.35, -warp * 0.95));
  return d * (0.8 + 0.38 * noise2(p * 0.38 + vec2(uTime * 0.0012, 0.0)));
}

vec3 dayClouds(vec3 dir, vec3 skyCol) {
  float y = max(dir.y, 0.0);
  vec2 uv = dir.xz / (y + 0.15) * 0.95;
  vec3 col = skyCol;

  float hb = (y - 0.028) / 0.026;
  float horizonBand = exp(-hb * hb);
  if (horizonBand > 0.002) {
    float farNoise = fbm(uv * 2.6 + vec2(uTime * 0.0025, 3.7) + uCloudOffset * 1.6);
    float farClouds = smoothstep(0.52, 0.59, farNoise) * horizonBand;
    col = mix(skyCol, mix(${glslHex("#E9BCC8")}, ${glslHex("#FFF0E0")}, smoothstep(0.54, 0.68, farNoise)), farClouds * 0.55);
  }

  vec2 cp = uv + uCloudOffset + vec2(uTime * 0.0007, uTime * 0.0003);
  float warp = fbm3(cp * 0.62);
  float d = cloudDensity(cp, warp);
  float aa = max(fwidth(d) * 1.1, 0.014);
  float horizonFade = smoothstep(0.006, 0.055, y);
  float leftClear = mix(1.0, 0.3, smoothstep(-0.12, -0.42, dir.x));
  float coverMul = horizonFade * leftClear * mix(1.0, 0.5, smoothstep(0.1, 0.23, y));
  if (coverMul < 0.001 || d < 0.505 - 2.8 * aa) return col;

  float cov = smoothstep(0.505 - aa, 0.505 + aa, d) * coverMul;
  vec2 sunUv = uSunDir.xz / (max(uSunDir.y, 0.03) + 0.15) * 0.95;
  vec2 toSun = normalize(sunUv - uv + vec2(0.001, 0.0));
  float dSun = cloudDensity(cp + toSun * 0.15, warp);
  float dUp = cloudDensity(cp + vec2(0.0, -0.14), warp);
  float lit = clamp((d - mix(dSun, dUp, 0.45)) * 8.5 + 0.42, 0.0, 1.0);
  lit = mix(lit, floor(lit * 3.0 + 0.5) / 3.0, 0.24);

  vec3 cloudCol = mix(${glslHex("#93B0E2")}, ${glslHex("#C2D6F4")}, smoothstep(0.12, 0.56, lit));
  cloudCol = mix(cloudCol, ${glslHex("#FFFDF8")}, smoothstep(0.52, 0.9, lit));
  float rim = smoothstep(0.505, 0.54, d) * (1.0 - smoothstep(0.55, 0.63, d)) * max(dot(normalize(vec3(dir.x, 0.0, dir.z)), -normalize(vec3(toSun.x, 0.0, -0.5))), 0.0);
  cloudCol = mix(cloudCol, ${glslHex("#FFDFC4")}, clamp(rim * 0.5 + pow(max(dot(dir, uSunDir), 0.0), 8.0) * 0.35, 0.0, 0.65));
  cloudCol = mix(cloudCol, ${glslHex("#F8D6CE")}, (1.0 - smoothstep(0.015, 0.1, y)) * 0.5);
  return mix(col, cloudCol, cov * 0.95);
}

float nightStarLayer(vec3 dir, float scale, float threshold) {
  vec3 p = dir * scale;
  vec3 id = floor(p);
  vec3 f = fract(p) - 0.5;
  float h = hash21(id.xy + id.z * 37.0);
  if (h < threshold) return 0.0;
  vec2 seed = id.xz + id.y * 11.0;
  vec2 off = (vec2(hash21(seed), hash21(seed + 34.17)) - 0.5) * 0.5;
  float d = length(f.xy - off);
  return smoothstep(0.11, 0.02, d) * (0.35 + ((h - threshold) / (1.0 - threshold)) * 1.3);
}

vec3 nightDetails(vec3 dir, vec3 skyCol) {
  vec3 col = skyCol;
  float mw = dot(dir, normalize(vec3(0.62, 0.46, 0.64))) / 0.24;
  float band = exp(-mw * mw) * smoothstep(0.02, 0.16, dir.y);
  if (band > 0.003) {
    float dust = fbm(dir.xz * 5.5 + dir.y * 4.0);
    col = mix(col, ${glslHex("#566BA8")}, band * smoothstep(0.35, 0.8, dust) * 0.28);
    col = mix(col, ${glslHex("#7C74A8")}, band * smoothstep(0.5, 0.85, dust) * 0.14);
  }

  float ny = max(dir.y, 0.0);
  float moonCos = max(dot(dir, uMoonDir), 0.0);
  vec2 nuv = dir.xz / (ny + 0.16) * 0.8;
  float nc = fbm3(nuv * 1.3 + uCloudOffset * 0.6 + vec2(uTime * 0.0009, 0.0));
  float nCloud = smoothstep(0.56, 0.78, nc) * smoothstep(0.03, 0.14, ny) * (1.0 - smoothstep(0.28, 0.5, ny));

  float horizonFade = smoothstep(0.015, 0.09, dir.y);
  if (horizonFade > 0.002) {
    float tw = 0.82 + 0.18 * sin(uTime * 1.7 + dir.x * 91.0 + dir.y * 57.0);
    float stars = (nightStarLayer(dir, 165.0, 0.955) + nightStarLayer(dir, 275.0, 0.974) * 0.7) * tw;
    col = mix(col, ${glslHex("#EAF4FF")}, clamp(stars, 0.0, 1.0) * horizonFade);
    col += ${glslHex("#CFE6FF")} * max(stars - 0.9, 0.0) * 0.45 * horizonFade;
  }

  if (nCloud > 0.002) {
    float moonProx = pow(moonCos, 16.0);
    vec3 nightCloudCol = mix(${glslHex("#16254B")}, ${glslHex("#B4D0FA")}, clamp(moonProx * 1.8 + 0.1, 0.0, 0.85));
    col = mix(col, nightCloudCol, nCloud * 0.44);
  }

  col = mix(col, ${glslHex("#9CC4FF")}, pow(moonCos, 140.0) * 0.34 + pow(moonCos, 24.0) * 0.11);
  float disc = smoothstep(0.99930, 0.99952, moonCos);
  if (disc > 0.001) {
    vec2 muv = (dir.xy - uMoonDir.xy) * 130.0;
    float mare = smoothstep(0.35, 0.72, fbm(muv * 1.35 + vec2(4.2, 1.3)));
    float limb = smoothstep(0.99930, 0.99988, moonCos);
    col = mix(col, mix(${glslHex("#FDF8EA")}, ${glslHex("#DCE1EE")}, mare * 0.55) * (0.9 + 0.1 * limb), disc);
  }
  return col;
}
`;

const waterThreadsGLSL = `
vec2 waveGradAt(vec2 p, float t) {
  float sd = shoreZ(p.x) - p.y;
  float u = clamp((sd + 0.2) / 3.2, 0.0, 1.0);
  float damp = u * u * (3.0 - 2.0 * u);
  float dDamp = 6.0 * u * (1.0 - u) / 3.2;
  float ph1 = p.x * 0.21 + p.y * 0.48 + t * 1.05;
  float ph2 = -p.x * 0.33 + p.y * 0.39 + t * 1.42;
  float ph3 = p.x * 0.52 - p.y * 0.31 + t * 1.85;
  float w = sin(ph1) * 0.13 + sin(ph2) * 0.085 + sin(ph3) * 0.05;
  vec2 dw = vec2(0.13 * 0.21 * cos(ph1) - 0.085 * 0.33 * cos(ph2) + 0.05 * 0.52 * cos(ph3),
                 0.13 * 0.48 * cos(ph1) + 0.085 * 0.39 * cos(ph2) - 0.05 * 0.31 * cos(ph3));
  float dShoreDx = 0.28 + 0.024 * p.x + 0.09 * cos(0.45 * p.x) + 0.055 * cos(1.1 * p.x);
  return damp * dw + vec2(dDamp * dShoreDx, -dDamp) * w;
}

float threadLayer(vec2 p, float scale, vec2 drift, float seed, float t) {
  vec2 q = p * scale + drift * t;
  q.x += sin(q.y * 2.1 + t * 0.4 + seed) * 0.45 + sin(q.y * 4.7 - t * 0.25) * 0.18 + sin(q.y * 8.9 + t * 0.6 + seed) * 0.09;
  q.y += fbm3(q * 0.55 + seed) * 1.4;
  float lane = q.y * 3.0;
  float id = floor(lane);
  float f = abs(fract(lane) - 0.5);
  float fw = max(fwidth(lane) * 0.9, 0.012);
  float wRag = 0.014 + 0.008 * noise2(vec2(q.x * 2.3 - t * 0.3, id * 3.7));
  float line = 1.0 - smoothstep(wRag, wRag + fw * 1.6, f);
  float seg = smoothstep(0.56, 0.8, noise2(vec2(q.x * 0.95 - t * 0.22, id * 7.31 + seed)));
  return line * seg;
}

vec3 waterNormalAt(vec2 p, float t, float shoreMask) {
  vec2 g = waveGradAt(p, t) * shoreMask;
  float r1 = cos(p.x * 2.3 + p.y * 1.7 + t * 2.2) * 0.028 + cos(p.x * 3.9 - p.y * 2.8 - t * 2.8) * 0.018;
  float r2 = cos(p.x * 1.7 + p.y * 2.9 + t * 2.5) * 0.025 - cos(p.x * 3.3 + p.y * 3.7 + t * 3.1) * 0.016;
  return normalize(vec3(-(g.x + r1), 1.0, -(g.y + r2)));
}
`;

const starGlintGLSL = `
float starGlints(vec2 p, float camDist, float t) {
  float cell = 1.5;
  vec2 id = floor(p / cell);
  float sum = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cid = id + vec2(float(i), float(j));
      float h = hash21(cid + 13.7);
      if (h < 0.7) continue;
      vec2 rnd = vec2(hash21(cid + 4.1), hash21(cid + 8.3));
      vec2 local = p - (cid + 0.15 + rnd * 0.7) * cell;
      float radius = clamp(camDist * 0.009, 0.09, 0.28);
      vec2 q = local / radius;
      if (max(abs(q.x), abs(q.y)) > 3.2) continue;
      float ph = fract(t * (0.32 + 0.3 * hash21(cid + 2.9)) + h * 11.0);
      float life = pow(sin(ph * 3.14159265), 6.0);
      float sx = exp(-abs(q.y) * 6.0) * exp(-abs(q.x) * 0.85);
      float sy = exp(-abs(q.x) * 6.0) * exp(-abs(q.y) * 0.85);
      sum += (exp(-dot(q, q) * 6.0) * 1.2 + (sx + sy) * 0.85) * life;
    }
  }
  return sum;
}
`;

export function createEarthEnvironment(scene: Scene, shared: AnimeSharedUniforms, mobile: boolean) {
  const sky = new Mesh(new SphereGeometry(1200, 48, 32), new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    depthTest: true,
    uniforms: shared,
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      ${animeCommonGLSL}
      ${skyGradientGLSL}
      ${skyDetailGLSL}
      ${animeOutputGLSL}
      varying vec3 vDirection;
      void main() {
        vec3 dir = normalize(vDirection);
        dir.y = max(dir.y, 0.0);
        vec3 base = skyGradientSrgb(dir);
        vec3 col;
        if (uNight > 0.999) {
          col = nightDetails(dir, base);
        } else {
          vec3 day = dayClouds(dir, base);
          day = mix(day, ${glslHex("#FFFDF5")}, smoothstep(0.99915, 0.99955, max(dot(dir, uSunDir), 0.0)) * 0.85);
          col = uNight < 0.001 ? day : mix(day, nightDetails(dir, base), uNight);
        }
        gl_FragColor = vec4(toScreen(col + paperGrain(gl_FragCoord.xy)), 1.0);
      }
    `,
  }));
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);

  const sandRows = mobile ? 60 : 88;
  const sand = new Mesh(createGrid(mobile ? 52 : 76, sandRows, 260, 1.5, (row) => 30 - 190 * Math.pow(row / sandRows, 1.7)), new ShaderMaterial({
    uniforms: shared,
    vertexShader: `
      ${animeCommonGLSL}
      varying vec3 vWorldPosition;
      void main() {
        vec3 p = position;
        p.y = bedHeight(p.xz);
        vWorldPosition = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      ${animeCommonGLSL}
      ${skyGradientGLSL}
      ${animeOutputGLSL}
      varying vec3 vWorldPosition;

      void main() {
        vec2 p = vWorldPosition.xz;
        float d = p.y - shoreZ(p.x);
        float camDist = distance(cameraPosition, vWorldPosition);

        float runup = 1.2 + 0.55 * sin(uTime * 0.72 + p.x * 0.06) + 0.25 * sin(uTime * 0.45 - p.x * 0.11);
        float advance = sin(fract(uTime * 0.18 + sin(p.x * 0.05) * 0.25) * 6.2831853);
        float swash = runup * (0.65 + 0.55 * advance);
        float wetness = max(1.0 - smoothstep(runup * 0.45, runup + 0.85, d), 1.0 - smoothstep(-0.4, 0.9, d));
        float sheet = (1.0 - smoothstep(swash - 0.4, swash, d)) * smoothstep(-0.3, 0.2, d);

        float sandFoam = 0.0;
        if (d < swash + 1.1) {
          float e = (d - swash) / 0.075;
          float edgeLine = exp(-e * e);
          float dots = smoothstep(0.84, 0.96, noise2(p * 22.0 + uTime * 0.3)) * (1.0 - smoothstep(0.0, swash + 0.6, d)) * smoothstep(0.2, 0.8, advance);
          sandFoam = clamp(edgeLine * 0.9 + dots * 0.65, 0.0, 1.0);
        }

        vec3 viewDir = normalize(vWorldPosition - cameraPosition);
        vec3 wetN = normalize(vec3(sin(p.x * 2.7 + uTime * 0.7) * 0.018 + sin(p.y * 3.9 - uTime * 0.9) * 0.012, 1.0, cos(p.x * 2.1 + p.y * 2.6 + uTime * 0.6) * 0.018));
        vec3 reflDir = reflect(viewDir, wetN);
        reflDir.y = max(reflDir.y, 0.015);
        vec3 skyRefl = skyGradientSrgb(reflDir);
        vec2 refCloudUv = reflDir.xz / (reflDir.y + 0.15) * 0.95 + uCloudOffset;
        float refCloud = smoothstep(0.5, 0.72, fbm3(refCloudUv * 1.1 + uTime * 0.0007));
        skyRefl = mix(skyRefl, mix(${glslHex("#E8ECF5")}, ${glslHex("#FFF8EE")}, smoothstep(0.55, 0.85, refCloud)), refCloud * 0.32 * (1.0 - uNight));
        float lumGlint = pow(max(dot(reflDir, mix(uSunDir, uMoonDir, uNight)), 0.0), 42.0);
        skyRefl = mix(skyRefl, mix(${glslHex("#FFF1D6")}, ${glslHex("#EAF4FF")}, uNight), clamp(lumGlint * 0.55, 0.0, 0.6));
        float softTone = noise2(p * 0.35) * 0.04;

        vec3 dayDry = mix(${glslHex("#F7E8C9")}, ${glslHex("#EED8B2")}, clamp(d / 22.0 + softTone, 0.0, 1.0));
        float caustic = 0.0;
        if (d < 0.3) {
          float subT = 1.0 - smoothstep(-3.5, 0.3, d);
          vec3 bedSand = mix(${glslHex("#EEDDBB")}, ${glslHex("#DFD2B4")}, clamp(-d / 14.0, 0.0, 1.0));
          vec2 cp = p * 1.65;
          float c1 = sin(cp.x * 1.7 + sin(cp.y * 1.3 + uTime * 0.7) + uTime * 0.9);
          float c2 = sin(cp.y * 1.9 + sin(cp.x * 1.5 - uTime * 0.8) - uTime * 1.1);
          float net = pow(max(0.0, 1.0 - abs(c1 - c2) * 0.85), 7.0);
          caustic = net * exp(max(d, -12.0) * 0.11) * (0.6 + 0.4 * noise2(p * 0.9 + uTime * 0.2));
          dayDry = mix(dayDry, bedSand + caustic * 0.42, subT);
        }
        vec3 dryNight = mix(${glslHex("#354C73")}, ${glslHex("#243252")}, clamp(d / 18.0 + softTone, 0.0, 1.0));

        vec3 day = mix(dayDry, ${glslHex("#CBB18A")}, wetness * smoothstep(-0.25, 0.35, d));
        day = mix(day, skyRefl, clamp(wetness * 0.28 + sheet * 0.42, 0.0, 0.64));
        day = mix(day, ${glslHex("#FFFDF8")}, sandFoam * 0.85);

        vec3 night = mix(mix(dryNight, ${glslHex("#1A2A48")}, wetness), skyRefl, clamp(wetness * 0.36 + sheet * 0.4, 0.0, 0.66));
        vec2 mLightXZ = normalize(uMoonDir.xz);
        vec2 mRel = p - cameraPosition.xz;
        float mAlong = dot(mRel, mLightXZ);
        float mPerp = dot(mRel, vec2(-mLightXZ.y, mLightXZ.x)) / max(3.0 + max(mAlong, 0.0) * 0.22, 1.0);
        float wetSheen = exp(-mPerp * mPerp * 2.2) * smoothstep(0.0, 6.0, mAlong) * (wetness * 0.5 + sheet * 0.35);
        night = mix(night, ${glslHex("#9CC2EE")}, wetSheen * 0.3);
        night = mix(night, ${glslHex("#D8E8FF")}, sandFoam * 0.62);
        night += ${glslHex("#7CC4F0")} * caustic * 0.14;

        vec3 col = mix(day, night, uNight);
        col *= mix(vec3(1.0), vec3(0.93, 0.955, 1.0), cloudShadowAt(p) * 0.75 * (1.0 - uNight));

        float fog = smoothstep(80.0, 360.0, camDist);
        if (fog > 0.001) {
          vec3 fogDir = normalize(vWorldPosition - cameraPosition);
          fogDir.y = max(fogDir.y, 0.0);
          col = mix(col, skyGradientSrgb(fogDir), fog);
        }
        col += paperGrain(gl_FragCoord.xy);
        float sandSpark = smoothstep(0.972, 0.996, noise2(p * 14.0 + uTime * 0.25)) * sandFoam * uNight;
        gl_FragColor = vec4(toScreen(col) + ${glslHex("#4FC8FF")} * sandSpark * 0.9, 1.0);
      }
    `,
  }));
  sand.frustumCulled = false;
  sand.renderOrder = -20;
  scene.add(sand);

  const rowsNear = mobile ? 52 : 76, rowsFar = mobile ? 48 : 70;
  const water = new Mesh(createGrid(mobile ? 96 : 116, rowsNear + rowsFar, 280, 1.5, (row) =>
    row <= rowsNear ? 22 - 58 * (row / rowsNear) : -36 - 864 * Math.pow((row - rowsNear) / rowsFar, 1.45)
  ), new ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      ${animeCommonGLSL}
      varying vec3 vWorldPosition;
      void main() {
        vec3 p = position;
        p.y = waveHeightAt(p.xz, uTime);
        vWorldPosition = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      ${animeCommonGLSL}
      ${skyGradientGLSL}
      ${waterThreadsGLSL}
      ${starGlintGLSL}
      ${animeOutputGLSL}
      varying vec3 vWorldPosition;

      void main() {
        float depth = vWorldPosition.y - bedHeight(vWorldPosition.xz);
        if (depth < -0.02) discard;

        vec2 p = vWorldPosition.xz;
        float t = uTime;
        float depthAA = max(0.012, fwidth(depth));
        float sd = shoreZ(p.x) - p.y;
        float camDist = distance(cameraPosition, vWorldPosition);

        float warp = sin(p.x * 0.24 + t * 0.28) * 0.42 + sin(p.x * 0.57 - t * 0.33) * 0.18 + (noise2(vec2(p.x * 0.45, t * 0.12)) - 0.5) * 0.3;
        float braid = sin(p.x * 0.85 + t * 0.55 + sin(p.x * 0.29 - t * 0.38) * 2.2) * 0.18;
        float prog = (sd + warp + braid + t * 1.25) * 0.36;
        float progAA = max(fwidth(prog) * 0.8, 0.006);

        float dt = 1.0 - exp(-max(depth, 0.0) * 0.36);
        vec3 day = mix(${glslHex(dayWaterStops[0])}, ${glslHex(dayWaterStops[1])}, smoothstep(0.0, 0.2, dt));
        day = mix(day, ${glslHex(dayWaterStops[2])}, smoothstep(0.2, 0.4, dt));
        day = mix(day, ${glslHex(dayWaterStops[3])}, smoothstep(0.4, 0.6, dt));
        day = mix(day, ${glslHex(dayWaterStops[4])}, smoothstep(0.6, 0.8, dt));
        day = mix(day, ${glslHex(dayWaterStops[5])}, smoothstep(0.8, 1.0, dt));
        day += (noise2(p * 0.22 + t * 0.04) - 0.5) * 0.035;

        vec3 night = mix(${glslHex("#1F5E7A")}, ${glslHex("#143F66")}, smoothstep(0.0, 0.4, dt));
        night = mix(night, ${glslHex("#0B2244")}, smoothstep(0.35, 1.0, dt));

        vec2 lightXZ = normalize(mix(uSunDir.xz, uMoonDir.xz, uNight));
        vec2 rel = p - cameraPosition.xz;
        float along = dot(rel, lightXZ);
        float perp = dot(rel, vec2(-lightXZ.y, lightXZ.x)) / max(3.0 + max(along, 0.0) * 0.22, 1.0);
        float corridor = exp(-perp * perp) * smoothstep(0.0, 8.0, along);

        day = mix(day, ${glslHex("#FFE8BE")}, corridor * 0.34);
        float mRip1 = noise2(vec2(p.x * 1.35 + t * 0.25, p.y * 5.2 - t * 1.1));
        float mRip2 = noise2(vec2(p.x * 2.6 - t * 0.4, p.y * 9.5 + t * 1.4));
        float moonFacet = smoothstep(0.5, 0.86, mRip1 * 0.62 + mRip2 * 0.38);
        float corridorN = exp(-perp * perp * 1.85) * smoothstep(0.0, 8.0, along);
        float moonPath = corridorN * (0.12 + moonFacet * 1.1);
        night = mix(night, ${glslHex("#6FA8DC")}, corridorN * 0.2);
        night = mix(night, ${glslHex("#E8F4FF")}, clamp(moonPath, 0.0, 0.88) * 0.85);
        vec3 base = mix(day, night, uNight) * mix(vec3(1.0), vec3(0.9, 0.945, 1.0), cloudShadowAt(p) * 0.85 * (1.0 - uNight));

        // Surface-normal lighting: Fresnel sky sheen, wave-crest subsurface glow, sun/moon facet speculars
        vec3 wn = waterNormalAt(p, t, smoothstep(-0.2, 2.5, sd));
        vec3 viewDir = normalize(cameraPosition - vWorldPosition);
        vec3 lightDir = normalize(mix(uSunDir, uMoonDir, uNight));
        float fres = pow(1.0 - max(dot(wn, viewDir), 0.0), 4.0);
        base = mix(base, skyGradientSrgb(reflect(-viewDir, wn)), clamp(fres * mix(0.42, 0.24, uNight), 0.0, 0.55));
        float towardLight = max(dot(-viewDir, lightDir), 0.0);
        float sss = smoothstep(0.015, 0.18, vWorldPosition.y) * (0.25 + 0.75 * towardLight * towardLight) * (1.0 - smoothstep(0.2, 0.75, dt));
        base = mix(base, mix(${glslHex("#6CF2DC")}, ${glslHex("#6EC4F0")}, uNight), sss * mix(0.24, 0.07, uNight));
        vec3 hv = normalize(lightDir + viewDir);
        float nh = max(dot(wn, hv), 0.0);
        float specSoft = pow(nh, 28.0) * 0.2;
        float specHard = smoothstep(0.86, 0.97, nh) * 0.5;
        float specAmt = (specSoft + specHard) * mix(0.55, 0.75, uNight) * (0.35 + corridor * 1.2);
        base = mix(base, mix(${glslHex("#FFF6DC")}, ${glslHex("#EAF4FF")}, uNight), clamp(specAmt, 0.0, 0.85));

        float threads = 0.0;
        if (camDist < 180.0) {
          float th1 = threadLayer(p, 0.085, vec2(0.018, -0.032), 1.7, t);
          float th2 = threadLayer(p, 0.15, vec2(-0.024, -0.026), 6.3, t);
          threads = clamp(th1 * 0.6 + th2 * 0.45, 0.0, 1.0) * (0.62 + corridor * 0.55) * (1.0 - smoothstep(60.0, 180.0, camDist));
        }
        if (threads > 0.001) base = mix(base, mix(${glslHex("#F7FFFF")}, ${glslHex("#CFE6FF")}, uNight), threads * mix(0.56, 0.28, uNight));

        float glintMask = (0.24 + corridor * 1.4 * (1.0 + uNight * 1.3)) * (1.0 - smoothstep(50.0, 125.0, camDist));
        float glints = glintMask > 0.01 ? starGlints(p, camDist, t) * glintMask : 0.0;
        if (glints > 0.001) base = mix(base, mix(${glslHex("#FFFDF2")}, ${glslHex("#EAF6FF")}, uNight), clamp(glints * 1.15, 0.0, 1.0));

        float fA = abs(fract(prog) - 0.5);
        float fB = abs(fract(prog + 0.075) - 0.5);
        float lineA = 1.0 - smoothstep(0.022, 0.022 + progAA, fA);
        float lineB = (1.0 - smoothstep(0.011, 0.011 + progAA, fB)) * 0.5;
        float arc = smoothstep(0.36, 0.62, noise2(vec2(p.x * 0.12 + floor(prog) * 13.1, t * 0.05)));
        float shoreFoam = (lineA + lineB) * arc * smoothstep(20.0, 12.0, sd) * smoothstep(0.8, 3.0, sd);
        float sw = depth / (0.075 + depthAA);
        float swashLine = exp(-sw * sw);
        float dots = smoothstep(0.86, 0.96, noise2(p * 22.0 + t * 0.4)) * (1.0 - smoothstep(0.05, 0.42, depth)) * 0.6;
        float lace = smoothstep(0.34, 0.72, noise2(p * 7.5 - vec2(0.0, t * 0.55)));
        float foam = clamp(shoreFoam * (0.68 + 0.34 * lace) + swashLine * 0.95 + dots * (0.8 + 0.3 * lace), 0.0, 1.0);

        base = mix(base, mix(${glslHex("#FFFFFF")}, ${glslHex("#DCEBFF")}, uNight), foam * mix(0.88, 0.66, uNight));

        float fog = smoothstep(85.0, 410.0, camDist);
        if (fog > 0.001) {
          vec3 dirH = normalize(vWorldPosition - cameraPosition);
          dirH.y = max(dirH.y, 0.0);
          base = mix(base, skyGradientSrgb(dirH), fog);
        }
        base += paperGrain(gl_FragCoord.xy);

        float alpha = clamp(mix(mix(0.3, 0.94, smoothstep(0.0, 2.6, max(depth, 0.0))), 1.0, fog) + foam * mix(0.62, 0.5, uNight) + threads * 0.22 + clamp(glints, 0.0, 1.0) * 0.3 + clamp(specAmt, 0.0, 1.0) * 0.35, 0.0, 1.0);
        alpha = clamp(alpha * smoothstep(0.0, 0.1 + depthAA, depth), 0.0, 1.0);

        vec3 glow = vec3(0.0);
        if (uNight > 0.001) {
          float bioSpark = smoothstep(0.972, 0.996, noise2(p * 11.0 - t * 0.45)) * smoothstep(0.25, 0.8, foam + dots) * uNight;
          float moonSparkle = max(glints - 0.35, 0.0) * corridor * uNight;
          glow = ${glslHex("#40C8FF")} * bioSpark * 0.85 + vec3(0.85, 0.95, 1.15) * moonSparkle * 0.7;
        }
        gl_FragColor = vec4(toScreen(base) + glow, alpha);
      }
    `,
  }));
  water.renderOrder = 3;
  water.frustumCulled = false;
  scene.add(water);
}
