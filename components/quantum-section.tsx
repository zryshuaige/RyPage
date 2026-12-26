"use client";

import { useEffect, useRef, useState } from "react";
import { useInView, useReducedMotion } from "motion/react";
import { StudyHeading } from "./study-heading";

const LUT = (() => {
  const stops: [number, number, number][] = [
    [7, 13, 32],
    [18, 44, 88],
    [42, 118, 162],
    [124, 210, 236],
    [247, 224, 180],
  ];
  const out = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i += 1) {
    const pos = (i / 255) * (stops.length - 1);
    const idx = Math.min(stops.length - 2, Math.floor(pos));
    const f = pos - idx;
    const a = stops[idx], b = stops[idx + 1];
    out[i * 3] = a[0] + (b[0] - a[0]) * f;
    out[i * 3 + 1] = a[1] + (b[1] - a[1]) * f;
    out[i * 3 + 2] = a[2] + (b[2] - a[2]) * f;
  }
  return out;
})();

export function QuantumSection() {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inView = useInView(stageRef, { amount: 0.2 });
  const reducedMotion = useReducedMotion();
  const [born, setBorn] = useState(0.62);

  const pointerTarget = useRef<{ x: number; y: number; active: boolean }>({ x: 0.66, y: 0.5, active: false });
  const srcPos = useRef({ x: 0.66, y: 0.5 });

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const off = document.createElement("canvas");
    const offCtx = off.getContext("2d");
    if (!offCtx) return;

    let w = 240, h = 120, img: ImageData | null = null;
    let raf = 0;
    let lastFrame = 0;
    let lastBornPush = 0;
    let simT = 4.2;

    const drawFrame = (t: number): number => {
      if (!img) return 0.5;
      const data = img.data;
      const p = pointerTarget.current;
      const homeX = 0.64 + Math.sin(t * 0.37) * 0.05;
      const homeY = 0.5 + Math.cos(t * 0.29) * 0.14;
      const tx = p.active ? p.x : homeX;
      const ty = p.active ? p.y : homeY;
      const pos = srcPos.current;
      pos.x += (tx - pos.x) * 0.055;
      pos.y += (ty - pos.y) * 0.055;

      const s1x = w * 0.34, s1y = h * (0.5 + Math.sin(t * 0.23) * 0.06);
      const s2x = w * pos.x, s2y = h * pos.y;
      const k = (Math.PI * 2) / (w * 0.052);
      const omega = t * 2.4;

      let idx = 0;
      for (let y = 0; y < h; y += 1) {
        const dy1 = y - s1y, dy2 = y - s2y;
        const yFade = 1 - Math.abs(y / h - 0.5) * 0.7;
        for (let x = 0; x < w; x += 1) {
          const dx1 = x - s1x, dx2 = x - s2x;
          const r1 = Math.sqrt(dx1 * dx1 + dy1 * dy1);
          const r2 = Math.sqrt(dx2 * dx2 + dy2 * dy2);
          const real = Math.cos(k * r1 - omega) + Math.cos(k * r2 - omega);
          const imag = Math.sin(k * r1 - omega) + Math.sin(k * r2 - omega);
          const intensity = real * real + imag * imag;
          const n = intensity * 0.25 * yFade;
          const mapped = Math.min(255, Math.max(0, Math.round((n ** 1.75) * 255)));
          data[idx] = LUT[mapped * 3];
          data[idx + 1] = LUT[mapped * 3 + 1];
          data[idx + 2] = LUT[mapped * 3 + 2];
          data[idx + 3] = 255;
          idx += 4;
        }
      }

      const dPhase = k * (Math.hypot(w * 0.5 - s1x, h * 0.5 - s1y) - Math.hypot(w * 0.5 - s2x, h * 0.5 - s2y));
      const p0 = 0.5 + 0.5 * Math.cos(dPhase);

      offCtx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(off, 0, 0, canvas.width, canvas.height);
      return p0;
    };

    const resize = () => {
      const rect = stage.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      w = Math.max(140, Math.round(rect.width / 4.5));
      h = Math.max(80, Math.round(rect.height / 4.5));
      off.width = w;
      off.height = h;
      img = offCtx.createImageData(w, h);
      setBorn(drawFrame(simT));
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(stage);

    if (!reducedMotion && inView) {
      lastFrame = performance.now();
      const tick = (now: number) => {
        if (!document.hidden && now - lastFrame >= 32) {
          simT += Math.min(0.12, (now - lastFrame) / 1000);
          lastFrame = now;
          const p0 = drawFrame(simT);
          if (now - lastBornPush > 140) {
            lastBornPush = now;
            setBorn(p0);
          }
        }
        raf = window.requestAnimationFrame(tick);
      };
      raf = window.requestAnimationFrame(tick);
    }

    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(raf);
    };
  }, [inView, reducedMotion]);

  return (
    <section id="quantum" className="product-study quantum-study" aria-labelledby="quantum-title">
      <StudyHeading
        id="quantum-title"
        eyebrow="Future research direction"
        name="Quantum AI"
        titleAccent="in Future"
        status="长期研究方向"
      />

      <div
        ref={stageRef}
        className="qa-stage"
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          pointerTarget.current = { x: Math.min(0.95, Math.max(0.05, (e.clientX - rect.left) / rect.width)), y: Math.min(0.92, Math.max(0.08, (e.clientY - rect.top) / rect.height)), active: true };
        }}
        onPointerLeave={() => { pointerTarget.current.active = false; }}
      >
        <canvas ref={canvasRef} className="qa-canvas" aria-hidden="true" />
        <div className="qa-formula" aria-live="off">
          <span>|ψ⟩ = α|0⟩ + β|1⟩</span>
          <div className="qa-born-track"><i style={{ width: `${born * 100}%` }} /></div>
          <small>测量概率 P(0) ≈ {(born * 100).toFixed(0)}% · 拨动波源</small>
        </div>
        <div className="qa-manifesto">
          <h3>让可能性先彼此干涉，<br />再向世界提问。</h3>
          <p>We do not try every path. We let paths interfere.</p>
        </div>
      </div>

    </section>
  );
}
