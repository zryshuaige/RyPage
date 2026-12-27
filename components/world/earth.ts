import { PerspectiveCamera, Scene, Vector2, Vector3 } from "three";
import { disposeScene } from "./utils";
import { bedHeightValue, createEarthEnvironment, getAnimeLut, shoreZValue, type AnimeSharedUniforms } from "./earth-environment";
import { createEarthLife, type HoverPoint } from "./earth-life";
import type { SceneOptions, WorldFrame, WorldScene } from "./types";

const IGNORE_CLICK_SELECTOR = "button, a, input, select, textarea, header, nav, .music-player, .home-quote, .local-weather, .home-theme-note, .home-topline";
const BLOCKED_BEACH_SELECTOR = ".home-quote, .local-weather, .music-player";

type ScreenRect = { left: number; top: number; right: number; bottom: number };

export function createEarthScene({ mobile }: SceneOptions): WorldScene {
  const scene = new Scene();
  const camera = new PerspectiveCamera(48, 1, 0.1, 2000);
  camera.position.set(0, 3.2, 16);
  camera.lookAt(0, -0.4, -30);

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const shared: AnimeSharedUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uSunDir: { value: new Vector3(0.13, 0.17, -1.0).normalize() },
    uMoonDir: { value: new Vector3(0.045, 0.17, -1.0).normalize() },
    uCloudOffset: { value: new Vector2() },
    uAnimeLut: { value: getAnimeLut() },
  };
  createEarthEnvironment(scene, shared, mobile);

  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  let portrait = viewW < 640;
  let uiRects: ScreenRect[] = [];

  const updateFraming = () => {
    camera.aspect = viewW / viewH;
    camera.fov = portrait ? 60 : 48;
    shared.uMoonDir.value.set(portrait ? 0.165 : 0.045, portrait ? 0.2 : 0.17, -1.0).normalize();
    shared.uSunDir.value.set(portrait ? 0.18 : 0.13, 0.17, -1.0).normalize();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  };
  updateFraming();

  const refreshUiRects = () => {
    const margin = 24;
    uiRects = [];
    document.querySelectorAll(BLOCKED_BEACH_SELECTOR).forEach((node) => {
      const r = node.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      uiRects.push({ left: r.left - margin, top: r.top - margin, right: r.right + margin, bottom: r.bottom + margin });
    });
  };
  refreshUiRects();

  const projectPoint = new Vector3();
  const canLandAt = (x: number, z: number) => {
    projectPoint.set(x, bedHeightValue(x, z) + 0.16, z).project(camera);
    if (projectPoint.z > 1 || projectPoint.z < -1) return false;
    const sx = (projectPoint.x * 0.5 + 0.5) * viewW;
    const sy = (0.5 - projectPoint.y * 0.5) * viewH;
    if (sx < viewW * 0.08 || sx > viewW * 0.92 || sy < viewH * 0.28 || sy > viewH * 0.9) return false;
    return !uiRects.some((r) => sx >= r.left && sx <= r.right && sy >= r.top && sy <= r.bottom);
  };

  const life = createEarthLife(scene, shared, canLandAt, portrait);
  life.layoutStatic(portrait);

  const uiTimers = new Set<ReturnType<typeof setTimeout>>();
  const scheduleUiRefresh = (delay: number) => {
    const id = setTimeout(() => { uiTimers.delete(id); refreshUiRects(); }, delay);
    uiTimers.add(id);
  };

  const applyResize = (width: number, height: number) => {
    viewW = width;
    viewH = height;
    portrait = width < 640;
    updateFraming();
    refreshUiRects();
    if (reduced) life.layoutStatic(portrait);
    scheduleUiRefresh(300);
  };

  const ray = new Vector3();
  const hoverPoint: HoverPoint = { kind: "water", x: 0, y: 0, z: 0 };
  const pickAt = (ndcX: number, ndcY: number): HoverPoint | null => {
    ray.set(ndcX, ndcY, 0.5).unproject(camera).sub(camera.position).normalize();
    if (ray.y > -0.006) {
      const t = Math.min(Math.max((9 - camera.position.y) / ray.y, 8), 120);
      hoverPoint.kind = "sky";
      hoverPoint.x = camera.position.x + ray.x * t;
      hoverPoint.y = camera.position.y + ray.y * t;
      hoverPoint.z = camera.position.z + ray.z * t;
      return hoverPoint;
    }
    const t = -camera.position.y / ray.y;
    if (t <= 0 || t > 115) return null;
    const x = camera.position.x + ray.x * t, z = camera.position.z + ray.z * t;
    const inland = z - shoreZValue(x);
    hoverPoint.x = x; hoverPoint.z = z;
    if (inland < -0.2) { hoverPoint.kind = "water"; hoverPoint.y = 0; return hoverPoint; }
    if (inland < 23) { hoverPoint.kind = "sand"; hoverPoint.y = bedHeightValue(x, z); return hoverPoint; }
    return null;
  };

  let isActive = false;
  let pointerActiveUntil = 0;
  const onHoverMove = (event: PointerEvent) => {
    if (event.pointerType !== "touch") pointerActiveUntil = performance.now() + 1200;
  };
  window.addEventListener("pointermove", onHoverMove, { passive: true });
  let swipeCooldown = 0;
  let lastNdcX = 0, lastNdcY = 0, lastPointerInit = false;
  let gustTimer = 2, gustTarget = 1, windDirTarget = 0, wind = 1, windDir = 0;

  const onPointerDown = (event: PointerEvent) => {
    if (!isActive || reduced) return;
    if ((event.target as HTMLElement | null)?.closest?.(IGNORE_CLICK_SELECTOR)) return;
    const hit = pickAt((event.clientX / viewW) * 2 - 1, -(event.clientY / viewH) * 2 + 1);
    if (hit) life.pointerDown(hit);
  };
  window.addEventListener("pointerdown", onPointerDown, { passive: true });
  scheduleUiRefresh(800);

  return {
    scene,
    camera,
    ready: Promise.resolve(),
    update(frame: WorldFrame) {
      isActive = true;
      shared.uTime.value = frame.time;
      shared.uNight.value = frame.night;
      camera.position.set(frame.pointer.x * 0.32, 3.2 + frame.pointer.y * 0.1, 16 + frame.travel * 0.5);
      camera.lookAt(frame.pointer.x * 0.05, -0.4 + frame.pointer.y * 0.12, -30);
      camera.updateMatrixWorld();
      if (reduced) { life.layoutStatic(portrait, frame.night); return; }

      const dt = Math.min(Math.max(frame.delta, 0.001), 0.05);
      gustTimer -= dt;
      if (gustTimer <= 0) {
        gustTimer = 3.5 + Math.random() * 6.5;
        gustTarget = 0.6 + Math.random() * 0.95;
        windDirTarget = (Math.random() - 0.5) * 1.4;
      }
      wind += (gustTarget - wind) * Math.min(1, dt * 0.7);
      windDir += (windDirTarget - windDir) * Math.min(1, dt * 0.6);
      shared.uCloudOffset.value.x += dt * 0.0042 * (0.45 + wind * 0.75);
      shared.uCloudOffset.value.y += dt * 0.0011 * wind;

      let pointerSpeed = 0;
      if (lastPointerInit && frame.delta > 0) {
        pointerSpeed = Math.hypot((frame.pointer.x - lastNdcX) * viewW * 0.5, (frame.pointer.y - lastNdcY) * viewH * 0.5) / frame.delta;
      }
      lastNdcX = frame.pointer.x;
      lastNdcY = frame.pointer.y;
      lastPointerInit = true;

      const hover = performance.now() < pointerActiveUntil ? pickAt(frame.pointer.x, frame.pointer.y) : null;
      swipeCooldown = Math.max(0, swipeCooldown - dt);
      if (hover?.kind === "sky" && pointerSpeed > 1650 && swipeCooldown <= 0) {
        life.pointerDown(hover);
        swipeCooldown = 1.4;
      }

      life.update({ time: frame.time, dt, wind, windDir, hover, pointerSpeed, portrait, night: frame.night });
    },
    resize: applyResize,
    dispose() {
      uiTimers.forEach(clearTimeout);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onHoverMove);
      disposeScene(scene);
    },
  };
}
