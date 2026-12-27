import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  Mesh,
  Object3D,
  Scene,
  ShaderMaterial,
} from "three";
import {
  animeCommonGLSL,
  animeOutputGLSL,
  bedHeightValue,
  glslHex,
  shoreZValue,
  swashReachValue,
  waveHeightValue,
  type AnimeSharedUniforms,
} from "./earth-environment";

const TAU = Math.PI * 2;
const GULL_COUNT = 24;
const FISH_MAX = 20;
const rand = (min: number, max: number) => min + Math.random() * (max - min);
const randInt = (min: number, max: number) => Math.floor(rand(min, max + 1));
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smooth01 = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (value: number, target: number, rate: number, dt: number) => value + (target - value) * Math.min(1, dt * rate);

function angleDiff(target: number, current: number) {
  let d = target - current;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}

const tmpObj = new Object3D();

function writeMatrix(
  out: Float32Array, offset: number,
  x: number, y: number, z: number,
  yaw: number, pitch: number, roll: number,
  sx: number, sy: number, sz: number,
) {
  tmpObj.position.set(x, y, z);
  tmpObj.rotation.set(pitch, yaw, roll, "YXZ");
  tmpObj.scale.set(sx, sy, sz);
  tmpObj.updateMatrix();
  tmpObj.matrix.toArray(out, offset);
}

export type HoverPoint = { kind: "sky" | "water" | "sand"; x: number; y: number; z: number };

type LifeInput = {
  time: number;
  dt: number;
  wind: number;
  windDir: number;
  hover: HoverPoint | null;
  pointerSpeed: number;
  portrait: boolean;
  night: number;
};

type EffectKind = "droplet" | "mist";
type RingOptions = { r?: number; strength?: number; duration?: number; y?: number; delay?: number };
type SplashOptions = { count?: number; power?: number; y?: number; kind?: EffectKind };

type SplashEffects = {
  emitRing: (x: number, z: number, opts?: RingOptions) => void;
  emitSplash: (x: number, z: number, opts?: SplashOptions) => void;
};

function createSplashEffects(scene: Scene, shared: AnimeSharedUniforms): SplashEffects {
  const MAX_RINGS = 48;
  const MAX_PARTICLES = 400;

  const ringGeo = new InstancedBufferGeometry();
  ringGeo.setAttribute("position", new BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, -1, 1, 0, 1, -1, 0, 1]), 3));
  const ringSpawn = new Float32Array(MAX_RINGS * 4);
  const ringParams = new Float32Array(MAX_RINGS * 4);
  for (let i = 0; i < MAX_RINGS; i += 1) ringSpawn[i * 4 + 2] = -100;
  const ringSpawnAttr = new InstancedBufferAttribute(ringSpawn, 4).setUsage(DynamicDrawUsage);
  const ringParamsAttr = new InstancedBufferAttribute(ringParams, 4).setUsage(DynamicDrawUsage);
  ringGeo.setAttribute("aSpawn", ringSpawnAttr);
  ringGeo.setAttribute("aParams", ringParamsAttr);
  ringGeo.instanceCount = MAX_RINGS;

  const ringMesh = new Mesh(ringGeo, new ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      ${animeCommonGLSL}
      attribute vec4 aSpawn;
      attribute vec4 aParams;
      varying vec2 vLocal;
      varying float vLife;
      varying float vStrength;
      varying float vSeed;
      varying float vSand;
      void main() {
        float life = (uTime - aSpawn.z) / max(aParams.x, 0.01);
        vLocal = position.xz;
        vLife = life;
        vStrength = aParams.y;
        vSeed = aParams.z;
        vSand = step(0.01, aParams.w);
        if (life < 0.0 || life > 1.0) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        float ease = 1.0 - pow(1.0 - life, 3.0);
        float s = aSpawn.w * (0.14 + 0.86 * ease);
        vec2 center = aSpawn.xy;
        float y = aParams.w > 0.01 ? aParams.w : (waveHeightAt(center, uTime) + 0.04);
        gl_Position = projectionMatrix * viewMatrix * vec4(center.x + position.x * s, y, center.y + position.z * s, 1.0);
      }
    `,
    fragmentShader: `
      ${animeCommonGLSL}
      ${animeOutputGLSL}
      varying vec2 vLocal;
      varying float vLife;
      varying float vStrength;
      varying float vSeed;
      varying float vSand;
      void main() {
        float r = length(vLocal);
        float ang = atan(vLocal.y, vLocal.x);
        float wob = 0.028 * sin(ang * 7.0 + vSeed) + 0.016 * sin(ang * 13.0 - vSeed * 1.7);
        float band1 = 1.0 - smoothstep(0.024, 0.068, abs(r - (0.8 + wob)));
        float band2 = (1.0 - smoothstep(0.012, 0.035, abs(r - (0.56 - wob * 0.5)))) * 0.55;
        float shape = clamp((band1 + band2) * pow(max(1.0 - vLife, 0.0), 1.6) * vStrength, 0.0, 1.0);
        if (shape < 0.004) discard;
        vec3 col = mix(mix(${glslHex("#FFFFFF")}, ${glslHex("#C8B896")}, vSand), ${glslHex("#DCEBFF")}, uNight);
        gl_FragColor = vec4(toScreen(col), shape * mix(0.92, 0.78, uNight));
      }
    `,
  }));
  ringMesh.frustumCulled = false;
  ringMesh.renderOrder = 5;
  scene.add(ringMesh);

  const partGeo = new InstancedBufferGeometry();
  partGeo.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  const pOrigin = new Float32Array(MAX_PARTICLES * 4);
  const pVel = new Float32Array(MAX_PARTICLES * 4);
  const pMeta = new Float32Array(MAX_PARTICLES * 2);
  for (let i = 0; i < MAX_PARTICLES; i += 1) pOrigin[i * 4 + 3] = -100;
  const pOriginAttr = new InstancedBufferAttribute(pOrigin, 4).setUsage(DynamicDrawUsage);
  const pVelAttr = new InstancedBufferAttribute(pVel, 4).setUsage(DynamicDrawUsage);
  const pMetaAttr = new InstancedBufferAttribute(pMeta, 2).setUsage(DynamicDrawUsage);
  partGeo.setAttribute("aOrigin", pOriginAttr);
  partGeo.setAttribute("aVel", pVelAttr);
  partGeo.setAttribute("aMeta", pMetaAttr);
  partGeo.instanceCount = MAX_PARTICLES;

  const partMesh = new Mesh(partGeo, new ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      ${animeCommonGLSL}
      attribute vec4 aOrigin;
      attribute vec4 aVel;
      attribute vec2 aMeta;
      varying vec2 vUv;
      varying float vLife;
      varying float vKind;
      void main() {
        float age = uTime - aOrigin.w;
        float life = age / max(aVel.w, 0.05);
        vUv = position.xy;
        vLife = life;
        vKind = aMeta.y;
        if (age < 0.0 || life > 1.0) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        float isMist = step(1.5, aMeta.y);
        vec3 wp = aOrigin.xyz + aVel.xyz * age + vec3(0.0, -5.2 * mix(1.0, 0.12, isMist) * age * age, 0.0);
        vec4 mv = viewMatrix * vec4(wp, 1.0);
        mv.xy += position.xy * aMeta.x * mix(1.0 - life * 0.45, 0.65 + life * 1.5, isMist);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      ${animeCommonGLSL}
      ${animeOutputGLSL}
      varying vec2 vUv;
      varying float vLife;
      varying float vKind;
      void main() {
        float d = length(vUv);
        float drop = smoothstep(1.0, 0.45, d);
        float star = clamp(exp(-abs(vUv.x) * 6.5) * exp(-abs(vUv.y) * 1.4) + exp(-abs(vUv.y) * 6.5) * exp(-abs(vUv.x) * 1.4) + exp(-d * d * 7.0), 0.0, 1.2);
        float mist = smoothstep(1.0, 0.05, d) * 0.55;
        float isStar = step(0.5, vKind) * (1.0 - step(1.5, vKind));
        float isMist = step(1.5, vKind);
        float shape = drop * max(0.0, 1.0 - isStar - isMist) + star * isStar + mist * isMist;
        float alpha = clamp(shape * pow(max(1.0 - vLife, 0.0), mix(1.3, 1.8, isMist)), 0.0, 1.0);
        if (alpha < 0.01) discard;
        vec3 dayCol = mix(mix(${glslHex("#FFFFFF")}, ${glslHex("#FFF4D4")}, isStar), ${glslHex("#F7F3E8")}, isMist);
        vec3 nightCol = mix(${glslHex("#CBE4FF")}, ${glslHex("#9BB8DC")}, isMist);
        vec3 col = mix(dayCol, nightCol, uNight);
        float sparkGlow = isStar * star * uNight * 1.4;
        gl_FragColor = vec4(toScreen(col) + vec3(0.75, 0.88, 1.1) * sparkGlow, alpha * mix(1.0, mix(1.0, 0.72, isMist), uNight));
      }
    `,
  }));
  partMesh.frustumCulled = false;
  partMesh.renderOrder = 6;
  scene.add(partMesh);

  let ringCursor = 0;
  let partCursor = 0;

  return {
    emitRing(x, z, { r = 2.6, strength = 1, duration = 1.55, y = 0, delay = 0 }: RingOptions = {}) {
      const i = ringCursor, o = i * 4;
      ringCursor = (ringCursor + 1) % MAX_RINGS;
      ringSpawn[o] = x; ringSpawn[o + 1] = z; ringSpawn[o + 2] = shared.uTime.value + delay; ringSpawn[o + 3] = r;
      ringParams[o] = duration; ringParams[o + 1] = strength; ringParams[o + 2] = Math.random() * 12; ringParams[o + 3] = y;
      ringSpawnAttr.addUpdateRange(o, 4);
      ringParamsAttr.addUpdateRange(o, 4);
      ringSpawnAttr.needsUpdate = true;
      ringParamsAttr.needsUpdate = true;
    },
    emitSplash(x, z, { count = 26, power = 1, y, kind = "droplet" }: SplashOptions = {}) {
      const now = shared.uTime.value;
      const isMist = kind === "mist";
      const baseY = y ?? (waveHeightValue(x, z, now) + 0.08);
      const scale = Math.sqrt(power);
      for (let n = 0; n < count; n += 1) {
        const o = partCursor * 4, m = partCursor * 2;
        partCursor = (partCursor + 1) % MAX_PARTICLES;
        const ang = Math.random() * TAU;
        const radial = isMist ? rand(0.15, 0.7) * scale : rand(0.35, 2.05) * power;
        const jx = (Math.random() - 0.5) * (isMist ? 0.5 : 0.35) * scale;
        const jz = (Math.random() - 0.5) * (isMist ? 0.5 : 0.35) * scale;
        pOrigin[o] = x + jx; pOrigin[o + 1] = baseY; pOrigin[o + 2] = z + jz; pOrigin[o + 3] = now + (isMist ? 0 : Math.random() * 0.06);
        pVel[o] = Math.cos(ang) * radial; pVel[o + 1] = isMist ? rand(0.5, 1.4) * scale : rand(2.4, 5.8) * power;
        pVel[o + 2] = Math.sin(ang) * radial; pVel[o + 3] = isMist ? rand(1.1, 1.8) : rand(0.65, 1.25);
        pMeta[m] = isMist ? rand(0.14, 0.26) * scale : rand(0.08, 0.19) * scale;
        pMeta[m + 1] = isMist ? 2 : Math.random() < 0.42 ? 1 : 0;
      }
      pOriginAttr.needsUpdate = true;
      pVelAttr.needsUpdate = true;
      pMetaAttr.needsUpdate = true;
    },
  };
}

const GULL_STAND_H = 0.23;
type GullMode = "fly" | "approach" | "ground" | "takeoff" | "depart" | "roost";

type Gull = {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  yaw: number; pitch: number; roll: number;
  scale: number; baseScale: number; phase: number; flapPhase: number;
  mode: GullMode; timer: number;
  tx: number; tz: number;
  homeAngle: number; orbitSpeed: number; orbitRadius: number; orbitHeight: number; orbitZ: number;
  flap: number; wingFold: number; legDown: number;
  peck: number; peckTimer: number; peckPhase: number; peckRemain: number;
  walkSwing: number; walkPhase: number; walkTimer: number; moving: boolean;
  gx: number; gz: number;
  delay: number; pendingTakeoff: boolean; leaving: boolean; fleeX: number; fleeZ: number;
  swoopTimer: number; rippleTimer: number; hopTimer: number;
  headYaw: number; lookTimer: number; lookTarget: number;
  stretchTimer: number; stretchLeft: number;
};

