import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  Color,
  Data3DTexture,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  Mesh,
  PerspectiveCamera,
  Points,
  RepeatWrapping,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from "three";
import { disposeScene } from "./utils";
import type { SceneOptions, WorldFrame, WorldScene } from "./types";

const IGNORE_CLICK_SELECTOR = "button, a, input, select, textarea, .site-chrome-header, .music-player, .product-study";
const RING_IN = 1.24;
const RING_OUT = 2.27;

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

const skyNoiseGLSL = `
uniform sampler3D uNoise;
float sq(float x) { return x * x; }
float nR(vec3 q) { return texture(uNoise, q * 0.0625).r; }
`;

const noise1DGLSL = `
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
float noise1(float x) {
  float i = floor(x), f = fract(x);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(hash11(i), hash11(i + 1.0), f);
}
`;

const noise3DGLSL = `
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vnoise3(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z
  );
}
float fbmBand(vec3 p, float px) {
  float sum = 0.0, amp = 0.5, freq = 1.0;
  for (int i = 0; i < 5; i++) {
    float w = amp * (1.0 - smoothstep(0.35, 0.9, freq * px));
    sum += w * (vnoise3(p * freq + vec3(float(i) * 19.7)) - 0.5);
    freq *= 2.03;
    amp *= 0.52;
  }
  return 0.5 + sum * 1.25;
}
`;

const ringRingletsGLSL = `
float ringRinglets(float r, float px) {
  float v = 0.0, wsum = 0.0, amp = 1.0, freq = 34.0;
  for (int i = 0; i < 4; i++) {
    float w = amp * (1.0 - smoothstep(0.3, 0.85, freq * px));
    v += w * (noise1(r * freq + float(i) * 11.3) - 0.5);
    wsum += w;
    freq *= 2.15;
    amp *= 0.65;
  }
  return v / max(wsum, 0.001);
}
`;

const ringGLSL = `
const float RING_IN = ${RING_IN.toFixed(3)};
const float RING_OUT = ${RING_OUT.toFixed(3)};
float ringBandTau(float r, float px) {
  float cRing = smoothstep(1.24, 1.32, r) * (1.0 - smoothstep(1.46, 1.53, r));
  float bRing = smoothstep(1.51, 1.57, r) * (1.0 - smoothstep(1.92, 1.955, r));
  float aRing = smoothstep(2.03, 2.055, r) * (1.0 - smoothstep(2.23, 2.27, r));
  float tau = cRing * 0.52 + bRing * 2.6 + aRing * 1.3;
  float cw = max(0.026, px * 2.0);
  float ew = max(0.007, px * 2.0);
  float cd = (r - 1.95) / cw;
  float ed = (r - 2.214) / ew;
  tau *= (1.0 - exp(-cd * cd) * 0.88 * (0.026 / cw)) * (1.0 - exp(-ed * ed) * 0.82 * (0.007 / ew));
  return tau * smoothstep(RING_IN, RING_IN + 0.03, r) * (1.0 - smoothstep(RING_OUT - 0.035, RING_OUT, r));
}
`;

