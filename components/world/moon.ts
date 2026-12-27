import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Mesh,
  NoColorSpace,
  PerspectiveCamera,
  Points,
  Quaternion,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector2,
  Vector3,
  Vector4,
} from "three";
import { disposeScene } from "./utils";
import type { SceneOptions, WorldScene } from "./types";

const IGNORE_CLICK_SELECTOR = "button, a, input, select, textarea, .site-chrome-header, .music-player, .search-console, .directory-nav, .engine-picker";
const MOON_R = 50;
const EARTH_DIST = 240;
const BETA = (2.0 * Math.PI) / 180;
const R_MOON_KM = 1737.4;
const NORMAL_BAKE_GAIN = 3.0;
const RELIEF_BOOST = 2.4;
const ASSET_BASE = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/textures`;
const MOON_BASE_URI = "data:image/webp;base64,UklGRjgBAABXRUJQVlA4ICwBAAAwCQCdASpAACAAPok6lUglI6IhM/zNUKARCWkAz+OrWxq0qq9sQ/0bc3doqtcwR3A6RegOIAu3Bik4Hk3s/wszRptcmoMl3b9yMjdFwHcS6OHQAP78lbpOlBUFVWoKMlSN6J7gY04CQbv/Qom27n8nuJtAy6Dee/FDmjboCrByH23F4gQluib7EvYaFs/WZRkt4CF1FwiI8wl/n5YAi1E/q3fTmj62In/NLZKN2xJciSyarqsb6dljrGQ3PmO2/btjnVmg2/LB8QJmlw2biAlvRMt5F7Oozi9yDKVrhlx18oZ+5WIs5Ayqg2f5bS7PkgJNxskuJs5Lgl11VWqF3k5LFh/aJPcxJkjdkgj55v0mNwA1IfMrMeEGj/tlwR6cWsGxnqULmLIPOhle4AA=";
const EARTH_BASE_URI = "data:image/webp;base64,UklGRgwBAABXRUJQVlA4IAABAACwBQCdASogABAAPp1AnEglo6MhMAgAsBOJbACdMoR3IsB9gJpsrgCg7SkZVvIXAG1fgw05qPAA99//9UQEXUMViu7C0lhq4xHXj4LpyP8aG813/AD3FX/6A4PqHyN85BfvrBhTNhJT92Gdu5knt1BsHXFvHpQz7OJFox/ifqP3gVVylC4z9nGzYGmFl+fZTqADj4SqgkaR3+Qudm9cF5LIOTV1Zc8oGmnpWn+Ox38+XcIff5rRMjKZtTJ+QPaOuSS4QJEPvPNmUx21x4KogtWrSiCAE67WNKEm6qqbqnj4Gd+R500PqD3roSDNDvDA64w7lAhaPuzxufNRpXETagAA";

function placeholderTex(r: number, g: number, b: number) {
  const tex = new DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  tex.needsUpdate = true;
  return tex;
}

function prepTex(tex: Texture, srgb: boolean, anisotropy: number, local = false) {
  tex.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  tex.wrapS = local ? ClampToEdgeWrapping : RepeatWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

const MOON_VERTEX = `
uniform sampler2D uHeight;
uniform vec4 uLocalRect;
uniform vec2 uHeightKm;
uniform vec3 uLayerMix;
varying vec2 vUv;
varying vec3 vObjPos;
varying vec3 vWorldPos;
void main() {
  vUv = uv;
  vec3 p = position / ${MOON_R.toFixed(1)};
  vObjPos = p;
  vec2 lonLat = vec2(degrees(atan(-p.z, p.x)), degrees(asin(clamp(p.y, -1.0, 1.0))));
  vec2 lUv = (lonLat - uLocalRect.xy) * uLocalRect.zw;
  vec2 m2 = smoothstep(vec2(0.0), vec2(0.05), lUv) * smoothstep(vec2(1.0), vec2(0.95), lUv);
  float hKm = textureLod(uHeight, lUv, 2.0).r * uHeightKm.y + uHeightKm.x;
  float dispKm = (hKm - (uHeightKm.x + uHeightKm.y * 0.5)) * (m2.x * m2.y) * uLayerMix.z;
  vec3 pos = position + normal * (dispKm * (${MOON_R.toFixed(1)} / ${R_MOON_KM.toFixed(1)}));
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const MOON_FRAGMENT = `
uniform sampler2D uAlbedo;
uniform sampler2D uAlbedoLocal;
uniform sampler2D uNrmX;
uniform sampler2D uNrmY;
uniform sampler2D uHeight;
uniform vec4 uLocalRect;
uniform vec2 uHeightKm;
uniform float uSlopeScale;
uniform vec3 uLayerMix;
uniform vec3 uSunDir;
uniform vec3 uSunLocal;
uniform vec3 uMoonCenter;
uniform mat3 uObjToWorld;
uniform vec3 uEarthPos;
uniform float uEarthShine;
uniform float uNight;
uniform float uTime;
uniform float uReadDim;
uniform float uFade;
uniform vec3 uHitLocal;
uniform float uHitTime;
varying vec2 vUv;
varying vec3 vObjPos;
varying vec3 vWorldPos;

float hSample(vec2 uv) {
  return textureLod(uHeight, uv, 0.0).r * uHeightKm.y + uHeightKm.x;
}

float shadowStep(vec2 uv, float r0, float tKm, float sinAlt) {
  float rayKm = sqrt(r0 * r0 + tKm * tKm + 2.0 * tKm * r0 * sinAlt) - ${R_MOON_KM.toFixed(1)};
  float softKm = 0.06 + tKm * 0.012;
  return smoothstep(-softKm, softKm, rayKm - hSample(uv));
}

void main() {
  vec3 p = normalize(vObjPos);
  vec3 eV = normalize(vec3(0.0, 1.0, 0.0) - p * p.y);
  vec3 eU = cross(eV, p);
  float cosLat = max(sqrt(max(1.0 - p.y * p.y, 0.01)), 0.05);

  vec2 lonLat = vec2(degrees(atan(-p.z, p.x)), degrees(asin(clamp(p.y, -1.0, 1.0))));
  vec2 lUv = (lonLat - uLocalRect.xy) * uLocalRect.zw;
  vec2 m2 = smoothstep(vec2(0.0), vec2(0.05), lUv) * smoothstep(vec2(1.0), vec2(0.95), lUv);
  float lMask = m2.x * m2.y;

  vec2 rawXY = vec2(texture(uNrmX, lUv).r, texture(uNrmY, lUv).r) * 2.0 - 1.0;
  float tz = sqrt(max(1.0 - dot(rawXY, rawXY), 0.05));
  vec2 slopeXY = (rawXY / tz) * (lMask * uSlopeScale * uLayerMix.y);
  vec3 nObj = normalize(p + slopeXY.x * eU + slopeXY.y * eV);
  vec3 nW = normalize(uObjToWorld * nObj);
  vec3 nGeom = normalize(vWorldPos - uMoonCenter);
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  float geomSun = dot(nGeom, uSunDir);

  vec3 sL = uSunLocal;
  float sinAlt = dot(sL, p);
  float sh = 1.0;
  if (sinAlt > 0.0 && lMask > 0.001) {
    float sU = dot(sL, eU);
    float sV = dot(sL, eV);
    float horiz = length(vec2(sU, sV));
    float r0 = ${R_MOON_KM.toFixed(1)} + hSample(lUv);
    vec2 dUvPerKm = (vec2(sU, sV) / max(horiz, 0.001)) * (${(180 / Math.PI).toFixed(5)} / ${R_MOON_KM.toFixed(1)}) / vec2(max(cosLat, 0.12), 1.0) * uLocalRect.zw;
    sh = shadowStep(lUv + dUvPerKm * 0.8, r0, 0.8, sinAlt);
    sh = min(sh, shadowStep(lUv + dUvPerKm * 2.0, r0, 2.0, sinAlt));
    sh = min(sh, shadowStep(lUv + dUvPerKm * 4.5, r0, 4.5, sinAlt));
    sh = min(sh, shadowStep(lUv + dUvPerKm * 9.0, r0, 9.0, sinAlt));
    sh = min(sh, shadowStep(lUv + dUvPerKm * 18.0, r0, 18.0, sinAlt));
    sh = mix(1.0, sh, lMask);
  }
  sh = mix(1.0, sh, uLayerMix.z);
  sh = mix(0.25, 1.0, sh);

  vec3 rawAlb = mix(texture(uAlbedo, vUv).rgb, texture(uAlbedoLocal, lUv).rgb, lMask * uLayerMix.x);
  vec3 albedo = pow(mix(vec3(dot(rawAlb, vec3(0.3333))), rawAlb, 0.3), vec3(1.18));
  float ndl = max(dot(nW, uSunDir), 0.0);
  float mu = max(dot(nW, viewDir), 0.03);
  float ls = ndl / (ndl + mu + 0.1);
  float photo = mix(ls * 1.5, ndl * 1.2, 0.3);
  float macroLit = smoothstep(-0.015, 0.025, geomSun);

  vec3 sunCol = albedo * vec3(1.0, 0.99, 0.98) * (photo * sh * macroLit * 2.25);
  vec3 eDir = normalize(uEarthPos - vWorldPos);
  float eNdl = max(dot(nW, eDir), 0.0);
  vec3 earthShine = vec3(0.3, 0.44, 0.82) * (pow(eNdl, 1.4) * 0.85 + 0.15) * (1.0 - macroLit) * albedo * uEarthShine * mix(2.2, 5.5, uNight);
  vec3 bounce = albedo * 0.03 * smoothstep(0.03, 0.3, geomSun);

  vec3 col = (sunCol + earthShine + bounce) * (1.0 - uReadDim * 0.16) * uFade;

  float age = uTime - uHitTime;
  if (age >= 0.0 && age < 1.8) {
    float chord = length(p - uHitLocal);
    float coreR = 0.0075 + age * 0.004;
    float c2 = (chord * chord) / (coreR * coreR);
    float flash = smoothstep(0.0, 0.035, age) * exp(-age * 4.0) * (exp(-c2) * 6.0 + exp(-c2 * 0.08) * 1.2);
    float ringR = 0.008 + pow(age, 0.65) * 0.085;
    float rw = 0.003 + age * 0.008;
    float ra = (chord - ringR) / rw;
    float ring = exp(-ra * ra) * exp(-age * 2.2) * 0.25;
    col += (vec3(1.0, 0.94, 0.84) * flash + vec3(0.7, 0.74, 0.82) * ring) * uFade;
  }

  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const EARTH_VERTEX = `
varying vec2 vUv;
varying vec3 vLocal;
varying vec3 vNormalW;
varying vec3 vWorldPos;
void main() {
  vUv = uv;
  vLocal = position;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const EARTH_FRAGMENT = `
uniform sampler2D uDay;
uniform sampler2D uMasks;
uniform vec3 uSunDir;
uniform vec3 uSunLocalE;
uniform float uCloudDrift;
uniform float uFade;
varying vec2 vUv;
varying vec3 vLocal;
varying vec3 vNormalW;
varying vec3 vWorldPos;

void main() {
  vec3 p = normalize(vLocal);
  vec3 nW = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);
  float ndl = dot(nW, L);
  float mu = max(dot(nW, V), 0.0);

  vec2 cloudUv = vec2(vUv.x + uCloudDrift, vUv.y);
  // Offset ground cloud shadow along the sun tangent direction
  vec3 eV = normalize(vec3(0.0, 1.0, 0.0) - p * p.y);
  vec3 eU = cross(eV, p);
  float sU = dot(uSunLocalE, eU);
  float sV = dot(uSunLocalE, eV);
  float cosLat = max(sqrt(max(1.0 - p.y * p.y, 0.01)), 0.05);
  vec2 sunUV = (vec2(sU, sV) / max(length(vec2(sU, sV)), 0.001)) / vec2(6.2831853 * cosLat, 3.14159265);
  float cloudShadow = texture(uMasks, cloudUv - sunUV * 0.012).r * 0.5;

  vec3 albedo = texture(uDay, vUv).rgb;
  float waterMask = texture(uMasks, vUv).g;
  float city = texture(uMasks, cloudUv - vec2(uCloudDrift, 0.0)).b;
  float cloud = texture(uMasks, cloudUv).r;

  float dayMask = smoothstep(-0.04, 0.14, ndl);
  float nightMask = smoothstep(0.04, -0.14, ndl);
  float diff = max(ndl, 0.0);

  vec3 groundDay = albedo * (1.0 - cloudShadow) * diff * 2.7;
  vec3 rDir = reflect(-L, nW);
  float glint = pow(max(dot(rDir, V), 0.0), 72.0) * waterMask * (1.0 - clamp(cloudShadow * 2.4, 0.0, 1.0)) * dayMask;
  groundDay += vec3(1.3, 1.15, 0.9) * glint;

  vec3 cityLight = vec3(1.0, 0.6, 0.22) * (city * nightMask * 2.4);
  vec3 surface = groundDay + cityLight + albedo * nightMask * 0.012;

  float cloudAlpha = smoothstep(0.02, 0.42, cloud) * 0.94;
  vec3 cloudDay = vec3(0.96, 0.97, 1.0) * (pow(max(ndl, 0.0), 0.85) * 2.9) * mix(vec3(1.0, 0.62, 0.38), vec3(1.0), smoothstep(-0.02, 0.22, ndl));
  vec3 cloudNight = vec3(0.01, 0.016, 0.03);
  vec3 cloudCol = mix(cloudNight, cloudDay, smoothstep(-0.08, 0.12, ndl));

  vec3 col = mix(surface, cloudCol, cloudAlpha);
  float rim = pow(1.0 - mu, 4.0) * smoothstep(-0.18, 0.35, ndl);
  col += vec3(0.08, 0.3, 0.95) * rim * 0.85;

  gl_FragColor = vec4(max(col, vec3(0.0)) * uFade, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const ATMO_FRAGMENT = `
uniform vec3 uSunDir;
uniform vec3 uEarthCenter;
uniform float uEarthRadius;
uniform float uScatterGain;
uniform float uFade;
varying vec3 vWorldPos;

float opticalDepth(float altNorm, float scaleH) {
  return exp(-max(altNorm, 0.0) / scaleH);
}

void main() {
  vec3 origin = cameraPosition;
  vec3 dir = normalize(vWorldPos - cameraPosition);
  float Ro = uEarthRadius * 1.12;
  float Rg = uEarthRadius;
  float H = Ro - Rg;

  vec3 oc = origin - uEarthCenter;
  float b = dot(oc, dir);
  float cOut = dot(oc, oc) - Ro * Ro;
  float discOut = b * b - cOut;
  if (discOut <= 0.0) discard;
  float t0 = max(-b - sqrt(discOut), 0.0);
  float t1 = -b + sqrt(discOut);

  // Clamp ray exit against solid Earth ground
  float cIn = dot(oc, oc) - Rg * Rg;
  float discIn = b * b - cIn;
  if (discIn > 0.0) {
    float tg = -b - sqrt(discIn);
    if (tg > 0.0) t1 = min(t1, tg);
  }
  if (t1 <= t0) discard;

  const int VIEW_STEPS = 12;
  const int LIGHT_STEPS = 4;
  float segLen = (t1 - t0) / float(VIEW_STEPS);

  // Rayleigh RGB scattering ratios (680nm : 550nm : 440nm)
  vec3 betaR = vec3(0.19, 0.41, 1.0) * 5.5;
  float betaM = 0.12;
  float HR = 0.11;
  float HM = 0.03;

  float muRayleigh = dot(dir, uSunDir);
  float phaseR = 0.0597 * (1.0 + muRayleigh * muRayleigh);
  float g = 0.76;
  float phaseM = 0.0796 * ((1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * muRayleigh, 1.5));

  vec3 sumR = vec3(0.0);
  float sumM = 0.0;
  float odR = 0.0;
  float odM = 0.0;

  for (int i = 0; i < VIEW_STEPS; i++) {
    float t = t0 + (float(i) + 0.5) * segLen;
    vec3 p = origin + dir * t;
    vec3 rel = p - uEarthCenter;
    float r = length(rel);
    float hN = (r - Rg) / H;
    float dR = opticalDepth(hN, HR);
    float dM = opticalDepth(hN, HM);
    float stepLenNorm = segLen / H;
    odR += dR * stepLenNorm;
    odM += dM * stepLenNorm;

    // Light optical depth toward the sun (ignore samples where sun is blocked by planet)
    vec3 up = rel / r;
    float sunCos = dot(up, uSunDir);
    float lightOdR = 0.0;
    float lightOdM = 0.0;
    if (sunCos > -0.08) {
      float bL = r * sunCos;
      float cL = r * r - Ro * Ro;
      float dL = bL * bL - cL;
      float tLight = max(-bL + sqrt(max(dL, 0.0)), 0.0);
      float segL = tLight / float(LIGHT_STEPS);
      for (int j = 0; j < LIGHT_STEPS; j++) {
        float tj = (float(j) + 0.5) * segL;
        vec3 pl = p + uSunDir * tj;
        float hl = (length(pl - uEarthCenter) - Rg) / H;
        lightOdR += opticalDepth(hl, HR) * (segL / H);
        lightOdM += opticalDepth(hl, HM) * (segL / H);
      }
      vec3 attenuation = exp(-(betaR * (odR + lightOdR) + vec3(betaM * (odM + lightOdM))));
      sumR += dR * stepLenNorm * attenuation;
      sumM += dM * stepLenNorm * attenuation.x;
    }
  }

  vec3 col = (sumR * betaR * phaseR + vec3(betaM * sumM * phaseM)) * uScatterGain;
  gl_FragColor = vec4(max(col, vec3(0.0)) * uFade, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createMoonScene({ mobile, onAssetReady }: SceneOptions): WorldScene {
  const scene = new Scene();
  scene.background = new Color("#020409");
  const camera = new PerspectiveCamera(45, 1, 0.5, 1200);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const dOrbit = mobile ? 80 : 100;
  const azOrbit = ((mobile ? 37 : 22) * Math.PI) / 180;
  const elOrbit = ((mobile ? -27 : -33) * Math.PI) / 180;
  const moonCenter = new Vector3(
    dOrbit * Math.sin(azOrbit) * Math.cos(elOrbit),
    dOrbit * Math.sin(elOrbit),
    -dOrbit * Math.cos(azOrbit) * Math.cos(elOrbit),
  );
  const sunDay = (mobile ? new Vector3(-0.8606, -0.4540, -0.2306) : new Vector3(-0.8298, 0.4886, -0.2696)).normalize();
  const sunNight = (mobile ? new Vector3(0.5835, 0.7771, -0.2357) : new Vector3(0.93, 0.23, -0.28)).normalize();

  // Anchor real lunar near-side (Imbrium shore + Copernicus rays) at the showcase point on the dome
  const fov0 = mobile ? 58 : 45;
  const tanH0 = Math.tan((fov0 * Math.PI) / 360);
  const aspect0 = window.innerWidth / window.innerHeight;
  const hNdcX = mobile ? 0.56 : 0.48;
  const hNdcY = mobile ? -0.04 : -0.24;
  const rayHero = new Vector3(
    hNdcX * tanH0 * aspect0,
    -Math.sin(BETA) + hNdcY * tanH0 * Math.cos(BETA),
    -Math.cos(BETA) - hNdcY * tanH0 * Math.sin(BETA),
  ).normalize();
  const bHero = rayHero.dot(moonCenter);
  const tHero = bHero - Math.sqrt(bHero * bHero - (moonCenter.lengthSq() - MOON_R * MOON_R));
  const heroNormalWorld = rayHero.clone().multiplyScalar(tHero).sub(moonCenter).normalize();

  const targetLon = 0;
  const targetLat = (mobile ? 12 : 18) * Math.PI / 180;
  const featLocal = new Vector3(
    Math.cos(targetLon) * Math.cos(targetLat),
    Math.sin(targetLat),
    -Math.sin(targetLon) * Math.cos(targetLat),
  );
  const qBase = new Quaternion().setFromUnitVectors(featLocal, heroNormalWorld);

  const uTime = { value: 0 };
  const uNight = { value: 0 };
  const uReadDim = { value: 0 };
  const uFade = { value: reduced ? 1 : 0 };
  const uEarthFade = { value: reduced ? 1 : 0 };
  const uLayerMix = { value: new Vector3(0, 0, 0) };
  const uDpr = { value: 1 };
  const uSunDir = { value: new Vector3().copy(sunDay) };

  const loader = new TextureLoader();
  const baseMoonTex = prepTex(loader.load(MOON_BASE_URI), true, 4);
  const baseEarthTex = prepTex(loader.load(EARTH_BASE_URI), true, 4);
  const phHeight = placeholderTex(128, 128, 128);
  const phMasks = placeholderTex(0, 255, 0);
  const ownedTextures: Texture[] = [phHeight, phMasks, baseMoonTex, baseEarthTex];

  const earthGroup = new Group();
  const uCloudDrift = { value: 0 };
  const earthMesh = new Mesh(new SphereGeometry(1, 96, 64), new ShaderMaterial({
    uniforms: {
      uDay: { value: baseEarthTex },
      uMasks: { value: phMasks },
      uSunDir,
      uSunLocalE: { value: new Vector3(0, 0, 1) },
      uCloudDrift,
      uFade: uEarthFade,
    },
    vertexShader: EARTH_VERTEX,
    fragmentShader: EARTH_FRAGMENT,
  }));
  const uEarthRadius = { value: 10 };
  const uScatterGain = { value: 26.0 };
  const atmoMesh = new Mesh(new SphereGeometry(1.12, 96, 64), new ShaderMaterial({
    side: BackSide,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: {
      uSunDir,
      uEarthCenter: { value: earthGroup.position },
      uEarthRadius,
      uScatterGain,
      uFade: uEarthFade,
    },
    vertexShader: EARTH_VERTEX,
    fragmentShader: ATMO_FRAGMENT,
  }));
  atmoMesh.renderOrder = 2;
  earthGroup.add(earthMesh, atmoMesh);
  scene.add(earthGroup);

  const moonGroup = new Group();
  moonGroup.position.copy(moonCenter);
  const moonMat = new ShaderMaterial({
    uniforms: {
      uAlbedo: { value: baseMoonTex },
      uAlbedoLocal: { value: baseMoonTex },
      uNrmX: { value: phHeight },
      uNrmY: { value: phHeight },
      uHeight: { value: phHeight },
      uLocalRect: { value: new Vector4(-40, -22, 1 / 72, 1 / 102) },
      uHeightKm: { value: new Vector2(-4.906942, 9.432862) },
      uSlopeScale: { value: RELIEF_BOOST / NORMAL_BAKE_GAIN },
      uLayerMix,
      uSunDir,
      uSunLocal: { value: new Vector3() },
      uMoonCenter: { value: moonGroup.position },
      uObjToWorld: { value: new Matrix3() },
      uEarthPos: { value: earthGroup.position },
      uEarthShine: { value: 1 },
      uNight,
      uTime,
      uReadDim,
      uFade,
      uHitLocal: { value: new Vector3(0, 0, 1) },
      uHitTime: { value: -100 },
    },
    vertexShader: MOON_VERTEX,
    fragmentShader: MOON_FRAGMENT,
  });
  const moonMesh = new Mesh(new SphereGeometry(MOON_R, mobile ? 144 : 256, mobile ? 96 : 160), moonMat);
  moonMesh.frustumCulled = false;
  moonGroup.add(moonMesh);
  scene.add(moonGroup);

  // Sparse non-twinkling stars visible while textures stream in
  const STAR_COUNT = mobile ? 2000 : 3600;
  const starPos = new Float32Array(STAR_COUNT * 3);
  const starCol = new Float32Array(STAR_COUNT * 3);
  const starSize = new Float32Array(STAR_COUNT);
  let seed = 19690907;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const R_STAR = 420;
  for (let i = 0; i < STAR_COUNT; i += 1) {
    const y = rand() * 2 - 1;
    const phi = rand() * Math.PI * 2;
    const rxy = Math.sqrt(Math.max(0, 1 - y * y));
    starPos[i * 3] = Math.cos(phi) * rxy * R_STAR;
    starPos[i * 3 + 1] = y * R_STAR;
    starPos[i * 3 + 2] = Math.sin(phi) * rxy * R_STAR;
    const mag = 0.16 + 1.05 * Math.pow(rand(), 3.4);
    starCol[i * 3] = mag * 0.94;
    starCol[i * 3 + 1] = mag * 0.95;
    starCol[i * 3 + 2] = mag * 0.98;
    starSize[i] = 1.05 + Math.min(2.0, mag * 1.25);
  }
  const starGeo = new BufferGeometry();
  starGeo.setAttribute("position", new Float32BufferAttribute(starPos, 3));
  starGeo.setAttribute("aColor", new Float32BufferAttribute(starCol, 3));
  starGeo.setAttribute("aSize", new Float32BufferAttribute(starSize, 1));
  const stars = new Points(starGeo, new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: AdditiveBlending,
    uniforms: { uDpr, uNight, uReadDim },
    vertexShader: `
      uniform float uDpr;
      uniform float uNight;
      uniform float uReadDim;
      attribute vec3 aColor;
      attribute float aSize;
      varying vec3 vColor;
      void main() {
        vColor = aColor * mix(0.26, 1.0, uNight) * (1.0 - uReadDim * 0.5);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uDpr;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      void main() {
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(uv, uv);
        if (r2 > 1.0) discard;
        gl_FragColor = vec4(vColor * exp(-r2 * 4.5), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  stars.renderOrder = 1;
  stars.frustumCulled = false;
  scene.add(stars);

  let disposed = false;
  let localAlbReady = false;
  let nrmXReady = false;
  let nrmYReady = false;
  let heightReady = false;
  const suffix = mobile ? "-2k" : "";
  const aniso = mobile ? 4 : 16;

  const syncProgress = () => {
    if (reduced) {
      uLayerMix.value.set(localAlbReady ? 1 : 0, nrmXReady && nrmYReady ? 1 : 0, heightReady ? 1 : 0);
      onAssetReady();
    }
  };

  const loadOne = (file: string, setup: (t: Texture) => Texture, assign: (t: Texture) => void, onDone?: () => void) =>
    loader.loadAsync(`${ASSET_BASE}/${file}`).then((t) => {
      if (disposed) { t.dispose(); return; }
      const prepared = setup(t);
      ownedTextures.push(prepared);
      assign(prepared);
      onDone?.();
      syncProgress();
    }).catch(() => {});

  const ready: Promise<void> = Promise.all([
    loadOne("moon-albedo-2k.webp", (t) => prepTex(t, true, aniso), (t) => { moonMat.uniforms.uAlbedo.value = t; }),
    loadOne(`moon-albedo-local${suffix}.webp`, (t) => prepTex(t, true, aniso, true), (t) => { moonMat.uniforms.uAlbedoLocal.value = t; }, () => { localAlbReady = true; }),
    loadOne(`moon-nrm-x${suffix}.webp`, (t) => prepTex(t, false, aniso, true), (t) => { moonMat.uniforms.uNrmX.value = t; }, () => { nrmXReady = true; }),
    loadOne(`moon-nrm-y${suffix}.webp`, (t) => prepTex(t, false, aniso, true), (t) => { moonMat.uniforms.uNrmY.value = t; }, () => { nrmYReady = true; }),
    loadOne("moon-height-local.webp", (t) => prepTex(t, false, 4, true), (t) => { moonMat.uniforms.uHeight.value = t; }, () => { heightReady = true; }),
    loadOne("earth-day.webp", (t) => prepTex(t, true, 8), (t) => { earthMesh.material.uniforms.uDay.value = t; }),
    loadOne("earth-masks.webp", (t) => prepTex(t, false, 4), (t) => { earthMesh.material.uniforms.uMasks.value = t; }),
  ]).then(() => {});

  const qSunDelta = new Quaternion().setFromUnitVectors(sunDay, sunNight);
  const qSun = new Quaternion();
  const qSpin = new Quaternion();
  const axisY = new Vector3(0, 1, 0);
  const m3Moon = new Matrix3();
  const m3InvM = new Matrix3();
  const m3Earth = new Matrix3();
  const m3InvE = new Matrix3();
  const tmpV = new Vector3();
  const rayDir = new Vector3();
  const tmpOc = new Vector3();

  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  let scrollSmooth = 0;
  let isActive = false;

  // Rotate Earth so Africa/Europe/Asia faces the camera
  const baseEarthYaw = -0.55;

  const applyResize = (width: number, height: number) => {
    viewW = width;
    viewH = height;
    camera.aspect = width / height;
    camera.fov = width < 640 ? 58 : 45;
    camera.updateProjectionMatrix();
    const raw = window.devicePixelRatio || 1;
    uDpr.value = width < 640 ? Math.min(raw, 1.25) : Math.min(raw, 1.5);

    const tanH = Math.tan((camera.fov * Math.PI) / 360);
    const ex = width < 640 ? 0.56 : 0.44;
    const ey = width < 640 ? 0.55 : 0.21;
    const fracH = width < 640 ? 0.105 : 0.178;
    earthGroup.position.set(
      ex * tanH * camera.aspect,
      -Math.sin(BETA) + ey * tanH * Math.cos(BETA),
      -Math.cos(BETA) - ey * tanH * Math.sin(BETA),
    ).normalize().multiplyScalar(EARTH_DIST);
    const re = EARTH_DIST * fracH * tanH;
    earthMesh.scale.setScalar(re);
    atmoMesh.scale.setScalar(re);
    uEarthRadius.value = re;
    earthGroup.updateMatrixWorld(true);
  };
  applyResize(viewW, viewH);

  const onPointerDown = (event: PointerEvent) => {
    if (!isActive || reduced) return;
    if ((event.target as HTMLElement | null)?.closest?.(IGNORE_CLICK_SELECTOR)) return;
    const ndcX = (event.clientX / viewW) * 2 - 1;
    const ndcY = -(event.clientY / viewH) * 2 + 1;
    rayDir.set(ndcX, ndcY, 0.5).unproject(camera).sub(camera.position).normalize();
    tmpOc.copy(camera.position).sub(moonCenter);
    const b = tmpOc.dot(rayDir);
    const c = tmpOc.lengthSq() - MOON_R * MOON_R;
    const disc = b * b - c;
    if (disc <= 0) return;
    const tHit = -b - Math.sqrt(disc);
    if (tHit <= 0) return;
    tmpV.copy(rayDir).multiplyScalar(tHit).add(camera.position).sub(moonCenter).normalize().applyMatrix3(m3InvM).normalize();
    moonMat.uniforms.uHitLocal.value.copy(tmpV);
    moonMat.uniforms.uHitTime.value = uTime.value;
  };
  window.addEventListener("pointerdown", onPointerDown, { passive: true });

  return {
    scene,
    camera,
    directOutput: true,
    ready,
    update(frame) {
      isActive = true;
      uTime.value = reduced ? 40.0 : frame.time;
      uNight.value = frame.night;
      const ease = 1 - Math.exp(-frame.delta * 4);
      uFade.value += (1 - uFade.value) * ease;
      uEarthFade.value += (1 - uEarthFade.value) * ease;
      uLayerMix.value.x += ((localAlbReady ? 1 : 0) - uLayerMix.value.x) * ease;
      uLayerMix.value.y += ((nrmXReady && nrmYReady ? 1 : 0) - uLayerMix.value.y) * ease;
      uLayerMix.value.z += ((heightReady ? 1 : 0) - uLayerMix.value.z) * ease;

      const maxScroll = Math.max(1, viewH * 1.05);
      const scrollTarget = reduced ? 0 : Math.min(1, Math.max(0, window.scrollY / maxScroll));
      scrollSmooth += (scrollTarget - scrollSmooth) * (1 - Math.exp(-frame.delta * 5));
      uReadDim.value = scrollSmooth;

      qSun.identity().slerp(qSunDelta, frame.night);
      uSunDir.value.copy(sunDay).applyQuaternion(qSun).normalize();

      const yawOffset = (reduced ? 0 : Math.sin(frame.time * 0.05) * 0.025) + scrollSmooth * 0.14;
      qSpin.setFromAxisAngle(axisY, yawOffset);
      moonMesh.quaternion.copy(qSpin).multiply(qBase);
      moonMesh.updateMatrix();
      m3Moon.setFromMatrix4(moonMesh.matrix);
      m3InvM.copy(m3Moon).invert();
      moonMat.uniforms.uObjToWorld.value.copy(m3Moon);
      moonMat.uniforms.uSunLocal.value.copy(uSunDir.value).applyMatrix3(m3InvM).normalize();

      const earthSpin = reduced ? 0 : frame.time * 0.0025;
      earthMesh.rotation.set(0.24, baseEarthYaw + earthSpin, -0.12);
      earthMesh.updateMatrixWorld(true);
      m3Earth.setFromMatrix4(earthMesh.matrixWorld);
      m3InvE.copy(m3Earth).invert();
      const eU = earthMesh.material as ShaderMaterial;
      eU.uniforms.uSunLocalE.value.copy(uSunDir.value).applyMatrix3(m3InvE).normalize();
      uCloudDrift.value = reduced ? 0.02 : frame.time * 0.0007;

      tmpV.copy(earthGroup.position).sub(moonCenter).normalize();
      moonMat.uniforms.uEarthShine.value = 0.5 + 0.5 * tmpV.dot(uSunDir.value);

      camera.position.set(frame.pointer.x * 0.85, frame.pointer.y * 0.45 - scrollSmooth * 1.1, scrollSmooth * 1.6);
      camera.lookAt(frame.pointer.x * 0.3, -50 * Math.sin(BETA) - scrollSmooth * 3.4, -50);
      camera.updateMatrixWorld();
      stars.position.copy(camera.position);
    },
    resize: applyResize,
    dispose() {
      disposed = true;
      window.removeEventListener("pointerdown", onPointerDown);
      disposeScene(scene);
      ownedTextures.forEach((t) => t.dispose());
    },
  };
}