type Gulls = {
  update: (input: LifeInput) => void;
  startleSky: (x: number, z: number) => void;
  startleBeach: (x: number, z: number, radius: number) => void;
  layoutStatic: (portrait: boolean, night?: number) => void;
};

function buildGullGeometry() {
  const positions: number[] = [];
  const geo: number[] = [];
  const feathers: number[] = [];
  const indices: number[] = [];
  const vert = (x: number, y: number, z: number, part: number, wing = 0, chord = 0, fId = 0, fU = 0) => {
    positions.push(x, y, z);
    geo.push(wing, chord, part);
    feathers.push(fId, fU);
    return positions.length / 3 - 1;
  };
  const tri = (a: number, b: number, c: number) => { indices.push(a, b, c); };
  const quad = (a: number, b: number, c: number, d: number) => { indices.push(a, b, c, a, c, d); };

  const loft = (stations: number[][], rad: number, part: number, ySquash = 1) => {
    const rings: number[][] = [];
    for (const [z, w, h, cy] of stations) {
      const row: number[] = [];
      for (let k = 0; k < rad; k += 1) {
        const a = (k / rad) * TAU;
        const sn = Math.sin(a);
        row.push(vert(Math.cos(a) * w, cy + sn * h * (sn < 0 ? ySquash : 1), z, part));
      }
      rings.push(row);
    }
    for (let r = 0; r < rings.length - 1; r += 1) {
      for (let k = 0; k < rad; k += 1) {
        const kn = (k + 1) % rad;
        quad(rings[r][k], rings[r][kn], rings[r + 1][kn], rings[r + 1][k]);
      }
    }
  };

  // [z, halfW, halfH, centerY]: smooth breast -> neck -> rounded head
  loft([
    [-0.2, 0.045, 0.038, 0.022], [-0.14, 0.088, 0.072, 0.018], [-0.06, 0.122, 0.098, 0.012],
    [0.03, 0.132, 0.108, 0.01], [0.11, 0.12, 0.104, 0.016], [0.17, 0.09, 0.09, 0.042],
    [0.22, 0.068, 0.072, 0.095], [0.26, 0.064, 0.066, 0.142], [0.3, 0.058, 0.06, 0.155],
    [0.34, 0.04, 0.042, 0.148], [0.362, 0.015, 0.016, 0.139],
  ], 14, 0, 0.92);

  // Tapered bill with a slight downward hook (part = 3)
  loft([
    [0.335, 0.028, 0.024, 0.14], [0.375, 0.021, 0.019, 0.136], [0.425, 0.012, 0.011, 0.126], [0.445, 0.004, 0.005, 0.116],
  ], 6, 3);

  // Rounded fan tail (part = 4)
  const tailBase: number[] = [], tailTip: number[] = [];
  for (let k = 0; k <= 4; k += 1) {
    const t = k / 4;
    const x = (t * 2 - 1) * 0.115;
    tailBase.push(vert((t * 2 - 1) * 0.042, 0.022, -0.16, 4));
    tailTip.push(vert(x, 0.02 - Math.abs(t * 2 - 1) * 0.008, -0.38 + 0.03 * Math.pow(x / 0.115, 2), 4));
  }
  for (let k = 0; k < 4; k += 1) quad(tailBase[k], tailBase[k + 1], tailTip[k + 1], tailTip[k]);

  // Legs with slight ankle bend + webbed feet (part = 2)
  for (const s of [-1, 1]) {
    const hx = s * 0.058;
    const legRings: number[][] = [];
    for (const [zOff, r, ly] of [[0.015, 0.014, -0.055], [0.002, 0.011, -0.16], [0.014, 0.01, -0.224]]) {
      const row: number[] = [];
      for (let k = 0; k < 5; k += 1) {
        const a = (k / 5) * TAU;
        row.push(vert(hx + Math.cos(a) * r, ly, zOff + Math.sin(a) * r, 2));
      }
      legRings.push(row);
    }
    for (let r = 0; r < legRings.length - 1; r += 1) {
      for (let k = 0; k < 5; k += 1) {
        const kn = (k + 1) % 5;
        quad(legRings[r][k], legRings[r][kn], legRings[r + 1][kn], legRings[r + 1][k]);
      }
    }
    const footY = -0.228, fx = s * 0.064, fz = 0.014;
    const ankle = vert(fx, footY, fz, 2);
    const t1 = vert(fx - 0.032, footY + 0.002, fz + 0.05, 2);
    const t2 = vert(fx, footY, fz + 0.064, 2);
    const t3 = vert(fx + 0.032, footY + 0.002, fz + 0.05, 2);
    if (s > 0) { tri(ankle, t1, t2); tri(ankle, t2, t3); } else { tri(ankle, t2, t1); tri(ankle, t3, t2); }
  }

  // Gull wing (part = 1): cambered inner wing + hand base + 4 slotted primary feather blades
  const stations = [
    [0.075, 0.165, -0.135, 0.05, 0.04],
    [0.24, 0.175, -0.155, 0.066, 0.26],
    [0.42, 0.16, -0.14, 0.073, 0.45],
    [0.58, 0.115, -0.155, 0.07, 0.61],
    [0.72, 0.045, -0.17, 0.064, 0.76],
  ];
  const emitWingGrid = (grid: number[][], s: number) => {
    for (let r = 0; r < grid.length - 1; r += 1) {
      for (let c = 0; c < grid[r].length - 1; c += 1) {
        if (s > 0) quad(grid[r][c], grid[r + 1][c], grid[r + 1][c + 1], grid[r][c + 1]);
        else quad(grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]);
      }
    }
  };
  for (const s of [-1, 1]) {
    const grid: number[][] = [];
    for (const [x, lead, trail, y, w] of stations) {
      const row: number[] = [];
      for (const chord of [0, 0.34, 0.67, 1]) {
        const z = lead + (trail - lead) * chord;
        const yc = y + Math.sin(chord * Math.PI) * 0.016 * (1 - w * 0.5);
        row.push(vert(s * x, yc, z, 1, w, chord));
      }
      grid.push(row);
    }
    emitWingGrid(grid, s);

    for (let f = 0; f < 4; f += 1) {
      const rootX = 0.7 + f * 0.012;
      const rootZc = 0.012 - f * 0.05;
      const tipX = 1.03 - f * 0.042;
      const tipZ = -0.2 - f * 0.038;
      const tipW = 1.06 - f * 0.02;
      const fGrid: number[][] = [];
      for (const u of [0, 0.5, 1]) {
        const row: number[] = [];
        const chordW = 0.062 * (1 - u * 0.78);
        for (const c of [0, 0.5, 1]) {
          const px = rootX + (tipX - rootX) * u;
          const pz = rootZc + (tipZ - rootZc) * u + (c - 0.5) * chordW;
          const py = 0.064 + (0.056 - f * 0.003 - 0.064) * u + Math.sin(c * Math.PI) * 0.006 * (1 - u);
          row.push(vert(s * px, py, pz, 1, 0.76 + (tipW - 0.76) * u, c, f + 1, u));
        }
        fGrid.push(row);
      }
      emitWingGrid(fGrid, s);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aGeo", new Float32BufferAttribute(geo, 3));
  geometry.setAttribute("aFeather", new Float32BufferAttribute(feathers, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createSeagulls(
  scene: Scene,
  shared: AnimeSharedUniforms,
  effects: SplashEffects,
  canLandAt: (x: number, z: number) => boolean,
): Gulls {
  const geometry = buildGullGeometry();
  const poseArr = new Float32Array(GULL_COUNT * 4);
  const extraArr = new Float32Array(GULL_COUNT * 3);
  const poseAttr = new InstancedBufferAttribute(poseArr, 4).setUsage(DynamicDrawUsage);
  const extraAttr = new InstancedBufferAttribute(extraArr, 3).setUsage(DynamicDrawUsage);
  geometry.setAttribute("aPose", poseAttr);
  geometry.setAttribute("aExtra", extraAttr);

  const material = new ShaderMaterial({
    uniforms: shared,
    side: DoubleSide,
    vertexShader: `
      ${animeCommonGLSL}
      attribute vec3 aGeo;
      attribute vec2 aFeather;
      attribute vec4 aPose;
      attribute vec3 aExtra;
      varying float vWing;
      varying float vChord;
      varying float vPart;
      varying vec3 vNormalW;
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;

      vec3 headRot(vec3 v, float yaw, float rollA, float peckA) {
        float cy = cos(yaw), sy = sin(yaw);
        v = vec3(v.x * cy + v.z * sy, v.y, -v.x * sy + v.z * cy);
        float cr = cos(rollA), sr = sin(rollA);
        v = vec3(v.x * cr - v.y * sr, v.x * sr + v.y * cr, v.z);
        float cp = cos(peckA), sp = sin(peckA);
        return vec3(v.x, v.y * cp - v.z * sp, v.y * sp + v.z * cp);
      }
      vec3 rotZAxis(vec3 v, float a) {
        float c = cos(a), s = sin(a);
        return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z);
      }
      vec3 rotXAxis(vec3 v, float a) {
        float c = cos(a), s = sin(a);
        return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
      }
      vec3 rotYAxis(vec3 v, float a) {
        float c = cos(a), s = sin(a);
        return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
      }

      void main() {
        float wing = aGeo.x, chord = aGeo.y, part = aGeo.z;
        float phase = aPose.x, intensity = aPose.y, legDown = aPose.z, peck = aPose.w;
        float wingFold = aExtra.x, walkSwing = aExtra.y, headYaw = aExtra.z;

        vec3 p = position;
        vec3 localN = normal;
        float hw = part > 2.5 && part < 3.5 ? 1.0 : (part < 0.5 ? smoothstep(0.15, 0.27, position.z) : 0.0);
        if (hw > 0.001) {
          vec3 piv = vec3(0.0, 0.045, 0.19);
          float yaw = headYaw * hw, rollA = -headYaw * 0.35 * hw, peckA = peck * 1.58 * hw;
          p = piv + headRot(p - piv, yaw, rollA, peckA) + vec3(0.0, -peck * 0.015 * hw, peck * 0.025 * hw);
          localN = headRot(localN, yaw, rollA, peckA);
        } else if (part > 1.5 && part < 2.5) {
          float hipY = -0.055;
          float below = hipY - p.y;
          p.y = hipY - below * mix(0.16, 1.0, legDown);
          p.z -= below * (1.0 - legDown) * 0.9;
          float swing = walkSwing * (position.x > 0.0 ? 1.0 : -1.0) * 0.5 * legDown;
          float ly = p.y - hipY, lz = p.z - 0.012;
          p.y = hipY + ly * cos(swing) - lz * sin(swing);
          p.z = 0.012 + ly * sin(swing) + lz * cos(swing);
        }

        if (part > 3.5) {
          vec3 piv = vec3(0.0, 0.022, -0.16);
          float tailSpread = 1.0 + legDown * 0.36 + intensity * 0.08;
          vec3 tp = vec3(p.x * tailSpread, p.y, p.z);
          float tailPitch = -legDown * 0.24 + sin(phase) * 0.05 * intensity;
          p = piv + rotXAxis(tp - piv, tailPitch);
          localN = rotXAxis(localN, tailPitch);
        }

        if (wing > 0.001) {
          float sxSign = position.x >= 0.0 ? 1.0 : -1.0;
          float s = phase - wing * 0.38;
          float glide = 1.0 - smoothstep(0.16, 0.5, intensity);
          float upstroke = max(cos(s), 0.0);
          float elev = sin(s) * mix(0.08, 0.58, intensity) + 0.14 * glide;
          float flexZ = sin(s - 0.45) * mix(0.04, 0.14, intensity) - upstroke * intensity * 0.16 - 0.16 * glide;
          float tIn = sxSign * elev;
          float tOut = sxSign * (elev + flexZ);
          float sweepIn = sxSign * upstroke * intensity * 0.06;
          float sweepOut = sxSign * (upstroke * intensity * 0.42 + 0.04 * intensity);
          float fId = aFeather.x, fU = aFeather.y;
          vec3 wPos = position;
          if (fId > 0.5) {
            float openWing = 1.0 - wingFold;
            float splayAmt = clamp(intensity * 0.75 + legDown * 0.65, 0.0, 1.0) * openWing;
            float fanZ = (fId - 2.5) * (0.018 + 0.046 * splayAmt) * fU * openWing;
            float flexY = (sin(phase - 0.95 - (fId - 1.0) * 0.14) * 0.075 * intensity - upstroke * intensity * 0.06) * fU * fU * openWing;
            wPos += vec3(0.0, flexY, fanZ);
          }
          vec3 S = vec3(sxSign * 0.075, 0.05, 0.015);
          vec3 W0 = vec3(sxSign * 0.42, 0.073, 0.01);
          vec3 W = S + rotYAxis(rotZAxis(W0 - S, tIn), sweepIn);
          vec3 pIn = S + rotYAxis(rotZAxis(wPos - S, tIn), sweepIn);
          vec3 pOut = W + rotYAxis(rotZAxis(wPos - W0, tOut), sweepOut);
          float wBlend = smoothstep(0.3, 0.55, wing);
          float twistA = -cos(s - 0.2) * mix(0.02, 0.16, intensity) * smoothstep(0.05, 0.5, wing);
          vec3 axisP = vec3(0.0, 0.06, 0.03);
          vec3 flyP = axisP + rotXAxis(mix(pIn, pOut, wBlend) - axisP, sxSign * twistA);

          float ft = clamp(wing, 0.0, 1.0);
          // Folded wing draped on upper flank: px decreases with chord, pz decreases with span -> consistent +Y/+X outward normal
          float kx = sxSign * mix(0.128 - ft * 0.05, 0.062 - ft * 0.025, chord);
          float ky = mix(0.062 - ft * 0.02, 0.11 - ft * 0.035, chord) + sin(chord * 3.14159) * 0.008;
          float kz = mix(0.12, -0.3, ft) - chord * 0.01;

          p = mix(flyP, vec3(kx, ky, kz), wingFold);
          vec3 nIn = rotYAxis(rotZAxis(vec3(0.0, 1.0, 0.0), tIn), sweepIn);
          vec3 nOut = rotYAxis(rotZAxis(vec3(0.0, 1.0, 0.0), tOut), sweepOut);
          vec3 flyN = normalize(rotXAxis(mix(nIn, nOut, wBlend), sxSign * twistA));
          vec3 foldN = normalize(vec3(sxSign * 0.7, 0.7, 0.05));
          localN = normalize(mix(flyN, foldN, wingFold));
        }

        mat4 im = modelMatrix * instanceMatrix;
        vec4 wp = im * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(im) * localN);
        vLocalPos = position;
        vWing = wing;
        vChord = chord;
        vPart = part;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      ${animeCommonGLSL}
      ${animeOutputGLSL}
      varying float vWing;
      varying float vChord;
      varying float vPart;
      varying vec3 vNormalW;
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      void main() {
        vec3 n = normalize(vNormalW) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 lightDir = normalize(mix(uSunDir, uMoonDir, uNight));

        float ndl = dot(n, lightDir);
        float lit = smoothstep(-0.35, 0.85, ndl);
        lit = mix(lit, floor(lit * 3.0 + 0.5) / 3.0, 0.18);

        vec3 dayWhite = mix(${glslHex("#C6D1E0")}, ${glslHex("#FAF8F2")}, lit);
        dayWhite = mix(dayWhite, ${glslHex("#EBD3B4")}, max(-n.y, 0.0) * 0.28 * (1.0 - uNight));
        vec3 nightWhite = mix(${glslHex("#5E7398")}, ${glslHex("#EEF4FF")}, lit);
        vec3 col = mix(dayWhite, nightWhite, uNight);

        if (vPart > 0.5 && vPart < 1.5) {
          float tipMask = smoothstep(0.68, 0.85, vWing);
          if (gl_FrontFacing) {
            vec3 mantle = mix(mix(${glslHex("#9BAAC0")}, ${glslHex("#CFD9E6")}, lit), mix(${glslHex("#5C74A2")}, ${glslHex("#9CB4DC")}, lit), uNight);
            col = mix(col, mantle, 0.94 * (1.0 - tipMask)) * mix(1.0, 0.95, smoothstep(0.8, 1.0, vChord));
          } else {
            vec3 underGrey = mix(${glslHex("#BAC7DA")}, ${glslHex("#7E96BE")}, uNight);
            col = mix(col, underGrey, smoothstep(0.4, 0.75, vWing) * 0.62);
          }
          vec3 tipCol = mix(${glslHex("#293244")}, ${glslHex("#202A3F")}, uNight);
          col = mix(col, tipCol, tipMask * 0.94);
          float mirror = smoothstep(0.92, 0.97, vWing) * (1.0 - smoothstep(0.75, 1.0, abs(vChord - 0.45) * 2.0));
          col = mix(col, mix(${glslHex("#FFFDF7")}, ${glslHex("#DCEBFF")}, uNight), mirror * step(0.5, tipMask));
          float featherFade = 1.0 - smoothstep(0.03, 0.09, fwidth(vChord));
          col *= 1.0 + sin(vChord * 38.0 + vWing * 10.0) * 0.035 * featherFade;
        } else if (vPart > 2.5 && vPart < 3.5) {
          col = mix(${glslHex("#F2B63D")}, ${glslHex("#C89E4E")}, uNight);
          float spot = smoothstep(0.4, 0.412, vLocalPos.z) * (1.0 - smoothstep(0.123, 0.13, vLocalPos.y));
          col = mix(col, mix(${glslHex("#DE5238")}, ${glslHex("#B64B42")}, uNight), spot * 0.95);
        } else if (vPart > 1.5 && vPart < 2.5) {
          col = mix(${glslHex("#D79588")}, ${glslHex("#8F7E96")}, uNight);
        } else if (vPart < 0.5) {
          vec3 eyeC = vec3(sign(vLocalPos.x) * 0.052, 0.158, 0.302);
          float ed = length((vLocalPos - eyeC) * vec3(1.0, 1.0, 0.85));
          float eyeRing = smoothstep(0.015, 0.017, ed) * (1.0 - smoothstep(0.022, 0.025, ed));
          col = mix(col, mix(${glslHex("#EDE5CF")}, ${glslHex("#B9CBE8")}, uNight), eyeRing * 0.8);
          float eye = 1.0 - smoothstep(0.012, 0.016, ed);
          col = mix(col, mix(${glslHex("#1D2432")}, ${glslHex("#0D1526")}, uNight), eye);
          float glint = 1.0 - smoothstep(0.003, 0.0055, length(vLocalPos - eyeC - vec3(sign(vLocalPos.x) * 0.004, 0.006, 0.004)));
          col = mix(col, vec3(1.0), glint * step(0.5, eye));
        }

        // Subsurface light transmission through flight feathers when backlit by sun/moon
        vec3 viewRay = normalize(vWorldPos - cameraPosition);
        float towardSun = pow(max(dot(viewRay, lightDir), 0.0), 7.0);
        float backFaceLit = pow(max(dot(-n, lightDir), 0.0), 1.5);
        float transW = vPart > 0.5 && vPart < 1.5 ? 1.0 - smoothstep(0.72, 0.9, vWing) * 0.85 : 0.2;
        float trans = towardSun * backFaceLit * transW * mix(0.55, 0.2, uNight);
        col = mix(col, mix(${glslHex("#FFD79A")}, ${glslHex("#BFD8FF")}, uNight), clamp(trans, 0.0, 0.5));

        float rim = pow(1.0 - max(dot(n, normalize(vec3(lightDir.x, lightDir.y + 0.4, lightDir.z))), 0.0), 3.0);
        col = mix(col, mix(${glslHex("#FFF4DC")}, ${glslHex("#CFE6FF")}, uNight), rim * 0.16 * (1.0 - step(1.5, vPart) * step(vPart, 2.5)));
        gl_FragColor = vec4(toScreen(col), 1.0);
      }
    `,
  });
  const mesh = new InstancedMesh(geometry, material, GULL_COUNT);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const mArr = mesh.instanceMatrix.array as Float32Array;

  const shadowGeo = new BufferGeometry();
  shadowGeo.setAttribute("position", new Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
  shadowGeo.setIndex([0, 2, 1, 0, 3, 2]);
  const shadowAlpha = new Float32Array(GULL_COUNT);
  const shadowAttr = new InstancedBufferAttribute(shadowAlpha, 1).setUsage(DynamicDrawUsage);
  shadowGeo.setAttribute("aAlpha", shadowAttr);
  const shadowMesh = new InstancedMesh(shadowGeo, new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float aAlpha;
      varying vec2 vLocal;
      varying float vAlpha;
      void main() {
        vLocal = position.xz;
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vLocal;
      varying float vAlpha;
      void main() {
        float a = 1.0 - min(dot(vLocal, vLocal), 1.0);
        a = a * a * vAlpha;
        if (a < 0.004) discard;
        gl_FragColor = vec4(0.14, 0.16, 0.24, a);
      }
    `,
  }), GULL_COUNT);
  shadowMesh.instanceMatrix.setUsage(DynamicDrawUsage);
  shadowMesh.frustumCulled = false;
  shadowMesh.renderOrder = 1;
  scene.add(shadowMesh);
  const sArr = shadowMesh.instanceMatrix.array as Float32Array;

  const gulls: Gull[] = [];
  for (let i = 0; i < GULL_COUNT; i += 1) {
    const homeAngle = Math.random() * TAU;
    const orbitRadius = rand(5, 14);
    const orbitHeight = rand(5.2, 12.4);
    const orbitZ = rand(-30, -13);
    const x = 6 + Math.cos(homeAngle) * orbitRadius;
    const z = orbitZ + Math.sin(homeAngle) * orbitRadius * 0.7;
    const yaw = homeAngle + Math.PI * 0.5;
    const s = rand(0.76, 0.88);
    gulls.push({
      x, y: orbitHeight + rand(-1, 1), z,
      vx: Math.cos(yaw) * 4.4, vy: 0, vz: Math.sin(yaw) * 4.4,
      yaw, pitch: 0, roll: 0,
      scale: s, baseScale: s, phase: Math.random() * 100, flapPhase: Math.random() * TAU,
      mode: "fly", timer: rand(5, 24),
      tx: x, tz: z,
      homeAngle, orbitSpeed: rand(0.13, 0.24) * (Math.random() < 0.35 ? -1 : 1), orbitRadius, orbitHeight, orbitZ,
      flap: 0.4, wingFold: 0, legDown: 0,
      peck: 0, peckTimer: rand(0.5, 4), peckPhase: 0, peckRemain: 0,
      walkSwing: 0, walkPhase: 0, walkTimer: rand(1.5, 6), moving: false,
      gx: x, gz: z,
      delay: 0, pendingTakeoff: false, leaving: false, fleeX: 0, fleeZ: -1,
      swoopTimer: 0, rippleTimer: 0, hopTimer: 0,
      headYaw: 0, lookTimer: rand(0.5, 3), lookTarget: 0,
      stretchTimer: rand(4, 14), stretchLeft: 0,
    });
  }

  const rollOrbit = (g: Gull, close: boolean) => {
    g.orbitZ = close ? rand(-15.5, -7.5) : rand(-32, -15);
    g.orbitRadius = close ? rand(4, 7.5) : rand(5, 13.5);
    g.orbitHeight = close ? rand(4.3, 8.0) : rand(6.4, 12.8);
  };
  for (let i = 0; i < gulls.length; i += 1) rollOrbit(gulls[i], i % 3 === 0);

  const groundSpotFree = (x: number, z: number, self: Gull) => {
    if (!canLandAt(x, z)) return false;
    return !gulls.some((o) => {
      if (o === self || (o.mode !== "ground" && o.mode !== "approach")) return false;
      const ox = o.mode === "approach" ? o.tx : o.x;
      const oz = o.mode === "approach" ? o.tz : o.z;
      const dx = ox - x, dz = oz - z;
      return dx * dx + dz * dz < 0.5;
    });
  };

  const findBeachTarget = (self: Gull, portrait: boolean, nearFriend: boolean) => {
    let friend: Gull | null = null;
    if (nearFriend) {
      let seen = 0;
      for (const o of gulls) {
        if (o !== self && o.mode === "ground") {
          seen += 1;
          if (Math.random() < 1 / seen) friend = o;
        }
      }
    }
    const maxX = portrait ? 4.5 : 8.5;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      let cx: number, cz: number;
      if (friend && attempt < 24) {
        cx = friend.x + rand(-1.9, 1.9);
        cz = friend.z + rand(-1.1, 1.1);
      } else {
        cx = rand(-maxX, maxX);
        cz = shoreZValue(cx) + rand(1.9, 5.2);
      }
      if (Math.abs(cx) > maxX || bedHeightValue(cx, cz) < 0.08) continue;
      if (groundSpotFree(cx, cz, self)) {
        self.tx = cx;
        self.tz = cz;
        return true;
      }
    }
    return false;
  };

  const enterGround = (g: Gull) => {
    g.mode = "ground";
    g.timer = rand(10, 28);
    g.vx = 0; g.vy = 0; g.vz = 0;
    g.gx = g.x; g.gz = g.z;
    g.peckTimer = rand(0.4, 2.4);
    g.walkTimer = rand(2, 6);
    g.moving = false;
    g.roll = 0;
    g.pendingTakeoff = false;
    g.stretchTimer = rand(5, 14);
    g.stretchLeft = 0;
    g.lookTimer = rand(0.4, 1.8);
    effects.emitSplash(g.x, g.z, { count: 4, power: 0.2, y: bedHeightValue(g.x, g.z) + 0.04, kind: "mist" });
  };

  const requestTakeoff = (g: Gull, fromX: number, fromZ: number, staggered: boolean) => {
    if (g.mode === "takeoff" || g.mode === "fly" || g.mode === "roost" || g.mode === "depart") return;
    g.leaving = false;
    const delay = staggered ? rand(0.03, 0.34) : 0;
    if (!g.pendingTakeoff || delay < g.delay) {
      g.fleeX = g.x - fromX + rand(-0.8, 0.8);
      g.fleeZ = g.z - fromZ - 0.9 + rand(-0.5, 0.5);
    }
    g.delay = g.pendingTakeoff ? Math.min(g.delay, delay) : delay;
    g.pendingTakeoff = true;
  };

  const launchNow = (g: Gull, time: number) => {
    g.mode = "takeoff";
    g.pendingTakeoff = false;
    g.delay = 0;
    g.timer = rand(1.35, 1.9);
    const hasFlee = Math.hypot(g.fleeX, g.fleeZ) > 0.1;
    g.yaw = (hasFlee ? Math.atan2(g.fleeX, g.fleeZ) : Math.random() * TAU) + rand(-0.35, 0.35);
    const spd = rand(2.4, 3.6);
    g.vx = Math.sin(g.yaw) * spd;
    g.vz = Math.cos(g.yaw) * spd - 0.6;
    g.vy = rand(2.2, 3.2);
    g.flap = 1;
    g.peck = 0;
    g.peckRemain = 0;
    g.moving = false;
    g.walkSwing = 0;
    g.stretchLeft = 0;
    g.lookTarget = 0;
    g.homeAngle = Math.random() * TAU;
    if (g.z - shoreZValue(g.x) < 2.5) {
      effects.emitSplash(g.x, g.z, { count: 5, power: 0.35, y: waveHeightValue(g.x, g.z, time) + 0.05 });
    } else {
      effects.emitSplash(g.x, g.z, { count: 3, power: 0.18, y: bedHeightValue(g.x, g.z) + 0.04, kind: "mist" });
    }
  };

  const startleSky = (x: number, z: number) => {
    for (const g of gulls) {
      if (g.mode !== "fly" && g.mode !== "takeoff") continue;
      const dx = g.x - x, dz = g.z - z;
      const d = Math.hypot(dx, dz);
      if (d > 24) continue;
      const power = rand(5.5, 9.5) / (d + 0.2);
      g.vx += dx * power;
      g.vz += dz * power;
      g.vy += rand(2.0, 4.2);
      g.timer = Math.max(g.timer, 4 + Math.random() * 4);
    }
  };

  const startleBeach = (x: number, z: number, radius: number) => {
    for (const g of gulls) {
      const dx = g.x - x, dz = g.z - z;
      const d = Math.hypot(dx, dz);
      if (d > radius) continue;
      if (g.mode === "ground" || g.mode === "approach") {
        requestTakeoff(g, x, z, true);
      } else if (g.mode === "fly" && g.y < 7) {
        const inv = 2.6 / (d + 0.2);
        g.vx += dx * inv;
        g.vz += dz * inv;
        g.vy += 1.8;
        g.timer = Math.max(g.timer, 6);
      }
    }
  };

  const flush = () => {
    mesh.instanceMatrix.needsUpdate = true;
    shadowMesh.instanceMatrix.needsUpdate = true;
    poseAttr.needsUpdate = true;
    extraAttr.needsUpdate = true;
    shadowAttr.needsUpdate = true;
  };

  const writeBird = (g: Gull, i: number) => {
    writeMatrix(mArr, i * 16, g.x, g.y - g.peck * 0.012 * g.scale, g.z, g.yaw, g.pitch, g.roll, g.scale, g.scale, g.scale);
    poseArr[i * 4] = g.flapPhase; poseArr[i * 4 + 1] = g.flap; poseArr[i * 4 + 2] = g.legDown; poseArr[i * 4 + 3] = g.peck;
    extraArr[i * 3] = g.wingFold; extraArr[i * 3 + 1] = g.walkSwing; extraArr[i * 3 + 2] = g.headYaw;

    const footY = bedHeightValue(g.x, g.z);
    const heightAbove = Math.max(0, g.y - footY - (GULL_STAND_H * g.scale * Math.max(g.legDown, 0.15)));
    shadowAlpha[i] = g.mode === "ground" ? 0.4 : g.mode === "approach" || g.mode === "takeoff" ? 0.28 / (1 + heightAbove * 0.85) : 0;
    const spread = 0.17 * g.scale * (1 + Math.min(heightAbove, 4) * 0.18);
    writeMatrix(sArr, i * 16, g.x - 0.025, footY + 0.016, g.z + 0.03, g.yaw, 0, 0, spread, 1, spread * 2);
  };

  let targetNight = -1;
  let activeTarget = 0;
  let groundCap = 5;
  let rollTimer = 30;
  let mixTimer = 0.5;
  let needsSnap = true;

  const rollTargets = (isNight: boolean, portrait: boolean) => {
    activeTarget = isNight ? randInt(5, 9) : randInt(15, 23);
    groundCap = portrait ? (isNight ? randInt(1, 2) : randInt(3, 5)) : (isNight ? randInt(1, 3) : randInt(5, 9));
  };

  const setRoost = (g: Gull) => {
    g.mode = "roost";
    g.scale = 0;
    g.vx = 0; g.vy = 0; g.vz = 0;
    g.pendingTakeoff = false;
    g.leaving = false;
    g.peck = 0; g.peckRemain = 0;
  };

  const spawnFromSea = (g: Gull) => {
    g.mode = "fly";
    g.baseScale = rand(0.76, 0.88);
    g.scale = 0;
    g.x = rand(-18, 20);
    g.z = rand(-92, -74);
    g.y = rand(8, 14);
    g.yaw = Math.atan2(-g.x * 0.25, 60);
    g.vx = Math.sin(g.yaw) * 4.5; g.vy = 0; g.vz = Math.cos(g.yaw) * 4.5;
    g.timer = rand(8, 18);
    g.swoopTimer = 0;
    g.wingFold = 0; g.flap = 0.7; g.legDown = 0;
    g.homeAngle = Math.random() * TAU;
    rollOrbit(g, Math.random() < 0.32);
  };

  const layoutPopulation = (portrait: boolean, isNight: boolean) => {
    rollTargets(isNight, portrait);
    let placed = 0, active = 0;
    for (const g of gulls) {
      if (placed < groundCap && findBeachTarget(g, portrait, placed % 3 !== 2)) {
        g.mode = "ground";
        g.scale = g.baseScale;
        g.x = g.tx; g.z = g.tz;
        g.y = bedHeightValue(g.x, g.z) + GULL_STAND_H * g.scale;
        g.yaw = rand(-Math.PI, Math.PI);
        g.pitch = -0.05;
        g.gx = g.x; g.gz = g.z;
        g.timer = rand(8, 26);
        g.wingFold = 1; g.legDown = 1; g.flap = 0;
        g.peck = Math.random() < 0.35 ? 0.65 : 0;
        placed += 1; active += 1;
      } else if (active < activeTarget) {
        g.mode = "fly";
        g.scale = g.baseScale;
        rollOrbit(g, active % 3 === 0);
        g.homeAngle = Math.random() * TAU;
        g.x = 6 + Math.cos(g.homeAngle) * g.orbitRadius;
        g.z = g.orbitZ + Math.sin(g.homeAngle) * g.orbitRadius * 0.7;
        g.y = g.orbitHeight + rand(-1, 1);
        g.yaw = g.homeAngle + Math.PI * 0.5;
        g.vx = Math.cos(g.yaw) * 4.4; g.vy = 0; g.vz = Math.sin(g.yaw) * 4.4;
        g.wingFold = 0; g.legDown = 0; g.flap = 0.4; g.peck = 0;
        g.timer = rand(5, 24);
        active += 1;
      } else {
        setRoost(g);
      }
    }
  };

  const placeInitial = (portrait: boolean, night = shared.uNight.value) => {
    layoutPopulation(portrait, night > 0.5);
    targetNight = -1;
    needsSnap = true;
    for (let i = 0; i < GULL_COUNT; i += 1) writeBird(gulls[i], i);
    flush();
  };

  const pickGull = (wantRoost: boolean) => {
    let chosen: Gull | null = null, seen = 0;
    for (const g of gulls) {
      const isRoost = g.mode === "roost";
      if (wantRoost ? !isRoost : isRoost || g.mode === "depart" || g.leaving) continue;
      seen += 1;
      if (Math.random() < 1 / seen) chosen = g;
    }
    return chosen;
  };

  return {
    startleSky,
    startleBeach,
    layoutStatic: placeInitial,
    update(input) {
      const { time, dt, portrait, hover } = input;
      const isNight = input.night > 0.5;
      if (needsSnap) {
        needsSnap = false;
        targetNight = isNight ? 1 : 0;
        layoutPopulation(portrait, isNight);
      } else if (targetNight !== (isNight ? 1 : 0)) {
        targetNight = isNight ? 1 : 0;
        rollTargets(isNight, portrait);
      }
      rollTimer -= dt;
      if (rollTimer <= 0) {
        rollTimer = rand(26, 46);
        rollTargets(isNight, portrait);
      }
      mixTimer -= dt;
      if (mixTimer <= 0) {
        mixTimer = rand(0.45, 0.85);
        let residentNow = 0;
        for (const g of gulls) if (g.mode !== "roost" && g.mode !== "depart" && !g.leaving) residentNow += 1;
        if (residentNow > activeTarget) {
          const g = pickGull(false);
          if (g) {
            if (g.mode === "ground" || g.mode === "approach") {
              requestTakeoff(g, g.x, g.z + 1.2, true);
              g.leaving = true;
            } else {
              g.mode = "depart";
              g.pendingTakeoff = false;
            }
          }
        } else if (residentNow < activeTarget) {
          const g = pickGull(true);
          if (g) spawnFromSea(g);
        }
      }

      const anchorX = portrait ? 2.4 + Math.sin(time * 0.09) * 1.4 : 6.5 + Math.sin(time * 0.077) * 6.5;
      const boundsMinX = portrait ? -9 : -22;
      const boundsMaxX = portrait ? 9 : 28;
      const maxGrounded = groundCap;
      let groundedCount = 0;
      for (const g of gulls) if (g.mode === "ground" || g.mode === "approach") groundedCount += 1;

      for (let i = 0; i < GULL_COUNT; i += 1) {
        const g = gulls[i];
        if (g.mode === "roost") {
          writeBird(g, i);
          continue;
        }
        g.delay = Math.max(0, g.delay - dt);
        g.flapPhase += dt * (10.5 + g.flap * 10.5);

        if (g.mode === "ground") {
          const groundY = bedHeightValue(g.x, g.z);
          g.legDown = damp(g.legDown, 1, 12, dt);

          const inland = g.z - shoreZValue(g.x);
          const swash = swashReachValue(g.x, time);
          g.hopTimer = Math.max(0, g.hopTimer - dt);
          if (inland < swash + 0.15) {
            g.stretchLeft = 0;
            if (g.hopTimer <= 0) {
              g.hopTimer = 2.2;
              effects.emitRing(g.x, g.z + 0.15, { r: 0.65, strength: 0.35, duration: 0.85, y: Math.max(groundY + 0.03, waveHeightValue(g.x, g.z, time) + 0.03) });
            }
            if (Math.random() < dt * 2.6) {
              requestTakeoff(g, g.x, g.z + 1.5, false);
            } else if (!g.moving && groundSpotFree(g.x, g.z + 0.9, g)) {
              g.gx = g.x; g.gz = g.z + 0.9; g.moving = true;
            }
          }

          if (hover?.kind === "sand" && input.pointerSpeed > 560 && Math.hypot(g.x - hover.x, g.z - hover.z) < 3.6) {
            requestTakeoff(g, hover.x, hover.z, false);
          }

          g.timer -= dt;
          if (g.timer <= 0) requestTakeoff(g, g.x + rand(-1, 1), g.z + 1.5, false);

          g.stretchTimer -= dt;
          if (g.stretchTimer <= 0 && !g.moving && g.peckRemain <= 0 && !g.pendingTakeoff && inland >= swash + 0.2) {
            g.stretchTimer = rand(10, 20);
            g.stretchLeft = 1.15;
          }

          g.walkTimer -= dt;
          if (g.walkTimer <= 0 && !g.moving && g.peckRemain <= 0 && !g.pendingTakeoff && g.stretchLeft <= 0) {
            g.walkTimer = rand(2.5, 7);
            const ang = g.yaw + rand(-1.2, 1.2);
            const dist = rand(0.3, 0.85);
            const nx = g.x + Math.sin(ang) * dist, nz = g.z + Math.cos(ang) * dist;
            if (nz - shoreZValue(nx) > Math.max(1.5, swash + 0.5) && groundSpotFree(nx, nz, g)) {
              g.gx = nx; g.gz = nz; g.moving = true;
            }
          }

          if (g.moving) {
            const dx = g.gx - g.x, dz = g.gz - g.z;
            const dist = Math.hypot(dx, dz);
            if (dist < 0.05) {
              g.moving = false;
              g.walkSwing = 0;
            } else {
              g.yaw += clamp(angleDiff(Math.atan2(dx, dz), g.yaw), -4 * dt, 4 * dt);
              const step = Math.min(dist, 0.4 * dt);
              g.x += (dx / dist) * step;
              g.z += (dz / dist) * step;
              g.walkPhase += dt * 13;
              g.walkSwing = Math.sin(g.walkPhase);
            }
          } else {
            g.walkSwing = damp(g.walkSwing, 0, 10, dt);
            g.peckTimer -= dt;
            if (g.peckTimer <= 0 && g.peckRemain <= 0 && g.stretchLeft <= 0) {
              g.peckRemain = Math.floor(rand(2, 5));
              g.peckPhase = 0;
              g.peckTimer = rand(1.8, 5.5);
            }
          }

          if (g.peckRemain > 0 && !g.moving && !g.pendingTakeoff) {
            g.peckPhase += dt / 0.4;
            if (g.peckPhase >= 1) {
              g.peckPhase = 0;
              g.peckRemain -= 1;
            }
            g.peck = damp(g.peck, Math.sin(clamp(g.peckPhase, 0, 1) * Math.PI), 24, dt);
          } else {
            g.peck = damp(g.peck, 0, 10, dt);
          }

          if (g.stretchLeft > 0 && !g.pendingTakeoff) {
            g.stretchLeft = Math.max(0, g.stretchLeft - dt);
            const env = Math.sin(clamp(g.stretchLeft / 1.15, 0, 1) * Math.PI);
            g.wingFold = damp(g.wingFold, 1 - env * 0.88, 9, dt);
            g.flap = damp(g.flap, env * 0.85, 10, dt);
          } else {
            g.wingFold = damp(g.wingFold, 1, 7, dt);
            g.flap = damp(g.flap, 0, 8, dt);
          }

          g.lookTimer -= dt;
          if (g.lookTimer <= 0) {
            g.lookTimer = rand(1.4, 4.2);
            g.lookTarget = Math.random() < 0.35 ? 0 : rand(-0.62, 0.62);
          }
          g.headYaw = damp(g.headYaw, g.lookTarget * (g.peckRemain > 0 ? 0.3 : 1), 5, dt);

          const bob = Math.sin(time * 2.3 + g.phase) * 0.004;
          g.y = damp(g.y, groundY + (GULL_STAND_H + bob) * g.scale, 16, dt);
          g.pitch = -0.05 + g.peck * 0.06 + (g.moving ? Math.sin(g.walkPhase * 2) * 0.025 : 0) - (g.stretchLeft > 0 ? Math.sin(clamp(g.stretchLeft / 1.15, 0, 1) * Math.PI) * 0.08 : 0);
          g.roll = damp(g.roll, g.moving ? 0 : Math.sin(time * 0.9 + g.phase) * 0.025, 6, dt);
        } else if (g.mode === "approach") {
          const dx = g.tx - g.x, dz = g.tz - g.z;
          const hDist = Math.hypot(dx, dz);
          const groundY = bedHeightValue(g.x, g.z);
          const targetY = bedHeightValue(g.tx, g.tz) + GULL_STAND_H * g.scale;
          const altitude = g.y - targetY;

          const desiredSpeed = hDist < 2.5 ? Math.max(0.45, hDist * 1.15) : Math.min(7.5, hDist * 1.4 + 1.5);
          const inv = 1 / (hDist + 0.001);
          g.vx = damp(g.vx, dx * inv * desiredSpeed, 4.5, dt);
          g.vz = damp(g.vz, dz * inv * desiredSpeed, 4.5, dt);
          const desiredVy = altitude > 0.05 ? Math.max(-3.8, -altitude * 1.75) : 0.25;
          g.vy = damp(g.vy, desiredVy, 5, dt);

          g.x += g.vx * dt;
          g.y += g.vy * dt;
          g.z += g.vz * dt;
          g.timer -= dt;

          const flare = hDist < 3.2 && altitude < 2.2;
          g.flap = damp(g.flap, flare ? 0.92 : altitude < 2.5 ? 0.55 : 0.28, 6, dt);
          g.legDown = damp(g.legDown, hDist < 2.4 ? (flare || altitude < 0.8 ? 1 : 0.6) : 0.05, 6, dt);
          g.wingFold = damp(g.wingFold, 0, 12, dt);
          g.stretchLeft = 0;

          const hSpeed = Math.hypot(g.vx, g.vz);
          if (hSpeed > 0.25) {
            const turn = angleDiff(Math.atan2(g.vx, g.vz), g.yaw);
            g.yaw += clamp(turn, -3.4 * dt, 3.4 * dt);
            g.roll = damp(g.roll, clamp(-turn * 0.35, -0.5, 0.5), 5, dt);
          }
          g.pitch = damp(g.pitch, flare ? -0.26 : -Math.atan2(g.vy, Math.max(1, hSpeed)) * 0.7, 6, dt);
          g.headYaw = damp(g.headYaw, 0, 6, dt);
          g.peck = damp(g.peck, 0, 8, dt);

          if (!g.pendingTakeoff) {
            if (g.y <= targetY + 0.08 && hDist < 0.85) {
              g.x = g.tx; g.z = g.tz;
              g.y = groundY + GULL_STAND_H * g.scale;
              enterGround(g);
            } else if (g.y < groundY + 0.2 || g.timer <= 0) {
              g.mode = "fly";
              g.timer = rand(8, 20);
            }
          }
        } else if (g.mode === "takeoff") {
          g.timer -= dt;
          g.wingFold = damp(g.wingFold, 0, 14, dt);
          g.flap = damp(g.flap, 1, 12, dt);
          g.legDown = damp(g.legDown, g.timer > 0.7 ? 0.85 : 0.1, 6, dt);

          const crouch = g.timer > 1.68 ? 0.5 : 1;
          g.vy = damp(g.vy, 3.0 * crouch, 2.6, dt);
          const fwd = Math.min(7.5, Math.hypot(g.vx, g.vz) + dt * 5.5);
          g.vx = damp(g.vx, Math.sin(g.yaw) * fwd, 3, dt);
          g.vz = damp(g.vz, Math.cos(g.yaw) * fwd, 3, dt);
          g.x += g.vx * dt;
          g.y += g.vy * dt;
          g.z += g.vz * dt;
          g.pitch = damp(g.pitch, clamp(-Math.atan2(g.vy, Math.max(1.5, fwd)) * 0.6, -0.42, 0.4), 6, dt);
          g.roll = damp(g.roll, 0, 12, dt);
          g.headYaw = damp(g.headYaw, 0, 8, dt);

          if (g.timer <= 0) {
            g.mode = g.leaving ? "depart" : "fly";
            g.leaving = false;
            g.timer = rand(14, 32);
            g.swoopTimer = 0;
            g.orbitZ = rand(-34, -20);
          }
        } else if (g.mode === "depart") {
          g.vx = damp(g.vx, -g.x * 0.05, 1.2, dt);
          g.vz = damp(g.vz, -12.5, 1.8, dt);
          g.vy = damp(g.vy, clamp((13 - g.y) * 0.6, -2.5, 3.0), 1.8, dt);
          g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
          if (Math.hypot(g.vx, g.vz) > 0.2) {
            g.yaw += clamp(angleDiff(Math.atan2(g.vx, g.vz), g.yaw), -2.4 * dt, 2.4 * dt);
          }
          g.pitch = damp(g.pitch, -0.1, 3, dt);
          g.roll = damp(g.roll, 0, 4, dt);
          g.flap = damp(g.flap, 0.8, 4, dt);
          g.wingFold = damp(g.wingFold, 0, 10, dt);
          g.legDown = damp(g.legDown, 0, 6, dt);
          if (g.z < -54) g.scale = damp(g.scale, 0, 0.7, dt);
          if (g.scale < 0.03 || g.z < -120) setRoost(g);
        } else {
          g.scale = damp(g.scale, g.baseScale, 1.5, dt);
          g.homeAngle += g.orbitSpeed * (0.75 + input.wind * 0.35) * dt;
          g.timer -= dt;
          g.swoopTimer = Math.max(0, g.swoopTimer - dt);
          if (g.swoopTimer <= 0 && Math.random() < dt * 0.028 && g.timer > 4) g.swoopTimer = rand(4.5, 7.5);

          const orbitX = anchorX + Math.cos(g.homeAngle) * g.orbitRadius;
          const orbitZPos = g.orbitZ + Math.sin(g.homeAngle) * g.orbitRadius * 0.72;
          const targetY = g.swoopTimer > 0 ? 1.5 + Math.sin(time * 1.1 + g.phase) * 0.45 : g.orbitHeight + Math.sin(time * 0.43 + g.phase) * 1.15;

          let ax = (orbitX - g.x) * 0.55 + (input.wind - 1) * 1.4 + input.windDir * 0.8;
          let ay = (targetY - g.y) * 0.85;
          let az = (orbitZPos - g.z) * 0.55 + (input.wind - 1) * 0.6;

          let sepX = 0, sepY = 0, sepZ = 0, aliX = 0, aliZ = 0, n = 0;
          for (let j = 0; j < GULL_COUNT; j += 1) {
            if (j === i || gulls[j].mode === "roost") continue;
            const o = gulls[j];
            if (o.mode !== "fly") continue;
            const dx = g.x - o.x, dy = g.y - o.y, dz = g.z - o.z;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < 64) {
              const d = Math.sqrt(d2) + 0.001;
              if (d < 3.0) {
                const f = (3.0 - d) / 3.0 / d;
                sepX += dx * f; sepY += dy * f; sepZ += dz * f;
              }
              aliX += o.vx; aliZ += o.vz; n += 1;
            }
          }
          ax += sepX * 3.2; ay += sepY * 2.6; az += sepZ * 3.2;
          if (n > 0) {
            ax += (aliX / n - g.vx) * 0.35;
            az += (aliZ / n - g.vz) * 0.35;
          }

          if (hover?.kind === "sky" && g.swoopTimer <= 0) {
            const dx = hover.x - g.x, dy = hover.y - g.y, dz = hover.z - g.z;
            const dist = Math.hypot(dx, dy, dz);
            if (dist < 15 && dist > 0.1) {
              const pull = (1 - dist / 15) * 2.4 / dist;
              ax += dx * pull * 2.2 - dz * pull * 3.4;
              ay += dy * pull * 1.4;
              az += dz * pull * 2.2 + dx * pull * 3.4;
            }
          }

          if (g.x < boundsMinX) ax += (boundsMinX - g.x) * 1.4;
          if (g.x > boundsMaxX) ax -= (g.x - boundsMaxX) * 1.4;
          if (g.y < 4.2 && g.swoopTimer <= 0) ay += (4.2 - g.y) * 3.2;
          if (g.y > 15.5) ay -= (g.y - 15.5) * 2.2;
          if (g.z < -56) az += (-56 - g.z) * 1.4;
          if (g.z > -4.5) az -= (g.z + 4.5) * 2.2;
          if (g.z > -17) {
            if (g.x < -10) ax += (-10 - g.x) * 1.5;
            if (g.x > 12) ax -= (g.x - 12) * 1.5;
          }

          g.vx += ax * dt;
          g.vy += ay * dt;
          g.vz += az * dt;

          const speed = Math.hypot(g.vx, g.vy, g.vz);
          const clampedSpeed = clamp(speed, 3.0, g.swoopTimer > 0 ? 9.5 : 7.5);
          if (speed > 0.001) {
            const s = clampedSpeed / speed;
            g.vx *= s; g.vy *= s; g.vz *= s;
          }

          g.x += g.vx * dt;
          g.y += g.vy * dt;
          g.z += g.vz * dt;

          const turn = angleDiff(Math.atan2(g.vx, g.vz), g.yaw);
          g.yaw += clamp(turn, -4.2 * dt, 4.2 * dt);
          g.roll = damp(g.roll, clamp(-(turn / dt) * 0.22, -0.62, 0.62), 4, dt);
          g.pitch = damp(g.pitch, clamp(-Math.asin(clamp(g.vy / Math.max(0.1, speed), -1, 1)) * 0.65, -0.45, 0.5) + Math.sin(g.flapPhase) * 0.04 * g.flap, 5, dt);

          // Alternating flap bursts and multi-second glides, modulated by climb rate
          const cyc = (time * (0.085 + (g.phase % 1) * 0.04) + g.phase * 0.37) % 1;
          const burst = smooth01(0.05, 0.2, cyc) * (1 - smooth01(0.44, 0.64, cyc));
          const climbBoost = clamp(g.vy * 0.35, -0.3, 0.5);
          const targetFlap = clamp(burst * (0.88 + climbBoost) + (g.swoopTimer > 0 ? 0.65 : 0.08) + 0.06, 0.05, 1.0);
          g.flap = damp(g.flap, targetFlap, 3.2, dt);
          g.wingFold = damp(g.wingFold, 0, 12, dt);
          g.legDown = damp(g.legDown, 0, 7, dt);
          g.peck = damp(g.peck, 0, 8, dt);
          g.headYaw = damp(g.headYaw, clamp(turn * 0.55, -0.4, 0.4), 3.5, dt);

          if (g.swoopTimer > 0 && g.y < 1.3) {
            g.rippleTimer -= dt;
            if (g.rippleTimer <= 0) {
              g.rippleTimer = 0.9;
              effects.emitRing(g.x, g.z, { r: 1.1, strength: 0.35, duration: 1.2 });
            }
          }

          if (g.timer <= 0 && groundedCount < maxGrounded && g.swoopTimer <= 0) {
            if (findBeachTarget(g, portrait, Math.random() < 0.6)) {
              g.mode = "approach";
              g.timer = 16;
              groundedCount += 1;
            } else {
              g.timer = rand(6, 14);
            }
          }
        }

        if (g.pendingTakeoff && g.delay <= 0 && (g.mode === "ground" || g.mode === "approach")) launchNow(g, time);
        writeBird(g, i);
      }
      flush();
    },
  };
}

type Fish = {
  x: number; y: number; z: number;
  vx: number; vz: number;
  yaw: number; roll: number;
  depthOffset: number; phase: number; scale: number;
  rank: number; vis: number; scatter: number;
};

function buildFishGeometry() {
  const positions: number[] = [];
  const indices: number[] = [];
  const tailW: number[] = [];
  const dorsalA: number[] = [];
  const stations: [number, number][] = [
    [-0.22, 0.011], [-0.14, 0.03], [-0.04, 0.052], [0.06, 0.06], [0.17, 0.05], [0.25, 0.03], [0.3, 0.005],
  ];
  const RAD = 10;
  for (const [z, rad] of stations) {
    const t = clamp((0.3 - z) / 0.56, 0, 1);
    for (let k = 0; k < RAD; k += 1) {
      const a = (k / RAD) * TAU;
      positions.push(Math.cos(a) * rad * 0.62, Math.sin(a) * rad, z);
      tailW.push(t * t);
      dorsalA.push(Math.sin(a));
    }
  }
  for (let r = 0; r < stations.length - 1; r += 1) {
    for (let k = 0; k < RAD; k += 1) {
      const kn = (k + 1) % RAD;
      const a = r * RAD + k, b = r * RAD + kn, c = (r + 1) * RAD + k, d = (r + 1) * RAD + kn;
      indices.push(a, b, c, b, d, c);
    }
  }
  const pushFin = (a: number[], b: number[], c: number[], dorsal: number) => {
    const base = positions.length / 3;
    positions.push(...a, ...b, ...c);
    tailW.push(1, 1, 1);
    dorsalA.push(dorsal, dorsal, dorsal);
    indices.push(base, base + 1, base + 2);
  };
  pushFin([0, 0.05, 0.09], [0, 0.04, -0.06], [0, 0.078, -0.01], 1);
  pushFin([0, 0.02, -0.2], [0, 0, -0.26], [0, 0.066, -0.31], 0.4);
  pushFin([0, -0.02, -0.2], [0, -0.066, -0.31], [0, 0, -0.26], 0);

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aTail", new Float32BufferAttribute(tailW, 1));
  geometry.setAttribute("aDorsal", new Float32BufferAttribute(dorsalA, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createFishSchool(scene: Scene, shared: AnimeSharedUniforms, initialPortrait: boolean) {
  const geometry = buildFishGeometry();
  const fishData = new Float32Array(FISH_MAX * 2);
  geometry.setAttribute("aFish", new InstancedBufferAttribute(fishData, 2));

  const material = new ShaderMaterial({
    uniforms: shared,
    side: DoubleSide,
    vertexShader: `
      ${animeCommonGLSL}
      attribute float aTail;
      attribute float aDorsal;
      attribute vec2 aFish;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying float vBack;
      varying float vTail;
      varying float vSeed;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * (7.5 + aFish.y * 3.5) + aFish.x - aTail * 3.8) * 0.06 * aTail;
        mat4 im = modelMatrix * instanceMatrix;
        vec4 wp = im * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(im) * normal);
        vBack = aDorsal * 0.5 + 0.5;
        vTail = aTail;
        vSeed = aFish.y;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      ${animeCommonGLSL}
      ${animeOutputGLSL}
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying float vBack;
      varying float vTail;
      varying float vSeed;
      void main() {
        vec3 n = normalize(vNormalW) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 lightDir = normalize(mix(uSunDir, uMoonDir, uNight));

        float below = max(waveHeightAt(vWorldPos.xz, uTime) - vWorldPos.y, 0.0);
        float absorb = clamp(below / 1.4, 0.0, 1.0);

        vec3 dayCol = mix(${glslHex("#E3F3F6")}, ${glslHex("#244B68")}, smoothstep(0.25, 0.78, vBack));
        float sb = (vBack - 0.42) / 0.18;
        dayCol = mix(dayCol, ${glslHex("#C8E8EF")}, exp(-sb * sb) * 0.5);
        float spec = pow(max(dot(reflect(-lightDir, n), viewDir), 0.0), 12.0);
        float sheen = pow(1.0 - abs(dot(viewDir, n)), 2.0);
        float flash = (spec * 1.5 + sheen * 0.4) * max(0.0, sin(uTime * 1.45 + vSeed * 17.0));
        dayCol = mix(dayCol, ${glslHex("#F6FEFF")}, clamp(flash, 0.0, 0.85)) * mix(1.0, 0.8, absorb);

        vec3 nightCol = mix(${glslHex("#3D6D96")}, ${glslHex("#1B3E62")}, smoothstep(0.25, 0.8, vBack));
        float lb = (vBack - 0.5) / 0.08;
        float line = exp(-lb * lb);
        float tailGlow = smoothstep(0.78, 1.0, vTail);
        float pulse = 0.65 + 0.35 * sin(uTime * 2.1 + vSeed * 13.0);
        nightCol = mix(nightCol, ${glslHex("#9CC8EA")}, clamp(line * 0.3 + tailGlow * 0.15, 0.0, 0.5));

        vec3 glow = vec3(0.25, 0.6, 0.85) * (line * 0.22 + tailGlow * 0.14) * pulse * uNight;
        gl_FragColor = vec4(toScreen(mix(dayCol, nightCol, uNight)) + glow, 1.0);
      }
    `,
  });

  const mesh = new InstancedMesh(geometry, material, FISH_MAX);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = initialPortrait ? 0 : FISH_MAX;
  scene.add(mesh);
  const mArr = mesh.instanceMatrix.array as Float32Array;

  const fishes: Fish[] = [];
  for (let i = 0; i < FISH_MAX; i += 1) {
    const a = (i / FISH_MAX) * TAU + rand(-0.3, 0.3);
    const r = rand(1.5, 5.5);
    const x = 0.5 + Math.cos(a) * r;
    const z = -9.5 + Math.sin(a) * r * 0.5;
    const yaw = Math.random() * TAU;
    const depthOffset = rand(0.28, 0.5);
    const y = Math.max(bedHeightValue(x, z) + 0.12, waveHeightValue(x, z, 0) - depthOffset);
    const scale = rand(0.95, 1.2);
    fishes.push({
      x, y, z,
      vx: Math.sin(yaw) * 1.6, vz: Math.cos(yaw) * 1.6,
      yaw, roll: 0, depthOffset, phase: rand(0, 10), scale, rank: Math.random(), vis: 1, scatter: 0,
    });
    fishData[i * 2] = fishes[i].phase;
    fishData[i * 2 + 1] = Math.random();
    writeMatrix(mArr, i * 16, x, y, z, yaw, 0, 0, scale, scale, scale);
  }
  mesh.instanceMatrix.needsUpdate = true;

  let fishNight = -1;
  let fishTarget = 0.8;
  let fishRollTimer = 35;

  return {
    investigate(x: number, z: number) {
      for (const f of fishes) {
        const dx = f.x - x, dz = f.z - z;
        const d = Math.hypot(dx, dz);
        if (d < 9.5) {
          const force = (1 - d / 9.5) * 5.5 / (d + 0.1);
          f.vx += dx * force;
          f.vz += dz * force;
          f.scatter = rand(0.7, 1.4);
        }
      }
    },
    update(input: LifeInput) {
      mesh.count = input.portrait ? 0 : FISH_MAX;
      if (input.portrait) return;

      const { time, dt, hover } = input;
      const nightBand = input.night > 0.5 ? 1 : 0;
      if (nightBand !== fishNight) {
        fishNight = nightBand;
        fishTarget = nightBand ? rand(0.25, 0.5) : rand(0.65, 1);
      }
      fishRollTimer -= dt;
      if (fishRollTimer <= 0) {
        fishRollTimer = rand(32, 55);
        fishTarget = nightBand ? rand(0.25, 0.5) : rand(0.65, 1);
      }
      const anchorX = 0.8 + Math.sin(time * 0.071) * 5.0;
      const anchorZ = -12.2 + Math.cos(time * 0.053) * 1.8;

      for (let i = 0; i < FISH_MAX; i += 1) {
        const f = fishes[i];
        f.scatter = Math.max(0, f.scatter - dt);

        let sx = 0, sz = 0, ax = 0, az = 0, cx = 0, cz = 0, n = 0;
        for (let j = 0; j < FISH_MAX; j += 1) {
          if (i === j || fishes[j].vis < 0.2) continue;
          const o = fishes[j];
          const dx = f.x - o.x, dz = f.z - o.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < 49) {
            const d = Math.sqrt(d2) + 0.001;
            if (d < 1.05) {
              const push = (1.05 - d) / 1.05 / d;
              sx += dx * push; sz += dz * push;
            }
            ax += o.vx; az += o.vz; cx += o.x; cz += o.z;
            n += 1;
          }
        }

        const ribbonA = (i / FISH_MAX) * TAU + time * 0.12;
        const desiredX = f.scatter > 0 ? f.x + f.vx : anchorX + Math.cos(ribbonA) * 3.8;
        const desiredZ = f.scatter > 0 ? f.z + f.vz : anchorZ + Math.sin(ribbonA) * 1.45 * 1.4;

        let accX = (desiredX - f.x) * (f.scatter > 0 ? 0.6 : 0.85) + sx * 6.5;
        let accZ = (desiredZ - f.z) * (f.scatter > 0 ? 0.6 : 0.85) + sz * 6.5;
        if (n > 0) {
          accX += (ax / n - f.vx) * 0.75 + (cx / n - f.x) * 0.35;
          accZ += (az / n - f.vz) * 0.75 + (cz / n - f.z) * 0.35;
        }

        if (hover?.kind === "water") {
          const dx = f.x - hover.x, dz = f.z - hover.z;
          const d = Math.hypot(dx, dz);
          if (d < 4.8 && f.scatter <= 0) {
            const push = (4.8 - d) / 4.8 * 9.0 / (d + 0.05);
            accX += dx * push;
            accZ += dz * push;
          }
        }

        const offShore = shoreZValue(f.x) - f.z;
        if (offShore < 7) accZ -= (7 - offShore) * 4.5;
        if (offShore > 29) accZ += (offShore - 29) * 2.0;
        if (Math.abs(f.x - anchorX) > 12) accX -= (f.x - anchorX - Math.sign(f.x - anchorX) * 12) * 1.5;

        f.vx += accX * dt;
        f.vz += accZ * dt;

        const appliedTurn = clamp(angleDiff(Math.atan2(f.vx, f.vz), f.yaw), -(f.scatter > 0 ? 5.5 : 2.3) * dt, (f.scatter > 0 ? 5.5 : 2.3) * dt);
        f.yaw += appliedTurn;
        const burst = 1.55 + Math.sin(time * 0.73 + f.phase) * 0.45 + (f.scatter > 0 ? 2.2 : 0);
        const speed = Math.hypot(f.vx, f.vz);
        const newSpeed = speed + (burst - speed) * Math.min(1, dt * 3);
        if (speed > 0.01) {
          f.vx *= newSpeed / speed;
          f.vz *= newSpeed / speed;
        }

        f.x += Math.sin(f.yaw) * newSpeed * dt;
        f.z += Math.cos(f.yaw) * newSpeed * dt;
        f.roll = damp(f.roll, clamp(-appliedTurn / dt * 0.25, -0.5, 0.5), 5, dt);

        const targetY = Math.max(bedHeightValue(f.x, f.z) + 0.12, waveHeightValue(f.x, f.z, time) - f.depthOffset);
        f.y = damp(f.y, targetY, 5, dt);
        f.vis = damp(f.vis, f.rank < fishTarget ? 1 : 0, 0.8, dt);
        writeMatrix(mArr, i * 16, f.x, f.y, f.z, f.yaw, 0, f.roll, f.scale * f.vis, f.scale * f.vis, f.scale * f.vis);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

type ActiveJump = {
  startX: number; startZ: number; endX: number; endZ: number; startY: number;
  duration: number; peak: number; elapsed: number; apexDone: boolean; trailTimer: number;
};

type Dolphin = {
  mesh: Mesh;
  swimAmp: { value: number };
  vx: number; vz: number;
  yaw: number; roll: number;
  homeX: number; homeZ: number;
  wpX: number; wpZ: number; wpSpeed: number;
  phase: number;
  wakeTimer: number; blowTimer: number;
  autoTimer: number; companionTimer: number;
  jump: ActiveJump | null;
  queued: { x?: number; z?: number; big: boolean } | null;
};

const DOLPHIN_PROFILE: [number, number][] = [
  [0, 0.022], [0.05, 0.052], [0.13, 0.148], [0.26, 0.226], [0.38, 0.24], [0.55, 0.195], [0.75, 0.11], [0.92, 0.05], [1, 0.028],
];

function dolphinRadiusAt(u: number) {
  const clamped = clamp(u, 0, 1);
  let i = 0;
  while (i < DOLPHIN_PROFILE.length - 2 && clamped > DOLPHIN_PROFILE[i + 1][0]) i += 1;
  const p0 = DOLPHIN_PROFILE[Math.max(0, i - 1)];
  const p1 = DOLPHIN_PROFILE[i];
  const p2 = DOLPHIN_PROFILE[i + 1];
  const p3 = DOLPHIN_PROFILE[Math.min(DOLPHIN_PROFILE.length - 1, i + 2)];
  const t = (clamped - p1[0]) / Math.max(p2[0] - p1[0], 1e-5);
  const t2 = t * t, t3 = t2 * t;
  const r = 0.5 * (
    2 * p1[1] +
    (-p0[1] + p2[1]) * t +
    (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
    (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
  );
  return Math.max(r, 0.012);
}

const dolphinBodyZ = (u: number) => 1.35 - u * 2.4;
const dolphinCenterY = (u: number) => 0.03 * Math.sin(u * Math.PI) - 0.016 * Math.exp(-Math.pow((u - 0.04) / 0.05, 2));
const dolphinDorsalY = (u: number) => dolphinCenterY(u) + dolphinRadiusAt(u) * (1.06 + 0.16 * Math.exp(-Math.pow((u - 0.16) / 0.06, 2)));

type DolphinVert = [number, number, number, number, number];

function buildDolphinGeometry() {
  const positions: number[] = [];
  const uVals: number[] = [];
  const bellyVals: number[] = [];
  const pushTri = (a: DolphinVert, b: DolphinVert, c: DolphinVert) => {
    for (const v of [a, b, c]) {
      positions.push(v[0], v[1], v[2]);
      uVals.push(v[3]);
      bellyVals.push(v[4]);
    }
  };
  const RINGS = 30, RAD = 18;
  const rings: DolphinVert[][] = [];
  for (let r = 0; r <= RINGS; r += 1) {
    const u = r / RINGS;
    const rad = dolphinRadiusAt(u) * 1.1;
    const cy = dolphinCenterY(u);
    const ring: DolphinVert[] = [];
    for (let s = 0; s < RAD; s += 1) {
      const th = (s / RAD) * TAU;
      const cs = Math.cos(th), sn = Math.sin(th);
      const y = cy + sn * rad * (sn >= 0 ? 1.05 : 0.95) + (sn > 0 ? 0.032 * Math.exp(-Math.pow((u - 0.16) / 0.06, 2)) : 0);
      ring.push([cs * rad * 0.86, y, dolphinBodyZ(u), u, clamp(0.5 - (y - cy) / (2 * rad), 0, 1)]);
    }
    rings.push(ring);
  }
  for (let r = 0; r < RINGS; r += 1) {
    for (let s = 0; s < RAD; s += 1) {
      const a = rings[r][s], b = rings[r][(s + 1) % RAD], c = rings[r + 1][s], d = rings[r + 1][(s + 1) % RAD];
      pushTri(a, b, c);
      pushTri(b, d, c);
    }
  }

  const finA: DolphinVert = [0, dolphinDorsalY(0.33), dolphinBodyZ(0.33), 0.33, 0.1];
  const finTip: DolphinVert = [0, dolphinDorsalY(0.38) + 0.27, dolphinBodyZ(0.49), 0.42, 0.05];
  const finMid: DolphinVert = [0, dolphinDorsalY(0.5) + 0.08, dolphinBodyZ(0.53), 0.5, 0.1];
  const finC: DolphinVert = [0, dolphinDorsalY(0.56), dolphinBodyZ(0.56), 0.56, 0.15];
  pushTri(finA, finTip, finMid);
  pushTri(finA, finMid, finC);

  for (const side of [-1, 1]) {
    pushTri(
      [side * 0.15, -0.08, dolphinBodyZ(0.24) + 0.1, 0.24, 0.6],
      [side * 0.52, -0.25, dolphinBodyZ(0.34) - 0.2, 0.3, 0.55],
      [side * 0.17, -0.1, dolphinBodyZ(0.3), 0.3, 0.65],
    );
    const cyT = dolphinCenterY(0.98), zT = dolphinBodyZ(0.98);
    pushTri([side * 0.02, cyT, zT + 0.06, 1, 0.3], [side * 0.5, cyT + 0.03, zT - 0.22, 1, 0.25], [side * 0.25, cyT, zT - 0.33, 1, 0.35]);
    pushTri([side * 0.02, cyT, zT + 0.06, 1, 0.3], [side * 0.25, cyT, zT - 0.33, 1, 0.35], [0, cyT, zT - 0.2, 1, 0.3]);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aU", new Float32BufferAttribute(uVals, 1));
  geometry.setAttribute("aBelly", new Float32BufferAttribute(bellyVals, 1));
  geometry.computeVertexNormals();
  return geometry;
}

function createDolphins(scene: Scene, shared: AnimeSharedUniforms, effects: SplashEffects, initialPortrait: boolean) {
  const geometry = buildDolphinGeometry();
  let portrait = initialPortrait;
  const dolphins: Dolphin[] = [];
  const homes = [{ x: 6.5, z: -20 }, { x: -3.5, z: -25 }];

  const vertexShader = `
    ${animeCommonGLSL}
    uniform float uPhase;
    uniform float uSwimAmp;
    attribute float aU;
    attribute float aBelly;
    varying vec3 vNormalW;
    varying vec3 vWorldPos;
    varying float vBelly;
    void main() {
      vec3 p = position;
      p.y += sin(uTime * 8.5 + uPhase - aU * 5.0) * pow(max(aU, 0.0), 2.0) * 0.12 * uSwimAmp;
      vec4 wp = modelMatrix * vec4(p, 1.0);
      vWorldPos = wp.xyz;
      vNormalW = normalize(mat3(modelMatrix) * normal);
      vBelly = aBelly;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;
  const fragmentShader = `
    ${animeCommonGLSL}
    ${animeOutputGLSL}
    varying vec3 vNormalW;
    varying vec3 vWorldPos;
    varying float vBelly;
    void main() {
      vec3 n = normalize(vNormalW) * (gl_FrontFacing ? 1.0 : -1.0);
      vec3 viewDir = normalize(cameraPosition - vWorldPos);
      vec3 lightDir = normalize(mix(uSunDir, uMoonDir, uNight));
      float lit = smoothstep(-0.15, 0.65, dot(n, lightDir));
      lit = mix(lit, floor(lit * 2.0 + 0.5) / 2.0, 0.35);

      vec3 day = mix(mix(${glslHex("#2E5E98")}, ${glslHex("#62A1D2")}, smoothstep(0.12, 0.5, vBelly)), ${glslHex("#F3F9FF")}, smoothstep(0.5, 0.78, vBelly));
      vec3 night = mix(mix(${glslHex("#2B4E78")}, ${glslHex("#4E7AA8")}, smoothstep(0.15, 0.55, vBelly)), ${glslHex("#C8DDF2")}, smoothstep(0.55, 0.8, vBelly));
      vec3 col = mix(day, night, uNight);
      vec3 shadeTint = mix(col * vec3(0.76, 0.85, 0.98), col, 0.4 + 0.6 * lit);
      float rim = pow(1.0 - max(dot(n, viewDir), 0.0), mix(3.0, 4.0, uNight));
      shadeTint = mix(shadeTint, mix(${glslHex("#FFFFFF")}, ${glslHex("#DCEBFF")}, uNight), rim * mix(0.35, 0.4, uNight));
      gl_FragColor = vec4(toScreen(shadeTint), 1.0);
    }
  `;

  const pickWaypoint = (d: Dolphin) => {
    const minX = portrait ? -5.5 : -20, maxX = portrait ? 6.5 : 26;
    const minZ = portrait ? -30 : -46, maxZ = portrait ? -13 : -10;
    for (let attempt = 0; attempt < 16; attempt += 1) {
      const x = clamp(portrait ? rand(minX, maxX) : d.homeX + rand(-11, 11), minX, maxX);
      const z = clamp(portrait ? rand(minZ, maxZ) : d.homeZ + rand(-10, 10), minZ, maxZ);
      if (shoreZValue(x) - z < 6.5) continue;
      d.wpX = x; d.wpZ = z;
      d.wpSpeed = rand(2.0, 3.5);
      return;
    }
    d.wpX = portrait ? 1 : d.homeX;
    d.wpZ = portrait ? -22 : d.homeZ;
    d.wpSpeed = 2.4;
  };

  for (let i = 0; i < 2; i += 1) {
    const swimAmp = { value: 1 };
    const mat = new ShaderMaterial({
      uniforms: { ...shared, uPhase: { value: i * 2.4 }, uSwimAmp: swimAmp },
      side: DoubleSide,
      vertexShader,
      fragmentShader,
    });
    const mesh = new Mesh(geometry, mat);
    mesh.renderOrder = 2;
    scene.add(mesh);
    const h = homes[i];
    const sx = h.x + rand(-3, 3), sz = h.z + rand(-3, 3);
    mesh.position.set(sx, waveHeightValue(sx, sz, 0) - 0.16, sz);
    mesh.scale.setScalar(1.22);
    mesh.rotation.set(0, i * 2.1, 0);

    const d: Dolphin = {
      mesh, swimAmp,
      vx: Math.sin(i * 2.1) * 2.5, vz: Math.cos(i * 2.1) * 2.5,
      yaw: i * 2.1, roll: 0,
      homeX: h.x, homeZ: h.z,
      wpX: h.x, wpZ: h.z, wpSpeed: 2.8,
      phase: rand(0, TAU),
      wakeTimer: i * 0.7, blowTimer: rand(4, 9),
      autoTimer: rand(4.5, 12) + i * 5, companionTimer: -1,
      jump: null, queued: null,
    };
    pickWaypoint(d);
    dolphins.push(d);
  }

  const beginJump = (d: Dolphin, time: number, x?: number, z?: number, big = false) => {
    const startX = d.mesh.position.x, startZ = d.mesh.position.z;
    let dirX = Math.sin(d.yaw), dirZ = Math.cos(d.yaw);
    let length = big ? 12.5 : 10.5;
    if (x !== undefined && z !== undefined) {
      const dx = x - startX, dz = z - startZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.4) { dirX = dx / dist; dirZ = dz / dist; }
      length = clamp(dist * 0.92, 8, 14.5);
    }
    let endX = startX + dirX * length;
    let endZ = startZ + dirZ * length;
    const loX = portrait ? -6.5 : -14, hiX = portrait ? 7.5 : 24;
    const loZ = portrait ? -32 : -44, hiZ = portrait ? -12 : -8;
    if (endX < loX || endX > hiX || endZ < loZ || endZ > hiZ || shoreZValue(endX) - endZ < 5) {
      const toCenterX = (portrait ? 0.5 : 4) - startX, toCenterZ = (portrait ? -22 : -24) - startZ;
      const cl = Math.hypot(toCenterX, toCenterZ) || 1;
      dirX = toCenterX / cl; dirZ = toCenterZ / cl;
      endX = clamp(startX + dirX * 9, loX + 1, hiX - 1);
      endZ = clamp(startZ + dirZ * 9, loZ + 1, hiZ - 1);
    }
    d.jump = {
      startX, startZ, endX, endZ,
      startY: waveHeightValue(startX, startZ, time),
      duration: big ? 1.85 : 1.7,
      peak: big ? 4.9 : 4.1,
      elapsed: 0, apexDone: false, trailTimer: 0,
    };
    d.swimAmp.value = 1.5;
    effects.emitSplash(startX, startZ, { count: 24, power: 1.2 });
    effects.emitRing(startX, startZ, { r: 3.4, strength: 1, duration: 1.6 });
  };

  const requestJump = (d: Dolphin, time: number, x?: number, z?: number, big = false) => {
    if (d.jump) d.queued = { x, z, big };
    else beginJump(d, time, x, z, big);
  };

  return {
    summon(x: number, z: number) {
      let chosen: Dolphin | null = null;
      let best = Infinity;
      for (const d of dolphins) {
        if (d.jump) continue;
        const dist = Math.hypot(d.mesh.position.x - x, d.mesh.position.z - z);
        if (dist < best) { best = dist; chosen = d; }
      }
      if (!chosen) chosen = dolphins[Math.random() < 0.5 ? 0 : 1];
      requestJump(chosen, shared.uTime.value, x, z, true);
      const other = chosen === dolphins[0] ? dolphins[1] : dolphins[0];
      if (!other.jump && Math.random() < 0.4) other.companionTimer = rand(0.4, 0.75);
    },
    update(input: LifeInput) {
      const { time, dt } = input;
      portrait = input.portrait;
      for (let i = 0; i < dolphins.length; i += 1) {
        const d = dolphins[i];
        const p = d.mesh.position;

        if (d.companionTimer > 0) {
          d.companionTimer -= dt;
          if (d.companionTimer <= 0) requestJump(d, time, undefined, undefined, false);
        }

        if (d.jump) {
          const j = d.jump;
          j.elapsed += dt;
          const u = Math.min(j.elapsed / j.duration, 1);
          const x = j.startX + (j.endX - j.startX) * u;
          const z = j.startZ + (j.endZ - j.startZ) * u;
          const endSurf = waveHeightValue(j.endX, j.endZ, time);
          const y = j.startY + (endSurf - j.startY) * u + 4 * j.peak * u * (1 - u);
          p.set(x, y, z);

          const dx = j.endX - j.startX, dz = j.endZ - j.startZ;
          const dydt = ((endSurf - j.startY) + 4 * j.peak * (1 - 2 * u)) / j.duration;
          d.yaw = Math.atan2(dx, dz);
          d.roll = Math.sin(u * Math.PI) * 0.28;
          d.mesh.rotation.set(-Math.atan2(dydt, Math.hypot(dx, dz) / j.duration), d.yaw, d.roll, "YXZ");

          j.trailTimer -= dt;
          if (j.trailTimer <= 0 && u > 0.06 && u < 0.95) {
            j.trailTimer = 0.13;
            effects.emitSplash(x, z, { count: 2, power: 0.3, y: y + 0.15 });
          }
          if (!j.apexDone && u >= 0.48) {
            j.apexDone = true;
            effects.emitSplash(x, z, { count: 12, power: 0.6, y: y + 0.1 });
          }

          if (u >= 1) {
            d.jump = null;
            d.swimAmp.value = 1;
            effects.emitSplash(x, z, { count: 34, power: 1.4 });
            effects.emitRing(x, z, { r: 4.2, strength: 1.2, duration: 1.8 });
            effects.emitRing(x, z, { r: 2.6, strength: 0.8, duration: 1.6, delay: 0.32 });
            d.autoTimer = rand(9, 22) * (1 + input.night * rand(0.2, 0.9));
            pickWaypoint(d);
            if (d.queued) {
              const q = d.queued;
              d.queued = null;
              beginJump(d, time, q.x, q.z, q.big);
            }
          }
          continue;
        }

        d.autoTimer -= dt;
        if (d.autoTimer <= 0) {
          requestJump(d, time, undefined, undefined, Math.random() < 0.45);
          const other = dolphins[1 - i];
          if (!other.jump && other.companionTimer < 0 && Math.random() < 0.28) other.companionTimer = rand(0.5, 1.1);
          d.autoTimer = rand(9, 22) * (1 + input.night * rand(0.2, 0.9));
        }

        const toWpX = d.wpX - p.x, toWpZ = d.wpZ - p.z;
        const wpDist = Math.hypot(toWpX, toWpZ);
        if (wpDist < 2.2) pickWaypoint(d);
        d.vx = damp(d.vx, (toWpX / (wpDist + 0.001)) * d.wpSpeed, 1.5, dt);
        d.vz = damp(d.vz, (toWpZ / (wpDist + 0.001)) * d.wpSpeed, 1.5, dt);

        let nx = p.x + d.vx * dt;
        let nz = p.z + d.vz * dt;
        if (shoreZValue(nx) - nz < 4.0) {
          nz = shoreZValue(nx) - 4.0;
          d.wpZ = d.homeZ - 4;
        }
        nx = clamp(nx, portrait ? -6.5 : -22, portrait ? 7.5 : 27);
        nz = clamp(nz, portrait ? -34 : -48, portrait ? -11 : -9);

        const surfY = waveHeightValue(nx, nz, time);
        const ny = surfY - 0.12 + Math.sin(time * 1.42 + d.phase) * 0.14;
        const speedH = Math.hypot(d.vx, d.vz);
        if (speedH > 0.05) {
          const diff = angleDiff(Math.atan2(d.vx, d.vz), d.yaw);
          d.yaw += diff * Math.min(1, dt * 3.2);
          d.roll = damp(d.roll, clamp(-diff * 2.5, -0.35, 0.35), 4, dt);
        }
        const lookAhead = Math.max(0.5, speedH * 0.6);
        const aheadSurf = waveHeightValue(nx + Math.sin(d.yaw) * lookAhead, nz + Math.cos(d.yaw) * lookAhead, time);
        const pitch = clamp(-Math.atan2(aheadSurf - surfY, lookAhead) * 0.8, -0.4, 0.4);

        p.set(nx, ny, nz);
        d.mesh.rotation.set(pitch, d.yaw, d.roll, "YXZ");

        d.wakeTimer -= dt;
        if (d.wakeTimer <= 0 && ny > surfY - 0.22) {
          d.wakeTimer = rand(1.1, 1.8);
          effects.emitRing(nx, nz, { r: 1.8, strength: 0.32, duration: 1.4 });
        }

        d.blowTimer -= dt;
        if (d.blowTimer <= 0) {
          d.blowTimer = rand(7, 15);
          effects.emitSplash(nx, nz, { count: 6, power: 0.55, y: surfY + 0.32, kind: "mist" });
          effects.emitRing(nx, nz, { r: 1.4, strength: 0.4, duration: 1.2 });
        }
      }
    },
  };
}

type EarthLife = {
  update: (input: LifeInput) => void;
  pointerDown: (hit: HoverPoint) => void;
  layoutStatic: (portrait: boolean, night?: number) => void;
};

export function createEarthLife(
  scene: Scene,
  shared: AnimeSharedUniforms,
  canLandAt: (x: number, z: number) => boolean,
  portrait: boolean,
): EarthLife {
  const effects = createSplashEffects(scene, shared);
  const gulls = createSeagulls(scene, shared, effects, canLandAt);
  const fish = createFishSchool(scene, shared, portrait);
  const dolphins = createDolphins(scene, shared, effects, portrait);
  let hoverRingTimer = 0;
  let leapTimer = rand(6, 14);
  let leapLeft = 0;
  let leapStepTimer = 0;
  let leapX = 0, leapZ = 0, leapVX = 0, leapVZ = 0;

  return {
    layoutStatic(nextPortrait, night) {
      gulls.layoutStatic(nextPortrait, night);
    },
    pointerDown(hit) {
      if (hit.kind === "sky") {
        gulls.startleSky(hit.x, hit.z);
        return;
      }
      if (hit.kind === "water") {
        effects.emitRing(hit.x, hit.z, { r: 2.5, strength: 0.95, duration: 1.5 });
        effects.emitSplash(hit.x, hit.z, { count: 14, power: 0.62 });
        dolphins.summon(hit.x, hit.z);
        fish.investigate(hit.x, hit.z);
        return;
      }
      gulls.startleBeach(hit.x, hit.z, 5.2);
      effects.emitSplash(hit.x, hit.z, { count: 6, power: 0.24, y: hit.y + 0.05, kind: "mist" });
    },
    update(input) {
      hoverRingTimer -= input.dt;
      if (input.hover?.kind === "water" && hoverRingTimer <= 0) {
        hoverRingTimer = 0.55;
        effects.emitRing(input.hover.x, input.hover.z, { r: 1.2, strength: 0.26, duration: 1.35 });
      }
      if (leapLeft > 0) {
        leapStepTimer -= input.dt;
        if (leapStepTimer <= 0) {
          effects.emitRing(leapX, leapZ, { r: 1.5, strength: 0.52, duration: 1.4 });
          effects.emitSplash(leapX, leapZ, { count: 9, power: 0.5 });
          leapX += leapVX;
          leapZ += leapVZ;
          leapStepTimer = 0.24;
          leapLeft -= 1;
        }
      } else {
        leapTimer -= input.dt;
        if (leapTimer <= 0) {
          leapTimer = input.night > 0.5 ? rand(24, 42) : rand(11, 22);
          for (let attempt = 0; attempt < 10; attempt += 1) {
            const cx = rand(-12, 13);
            const cz = shoreZValue(cx) - rand(10, 24);
            if (!canLandAt(cx, cz)) continue;
            leapX = cx; leapZ = cz;
            const dir = Math.random() < 0.5 ? -1 : 1;
            leapVX = dir * rand(0.55, 0.95);
            leapVZ = -rand(0.2, 0.6);
            leapLeft = 3;
            leapStepTimer = 0;
            break;
          }
        }
      }
      gulls.update(input);
      fish.update(input);
      dolphins.update(input);
    },
  };
}