export function createWorksScene({ mobile }: SceneOptions): WorldScene {
  const scene = new Scene();
  scene.background = new Color("#03060f");
  const camera = new PerspectiveCamera(50, 1, 0.1, 1200);
  camera.position.set(0, 0, 10);

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const noiseTex = createNoiseVolume();

  const uTime = { value: 0 };
  const uNight = { value: 0 };
  const uLow = { value: 0 };
  const uHigh = { value: 0 };
  const uProduct = { value: 0 };
  const uBurstTime = { value: -100 };
  const uBurstDir = { value: new Vector3(0, 0.2, -1).normalize() };

  // Galactic frame: band sweeps from lower-left-center through right of title to upper-right
  const gCenter = new Vector3(0.28, 0.12, -0.95).normalize();
  const gPole = new Vector3().crossVectors(gCenter, new Vector3(0.8, 0.58, 0.15).normalize()).normalize();
  const gOrtho = new Vector3().crossVectors(gPole, gCenter).normalize();

  const sky = new Mesh(new SphereGeometry(500, 64, 40), new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: { uNoise: { value: noiseTex }, uTime, uNight, uLow, uProduct, uBurstTime, uBurstDir, uGPole: { value: gPole }, uGCenter: { value: gCenter } },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      ${skyNoiseGLSL}
      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      uniform float uTime;
      uniform float uNight;
      uniform float uLow;
      uniform float uProduct;
      uniform float uBurstTime;
      uniform vec3 uBurstDir;
      uniform vec3 uGPole;
      uniform vec3 uGCenter;
      varying vec3 vDir;

      vec3 meteor(vec3 dir, vec3 head, vec3 vel, float len, float bright, float wScale, float headScale) {
        vec3 tDir = normalize(vel - head * dot(vel, head));
        vec3 perp = cross(head, tDir);
        vec3 rel = dir - head;
        float s = dot(rel, -tDir);
        if (s < -0.002 || s > len) return vec3(0.0);
        float l = dot(rel, perp);
        float tail = clamp(1.0 - max(s, 0.0) / len, 0.0, 1.0);
        float w = max((0.00065 + tail * 0.00035) * wScale, 0.00072);
        float line = exp(-l * l / (w * w)) * tail * tail * smoothstep(0.0, 0.002, s);
        float hd2 = dot(rel, rel);
        float headCore = exp(-hd2 * 140000.0) * 4.2 * headScale;
        float headGlow = exp(-hd2 * 18000.0) * 0.45 * headScale;
        vec3 ion = vec3(0.42, 0.88, 1.15) * line * bright;
        vec3 fire = vec3(1.0, 0.88, 0.68) * (headCore + headGlow);
        return ion + fire;
      }

      void main() {
        vec3 dir = normalize(vDir);
        float b = dot(dir, uGPole);
        float toCore = dot(dir, uGCenter);
        float coreProx = pow(max(toCore, 0.0), 38.0);
        float coreWide = pow(max(toCore, 0.0), 10.0);

        vec3 q = dir * 3.4;
        vec3 warp = texture(uNoise, q * 0.028125).rgb - 0.5;
        float bMeander = b + warp.y * 0.075 + (nR(q * 0.7 + 4.0) - 0.5) * 0.05;

        // Galactic structure in linear light (squared distances, no pow(neg, 2) UB)
        float disk = exp(-sq(bMeander / 0.105));
        float bulge = exp(-sq(bMeander / 0.16)) * coreWide;
        float laneBand = exp(-sq((bMeander + warp.x * 0.018) / 0.034));

        float clouds = texture(uNoise, (q + warp * 1.6) * 0.0625).r * 0.533
          + texture(uNoise, (q * 2.03 + warp * 1.6 + vec3(3.1, 7.7, 1.9)) * 0.0625).r * 0.267
          + texture(uNoise, (q * 4.07 + warp * 1.6 + vec3(8.3, 2.1, 5.4)) * 0.0625).r * 0.133
          + texture(uNoise, (q * 8.19 + warp * 1.6 + vec3(1.7, 9.2, 4.6)) * 0.0625).r * 0.067;
        vec3 qf = q * 3.4 + warp * 2.2;
        float fineClouds = nR(qf) * 0.52 + nR(qf * 2.4 + 3.7) * 0.31 + nR(qf * 5.8 + 8.1) * 0.17;
        float clumps = pow(smoothstep(0.28, 0.82, clouds), 1.45);
        float starCloud = (disk * (0.1 + clumps * 1.7) + bulge * (0.75 + fineClouds * 0.9)) * (0.8 + 0.4 * fineClouds);

        // Filamentary molecular dust + Beer-Lambert extinction
        float d1 = nR(q * 2.6 + warp * 2.1);
        float d2 = texture(uNoise, (q * 7.2 - warp * 2.5) * 0.0625).g;
        float ridge = pow(1.0 - abs(d1 * 2.0 - 1.0), 3.2);
        float globules = smoothstep(0.68, 0.86, d2) * laneBand * 0.6;
        float dust = laneBand * (0.4 + ridge * 2.3) * (0.3 + d2 * 1.1) + disk * ridge * 0.26 + globules;
        float ext = exp(-dust * 3.6);

        // Linear HDR palette: deep space black, warm amber core, cool sapphire-silver arms
        vec3 base = mix(vec3(0.0012, 0.0018, 0.0055), vec3(0.0004, 0.00065, 0.0019), uNight);
        vec3 coolArm = mix(vec3(0.036, 0.06, 0.125), vec3(0.032, 0.056, 0.12), uNight);
        vec3 warmCore = mix(vec3(0.19, 0.115, 0.048), vec3(0.18, 0.11, 0.045), uNight);
        vec3 starGlow = mix(coolArm, warmCore, clamp(coreProx * 1.8 + bulge * 0.25, 0.0, 1.0));
        float emMask = smoothstep(0.6, 0.88, fineClouds) * disk * (1.0 - clamp(coreProx * 2.0, 0.0, 1.0));
        vec3 emission = mix(vec3(0.008, 0.032, 0.042), vec3(0.06, 0.007, 0.016), nR(q * 1.7 + 2.3)) * emMask;
        float breath = 1.0 + uLow * 0.12 * bulge;
        vec3 lin = base + (starGlow * starCloud * breath + emission) * mix(0.1, 1.0, ext) * (1.0 - uProduct * 0.32);

        // Ambient sporadic meteors (2 independent random schedules)
        for (int k = 0; k < 2; k++) {
          float fk = float(k);
          float period = 11.7 + fk * 7.3;
          float tt = uTime / period + fk * 0.43 + 0.2;
          float c = floor(tt);
          float ph = fract(tt);
          float win = 0.052;
          if (ph < win) {
            float h1 = hash21(vec2(c, 1.7 + fk * 13.0));
            float h2 = hash21(vec2(c, 5.3 + fk * 7.0));
            float h3 = hash21(vec2(c, 9.1 + fk * 3.0));
            vec3 sPos = normalize(vec3(mix(-0.25, 0.85, h1), mix(0.12, 0.62, h2), -1.0));
            vec3 vel = normalize(vec3(h3 < 0.5 ? -0.8 : 0.8, -0.58, 0.0));
            float u = ph / win;
            vec3 head = normalize(sPos + vel * u * 0.46);
            float fade = sin(u * 3.14159);
            lin += meteor(dir, head, vel, 0.095, fade * mix(0.75, 1.05, uNight), 1.0, fade);
          }
        }

        // Click: two slender graceful meteors crossing the sky
        float age = uTime - uBurstTime;
        if (age >= 0.0 && age < 1.3) {
          vec3 bu1 = normalize(cross(vec3(0.0, 1.0, 0.001), uBurstDir));
          vec3 bu2 = cross(uBurstDir, bu1);
          for (int i = 0; i < 2; i++) {
            float fi = float(i);
            float local = (age - fi * 0.14 - 0.04) / 0.95;
            if (local > 0.0 && local < 1.0) {
              float h = hash21(vec2(uBurstTime, fi + 3.1));
              float slope = 0.52 + fi * 0.08 + h * 0.05;
              vec3 vel = normalize(-0.85 * bu1 - slope * bu2);
              vec3 start = normalize(uBurstDir - vel * (0.2 + fi * 0.05) + bu2 * (0.06 - fi * 0.12));
              vec3 head = normalize(start + vel * local * 0.46);
              float fade = pow(sin(local * 3.14159), 1.4);
              lin += meteor(dir, head, vel, 0.26, fade * 1.55, 0.85, fade * 0.46);
            }
          }
        }

        gl_FragColor = vec4(max(lin, vec3(0.0)), 1.0);
      }
    `,
  }));
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);

  // 3D starfield: galactic-plane clustered, blackbody colors, power-law magnitudes
  const STAR_COUNT = mobile ? 8500 : 14500;
  const starPos = new Float32Array(STAR_COUNT * 3);
  const starCol = new Float32Array(STAR_COUNT * 3);
  const starParam = new Float32Array(STAR_COUNT * 3);
  let seedState = 97531;
  const sRand = () => {
    seedState = (seedState * 1664525 + 1013904223) >>> 0;
    return seedState / 4294967296;
  };
  const gx = gCenter.x, gy = gCenter.y, gz = gCenter.z;
  const ox = gOrtho.x, oy = gOrtho.y, oz = gOrtho.z;
  const px = gPole.x, py = gPole.y, pz = gPole.z;
  let placed = 0;
  while (placed < STAR_COUNT) {
    const inPlane = sRand() < 0.68;
    let dx = 0, dy = 0, dz = -1;
    if (inPlane) {
      const g1 = (sRand() + sRand() + sRand() - 1.5) * 1.6;
      const latB = g1 * 0.12;
      if (Math.abs(latB) < 0.024 && sRand() < 0.72) continue;
      const lon = sRand() < 0.35 ? (sRand() + sRand() - 1) * 1.5 : (sRand() * 2 - 1) * Math.PI;
      const cb = Math.cos(latB), sb = Math.sin(latB), cl = Math.cos(lon), sl = Math.sin(lon);
      dx = cb * (cl * gx + sl * ox) + sb * px;
      dy = cb * (cl * gy + sl * oy) + sb * py;
      dz = cb * (cl * gz + sl * oz) + sb * pz;
      if (dz > -0.45) continue;
    } else {
      const u = sRand() * 2 - 1;
      const phi = sRand() * Math.PI * 2;
      const rxy = Math.sqrt(1 - u * u);
      dx = rxy * Math.cos(phi);
      dy = rxy * Math.sin(phi);
      dz = u;
      if (dz > -0.5) continue;
    }
    const R = 200 + sRand() * 40;
    const i3 = placed * 3;
    starPos[i3] = dx * R;
    starPos[i3 + 1] = dy * R;
    starPos[i3 + 2] = dz * R;

    const intensity = Math.min(4.2, 0.11 * Math.pow(sRand(), -0.52));
    const temp = sRand();
    let cr = 1, cg = 1, cb2 = 1;
    if (temp < 0.34) { cr = 0.66; cg = 0.82; cb2 = 1.0; }
    else if (temp < 0.68) { cr = 1.0; cg = 0.97; cb2 = 0.94; }
    else if (temp < 0.88) { cr = 1.0; cg = 0.89; cb2 = 0.73; }
    else { cr = 1.0; cg = 0.74; cb2 = 0.5; }
    starCol[i3] = cr * intensity;
    starCol[i3 + 1] = cg * intensity;
    starCol[i3 + 2] = cb2 * intensity;

    const hero = intensity > 3.8 ? (intensity - 3.8) * 2.0 : 0;
    starParam[i3] = 3.2 + Math.min(intensity, 4.0) * 0.75;
    starParam[i3 + 1] = sRand();
    starParam[i3 + 2] = hero;
    placed += 1;
  }
  const starGeo = new BufferGeometry();
  starGeo.setAttribute("position", new Float32BufferAttribute(starPos, 3));
  starGeo.setAttribute("aColor", new Float32BufferAttribute(starCol, 3));
  starGeo.setAttribute("aParam", new Float32BufferAttribute(starParam, 3));
  const stars = new Points(starGeo, new ShaderMaterial({
    uniforms: { uTime, uHigh, uProduct },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: AdditiveBlending,
    vertexShader: `
      uniform float uTime;
      uniform float uHigh;
      uniform float uProduct;
      attribute vec3 aColor;
      attribute vec3 aParam;
      varying vec3 vColor;
      varying float vSpike;
      void main() {
        float tw = 0.88 + 0.12 * sin(uTime * (1.1 + aParam.y * 2.4) + aParam.y * 80.0);
        vColor = aColor * tw * (1.0 + uHigh * aParam.y * 0.35) * (1.0 - uProduct * 0.28);
        vSpike = aParam.z;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aParam.x * (1.0 + step(0.01, vSpike) * 0.6);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vSpike;
      void main() {
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(uv, uv);
        if (r2 > 1.0) discard;
        float core = exp(-r2 * 12.0);
        float halo = exp(-r2 * 3.5) * 0.012;
        float b = core + halo;
        if (vSpike > 0.001) {
          float sx = exp(-abs(uv.x) * 24.0) * exp(-abs(uv.y) * 3.2);
          float sy = exp(-abs(uv.y) * 24.0) * exp(-abs(uv.x) * 3.2);
          b += (sx + sy) * 0.09 * vSpike;
        }
        gl_FragColor = vec4(vColor * b, 1.0);
      }
    `,
  }));
  stars.frustumCulled = false;
  stars.renderOrder = 1;
  scene.add(stars);

  // Planet + rings sharing physical optical depth & lighting frame
  const uPlanetCenter = { value: new Vector3() };
  const uPlanetScale = { value: 1 };
  const uRingNormal = { value: new Vector3(0, 1, 0) };
  const uLightDir = { value: new Vector3(-0.72, 0.44, 0.53).normalize() };
  const lightDay = new Vector3(-0.72, 0.44, 0.53).normalize();
  const lightNight = new Vector3(-0.52, 0.38, -0.77).normalize();

  const planetGroup = new Group();
  planetGroup.rotation.set(0.5, 0.14, -0.34);

  const planetMesh = new Mesh(new SphereGeometry(1, 128, 80), new ShaderMaterial({
    uniforms: { uNight, uLightDir, uRingNormal, uPlanetCenter, uPlanetScale },
    vertexShader: `
      varying vec3 vLocal;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      void main() {
        vLocal = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * (normal / vec3(1.0, 0.81, 1.0)));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      ${noise1DGLSL}
      ${noise3DGLSL}
      ${ringGLSL}
      uniform float uNight;
      uniform vec3 uLightDir;
      uniform vec3 uRingNormal;
      uniform vec3 uPlanetCenter;
      uniform float uPlanetScale;
      varying vec3 vLocal;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;

      float bandProfile(float y) {
        return noise1(y * 11.0 + 3.1) * 0.55 + noise1(y * 26.0 + 8.7) * 0.3 + noise1(y * 54.0 + 1.3) * 0.15;
      }

      void main() {
        vec3 n = normalize(vNormalW);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndl = dot(n, uLightDir);
        float mu0 = max(ndl, 0.0);
        float mu = max(dot(n, viewDir), 0.0);
        float diff = pow(mu0, 0.85) * (0.32 + 0.68 * pow(mu, 0.42));
        float dayMask = smoothstep(-0.05, 0.1, ndl);

        // Ring shadow on globe via cheap band envelope (uniform control flow for fwidth)
        float denom = dot(uLightDir, uRingNormal);
        float tHit = abs(denom) > 0.001 ? dot(uPlanetCenter - vWorldPos, uRingNormal) / denom : -1.0;
        float rHit = length(vWorldPos + uLightDir * max(tHit, 0.0) - uPlanetCenter) / uPlanetScale;
        float pxRing = clamp(fwidth(rHit), 0.0008, 0.05);
        float pen = max(0.004, pxRing * 0.4);
        float tauHit = (ringBandTau(rHit - pen, pxRing) + ringBandTau(rHit, pxRing) * 2.0 + ringBandTau(rHit + pen, pxRing)) * 0.25;
        float ringShadow = mix(1.0, exp(-tauHit * 1.15), step(0.0, tHit));

        float lat = vLocal.y;
        float fp = max(length(fwidth(vLocal)) * 4.0, 0.004);
        // Non-periodic latitude bands from 1D noise (varied zone/belt widths)
        float bandBase = bandProfile(lat);
        vec3 albedo = mix(vec3(0.46, 0.39, 0.29), vec3(0.7, 0.63, 0.5), smoothstep(0.3, 0.72, bandBase));
        albedo = mix(albedo, vec3(0.26, 0.32, 0.39), smoothstep(0.64, 0.98, abs(lat)) * 0.55);

        if (dayMask > 0.001) {
          float warp = fbmBand(vec3(vLocal.x * 1.8, lat * 4.5, vLocal.z * 1.8), fp) - 0.5;
          float latW = lat + warp * 0.05;
          float bands = bandProfile(latW);
          float fil = smoothstep(0.3, 0.7, fbmBand(vec3(vLocal.x * 3.8, latW * 36.0, vLocal.z * 3.8), fp * 2.4));
          float hairFade = 1.0 - smoothstep(0.35, 0.85, fp * 90.0);
          float hair = vnoise3(vec3(vLocal.x * 7.0, latW * 92.0, vLocal.z * 7.0)) - 0.5;
          vec3 baseBand = mix(vec3(0.44, 0.36, 0.26), vec3(0.74, 0.67, 0.54), smoothstep(0.28, 0.74, bands));
          albedo = baseBand * (0.87 + fil * 0.26 + hair * 0.14 * hairFade);

          // Crisp oval anticyclone storm with collar ring, on sunlit upper-left clean zone
          vec3 sc = normalize(vec3(-0.3, 0.28, 0.9));
          vec3 se = normalize(cross(vec3(0.0, 1.0, 0.0), sc));
          vec2 suv = vec2(dot(vLocal - sc, se) / 0.21, dot(vLocal - sc, cross(sc, se)) / 0.095);
          float sr = length(suv) + (fil - 0.5) * 0.14;
          float sm = 1.0 - smoothstep(0.82, 1.05, sr);
          float cdS = (sr - 0.86) / 0.13;
          float collar = exp(-cdS * cdS);
          float swirl = sin(sr * 15.0 - atan(suv.y, suv.x + 0.0001) * 2.0 + fil * 3.5) * 0.5 + 0.5;
          vec3 stormCol = mix(vec3(0.6, 0.47, 0.33), vec3(0.88, 0.81, 0.66), smoothstep(0.15, 0.85, swirl)) * (1.0 - collar * 0.28);
          albedo = mix(albedo, stormCol, sm * 0.9);
          albedo = mix(albedo, vec3(0.26, 0.32, 0.39), smoothstep(0.64, 0.98, abs(lat)) * 0.55);
        }
        albedo *= mix(vec3(1.05, 1.0, 0.92), vec3(0.93, 0.98, 1.08), uNight);

        vec3 sunCol = mix(vec3(1.12, 1.02, 0.88), vec3(1.0, 1.0, 1.06), uNight) * mix(1.28, 1.85, uNight);
        vec3 direct = albedo * sunCol * diff * ringShadow;
        float ringShine = pow(1.0 - abs(dot(n, uRingNormal)), 2.0);
        vec3 ambient = vec3(0.001, 0.0014, 0.0028) + vec3(0.018, 0.016, 0.012) * ringShine * mix(0.5, 1.0, uNight);
        float rim = pow(1.0 - mu, 6.0) * smoothstep(-0.04, 0.22, ndl) * ringShadow;
        vec3 atmo = mix(vec3(0.11, 0.14, 0.2), vec3(0.12, 0.2, 0.32), uNight) * rim * mix(0.45, 1.2, uNight);

        gl_FragColor = vec4(direct + albedo * ambient + atmo, 1.0);
      }
    `,
  }));
  planetMesh.scale.set(1, 0.9, 1);
  planetGroup.add(planetMesh);

  const ringGeo = new RingGeometry(RING_IN, RING_OUT, 160, 1);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMesh = new Mesh(ringGeo, new ShaderMaterial({
    uniforms: { uNight, uLightDir, uRingNormal, uPlanetCenter, uPlanetScale },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: DoubleSide,
    vertexShader: `
      varying vec3 vLocal;
      varying vec3 vWorldPos;
      void main() {
        vLocal = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      ${noise1DGLSL}
      ${ringRingletsGLSL}
      ${ringGLSL}
      uniform float uNight;
      uniform vec3 uLightDir;
      uniform vec3 uRingNormal;
      uniform vec3 uPlanetCenter;
      uniform float uPlanetScale;
      varying vec3 vLocal;
      varying vec3 vWorldPos;

      void main() {
        float r = length(vLocal.xz);
        float px = clamp(fwidth(r), 0.0008, 0.05);
        float rl = ringRinglets(r, px);
        float tau = ringBandTau(r, px) * clamp(1.0 + rl * 2.4, 0.25, 1.9);
        float alpha = 1.0 - exp(-tau);
        if (alpha < 0.001) discard;

        vec3 cCol = vec3(0.44, 0.4, 0.35);
        vec3 bCol = vec3(0.86, 0.77, 0.6);
        vec3 aCol = vec3(0.68, 0.6, 0.48);
        vec3 col = mix(cCol, bCol, smoothstep(1.46, 1.58, r) * (1.0 - smoothstep(1.92, 2.03, r)));
        col = mix(col, aCol, smoothstep(2.02, 2.08, r));
        col *= clamp(0.94 + rl * 1.6, 0.72, 1.18);

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float mu = -dot(uLightDir, viewDir);
        float g = mix(0.38, 0.52, uNight);
        float hg = min(pow((1.0 + g * g) / max(1.0 + g * g - 2.0 * g * mu, 0.02), 1.5), 2.4);
        float sunElev = abs(dot(uRingNormal, uLightDir));
        float phaseLight = 0.24 + 1.05 * sunElev + 0.3 * hg;
        float thickAtten = 0.68 + 0.32 * exp(-tau * 0.5);

        // Planet shadow on ring with soft penumbra
        vec3 oc = vWorldPos - uPlanetCenter;
        float b = dot(oc, uLightDir);
        float distC = sqrt(max(dot(oc, oc) - b * b, 0.0));
        float shadow = 1.0;
        if (b < 0.0) shadow = smoothstep(uPlanetScale * 0.97, uPlanetScale * 1.05, distC);

        vec3 lit = col * phaseLight * thickAtten * mix(1.05, 1.25, uNight) * mix(vec3(1.04, 1.0, 0.92), vec3(1.02, 0.97, 0.9), uNight);
        lit *= mix(0.04, 1.0, shadow);
        gl_FragColor = vec4(lit, alpha);
      }
    `,
  }));
  ringMesh.renderOrder = 2;
  planetGroup.add(ringMesh);
  scene.add(planetGroup);

  uRingNormal.value.set(0, 1, 0).applyEuler(planetGroup.rotation).normalize();

  const placePlanet = () => {
    const dist = 80;
    const halfH = dist * Math.tan((camera.fov * Math.PI) / 360);
    const halfW = halfH * camera.aspect;
    const portrait = camera.aspect < 0.75;
    const ndcX = portrait ? 0.36 : 0.77;
    const ndcY = portrait ? -0.42 : 0.42;
    const sizeFactor = portrait ? 0.108 : 0.21;
    planetGroup.position.set(ndcX * halfW, ndcY * halfH, 10 - dist);
    planetGroup.scale.setScalar(halfH * sizeFactor);
    uPlanetCenter.value.copy(planetGroup.position);
    uPlanetScale.value = halfH * sizeFactor;
  };

  let viewW = window.innerWidth, viewH = window.innerHeight;
  const applyResize = (width: number, height: number) => {
    viewW = width;
    viewH = height;
    camera.aspect = width / height;
    camera.fov = width < 640 ? 62 : 50;
    camera.updateProjectionMatrix();
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, -60);
    camera.updateMatrixWorld();
    placePlanet();
  };
  applyResize(window.innerWidth, window.innerHeight);

  const ray = new Vector3();
  let isActive = false;
  const onPointerDown = (event: PointerEvent) => {
    if (!isActive || reduced) return;
    if ((event.target as HTMLElement | null)?.closest?.(IGNORE_CLICK_SELECTOR)) return;
    const ndcX = (event.clientX / viewW) * 2 - 1;
    const ndcY = -(event.clientY / viewH) * 2 + 1;
    ray.set(ndcX, ndcY, 0.5).unproject(camera).sub(camera.position).normalize();
    uBurstDir.value.copy(ray);
    uBurstTime.value = uTime.value;
  };
  window.addEventListener("pointerdown", onPointerDown, { passive: true });

  return {
    scene,
    camera,
    ready: Promise.resolve(),
    update(frame: WorldFrame) {
      isActive = true;
      uNight.value = frame.night;
      uLow.value = frame.audio.low * frame.audio.active;
      uHigh.value = frame.audio.high * frame.audio.active;
      uProduct.value = frame.product;
      uTime.value = reduced ? 14 : frame.time;

      camera.position.set(frame.pointer.x * 0.95, frame.pointer.y * 0.6, 10 + frame.travel * 1.4);
      camera.lookAt(frame.pointer.x * 0.32, frame.pointer.y * 0.22, -60);
      camera.updateMatrixWorld();
      sky.position.copy(camera.position);
      uLightDir.value.copy(lightDay).lerp(lightNight, frame.night).normalize();
      planetMesh.rotation.y = reduced ? 0.8 : frame.time * 0.006;
    },
    resize: applyResize,
    dispose() {
      window.removeEventListener("pointerdown", onPointerDown);
      disposeScene(scene);
      noiseTex.dispose();
    },
  };
}
