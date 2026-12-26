"use client";

import { useEffect, useRef, useState } from "react";
import { useInView, useReducedMotion } from "motion/react";
import { DiveDesktopScene } from "./rydive-scene";

const DURATION = 12;

const CALLS = [
  { t0: 0.2, t1: 0.85, label: "双击记事本", json: { action: "double_click", coordinate: [52, 330] } },
  { t0: 1.6, t1: 2.15, label: "点击输入区", json: { action: "left_click", coordinate: [480, 580] } },
  { t0: 2.9, t1: 3.45, label: "输入标题", json: { action: "type", text: "本周 AI 简报" } },
  { t0: 4.6, t1: 5.2, label: "输入要点", json: { action: "type", text: "小模型走向持续流式操作" } },
  { t0: 7.0, t1: 7.5, label: "按键保存", json: { action: "key", keys: ["ctrl", "s"] } },
  { t0: 9.0, t1: 9.5, label: "结束任务", json: { action: "terminate", status: "success" } },
].map((c, i) => ({ ...c, id: i + 1, rawSeq: Math.floor(c.t0 * 5) + 1 }));

const CHANGE_WINDOWS = [
  [0.85, 1.5], [2.15, 2.6], [3.45, 4.6], [5.2, 6.9], [7.5, 8.0],
];

const FRAMES = Array.from({ length: 60 }, (_, i) => {
  const t = i * 0.2;
  return { seq: i + 1, t, kept: CHANGE_WINDOWS.some(([a, b]) => t >= a && t <= b) };
});

const KEPT_COUNT = FRAMES.filter((f) => f.kept).length;
const LINE1: string = "本周 AI 简报";
const LINE2: string = "\n小模型走向持续流式操作";

function verbOf(action: string): string {
  if (action === "terminate") return "done";
  if (action === "type" || action === "key") return action;
  return "click";
}

function textAt(t: number): string {
  if (t < 3.45) return "";
  if (t < 4.6) return LINE1.slice(0, Math.ceil(((t - 3.45) / 1.15) * LINE1.length));
  if (t < 5.2) return LINE1;
  const full = LINE1 + LINE2;
  return full.slice(0, LINE1.length + Math.ceil(Math.min(1, (t - 5.2) / 1.7) * LINE2.length));
}

export function RydiveReplay() {
  const [cursor, setCursor] = useState(3.6);
  const [playing, setPlaying] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const inView = useInView(boxRef, { amount: 0.25 });
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (!playing || !inView) return;
    const id = window.setInterval(() => {
      setCursor((c) => {
        const next = Math.round((c + 0.2) * 10) / 10;
        if (next >= DURATION) { setPlaying(false); return DURATION; }
        return next;
      });
    }, 160);
    return () => window.clearInterval(id);
  }, [playing, inView]);

  const seq = Math.min(60, Math.floor(cursor * 5) + 1);
  const focusCall = [...CALLS].reverse().find((c) => cursor >= c.t0) ?? CALLS[0];
  const inputFrame = FRAMES[focusCall.rawSeq - 1];
  const callActive = cursor >= focusCall.t0 && cursor <= focusCall.t1;

  return (
    <div className="rd-replay" ref={boxRef}>
      <div className="rd-replay-bar">
        <button
          type="button"
          className="rd-btn-indigo"
          onClick={() => { if (!reducedMotion) { if (cursor >= DURATION) setCursor(0); setPlaying((p) => !p); } }}
          disabled={Boolean(reducedMotion)}
        >{playing ? "暂停回放" : "播放这段会话"}</button>
        <span className="rd-replay-time"><b>{cursor.toFixed(1)}s</b> / {DURATION.toFixed(1)}s</span>
        <div className="rd-replay-stats">
          <span>采集 60</span><span className="is-kept">保留 {KEPT_COUNT}</span><span>去重丢弃 {60 - KEPT_COUNT}</span><span className="is-plan">Planner 调用 {CALLS.length}</span>
        </div>
      </div>

      <div className="rd-replay-cards">
        <article className="rd-rep-card">
          <header><span>原始采集流</span><code>seq #{seq} · t={cursor.toFixed(1)}s</code></header>
          <DiveDesktopScene compact notepadOpen={cursor >= 1.1} notepadText={textAt(cursor)} saved={cursor >= 7.5} />
          <p>DXGI 固定 5 fps 泵持续抓帧，落原始录像。</p>
        </article>

        <article className="rd-rep-card">
          <header><span>模型实际收到的帧</span><code>seq #{inputFrame.seq} · kept</code></header>
          <div className="rd-input-frame-wrap">
            <DiveDesktopScene compact notepadOpen={inputFrame.t >= 1.1} notepadText={textAt(inputFrame.t)} saved={inputFrame.t >= 7.5} />
            <span className="rd-size-tag">写入 size-1 最新槽 · 单调游标去重</span>
          </div>
          <p>当前帧 {FRAMES[seq - 1].kept ? "有画面变化，进入待投递槽" : "无有效变化，已被算法丢弃（未投递）"}。</p>
        </article>

        <article className="rd-rep-card">
          <header><span>Planner 单次输出</span><code>{callActive ? "推理中" : "已返回"}</code></header>
          <div className="rd-call-box">
            <span className="rd-call-action">Action: {focusCall.label}</span>
            <pre>{`<tool_call>\n${JSON.stringify(focusCall.json, null, 2)}\n</tool_call>`}</pre>
            <small>输入帧 seq #{focusCall.rawSeq} · 耗时 {(focusCall.t1 - focusCall.t0).toFixed(2)}s · 0 次复核</small>
          </div>
          <p>每步最多一次规划调用，没有 Verifier 二次截图。</p>
        </article>
      </div>

      <div className="rd-timeline">
        <div className="rd-tl-rows">
          <div className="rd-tl-row">
            <span>原始帧</span>
            <div className="rd-tl-track">
              {FRAMES.map((f) => <i key={f.seq} className="is-cap" />)}
            </div>
          </div>
          <div className="rd-tl-row">
            <span>去重保留</span>
            <div className="rd-tl-track">
              {FRAMES.map((f) => <i key={f.seq} className={f.kept ? "is-kept" : "is-drop"} />)}
            </div>
          </div>
          <div className="rd-tl-row">
            <span>规划区间</span>
            <div className="rd-tl-track rd-tl-calls">
              {CALLS.map((c) => (
                <b key={c.id} style={{ left: `${(c.t0 / DURATION) * 100}%`, width: `${((c.t1 - c.t0) / DURATION) * 100}%` }} title={`${c.label} (${c.t0}s)`}>{verbOf(c.json.action)}</b>
              ))}
            </div>
          </div>
          <div className="rd-playhead" style={{ left: `calc(var(--rd-label-w, 104px) + 8px + (100% - var(--rd-label-w, 104px) - 18px) * ${cursor / DURATION})` }} aria-hidden="true" />
        </div>
        <input
          type="range"
          min={0}
          max={DURATION}
          step={0.1}
          value={cursor}
          aria-label="三流复盘时间轴"
          onChange={(e) => { setPlaying(false); setCursor(Number(e.target.value)); }}
          style={{ "--rd-progress": `${(cursor / DURATION) * 100}%` } as React.CSSProperties}
        />
      </div>
    </div>
  );
}
